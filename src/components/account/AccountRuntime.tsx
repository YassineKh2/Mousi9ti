import React, { useEffect, useRef, useState } from "react";
import { ConvexAuthProvider, useAuthActions, useAuthToken } from "@convex-dev/auth/react";
import { ConvexReactClient, useConvexAuth } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { AccountState, SyncConflictSummary, SyncNotice, SyncSetupView } from "../../contexts/AccountContext";
import { appStorage } from "../../lib/localFirstStorage";
import { SyncEngine, withRequestTimeout, type SyncStatus } from "../../lib/syncEngine";
import { getRateLimitMessage } from "../../lib/accountErrors";
import { collectionLabel } from "../../lib/syncCollections";
import {
  planMerge,
  resolveMerge,
  UnresolvedMergeError,
  type AccountMergeSnapshot,
  type DeviceMergeSnapshot,
  type MergeChoices,
} from "../../lib/syncMerge";
import {
  fetchRemoteWorkspace,
  guestMergeSnapshot,
  installRemoteWorkspace,
  remoteMergeSnapshot,
  remoteValues,
  setupChanges,
  SyncSetupError,
  type RemoteWorkspace,
} from "../../lib/syncSetup";

const POSTPONED_PREFIX = "Mousi9ti_sync_setup_postponed_v1:";
const UNSENT_MERGE_MESSAGE =
  "This device has unsent changes for this account, so merging is unavailable. Choose “Use my account's data” to send them first; you can then merge this device's data from Settings → Account.";
const PARTIAL_SETUP_MESSAGE =
  "Sync setup could not finish, so sync is paused. This device shows your account's data, and your earlier device data and any recovery copy are still on this device. Free browser storage, then resume sync in Settings → Account.";
const PLAN_CHANGED_NOTICE =
  "Your account or this device changed while you were reviewing. Nothing was merged; check the updated list.";

interface MergePlan {
  ownerId: string;
  mode: SyncSetupView["mode"];
  planId: string;
  account: AccountMergeSnapshot;
  remote: RemoteWorkspace;
  device: DeviceMergeSnapshot;
  deviceFingerprint: string;
}

function setSetupPostponed(ownerId: string, postponed: boolean) {
  try {
    const key = `${POSTPONED_PREFIX}${encodeURIComponent(ownerId)}`;
    if (postponed) window.sessionStorage.setItem(key, "1");
    else window.sessionStorage.removeItem(key);
  } catch {
    // Postponing is a convenience for this tab only.
  }
}

function isSetupPostponed(ownerId: string) {
  try {
    return window.sessionStorage.getItem(`${POSTPONED_PREFIX}${encodeURIComponent(ownerId)}`) === "1";
  } catch {
    return false;
  }
}

type SetupLockManager = { request<T>(name: string, callback: () => Promise<T>): Promise<T> };

/** Shares the worker lock so setup cannot race this browser's regular pushes and pulls. */
function withSetupLock<T>(ownerId: string, task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" && "locks" in navigator
    ? navigator.locks as unknown as SetupLockManager
    : undefined;
  return locks ? locks.request(`mousi9ti-sync-${ownerId}`, task) : task();
}

