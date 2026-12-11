import React, {
  Component,
  Suspense,
  createContext,
  lazy,
  useContext,
  useEffect,
  useState,
} from "react";
import { X } from "lucide-react";
import { getAccountConfiguration } from "../lib/authConfig";
import type { DeviceSyncSetup } from "../lib/localFirstStorage";
import type { SyncStatus } from "../lib/syncEngine";
import type { MergeChoices, MergeConflict } from "../lib/syncMerge";

export type AccountStatus =
  "guest" | "initializing" | "authenticated" | "unavailable";
export interface SyncSetupView {
  ownerId: string;
  /** "setup": first sync on this device. "guest-merge": add guest data to an account already in use here. */
  mode: "setup" | "guest-merge";
  stage: "checking" | "choice" | "merge-review" | "postponed" | "failed";
  remoteHasData?: boolean;
  unsentAccountChanges?: number;
  planId?: string;
  conflicts?: MergeConflict[];
  /** Collections that change even if every conflict keeps the account version. */
  combinedCollections?: string[];
  planNotice?: string;
  error?: string;
  chooseAccountData?: () => Promise<void>;
  prepareMerge?: () => Promise<void>;
  applyMerge?: (choices: MergeChoices) => Promise<void>;
  backToChoice?: () => void;
  postpone?: () => void;
  close?: () => void;
}
export interface SyncNotice {
  id: string;
  message: string;
}
export interface SyncConflictSummary {
  id: string;
  recordId: string;
  revision: number;
  deleted: boolean;
  archivedAt: number;
  value: string | null;
  local: boolean;
}
export interface AccountState {
  status: AccountStatus;
  message?: string;
  identity?: { ownerId: string; email: string | null; name: string | null; hasPassword: boolean };
  signIn?: () => Promise<void>;
  passwordSignIn?: (
    flow: "signIn" | "signUp" | "reset" | "reset-verification" | "email-verification",
    email: string,
    password?: string,
    code?: string,
  ) => Promise<"complete" | "verification" | "error">;
  signOut?: () => Promise<void>;
  requestPasswordChange?: () => Promise<void>;
  changePassword?: (code: string, password: string) => Promise<void>;
  requestDeletionCode?: () => Promise<void>;
  deleteAccount?: (code: string) => Promise<void>;
  retry?: () => void;
  workspaceSelected?: boolean;
  syncEnabled?: boolean;
  syncStatus?: SyncStatus;
  syncError?: string;
  pendingCount?: number;
  lastSyncedAt?: number | null;
  /** This device's sync setup for the signed-in account: null means not set up yet. */
  deviceSyncSetup?: DeviceSyncSetup | null;
  syncSetup?: SyncSetupView;
  syncNotice?: SyncNotice;
  hasGuestData?: boolean;
  startSyncSetup?: () => void;
  keepDeviceDataSeparate?: () => void;
  mergeGuestData?: () => Promise<void>;
  pauseSync?: () => void;
  resumeSync?: () => Promise<void>;
  switchToGuestWorkspace?: () => void;
  loadConflicts?: () => Promise<SyncConflictSummary[]>;
  restoreConflict?: (conflict: SyncConflictSummary) => Promise<void>;
  hasMigrationRecovery?: boolean;
  downloadMigrationRecovery?: () => void;
}

const unavailable: AccountState = {
  status: "unavailable",
  message: "Accounts are unavailable. Your local workspace is still available.",
};
const AccountContext = createContext<AccountState>(unavailable);
export const useAccount = () => useContext(AccountContext);
const AccountRuntime = lazy(
  () => import("../components/account/AccountRuntime"),
);
const SyncSetupDialog = lazy(
  () => import("../components/account/SyncSetupDialog"),
);

