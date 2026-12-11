import React, { useState } from "react";
import {
  Cloud,
  Download,
  GitMerge,
  LogIn,
  LogOut,
  LoaderCircle,
  Pause,
  Play,
  RotateCcw,
  UserRound,
} from "lucide-react";
import { useAccount } from "../../contexts/AccountContext";
import { getRateLimitMessage } from "../../lib/accountErrors";
import { collectionLabel } from "../../lib/syncCollections";
import { SyncSetupError } from "../../lib/syncSetup";
import type { AccountFlow } from "../../lib/pageRoutes";
import { AccountSecurity } from "./AccountSecurity";

const syncLabels = {
  "local-only": "Local only",
  "setup-required": "Setup required",
  paused: "Sync paused",
  "offline-pending": "Offline, changes pending",
  syncing: "Syncing",
  synced: "Synced",
  conflict: "Synced with recoverable conflicts",
  error: "Sync error",
  unsupported: "Sync unavailable in this browser",
};

export function AccountPanel({
  onOpenAuthPage = () => {},
}: {
  onOpenAuthPage?: (flow: AccountFlow) => void;
}) {
  const account = useAccount();
  const [actionError, setActionError] = useState<string>();
  const [mergeBusy, setMergeBusy] = useState(false);
  const [conflicts, setConflicts] = useState<Awaited<ReturnType<NonNullable<typeof account.loadConflicts>>>>();
  const [selectedConflict, setSelectedConflict] = useState<string>();
  const setup = account.syncSetup;

  const openGuestMerge = async () => {
    setMergeBusy(true);
    setActionError(undefined);
    try {
      await account.mergeGuestData?.();
    } catch (error) {
      setActionError(getRateLimitMessage(error) ??
        (error instanceof SyncSetupError ? error.message : "Could not prepare the merge. Nothing was changed."));
    } finally {
      setMergeBusy(false);
    }
  };

  return (
    <section aria-label="Account settings" className="space-y-4">
      <h3 className="flex items-center gap-2 font-mono text-sm font-semibold text-on-surface">
        <UserRound size={16} aria-hidden="true" /> Account
      </h3>
      <div role="status" aria-live="polite" className="space-y-2 text-sm text-on-surface">
        {account.status === "guest" && <p>{account.workspaceSelected ? "Signed out · local data retained on this device" : "Guest / signed out"}</p>}
        {account.status === "initializing" && (
          <p className="flex items-center gap-2">
            <LoaderCircle
              size={16}
              className="animate-spin"
              aria-hidden="true"
            />{" "}
            Checking account...
          </p>
        )}
        {account.status === "authenticated" && (
          <p className="wrap-break-word">
            Signed in as{" "}
            {account.identity?.email ||
              account.identity?.name ||
              "Google account"}
          </p>
        )}
        {account.status === "unavailable" && <p>Authentication unavailable</p>}
        {account.message && (
          <p className="text-on-surface-variant">{account.message}</p>
        )}
      </div>
      {account.status === "guest" && (
        <section aria-labelledby="account-access-heading" className="space-y-3 border-t border-outline-variant/20 pt-4">
          <h4 id="account-access-heading" className="font-mono text-xs font-semibold text-on-surface">
            Account access
          </h4>
          <p className="max-w-xl text-sm leading-relaxed text-on-surface-variant">
            Your practice is saved on this device. Sign in or create an account to sync it across your devices; sync turns on automatically after you sign in.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onOpenAuthPage("signIn")}
              className="flex min-h-10 items-center gap-2 rounded bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:opacity-90 focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              <LogIn size={16} aria-hidden="true" /> Sign in
            </button>
            <button
              type="button"
              onClick={() => onOpenAuthPage("signUp")}
              className="flex min-h-10 items-center gap-2 rounded border border-outline-variant/50 px-4 py-2 text-sm text-on-surface hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              <UserRound size={16} aria-hidden="true" /> Create account
            </button>
          </div>
        </section>
      )}
      <div className="flex flex-wrap gap-3">
        {account.status === "unavailable" && account.retry && (
          <button
            type="button"
            onClick={account.retry}
            className="flex min-h-10 items-center gap-2 rounded border border-outline-variant/50 px-4 py-2 text-sm text-on-surface hover:bg-surface-container"
          >
            <RotateCcw size={16} aria-hidden="true" /> Retry account connection
          </button>
        )}
        {account.signOut && (
          <button
            type="button"
            onClick={() => void account.signOut?.()}
            className="flex min-h-10 items-center gap-2 rounded border border-outline-variant/50 px-4 py-2 text-sm text-on-surface hover:bg-surface-container"
          >
            <LogOut size={16} aria-hidden="true" /> Sign out
          </button>
        )}
      </div>
      {account.status === "authenticated" && account.identity &&
        (account.requestPasswordChange || account.requestDeletionCode) && <AccountSecurity account={account} />}
      {((account.status === "authenticated" && account.identity) ||
        (account.status === "unavailable" && account.workspaceSelected)) && (
        <section aria-labelledby="sync-heading" className="space-y-3 border-t border-outline-variant/20 pt-4">
          <h4 id="sync-heading" className="flex items-center gap-2 font-mono text-xs font-semibold uppercase text-on-surface">
            <Cloud size={15} aria-hidden="true" /> Cross-device sync
          </h4>
          <details className="rounded border border-outline-variant/30 bg-surface-container-low p-3 text-xs leading-relaxed text-on-surface-variant">
            <summary className="cursor-pointer font-semibold text-on-surface">How sync works</summary>
            <ul className="mt-2 list-disc space-y-1.5 pl-4">
              <li>Sync is on by default after sign-in and first-time setup. Your settings, practice sessions, tasks, schedule, chords, progressions, streaks, and history are saved to your account. Other synced devices download account updates when they connect.</li>
              <li>The first time you sign in on a device: a new account receives this device's data automatically, and a device with no data downloads your account's data. For an existing account, any saved device data (including generated defaults) triggers a choice: use your account's data or merge the two.</li>
              <li>Merging keeps items that exist on only one side. When the same item differs, you choose which version to keep, one conflict at a time. A recovery copy of both versions is saved on this device first. If account data changes during review, nothing is merged and you review the updated versions.</li>
              <li>The data this device had before you signed in stays on this device. It is uploaded automatically only to a brand-new account; adding it to an existing account requires your merge choice.</li>
              <li>Changes made offline wait on this device and are sent when you reconnect.</li>
              <li>After setup, ordinary edits sync as whole collections. If two devices edit the same collection, the last write accepted by the server wins (not necessarily the edit made last), and the replaced version is archived. Review or restore it from “Review archived versions”.</li>
              <li>Pausing sync is remembered for this account on this device. Signing out stops syncing but keeps this account's data here. Sync starts again on sign-in unless you paused it.</li>
            </ul>
          </details>
          {!account.workspaceSelected ? (
            <div className="space-y-3">
              {setup?.stage === "checking" ? (
                <p role="status" className="flex items-center gap-2 text-xs text-on-surface">
                  <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> Setting up sync on this device...
                </p>
              ) : setup?.stage === "choice" || setup?.stage === "merge-review" ? (
                <p className="text-xs text-on-surface">Choose how to set up sync in the open dialog.</p>
              ) : setup?.stage === "failed" ? (
                <div className="space-y-2">
                  <p role="alert" className="text-xs text-error">{setup.error}</p>
                  {account.startSyncSetup && (
                    <button type="button" onClick={() => account.startSyncSetup?.()}
                      className="flex min-h-9 items-center gap-2 rounded border border-outline-variant/50 px-3 py-2 text-xs text-on-surface hover:bg-surface-container">
                      <RotateCcw size={14} aria-hidden="true" /> Try again
                    </button>
                  )}
                </div>
              ) : setup?.stage === "postponed" ? (
                <div className="space-y-2">
                  <p className="text-xs leading-relaxed text-on-surface">
                    Sync is not set up on this device yet. Until you finish, this device shows its own data and nothing is synced.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => account.startSyncSetup?.()} disabled={!account.startSyncSetup}
                      className="flex min-h-9 items-center gap-2 rounded bg-primary px-3 py-2 text-xs font-semibold text-on-primary hover:opacity-90 disabled:opacity-50">
                      <Cloud size={14} aria-hidden="true" /> Finish sync setup
                    </button>
                    <button type="button" onClick={() => account.keepDeviceDataSeparate?.()} disabled={!account.keepDeviceDataSeparate}
                      className="min-h-9 rounded border border-outline-variant/50 px-3 py-2 text-xs text-on-surface hover:bg-surface-container disabled:opacity-50">
                      Keep this device's data separate
                    </button>
                  </div>
                </div>
              ) : account.deviceSyncSetup === "guest" ? (
                <div className="space-y-2">
                  <p className="text-xs leading-relaxed text-on-surface">
                    This device shows its own data, kept separate from your account. Nothing is synced on this device.
                  </p>
                  {account.startSyncSetup && (
                    <button type="button" onClick={() => account.startSyncSetup?.()}
                      className="flex min-h-9 items-center gap-2 rounded bg-primary px-3 py-2 text-xs font-semibold text-on-primary hover:opacity-90">
                      <Cloud size={14} aria-hidden="true" /> Set up sync on this device
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-xs text-on-surface-variant">Sync starts once your account is verified.</p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {!account.syncEnabled && account.lastSyncedAt && (
                <p className="text-xs leading-relaxed text-on-surface-variant">
                  You last synced this account on {new Date(account.lastSyncedAt).toLocaleString()}. Resume sync to check the online version and send any changes made locally since then. Conflicts are retained for review.
                </p>
              )}
              <p role="status" aria-live="polite" className="text-xs text-on-surface">
                {account.syncStatus ? syncLabels[account.syncStatus] : "Sync paused"}
                {account.pendingCount ? ` · ${account.pendingCount} pending changes` : ""}
              </p>
              {account.hasGuestData && account.mergeGuestData && (
                <div className="space-y-2 rounded border border-outline-variant/30 p-3">
                  <p className="text-xs leading-relaxed text-on-surface-variant">
                    This device also keeps its original data separately. Merge to add anything missing to your account; you choose the version for every conflict. Merging needs a connection, sync resumed, and no unsent account changes.
                  </p>
                  <button type="button" onClick={() => void openGuestMerge()} disabled={mergeBusy}
                    className="flex min-h-9 items-center gap-2 rounded border border-primary/50 px-3 py-2 text-xs text-primary hover:bg-primary/10 disabled:opacity-50">
                    {mergeBusy ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <GitMerge size={14} aria-hidden="true" />}
                    Merge this device's data
                  </button>
                </div>
              )}
              {account.syncStatus === "conflict" && <p className="text-xs text-on-surface-variant">The most recently accepted snapshot is active. Previous versions are retained for recovery.</p>}
              {account.loadConflicts && (
                <div className="space-y-2">
                  {!conflicts && (
                    <button type="button" onClick={() => void account.loadConflicts?.().then(setConflicts).catch((error: unknown) => setActionError(getRateLimitMessage(error) ?? "Could not load archived versions."))}
                      className="min-h-9 rounded border border-outline-variant/50 px-3 py-2 text-xs text-on-surface hover:bg-surface-container">
                      Review archived versions
                    </button>
                  )}
                  {conflicts?.length === 0 && <p className="text-xs text-on-surface-variant">No archived versions are available.</p>}
                  {conflicts?.map((conflict) => (
                    <div key={conflict.id} className="space-y-2 rounded border border-outline-variant/30 p-3">
                      <p className="text-xs text-on-surface">{collectionLabel(conflict.recordId)} · revision {conflict.revision}{conflict.deleted ? " · deleted version" : ""}</p>
                      {selectedConflict === conflict.id ? (
                        <div className="space-y-2">
                          <p className="text-xs text-on-surface-variant">This makes the archived version active on every synced device. The currently active version is archived first.</p>
                          <div className="flex gap-2">
                            <button type="button" onClick={() => void account.restoreConflict?.(conflict).then(async () => { setSelectedConflict(undefined); setConflicts(await account.loadConflicts?.() ?? []); }).catch((error: unknown) => setActionError(getRateLimitMessage(error) ?? "Could not restore this version."))} className="min-h-9 rounded border border-primary/50 px-3 py-2 text-xs text-primary hover:bg-primary/10">Restore version</button>
                            <button type="button" onClick={() => setSelectedConflict(undefined)} className="min-h-9 px-3 py-2 text-xs text-on-surface-variant underline">Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <button type="button" onClick={() => setSelectedConflict(conflict.id)} className="text-xs text-on-surface underline">Choose this version</button>
                      )}
                    </div>
                  ))}
                  {conflicts && <p className="text-[11px] text-on-surface-variant">Showing the latest 100 archived versions. Older versions are retained on the server.</p>}
                </div>
              )}
              {account.syncEnabled && account.pauseSync ? (
                <button type="button" onClick={() => account.pauseSync?.()} className="flex min-h-9 items-center gap-2 rounded border border-outline-variant/50 px-3 py-2 text-xs text-on-surface hover:bg-surface-container"><Pause size={14} aria-hidden="true" /> Pause sync</button>
              ) : account.resumeSync ? (
                <button type="button" onClick={() => void account.resumeSync?.()} className="flex min-h-9 items-center gap-2 rounded border border-outline-variant/50 px-3 py-2 text-xs text-on-surface hover:bg-surface-container"><Play size={14} aria-hidden="true" /> Resume sync</button>
              ) : null}
              {account.switchToGuestWorkspace && (
                <div className="space-y-1">
                  <button type="button" onClick={() => account.switchToGuestWorkspace?.()} className="min-h-9 px-3 py-2 text-xs text-on-surface-variant underline">Stop syncing and show this device's own data</button>
                  <p className="px-3 text-[11px] leading-relaxed text-on-surface-variant">Your account's data stays in your account and in a hidden copy on this device. You can set up sync again from here.</p>
                </div>
              )}
              {account.hasMigrationRecovery && (
                <button type="button" onClick={() => account.downloadMigrationRecovery?.()} className="flex min-h-9 items-center gap-2 px-3 py-2 text-xs text-on-surface-variant underline">
                  <Download size={14} aria-hidden="true" /> Download migration recovery copy
                </button>
              )}
              <p className="text-xs leading-relaxed text-on-surface-variant">Pausing keeps this account's data and unsent changes on this device; they are sent when you resume. Signing out keeps them too, without pausing sync.</p>
            </div>
          )}
          {actionError && <p role="alert" className="text-xs text-error">{actionError}</p>}
        </section>
      )}
      <div className="space-y-2 border-t border-outline-variant/20 pt-4 text-xs leading-relaxed text-on-surface-variant">
        <p>
          Your data stays in this browser and is shared by anyone using this
          browser profile, regardless of which account is signed in. Signing out
          does not remove it from this device.
        </p>
        <p>
          You can sign in with Google or with an email and password. Each
          sign-in is limited to the browser tab where you signed in.
        </p>
      </div>
    </section>
  );
}