function setupErrorMessage(error: unknown, fallback: string) {
  return getRateLimitMessage(error) ??
    (error instanceof SyncSetupError || error instanceof UnresolvedMergeError ? error.message : fallback);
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
  const syncSetupRef = useRef<SyncSetupView | undefined>(undefined);
  const syncNoticeRef = useRef<SyncNotice | undefined>(undefined);
  const setupEpochRef = useRef(0);
  const mergePlanRef = useRef<MergePlan | null>(null);
  const publish = (next: AccountState) => {
    const merged = { ...next, syncSetup: syncSetupRef.current, syncNotice: syncNoticeRef.current };
    accountStateRef.current = merged;
    onChange(merged);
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

  const updateSyncSetup = (next: SyncSetupView | undefined) => {
    syncSetupRef.current = next;
    publish({ ...accountStateRef.current });
  };

  const showSyncNotice = (message: string) => {
    syncNoticeRef.current = { id: crypto.randomUUID(), message };
  };

  const resetSyncSetup = () => {
    setupEpochRef.current += 1;
    syncSetupRef.current = undefined;
    syncNoticeRef.current = undefined;
    mergePlanRef.current = null;
  };

  /** Returns a check that fails once the user signs out or another account is verified. */
  const setupGuard = (ownerId: string) => {
    const epoch = setupEpochRef.current;
    return () => setupEpochRef.current === epoch && verifiedIdentityRef.current?.ownerId === ownerId;
  };

  const requireCurrent = (isCurrent: () => boolean) => {
    if (!isCurrent()) throw new SyncSetupError("The signed-in account changed. Nothing was changed on this device.");
  };

  const fetchRemote = (ownerId: Id<"users">) => fetchRemoteWorkspace((afterSequence) =>
    withRequestTimeout(client.mutation(api.sync.page, { expectedOwnerId: ownerId, afterSequence })));

  const commitSetup = async (args: FunctionArgs<typeof api.sync.commitSetup>) => {
    try {
      return await withRequestTimeout(client.mutation(api.sync.commitSetup, args));
    } catch (error) {
      throw new SyncSetupError(setupErrorMessage(error,
        "Could not confirm the upload. It may have reached your account; your original device data and recovery copy are still here. Reconnect and retry to check safely."));
    }
  };

  const hasGuestData = () => Object.keys(guestMergeSnapshot(appStorage)).length > 0;

  const startSyncEngine = (ownerId: Id<"users">) => {
    syncEngineRef.current?.stop();
    const engine = createSyncEngine(ownerId);
    syncEngineRef.current = engine;
    syncOwnerRef.current = ownerId;
    void engine.start();
  };

  const publishWorkspace = (ownerId: Id<"users">) => {
    const workspaceSelected = appStorage.activeOwnerId === ownerId;
    const syncEnabled = workspaceSelected && appStorage.isSyncEnabled;
    publish({
      ...accountStateRef.current,
      workspaceSelected,
      deviceSyncSetup: appStorage.getDeviceSyncSetup(ownerId),
      syncEnabled,
      syncStatus: syncEnabled ? "syncing" : workspaceSelected ? "paused" : "local-only",
      pendingCount: workspaceSelected ? appStorage.getPendingOperations().length : 0,
      lastSyncedAt: workspaceSelected ? appStorage.getLastSyncedAt() : null,
      hasGuestData: hasGuestData(),
      hasMigrationRecovery: appStorage.getLatestMigrationRecovery(ownerId) !== null,
    });
  };

  const guestKeptNotice = (message: string) => hasGuestData()
    ? `${message} The data this device had before you signed in is kept separately and was not uploaded. To add it, choose “Merge this device's data” in Settings → Account.`
    : message;

  /** Marks this device as set up, turns sync on, and shows the account's data. */
  const finishSetup = (ownerId: Id<"users">, notice: string) => {
    appStorage.setDeviceSyncSetup(ownerId, "complete");
    appStorage.setSyncEnabled(true);
    setSetupPostponed(ownerId, false);
    syncSetupRef.current = undefined;
    mergePlanRef.current = null;
    showSyncNotice(notice);
    appStorage.announceWorkspaceChange();
    publishWorkspace(ownerId);
    startSyncEngine(ownerId);
  };

  /** Setup stopped after this device switched to the account: keep what was written, with sync paused. */
  const pauseAfterPartialSetup = (ownerId: Id<"users">, message: string) => {
    syncEngineRef.current?.stop();
    appStorage.suspendSync();
    try {
      appStorage.setSyncEnabled(false);
      appStorage.setDeviceSyncSetup(ownerId, "complete");
    } catch {
      message += " The pause could not be saved in browser storage; free storage before reloading.";
    }
    syncSetupRef.current = undefined;
    mergePlanRef.current = null;
    showSyncNotice(message);
    appStorage.announceWorkspaceChange();
    publishWorkspace(ownerId);
  };

  /** After a failed step, pause instead of leaving setup half-shown if this device already switched to the account. */
  const recoverFromSetupError = (ownerId: Id<"users">, isCurrent: () => boolean, error: unknown) => {
    if (isCurrent() && appStorage.activeOwnerId === ownerId) {
      pauseAfterPartialSetup(ownerId, PARTIAL_SETUP_MESSAGE);
      return;
    }
    throw error;
  };

  /** Another tab finished setup for this account; use the same workspace here. */
  const adoptCompletedSetup = (ownerId: Id<"users">) => {
    if (appStorage.activeOwnerId !== ownerId) {
      appStorage.selectVerifiedAccountWorkspace(ownerId, appStorage.getSyncPreference(ownerId));
    }
    syncSetupRef.current = undefined;
    mergePlanRef.current = null;
    publishWorkspace(ownerId);
    if (appStorage.isSyncEnabled) startSyncEngine(ownerId);
  };

  const postponeSetup = (ownerId: Id<"users">) => {
    setSetupPostponed(ownerId, true);
    mergePlanRef.current = null;
    updateSyncSetup({ ownerId, mode: "setup", stage: "postponed" });
  };

  const keepDeviceDataSeparate = (ownerId: Id<"users">) => {
    appStorage.setDeviceSyncSetup(ownerId, "guest");
    setSetupPostponed(ownerId, false);
    mergePlanRef.current = null;
    syncSetupRef.current = undefined;
    publish({ ...accountStateRef.current, deviceSyncSetup: "guest" });
  };

  const showChoice = (ownerId: Id<"users">, remoteHasData: boolean) => {
    const unsent = appStorage.getPendingOperationsForOwner(ownerId).length;
    mergePlanRef.current = null;
    updateSyncSetup({
      ownerId,
      mode: "setup",
      stage: "choice",
      remoteHasData,
      unsentAccountChanges: unsent,
      chooseAccountData: () => switchToAccountData(ownerId),
      prepareMerge: unsent ? undefined : () => prepareSetupMerge(ownerId),
      postpone: () => postponeSetup(ownerId),
    });
  };

  const showMergeReview = (
    ownerId: Id<"users">,
    mode: SyncSetupView["mode"],
    remote: RemoteWorkspace,
    device: DeviceMergeSnapshot,
    planNotice?: string,
  ) => {
    const account = remoteMergeSnapshot(remote);
    const plan = planMerge(account, device);
    const planId = crypto.randomUUID();
    mergePlanRef.current = {
      ownerId, mode, planId, account, remote, device, deviceFingerprint: JSON.stringify(device),
    };
    updateSyncSetup({
      ownerId,
      mode,
      stage: "merge-review",
      planId,
      conflicts: plan.conflicts,
      combinedCollections: plan.changedKeys.map(collectionLabel),
      planNotice,
      applyMerge: (choices) => applyMerge(ownerId, planId, choices),
      backToChoice: mode === "setup"
        ? () => showChoice(ownerId, Object.values(account).some((record) => record && !record.deleted))
        : undefined,
      postpone: mode === "setup" ? () => postponeSetup(ownerId) : undefined,
      close: mode === "guest-merge"
        ? () => {
          mergePlanRef.current = null;
          updateSyncSetup(undefined);
        }
        : undefined,
    });
  };

  const requirePlan = (planId: string) => {
    const plan = mergePlanRef.current;
    if (!plan || plan.planId !== planId) throw new SyncSetupError("This merge review is out of date. Review it again.");
    return plan;
  };

  const switchToAccountData = (ownerId: Id<"users">) => {
    const isCurrent = setupGuard(ownerId);
    return withSetupLock(ownerId, async () => {
      requireCurrent(isCurrent);
      if (appStorage.getDeviceSyncSetup(ownerId) === "complete") {
        adoptCompletedSetup(ownerId);
        return;
      }
      try {
        await showAccountDataOnDevice(ownerId, isCurrent);
      } catch (error) {
        recoverFromSetupError(ownerId, isCurrent, error);
      }
    });
  };

  const showAccountDataOnDevice = async (ownerId: Id<"users">, isCurrent: () => boolean) => {
    const unsent = appStorage.getPendingOperationsForOwner(ownerId).length;
    if (unsent > 0) {
      appStorage.selectVerifiedAccountWorkspace(ownerId, false, false);
      finishSetup(ownerId, guestKeptNotice(
        `Sync is on. This device now shows your account's data and is sending ${unsent} unsent ${unsent === 1 ? "change" : "changes"} saved earlier for this account.`,
      ));
      return;
    }
    const remote = await fetchRemote(ownerId);
    requireCurrent(isCurrent);
    installRemoteWorkspace(appStorage, ownerId, remote);
    finishSetup(ownerId, guestKeptNotice("Sync is on. This device now shows your account's data."));
  };

  const prepareSetupMerge = async (ownerId: Id<"users">) => {
    const isCurrent = setupGuard(ownerId);
    if (appStorage.getPendingOperationsForOwner(ownerId).length > 0) throw new SyncSetupError(UNSENT_MERGE_MESSAGE);
    const remote = await fetchRemote(ownerId);
    requireCurrent(isCurrent);
    showMergeReview(ownerId, "setup", remote, guestMergeSnapshot(appStorage));
  };

  const mergedNotice = (changed: number) => changed === 0
    ? "Sync is on. Your account already had everything from this device, so nothing new was uploaded."
    : `Sync is on. Merged this device's data into ${changed} ${changed === 1 ? "collection" : "collections"} of your account. A recovery copy of both versions is kept on this device.`;

  const requireGuestMerge = (ownerId: Id<"users">) => {
    if (appStorage.activeOwnerId !== ownerId) throw new SyncSetupError("Use this account's data on this device first.");
    if (!appStorage.isSyncEnabled || !navigator.onLine) {
      throw new SyncSetupError("Reconnect and resume sync before merging. Your pause preference has not changed.");
    }
    if (appStorage.getPendingOperationsForOwner(ownerId).length > 0) {
      throw new SyncSetupError("Wait for this account's unsent changes to sync, then review the merge again.");
    }
  };

  const applyMerge = (ownerId: Id<"users">, planId: string, choices: MergeChoices) => {
    const isCurrent = setupGuard(ownerId);
    return withSetupLock(ownerId, async () => {
      requireCurrent(isCurrent);
      const plan = requirePlan(planId);
      if (plan.mode === "setup" && appStorage.getDeviceSyncSetup(ownerId) === "complete") {
        adoptCompletedSetup(ownerId);
        return;
      }
      if (plan.mode === "guest-merge") requireGuestMerge(ownerId);
      if (appStorage.getPendingOperationsForOwner(ownerId).length > 0) throw new SyncSetupError(UNSENT_MERGE_MESSAGE);
      const result = resolveMerge(plan.account, plan.device, choices);
      const device = guestMergeSnapshot(appStorage);
      if (JSON.stringify(device) !== plan.deviceFingerprint) {
        const remote = await fetchRemote(ownerId);
        requireCurrent(isCurrent);
        showMergeReview(ownerId, plan.mode, remote, guestMergeSnapshot(appStorage), PLAN_CHANGED_NOTICE);
        return;
      }
      const changes = setupChanges(result);
      const setupId = crypto.randomUUID();
      appStorage.saveMigrationRecovery(ownerId, setupId, appStorage.getGuestStorageSnapshot(), {
        activate: false,
        account: remoteValues(plan.remote),
      });
      const remote = await commitSetup({
        expectedOwnerId: ownerId,
        setupId,
        newAccount: false,
        expectedRevisions: plan.remote.records.map(({ recordId, revision }) => ({ recordId, revision })),
        changes,
      });
      requireCurrent(isCurrent);
      if (!remote.applied) {
        showMergeReview(ownerId, plan.mode, remote, guestMergeSnapshot(appStorage), PLAN_CHANGED_NOTICE);
        return;
      }
      const deviceChanged = JSON.stringify(guestMergeSnapshot(appStorage)) !== plan.deviceFingerprint;
      try {
        if (plan.mode === "guest-merge") {
          if (appStorage.activeOwnerId !== ownerId) return;
          // Edits made while the server was committing remain in the normal outbox.
          const pending = new Set(appStorage.getPendingOperations().map((operation) => operation.recordId));
          for (const record of remote.records) {
            if (!pending.has(record.recordId)) {
              appStorage.applyRemote(record.recordId, record.deleted ? null : record.value, record.revision, false);
            }
          }
          appStorage.resetPullCursor();
          appStorage.notifyLocalDataChanged();
        }
        if (deviceChanged) {
          showMergeReview(ownerId, plan.mode, remote, guestMergeSnapshot(appStorage),
            "The upload completed, but this device changed while it was being saved. Review the remaining device data before continuing.");
          return;
        }
        if (plan.mode === "setup") {
          installRemoteWorkspace(appStorage, ownerId, remote);
          finishSetup(ownerId, mergedNotice(result.changedKeys.length));
        } else {
          mergePlanRef.current = null;
          syncSetupRef.current = undefined;
          showSyncNotice("The merge is saved to your account. A recovery copy of both versions is kept on this device.");
          publishWorkspace(ownerId);
        }
      } catch (error) {
        recoverFromSetupError(ownerId, isCurrent, error);
      }
    });
  };

  const mergeGuestData = async (ownerId: Id<"users">) => {
    const isCurrent = setupGuard(ownerId);
    return withSetupLock(ownerId, async () => {
      requireCurrent(isCurrent);
      requireGuestMerge(ownerId);
      const remote = await fetchRemote(ownerId);
      requireCurrent(isCurrent);
      requireGuestMerge(ownerId);
      const device = guestMergeSnapshot(appStorage);
      if (Object.keys(device).length === 0) throw new SyncSetupError("This device has no guest data to merge.");
      showMergeReview(ownerId, "guest-merge", remote, device);
    });
  };

  const runAutomaticSetup = async (ownerId: Id<"users">) => {
    const isCurrent = setupGuard(ownerId);
    updateSyncSetup({ ownerId, mode: "setup", stage: "checking" });
    try {
      await withSetupLock(ownerId, async () => {
        if (!isCurrent()) return;
        const setup = appStorage.getDeviceSyncSetup(ownerId);
        if (setup === "complete") {
          adoptCompletedSetup(ownerId);
          return;
        }
        if (setup === "guest") {
          syncSetupRef.current = undefined;
          publish({ ...accountStateRef.current, deviceSyncSetup: "guest" });
          return;
        }
        const status = await withRequestTimeout(client.mutation(api.sync.setupStatus, { expectedOwnerId: ownerId }));
        if (!isCurrent()) return;
        const unsent = appStorage.getPendingOperationsForOwner(ownerId).length;
        if (unsent === 0 && status.newAccount) {
          const device = guestMergeSnapshot(appStorage);
          const changes = setupChanges(resolveMerge({}, device, {}));
          const setupId = crypto.randomUUID();
          appStorage.saveMigrationRecovery(ownerId, setupId, appStorage.getGuestStorageSnapshot(), { activate: false, account: {} });
          const remote = await commitSetup({
            expectedOwnerId: ownerId, setupId, newAccount: true, expectedRevisions: [], changes,
          });
          if (!isCurrent()) return;
          if (remote.applied) {
            if (JSON.stringify(guestMergeSnapshot(appStorage)) !== JSON.stringify(device)) {
              showMergeReview(ownerId, "setup", remote, guestMergeSnapshot(appStorage),
                "The first upload completed, but this device changed while it was being saved. Review the remaining device data before continuing.");
              return;
            }
            installRemoteWorkspace(appStorage, ownerId, remote);
            finishSetup(ownerId, "Sync is on. This device's practice data is saved to your new account. The original guest copy also stays on this device.");
            return;
          }
          if (hasGuestData()) {
            showChoice(ownerId, remote.records.some((record) => !record.deleted));
            return;
          }
        }
        if (unsent === 0 && !hasGuestData()) {
          const remote = await fetchRemote(ownerId);
          if (!isCurrent()) return;
          if (hasGuestData()) {
            showChoice(ownerId, remote.records.some((record) => !record.deleted));
            return;
          }
          installRemoteWorkspace(appStorage, ownerId, remote);
          finishSetup(ownerId, remote.records.some((record) => !record.deleted)
            ? "Sync is on. This device now shows your account's data."
            : "Sync is on. Practice data you save on this device is now saved to your account too.");
          return;
        }
        showChoice(ownerId, status.hasData);
      });
    } catch (error) {
      if (!isCurrent()) return;
      if (appStorage.activeOwnerId === ownerId) {
        pauseAfterPartialSetup(ownerId, PARTIAL_SETUP_MESSAGE);
        return;
      }
      updateSyncSetup({
        ownerId,
        mode: "setup",
        stage: "failed",
        error: setupErrorMessage(error, "Sync setup could not finish. Your original device data is still here. Reconnect and retry to check the account."),
      });
    }
  };

  /** Opens setup again after it was postponed, failed, or this device chose to keep its data separate. */
  const startSyncSetup = (ownerId: Id<"users">) => {
    setSetupPostponed(ownerId, false);
    const setup = appStorage.getDeviceSyncSetup(ownerId);
    if (setup === "complete") {
      adoptCompletedSetup(ownerId);
      return;
    }
    if (setup === null) {
      void runAutomaticSetup(ownerId);
      return;
    }
    const isCurrent = setupGuard(ownerId);
    updateSyncSetup({ ownerId, mode: "setup", stage: "checking" });
    const task = hasGuestData()
      ? withRequestTimeout(client.mutation(api.sync.setupStatus, { expectedOwnerId: ownerId })).then((status) => {
        if (isCurrent()) showChoice(ownerId, status.hasData);
      })
      : switchToAccountData(ownerId);
    void task.catch((error: unknown) => {
      if (!isCurrent()) return;
      if (appStorage.activeOwnerId === ownerId) {
        pauseAfterPartialSetup(ownerId, PARTIAL_SETUP_MESSAGE);
      } else {
        updateSyncSetup({
          ownerId,
          mode: "setup",
          stage: "failed",
          error: setupErrorMessage(error, "Could not set up sync. Nothing was changed on this device."),
        });
      }
    });
  };

  useEffect(() => {
    return () => {
      setupEpochRef.current += 1;
      verifiedIdentityRef.current = undefined;
      syncEngineRef.current?.stop();
    };
  }, []);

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
      resetSyncSetup();
      appStorage.suspendSync();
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
      appStorage.returnToGuestWorkspace();
      publish({
        ...accountStateRef.current,
        status: online ? "guest" : "unavailable",
        identity: undefined,
        workspaceSelected: false,
        deviceSyncSetup: "guest",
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
    if (isLoading || !isAuthenticated) resetSyncSetup();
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
            if (verifiedIdentityRef.current?.ownerId !== identity.ownerId ||
              (syncSetupRef.current && syncSetupRef.current.ownerId !== identity.ownerId)) {
              resetSyncSetup();
            }
            verifiedIdentityRef.current = identity;
            const deviceSetup = appStorage.getDeviceSyncSetup(identity.ownerId);
            let workspaceSelected = appStorage.activateVerifiedAccount(identity.ownerId);
            if (!workspaceSelected && deviceSetup === "complete") {
              appStorage.selectVerifiedAccountWorkspace(identity.ownerId, appStorage.getSyncPreference(identity.ownerId));
              workspaceSelected = true;
            }
            if (workspaceSelected && syncSetupRef.current?.mode === "setup") {
              syncSetupRef.current = undefined;
              mergePlanRef.current = null;
            }
            const syncEnabled = workspaceSelected && appStorage.isSyncEnabled;
            const needsAutomaticSetup = !workspaceSelected && deviceSetup === null && !syncSetupRef.current;
            const setupPostponed = needsAutomaticSetup && isSetupPostponed(identity.ownerId);
            if (setupPostponed) syncSetupRef.current = { ownerId: identity.ownerId, mode: "setup", stage: "postponed" };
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
                resetSyncSetup();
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
              deviceSyncSetup: appStorage.getDeviceSyncSetup(identity.ownerId),
              syncEnabled,
              syncStatus: syncEnabled
                ? syncEngineRef.current?.currentStatus ?? "syncing"
                : workspaceSelected ? "paused" : "local-only",
              pendingCount: workspaceSelected ? appStorage.getPendingOperations().length : 0,
              lastSyncedAt: workspaceSelected ? appStorage.getLastSyncedAt() : null,
              hasGuestData: hasGuestData(),
              startSyncSetup: () => startSyncSetup(identity.ownerId),
              keepDeviceDataSeparate: () => keepDeviceDataSeparate(identity.ownerId),
              mergeGuestData: () => mergeGuestData(identity.ownerId),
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
              pauseSync: () => {
                syncEngineRef.current?.pause();
                if (appStorage.activeOwnerId === identity.ownerId) appStorage.setSyncEnabled(false);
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
              switchToGuestWorkspace: () => {
                syncEngineRef.current?.stop();
                syncEngineRef.current = null;
                syncOwnerRef.current = null;
                appStorage.returnToGuestWorkspace();
                publish({
                  ...accountStateRef.current,
                  workspaceSelected: false,
                  deviceSyncSetup: "guest",
                  syncEnabled: false,
                  syncStatus: "local-only",
                  pendingCount: 0,
                  hasGuestData: hasGuestData(),
                });
              },
            });
            if (needsAutomaticSetup && !setupPostponed) void runAutomaticSetup(identity.ownerId);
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