class AccountErrorBoundary extends Component<
  {
    children: React.ReactNode;
    onFailure: (state: AccountState) => void;
  },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFailure(unavailable);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function OptionalAccounts({ children }: { children: React.ReactNode }) {
  const [configuration] = useState(() =>
    getAccountConfiguration(
      import.meta.env?.VITE_ACCOUNTS_ENABLED,
      import.meta.env?.VITE_CONVEX_URL,
    ),
  );
  const [account, setAccount] = useState<AccountState>(() =>
    "reason" in configuration
      ? { status: "unavailable", message: configuration.reason }
      : { status: "initializing" },
  );
  const [connectionVersion, setConnectionVersion] = useState(0);
  const [workspaceVersion, setWorkspaceVersion] = useState(0);
  const [storageError, setStorageError] = useState<string>();
  const [dismissedSyncError, setDismissedSyncError] = useState<string>();
  const [dismissedSyncNotice, setDismissedSyncNotice] = useState<string>();
  const retry = () => {
    setAccount({ status: "initializing" });
    setConnectionVersion((version) => version + 1);
  };

  useEffect(() => {
    if (!account.syncError) setDismissedSyncError(undefined);
  }, [account.syncError]);

  useEffect(() => {
    if (!configuration.enabled) return;
    const timer = window.setTimeout(
      () =>
        setAccount((current) =>
          current.status === "initializing"
            ? {
                ...current,
                status: "unavailable",
                message:
                  "Account verification is taking longer than expected. Local practice is still available.",
              }
            : current,
        ),
      12000,
    );
    return () => window.clearTimeout(timer);
  }, [configuration, connectionVersion]);

  useEffect(() => {
    const remountWorkspace = () => setWorkspaceVersion((version) => version + 1);
    window.addEventListener("mousi9ti:workspace-changed", remountWorkspace);
    window.addEventListener("mousi9ti:remote-data-changed", remountWorkspace);
    return () => {
      window.removeEventListener("mousi9ti:workspace-changed", remountWorkspace);
      window.removeEventListener("mousi9ti:remote-data-changed", remountWorkspace);
    };
  }, []);

  useEffect(() => {
    const handleStorageError = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message;
      if (message) setStorageError(message);
    };
    window.addEventListener("mousi9ti:storage-error", handleStorageError);
    return () => window.removeEventListener("mousi9ti:storage-error", handleStorageError);
  }, []);

  return (
    <AccountContext.Provider
      value={{ ...account, retry: configuration.enabled ? retry : undefined }}
    >
      <React.Fragment key={workspaceVersion}>{children}</React.Fragment>
      {storageError && (
        <div role="alert" className={`fixed inset-x-4 ${account.syncError && account.syncError !== dismissedSyncError ? "bottom-24" : "bottom-4"} z-100 mx-auto flex max-w-xl items-start justify-between gap-4 rounded border border-error/40 bg-surface-container-high p-4 text-sm text-on-surface shadow-xl`}>
          <span>{storageError}</span>
          <button type="button" className="shrink-0 underline" onClick={() => setStorageError(undefined)}>Dismiss</button>
        </div>
      )}
      {account.syncError && account.syncError !== dismissedSyncError && (
        <div role="alert" aria-live="assertive" className="fixed inset-x-4 bottom-4 z-100 mx-auto flex max-w-xl items-start justify-between gap-4 rounded border border-error/40 bg-surface-container-high p-4 text-sm text-on-surface shadow-xl">
          <span>Sync failed. Your data remains available locally; sync will retry automatically.</span>
          <button
            type="button"
            aria-label="Dismiss sync failure message"
            className="shrink-0 rounded p-1 text-on-surface-variant hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => setDismissedSyncError(account.syncError)}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      {account.syncNotice && account.syncNotice.id !== dismissedSyncNotice && (
        <div role="status" aria-live="polite" className="fixed inset-x-4 top-4 z-100 mx-auto flex max-w-xl items-start justify-between gap-4 rounded border border-primary/40 bg-surface-container-high p-4 text-sm text-on-surface shadow-xl">
          <span>{account.syncNotice.message}</span>
          <button
            type="button"
            aria-label="Dismiss sync message"
            className="shrink-0 rounded p-1 text-on-surface-variant hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => setDismissedSyncNotice(account.syncNotice?.id)}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      {account.syncSetup && (account.syncSetup.stage === "choice" || account.syncSetup.stage === "merge-review") && (
        <Suspense fallback={null}>
          <SyncSetupDialog setup={account.syncSetup} email={account.identity?.email ?? null} />
        </Suspense>
      )}
      {configuration.enabled && (
        <AccountErrorBoundary key={connectionVersion} onFailure={setAccount}>
          <Suspense fallback={null}>
            <AccountRuntime url={configuration.url} onChange={setAccount} />
          </Suspense>
        </AccountErrorBoundary>
      )}
    </AccountContext.Provider>
  );
}
