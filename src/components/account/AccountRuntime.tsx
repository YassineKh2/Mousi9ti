import React, { useEffect, useRef, useState } from "react";
import { ConvexAuthProvider, useAuthActions, useAuthToken } from "@convex-dev/auth/react";
import { ConvexReactClient, useConvexAuth } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { AccountState, SyncConflictSummary, SyncPreview } from "../../contexts/AccountContext";
import { appStorage } from "../../lib/localFirstStorage";
import { SyncEngine, type RemoteSyncRecord, type SyncStatus } from "../../lib/syncEngine";
import { getRateLimitMessage } from "../../lib/accountErrors";

function summarizeSnapshot(snapshot: Record<string, string>) {
  const collections = Object.entries(snapshot).map(([key, value]) => {
    let entries = 1;
    try {
      const parsed: unknown = JSON.parse(value);
      if (Array.isArray(parsed)) entries = parsed.length;
      else if (parsed === null || typeof parsed !== "object") entries = 0;
    } catch {
      entries = 0;
    }
    return { key, entries, bytes: new TextEncoder().encode(value).byteLength };
  });
  return {
    collections,
    bytes: collections.reduce((total, item) => total + item.bytes, 0),
  };
}

function getCachedOwnerId(token: string | null) {
  try {
    const encoded = token?.split(".")[1];
    if (!encoded) return null;
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="))) as { sub?: unknown };
    if (typeof payload.sub !== "string") return null;
    return payload.sub.split("|")[0] || null;
  } catch {
    return null;
  }
}

function AccountBridge({
  client,
  onChange,
}: {
  client: ConvexReactClient;
  onChange: (state: AccountState) => void;
}) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const authToken = useAuthToken();
  const actions = useAuthActions();
  const [online, setOnline] = useState(navigator.onLine);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const [callback] = useState(() => {
    const url = new URL(window.location.href);
    return url.searchParams.get("account") === "callback"
      ? { code: url.searchParams.get("code") }
      : null;
  });
  const callbackStarted = useRef(false);
  const generation = useRef(0);
  const verifiedIdentityRef = useRef<AccountState["identity"]>(undefined);
  const syncEngineRef = useRef<SyncEngine | null>(null);
  const syncOwnerRef = useRef<string | null>(null);
  const accountStateRef = useRef<AccountState>({ status: "initializing" });
  const publish = (next: AccountState) => {
    accountStateRef.current = next;
    onChange(next);
  };

  const createSyncEngine = (ownerId: Id<"users">) => new SyncEngine({
    ownerId,
    transport: {
      hasConflicts: async () => (await client.mutation(api.sync.status, { expectedOwnerId: ownerId })).hasConflicts,
      page: (afterSequence) => client.mutation(api.sync.page, { expectedOwnerId: ownerId, afterSequence }),
      apply: (operation) => client.mutation(api.sync.applyOperation, {
        expectedOwnerId: ownerId,
        operationId: operation.operationId,
        recordId: operation.recordId,
        value: operation.value,
        baseRevision: operation.baseRevision,
      }),
    },
    onStatus: (syncStatus: SyncStatus, pendingCount: number, syncError?: string) => {
      publish({
        ...accountStateRef.current,
        syncStatus,
        syncError: syncError ??
          (syncStatus === "syncing" ? accountStateRef.current.syncError : undefined),
        pendingCount,
        lastSyncedAt: syncStatus === "synced"
          ? appStorage.getLastSyncedAt()
          : accountStateRef.current.lastSyncedAt,
      });
    },
  });

  const startExistingWorkspaceSync = async (ownerId: Id<"users">) => {
    appStorage.selectVerifiedAccountWorkspace(ownerId, true);
    syncEngineRef.current?.stop();
    const engine = createSyncEngine(ownerId);
    syncEngineRef.current = engine;
    syncOwnerRef.current = ownerId;
    publish({
      ...accountStateRef.current,
      workspaceSelected: true,
      syncEnabled: true,
      syncStatus: "syncing",
      pendingCount: appStorage.getPendingOperations().length,
    });
    await engine.start();
  };

  const initializeRemoteWorkspace = async (ownerId: Id<"users">) => {
    const pending = appStorage.getPendingOperationsForOwner(ownerId);
    if (pending.length > 0) {
      throw new Error("This account has saved pending changes. Resume its saved workspace before switching to remote data.");
    }
    const records: RemoteSyncRecord[] = [];
    let cursor = 0;
    let hasMore = true;
    while (hasMore) {
      const page = await client.mutation(api.sync.page, { expectedOwnerId: ownerId, afterSequence: cursor });
      records.push(...page.records);
      if (page.hasMore && page.nextSequence === cursor) throw new Error("The account sync page did not advance.");
      cursor = page.nextSequence;
      hasMore = page.hasMore;
    }

    appStorage.selectVerifiedAccountWorkspace(ownerId, false, false);
    try {
      for (const record of records) {
        appStorage.applyRemote(record.recordId, record.deleted ? null : record.value, record.revision, false);
      }
      appStorage.setPullCursor(cursor);
      appStorage.setSyncEnabled(true);
      appStorage.announceWorkspaceChange();
    } catch (error) {
      appStorage.clearSelectedAccountWorkspace();
      throw error;
    }
  };

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    if (!callback || callbackStarted.current) return;
    callbackStarted.current = true;
    window.history.replaceState({}, "", "/");
    if (!callback.code) {
      setMessage(
        "Google sign-in was cancelled or could not be completed. You can try again.",
      );
      return;
    }
    setBusy(true);
    void actions
      .signIn(undefined, { code: callback.code })
      .catch(() => {
        setMessage(
          "Could not finish Google sign-in. Please check your connection and try again.",
        );
      })
      .finally(() => setBusy(false));
  }, [actions, callback]);

  useEffect(() => {
    if (!busy && !isLoading) return;
    const timer = window.setTimeout(() => {
      setMessage(
        "The account request is still pending. You can retry the connection or keep practicing locally. A pending sign-out has not completed; your session may still be active.",
      );
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [busy, isLoading]);

  useEffect(() => {
    const currentGeneration = ++generation.current;
    let active = true;
    let verificationTimer: number | undefined;
    const signIn = async () => {
      if (!navigator.onLine) {
        setMessage(
          "Google sign-in needs a connection. Local practice is still available.",
        );
        return;
      }
      setMessage(undefined);
      setBusy(true);
      try {
        await actions.signIn("google", { redirectTo: "/?account=callback" });
      } catch {
        setMessage(
          "Google sign-in could not start. Check your connection or account setup and try again.",
        );
      } finally {
        setBusy(false);
      }
    };
    const passwordSignIn = async (
      flow: "signIn" | "signUp" | "reset" | "reset-verification" | "email-verification",
      email: string,
      password?: string,
      code?: string,
    ) => {
      if (!navigator.onLine) {
        setMessage("Email and password authentication needs a connection. Local practice is still available.");
        return "error" as const;
      }
      setMessage(undefined);
      setBusy(true);
      try {
        const params: Record<string, string> = { email: email.trim(), flow };
        if (flow === "signUp" || flow === "signIn") params.password = password ?? "";
        if (flow === "reset-verification") {
          params.code = code ?? "";
          params.newPassword = password ?? "";
        }
        if (flow === "email-verification" && code) params.code = code;
        const result = await actions.signIn("password", params);
        if (flow === "email-verification" && code && !result.signingIn) {
          setMessage("The verification code is invalid or expired. Check it or request another.");
          return "error" as const;
        }
        if ((flow === "signUp" || flow === "signIn" || flow === "email-verification") && !result.signingIn) {
          return "verification" as const;
        }
        return "complete" as const;
      } catch (error) {
        setMessage(getRateLimitMessage(error) ?? (flow === "signUp"
          ? "Could not create the account or send a verification email. Check your details and try again."
          : flow === "reset"
            ? "Could not send a reset code. If you haven't verified your email, verify it first, or try again later."
            : flow === "email-verification"
              ? "Could not verify your email or link this account. Check the code or contact support."
            : flow === "reset-verification"
              ? "Could not reset the password. Check the code and new password, then try again."
              : "Could not sign in. Check your email and password, then try again."));
        return "error" as const;
      } finally {
        setBusy(false);
      }
    };
    const signOut = async () => {
      if (!navigator.onLine) {
        setMessage(
          "Reconnect to finish signing out. Your local data will remain on this device.",
        );
        return;
      }
      ++generation.current;
      syncEngineRef.current?.stop();
      syncEngineRef.current = null;
      syncOwnerRef.current = null;
      appStorage.deactivateSyncKeepWorkspace();
      setBusy(true);
      setMessage(undefined);
      try {
        await actions.signOut();
      } catch {
        setMessage(
          "Sign-out could not complete. Please try again; your local data is unchanged.",
        );
      } finally {
        setBusy(false);
      }
    };
    const offlineVerified = !online && isAuthenticated && verifiedIdentityRef.current;
    const cachedOwnerId = !online && isAuthenticated && !verifiedIdentityRef.current
      ? getCachedOwnerId(authToken)
      : null;
    const offlineWorkspaceSelected = cachedOwnerId
      ? appStorage.activateOfflineAccountWorkspace(cachedOwnerId)
      : false;
    const hasOfflineAccountWorkspace = Boolean(offlineVerified || offlineWorkspaceSelected);
    const offlinePendingCount = hasOfflineAccountWorkspace ? appStorage.getPendingOperations().length : 0;
    const switchToGuestWorkspace = () => {
      syncEngineRef.current?.stop();
      syncEngineRef.current = null;
      syncOwnerRef.current = null;
      appStorage.clearSelectedAccountWorkspace();
      publish({
        ...accountStateRef.current,
        status: online ? "guest" : "unavailable",
        identity: undefined,
        workspaceSelected: false,
        syncEnabled: false,
        syncStatus: "local-only",
        pendingCount: 0,
        switchToGuestWorkspace: undefined,
      });
    };
    const state: AccountState = {
      status: hasOfflineAccountWorkspace
        ? offlineVerified ? "authenticated" : "unavailable"
        : !online || ((busy || isLoading) && message)
          ? "unavailable"
          : busy || isLoading
            ? "initializing"
            : "guest",
      identity: offlineVerified ? verifiedIdentityRef.current : undefined,
      workspaceSelected: hasOfflineAccountWorkspace,
      syncEnabled: online && offlineVerified && appStorage.isSyncEnabled,
      syncStatus: hasOfflineAccountWorkspace
        ? offlinePendingCount ? "offline-pending" : "paused"
        : undefined,
      pendingCount: offlinePendingCount,
      message: !online
        ? hasOfflineAccountWorkspace
          ? "Offline: this tab is using its previously selected local account workspace. The account is not being re-verified and no sync requests are running. Local practice and queued edits remain available."
          : "Account verification is unavailable offline. Local practice is still available."
        : message,
      signIn:
        online && !isAuthenticated && !isLoading ? signIn : undefined,
      passwordSignIn:
        online && !isAuthenticated && !isLoading ? passwordSignIn : undefined,
      signOut: isAuthenticated && !busy ? signOut : undefined,
      switchToGuestWorkspace: hasOfflineAccountWorkspace ? switchToGuestWorkspace : undefined,
    };
      publish(state);
      if (isLoading) {
        syncEngineRef.current?.stop();
        syncEngineRef.current = null;
        syncOwnerRef.current = null;
        appStorage.activateGuestWorkspace();
      } else if (!isAuthenticated) {
      verifiedIdentityRef.current = undefined;
      syncEngineRef.current?.stop();
      syncEngineRef.current = null;
      syncOwnerRef.current = null;
        const localOwner = appStorage.activateSelectedLocalWorkspace();
        if (localOwner) {
          publish({ ...state, workspaceSelected: true, syncEnabled: false, syncStatus: "local-only" });
        }
    }
    if (online && isAuthenticated && !busy && !isLoading) {
      publish({ ...state, status: "initializing" });
      verificationTimer = window.setTimeout(() => {
        if (active && generation.current === currentGeneration) {
          publish({
            ...state,
            status: "unavailable",
            message:
              "Account verification timed out. Local practice is still available; reconnect or sign out to try again.",
          });
        }
      }, 12000);
      void client
        .mutation(api.account.current, {})
        .then((identity) => {
          window.clearTimeout(verificationTimer);
          if (active && generation.current === currentGeneration) {
            verifiedIdentityRef.current = identity;
            const previousLocalOwner = appStorage.getSelectedLocalOwnerId();
            const workspaceSelected = appStorage.activateVerifiedAccount(identity.ownerId);
            const syncEnabled = workspaceSelected && appStorage.isSyncEnabled;
            if (syncOwnerRef.current && (!workspaceSelected || syncOwnerRef.current !== identity.ownerId)) {
              syncEngineRef.current?.stop();
              syncEngineRef.current = null;
              syncOwnerRef.current = null;
            }
            if (syncEnabled && syncOwnerRef.current !== identity.ownerId) {
              const recovery = appStorage.getActiveMigrationRecovery(identity.ownerId);
              if (recovery) appStorage.enqueueMigrationSnapshot(recovery.guest, recovery.migrationId);
              syncEngineRef.current?.stop();
              const engine = createSyncEngine(identity.ownerId);
              syncEngineRef.current = engine;
              syncOwnerRef.current = identity.ownerId;
              void engine.start();
            }
            publish({
              ...state,
              status: "authenticated",
              identity,
              requestPasswordChange: identity.hasPassword && identity.email ? async () => {
                const current = await client.mutation(api.account.current, {});
                if (current.ownerId !== identity.ownerId) throw new Error("Account changed. Try again.");
                await client.action(api.auth.signIn, {
                  provider: "password", params: { flow: "reset", email: identity.email! },
                });
              } : undefined,
              changePassword: identity.hasPassword && identity.email ? async (code, password) => {
                const current = await client.mutation(api.account.current, {});
                if (current.ownerId !== identity.ownerId) throw new Error("Account changed. Try again.");
                const result = await actions.signIn("password", {
                  flow: "reset-verification", email: identity.email!, code, newPassword: password,
                });
                if (!result.signingIn) throw new Error("Password change was not completed.");
              } : undefined,
              requestDeletionCode: async () => {
                const current = await client.mutation(api.account.current, {});
                if (current.ownerId !== identity.ownerId) throw new Error("Account changed. Try again.");
                await client.action(api.account.requestDeletionCode, {});
              },
              deleteAccount: async (code) => {
                const current = await client.mutation(api.account.current, {});
                if (current.ownerId !== identity.ownerId) throw new Error("Account changed. Try again.");
                let accepted: boolean;
                try {
                  accepted = await client.action(api.account.confirmDeletion, { code });
                } catch {
                  throw new Error("Could not confirm whether deletion started. Check account access before retrying.");
                }
                if (!accepted) throw new Error("The deletion code is invalid, expired, or has too many attempts.");
                ++generation.current;
                syncEngineRef.current?.stop();
                syncEngineRef.current = null;
                syncOwnerRef.current = null;
                try {
                  appStorage.deactivateSyncKeepWorkspace();
                } catch {
                  await actions.signOut();
                  throw new Error("Account deletion started, but local sync settings could not be updated. Local data remains on this device.");
                }
                try {
                  await actions.signOut();
                } catch {
                  throw new Error("Account deletion started, but local sign-out could not complete. Reload to reconnect.");
                }
                setMessage("Account deletion has started. Local data remains on this device.");
              },
              workspaceSelected,
              syncEnabled,
              syncStatus: syncEnabled ? syncEngineRef.current?.currentStatus ?? "syncing" : "local-only",
              pendingCount: appStorage.getPendingOperations().length,
              lastSyncedAt: workspaceSelected ? appStorage.getLastSyncedAt() : null,
              requiresWorkspaceSwitchConfirmation: !workspaceSelected && previousLocalOwner !== null && previousLocalOwner !== identity.ownerId,
              hasMigrationRecovery: appStorage.getLatestMigrationRecovery(identity.ownerId) !== null,
              downloadMigrationRecovery: () => {
                const recovery = appStorage.getLatestMigrationRecovery(identity.ownerId);
                if (!recovery) return;
                const blob = new Blob([JSON.stringify(recovery, null, 2)], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = url;
                link.download = `Mousi9ti-sync-recovery-${recovery.migrationId}.json`;
                link.click();
                URL.revokeObjectURL(url);
              },
              loadConflicts: async () => {
                const result = await client.mutation(api.sync.conflicts, { expectedOwnerId: identity.ownerId });
                const remote = result.records.map((record): SyncConflictSummary => ({
                  id: record.id,
                  recordId: record.recordId,
                  revision: record.revision,
                  deleted: record.deleted,
                  archivedAt: record.archivedAt,
                  value: record.value,
                  local: false,
                }));
                const local = appStorage.getLocalConflicts(identity.ownerId).map((record): SyncConflictSummary => ({
                  id: record.id,
                  recordId: record.recordId,
                  revision: record.revision,
                  deleted: record.deleted,
                  archivedAt: record.archivedAt,
                  value: record.value,
                  local: true,
                }));
                return [...local, ...remote]
                  .sort((left, right) => right.archivedAt - left.archivedAt)
                  .slice(0, 100);
              },
              restoreConflict: async (conflict) => {
                if (conflict.value === null) appStorage.removeItem(conflict.recordId);
                else appStorage.setItem(conflict.recordId, conflict.value);
                appStorage.notifyLocalDataChanged();
              },
              previewSync: async () => {
                const guestSummary = summarizeSnapshot(appStorage.getGuestStorageSnapshot());
                const accountSummary = summarizeSnapshot(appStorage.getAccountStorageSnapshot(identity.ownerId));
                const remote = await client.mutation(api.sync.preview, { expectedOwnerId: identity.ownerId });
                const preview: SyncPreview = {
                  localCollections: guestSummary.collections,
                  localBytes: guestSummary.bytes,
                  remoteCollections: remote.collections.map((item) => ({
                    key: item.recordId,
                    revision: item.revision,
                    deleted: item.deleted,
                    bytes: item.bytes,
                  })),
                  remoteHasMore: remote.hasMore,
                  accountWorkspaceCollections: accountSummary.collections,
                  accountWorkspacePending: appStorage.getPendingOperationsForOwner(identity.ownerId).length,
                };
                return preview;
              },
              startSync: async (migrateDeviceData) => {
                const guestSnapshot = migrateDeviceData ? appStorage.getGuestStorageSnapshot() : {};
                const accountSnapshot = appStorage.getAccountStorageSnapshot(identity.ownerId);
                const accountPending = appStorage.getPendingOperationsForOwner(identity.ownerId);
                if (accountPending.length > 0) {
                  throw new Error("This account has saved pending changes. Resume its saved workspace instead of replacing it from the online snapshot.");
                }
                const overlappingLocalKeys = Object.keys(guestSnapshot).filter((key) =>
                  Object.hasOwn(accountSnapshot, key),
                );
                if (migrateDeviceData && overlappingLocalKeys.length > 0) {
                  throw new Error("Migration paused because this browser already has account-local data in the same collections. Nothing was changed; export a backup or choose an approved reconciliation policy first.");
                }
                const migrationId = migrateDeviceData ? crypto.randomUUID() : null;
                if (migrateDeviceData) {
                  appStorage.saveMigrationRecovery(identity.ownerId, migrationId!, guestSnapshot);
                }
                if (migrateDeviceData) appStorage.selectVerifiedAccountWorkspace(identity.ownerId, false, false);
                else await initializeRemoteWorkspace(identity.ownerId);
                publish({
                  ...accountStateRef.current,
                  workspaceSelected: true,
                  syncEnabled: false,
                  syncStatus: "paused",
                  pendingCount: appStorage.getPendingOperations().length,
                });
                if (migrateDeviceData) {
                  const recovery = appStorage.getMigrationRecovery(identity.ownerId, migrationId!);
                  if (!recovery) throw new Error("The migration recovery copy is missing. Nothing was uploaded.");
                  appStorage.enqueueMigrationSnapshot(recovery.guest, recovery.migrationId);
                  appStorage.announceWorkspaceChange();
                }
                appStorage.setSyncEnabled(true);
                syncEngineRef.current?.stop();
                const engine = createSyncEngine(identity.ownerId);
                syncEngineRef.current = engine;
                syncOwnerRef.current = identity.ownerId;
                publish({
                  ...accountStateRef.current,
                  workspaceSelected: true,
                  syncEnabled: true,
                  syncStatus: "syncing",
                  pendingCount: appStorage.getPendingOperations().length,
                });
                await engine.start();
              },
              pauseSync: () => {
                syncEngineRef.current?.pause();
                publish({ ...accountStateRef.current, syncEnabled: false, syncStatus: "paused" });
              },
              resumeSync: async () => {
                const recovery = appStorage.getActiveMigrationRecovery(identity.ownerId);
                if (recovery) {
                  appStorage.enqueueMigrationSnapshot(recovery.guest, recovery.migrationId);
                }
                appStorage.setSyncEnabled(true);
                syncEngineRef.current?.stop();
                const engine = createSyncEngine(identity.ownerId);
                syncEngineRef.current = engine;
                syncOwnerRef.current = identity.ownerId;
                publish({ ...accountStateRef.current, syncEnabled: true, syncStatus: "syncing" });
                await engine.start();
              },
              resumeSavedWorkspace: () => startExistingWorkspaceSync(identity.ownerId),
              switchToGuestWorkspace: () => {
                syncEngineRef.current?.stop();
                syncEngineRef.current = null;
                syncOwnerRef.current = null;
                appStorage.clearSelectedAccountWorkspace();
                publish({ ...accountStateRef.current, workspaceSelected: false, syncEnabled: false, syncStatus: "local-only" });
              },
            });
          }
        })
        .catch((error) => {
          window.clearTimeout(verificationTimer);
          if (active && generation.current === currentGeneration) {
            publish({
              ...state,
              status: "unavailable",
              message: getRateLimitMessage(error) ??
                "Your account could not be verified. Sign out and try again; local practice is still available.",
            });
          }
        });
    }
    return () => {
      active = false;
      window.clearTimeout(verificationTimer);
    };
  }, [
    client,
    onChange,
    authToken,
    client,
    actions,
    busy,
    isLoading,
    isAuthenticated,
    online,
    message,
  ]);

  return null;
}

export default function AccountRuntime({
  url,
  onChange,
}: {
  url: string;
  onChange: (state: AccountState) => void;
}) {
  const [client, setClient] = useState<ConvexReactClient | null>(null);
  useEffect(() => {
    const connection = new ConvexReactClient(url, {
      unsavedChangesWarning: false,
    });
    setClient(connection);
    return () => {
      void connection.close();
    };
  }, [url]);
  if (!client) return null;
  return (
    <ConvexAuthProvider
      client={client}
      storage={window.sessionStorage}
      shouldHandleCode={false}
    >
      <AccountBridge client={client} onChange={onChange} />
    </ConvexAuthProvider>
  );
}
