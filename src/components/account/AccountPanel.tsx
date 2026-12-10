import React, { useState } from "react";
import {
  Cloud,
  Download,
  LogIn,
  LogOut,
  LoaderCircle,
  Pause,
  Play,
  RotateCcw,
  UserRound,
} from "lucide-react";
import { useAccount } from "../../contexts/AccountContext";
import { downloadAppBackup } from "../../lib/appBackup";
import { getRateLimitMessage } from "../../lib/accountErrors";
import type { AccountFlow } from "../../lib/pageRoutes";
import { AccountSecurity } from "./AccountSecurity";

const collectionLabels: Record<string, string> = {
  Mousi9ti_settings_v1: "Settings",
  Mousi9ti_timer_preferences_v1: "Timer preferences",
  Mousi9ti_dashboard_layout_v1: "Legacy dashboard layout",
  Mousi9ti_dashboard_layout_v2: "Dashboard layout",
  Mousi9ti_sessions_v1: "Practice sessions",
  Mousi9ti_streak_v1: "Practice streak",
  Mousi9ti_task_activities_v1: "Task activity history",
  Mousi9ti_practice_activities_v1: "Practice activity history",
  Mousi9ti_task_time_attributions_v1: "Task time records",
  Mousi9ti_chord_selections_v1: "Chord selections",
  Mousi9ti_custom_chords_v1: "Custom chords",
  Mousi9ti_saved_progressions: "Saved progressions",
  mous9iti_tasks: "Practice tasks",
  mous9iti_weekly_schedule: "Weekly schedule",
  mous9iti_custom_tags: "Custom task tags",
};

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
  const [preview, setPreview] = useState<Awaited<ReturnType<NonNullable<typeof account.previewSync>>>>();
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string>();
  const [confirmMigration, setConfirmMigration] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [conflicts, setConflicts] = useState<Awaited<ReturnType<NonNullable<typeof account.loadConflicts>>>>();
  const [selectedConflict, setSelectedConflict] = useState<string>();

  const loadPreview = async () => {
    setPreviewLoading(true);
    setPreviewError(undefined);
    try {
      setPreview(await account.previewSync?.());
    } catch (error) {
      setPreviewError(getRateLimitMessage(error) ?? "Could not check the account right now. Your device data is unchanged.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const beginSync = async (migrate: boolean) => {
    setSyncBusy(true);
    setPreviewError(undefined);
    try {
      await account.startSync?.(migrate);
      setConfirmMigration(false);
      setPreview(undefined);
    } catch (error) {
      setPreviewError(getRateLimitMessage(error) ?? (error instanceof Error ? error.message : "Could not enable sync. Your local data is unchanged."));
    } finally {
      setSyncBusy(false);
    }
  };

  const migrationCacheCollisions = preview
    ? preview.localCollections.filter((item) =>
        preview.accountWorkspaceCollections.some((cached) => cached.key === item.key),
      )
    : [];
  const accountHasPendingChanges = (preview?.accountWorkspacePending ?? 0) > 0;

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
            Your practice stays on this device. Sign in or create an account when you are ready to set up cross-device sync.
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
          {!account.workspaceSelected ? (
            <div className="space-y-3">
              {account.requiresWorkspaceSwitchConfirmation && (
                <div role="alert" className="space-y-2 rounded border border-primary/40 bg-primary/5 p-3">
                  <p className="text-xs leading-relaxed text-on-surface">
                    This browser has data from a previously selected local workspace. It is hidden while this account is active and has not been uploaded to this account. Choosing this account switches the visible local workspace to this account's data; signing out restores the previous local workspace.
                  </p>
                  <p className="text-xs text-on-surface-variant">Choose Sign out above to keep using the previous local data, or continue to review this account's remote data.</p>
                </div>
              )}
              <p className="text-xs leading-relaxed text-on-surface-variant">
                Sync is off. Signing in has not linked the data already on this device. Review both choices before using an account workspace.
              </p>
              {!preview && (
                <button type="button" onClick={() => void loadPreview()} disabled={previewLoading}
                  className="flex min-h-10 items-center gap-2 rounded border border-outline-variant/50 px-4 py-2 text-sm text-on-surface hover:bg-surface-container disabled:opacity-50">
                  {previewLoading ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Cloud size={16} aria-hidden="true" />}
                  Review sync setup
                </button>
              )}
              {preview && (
                <div className="space-y-3 rounded border border-outline-variant/30 bg-surface-container-low p-3">
                  <p className="text-xs text-on-surface">
                    This device has {preview.localCollections.length} saved collections ({preview.localBytes.toLocaleString()} bytes). The account has {preview.remoteCollections.length}{preview.remoteHasMore ? "+" : ""} remote collections. This browser also has {preview.accountWorkspaceCollections.length} cached account collections.
                  </p>
                  {preview.localCollections.length > 0 && (
                    <ul className="max-h-36 space-y-1 overflow-y-auto text-xs text-on-surface-variant">
                      {preview.localCollections.map((item) => (
                        <li key={item.key} className="flex justify-between gap-3">
                          <span>{collectionLabels[item.key] ?? item.key}</span>
                          <span>{item.entries} entries</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {preview.remoteCollections.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-mono text-[11px] font-semibold uppercase text-on-surface-variant">Existing account collections</p>
                      <ul className="max-h-36 space-y-1 overflow-y-auto text-xs text-on-surface-variant">
                        {preview.remoteCollections.map((item) => {
                          const local = preview.localCollections.find((entry) => entry.key === item.key);
                          return (
                            <li key={item.key} className="flex justify-between gap-3">
                              <span>{collectionLabels[item.key] ?? item.key}{item.deleted ? " · deleted" : ""}</span>
                              <span>{local ? "Key collision · archived on replace" : `${item.bytes.toLocaleString()} bytes`}</span>
                            </li>
                          );
                        })}
                      </ul>
                      {preview.remoteHasMore && <p className="text-[11px]">Additional remote collections are present beyond this preview.</p>}
                    </div>
                  )}
                  {preview.accountWorkspaceCollections.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-mono text-[11px] font-semibold uppercase text-on-surface-variant">Existing account cache on this device</p>
                      <ul className="max-h-28 space-y-1 overflow-y-auto text-xs text-on-surface-variant">
                        {preview.accountWorkspaceCollections.map((item) => (
                          <li key={item.key}>{collectionLabels[item.key] ?? item.key} · {item.entries} entries</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {accountHasPendingChanges && (
                    <p role="alert" className="text-xs text-error">
                      This account has {preview.accountWorkspacePending} saved pending changes. Resume its saved workspace to reconcile them; remote data will not replace this cache automatically.
                    </p>
                  )}
                  <p className="text-xs leading-relaxed text-on-surface-variant">
                    Account data is stored separately from this device's guest data. Starting the account workspace may download existing account data into its own local cache; it will not overwrite the guest workspace.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {accountHasPendingChanges ? (
                      <button type="button" onClick={() => void account.resumeSavedWorkspace?.().catch((error: unknown) => setPreviewError(getRateLimitMessage(error) ?? "Could not resume this account's saved changes."))} disabled={syncBusy}
                        className="min-h-10 rounded border border-primary/50 px-3 py-2 text-xs text-primary hover:bg-primary/10 disabled:opacity-50">
                        Resume this account's saved data
                      </button>
                    ) : (
                      <>
                        <button type="button" onClick={() => void beginSync(false)} disabled={syncBusy}
                          className="min-h-10 rounded border border-outline-variant/50 px-3 py-2 text-xs text-on-surface hover:bg-surface-container disabled:opacity-50">
                          {syncBusy ? "Starting..." : account.requiresWorkspaceSwitchConfirmation ? "Use this account's data" : "Keep device data separate"}
                        </button>
                        {preview.localCollections.length > 0 && (
                          <button type="button" onClick={() => setConfirmMigration(true)} disabled={syncBusy || migrationCacheCollisions.length > 0}
                            className="min-h-10 rounded border border-primary/50 px-3 py-2 text-xs text-primary hover:bg-primary/10 disabled:opacity-50">
                            Preview device-data upload
                          </button>
                        )}
                      </>
                    )}
                    <button type="button" onClick={() => setPreview(undefined)} className="min-h-10 rounded px-3 py-2 text-xs text-on-surface-variant underline">Cancel</button>
                  </div>
                  {migrationCacheCollisions.length > 0 && (
                    <p role="alert" className="text-xs text-error">
                      Upload is paused because this browser already has account-local data in {migrationCacheCollisions.map((item) => collectionLabels[item.key] ?? item.key).join(", ")}. No data will be overwritten; choose an approved reconciliation policy first.
                    </p>
                  )}
                </div>
              )}
              {confirmMigration && preview && (
                <div role="alertdialog" aria-labelledby="migration-confirm-title" className="space-y-3 rounded border border-error/40 bg-surface-container-high p-4">
                  <h5 id="migration-confirm-title" className="font-mono text-xs font-semibold text-on-surface">Confirm separate device-data upload</h5>
                  <p className="text-xs leading-relaxed text-on-surface-variant">
                    A recoverable local snapshot will be written first. This uploads whole saved collections, not a record-by-record merge. If the account already has a collection with the same key, the latest accepted snapshot becomes active; the replaced remote version is retained in the conflict archive. Your original guest data remains on this device.
                  </p>
                  <button type="button" onClick={downloadAppBackup} className="flex min-h-9 items-center gap-2 text-xs text-on-surface underline">
                    <Download size={14} aria-hidden="true" /> Download an extra local backup
                  </button>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => void beginSync(true)} disabled={syncBusy}
                      className="min-h-10 rounded border border-error/50 px-3 py-2 text-xs text-error hover:bg-error/10 disabled:opacity-50">
                      {syncBusy ? "Preparing recovery copy..." : "Confirm upload of listed collections"}
                    </button>
                    <button type="button" onClick={() => setConfirmMigration(false)} disabled={syncBusy} className="min-h-10 px-3 py-2 text-xs text-on-surface-variant underline">Cancel</button>
                  </div>
                </div>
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
              {!preview && (
                <button type="button" onClick={() => void loadPreview()} disabled={previewLoading}
                  className="min-h-9 rounded border border-outline-variant/50 px-3 py-2 text-xs text-on-surface hover:bg-surface-container disabled:opacity-50">
                  Review guest-data migration
                </button>
              )}
              {preview && (
                <div className="space-y-2 rounded border border-outline-variant/30 p-3">
                  <p className="text-xs text-on-surface">Guest data: {preview.localCollections.length} collections, {preview.localBytes.toLocaleString()} bytes. Account data: {preview.remoteCollections.length}{preview.remoteHasMore ? "+" : ""} remote collections.</p>
                  <ul className="max-h-28 space-y-1 overflow-y-auto text-xs text-on-surface-variant">
                    {preview.localCollections.map((item) => <li key={item.key}>{collectionLabels[item.key] ?? item.key} · {item.entries} entries</li>)}
                  </ul>
                  {migrationCacheCollisions.length > 0 && (
                    <p role="alert" className="text-xs text-error">Migration is paused to protect existing account-local collections: {migrationCacheCollisions.map((item) => collectionLabels[item.key] ?? item.key).join(", ")}. No data was changed.</p>
                  )}
                  {preview.localCollections.length > 0 && migrationCacheCollisions.length === 0 && !confirmMigration && (
                    <button type="button" onClick={() => setConfirmMigration(true)} className="min-h-9 rounded border border-primary/50 px-3 py-2 text-xs text-primary">Review upload confirmation</button>
                  )}
                  {confirmMigration && migrationCacheCollisions.length === 0 && (
                    <div className="space-y-2 border-t border-outline-variant/20 pt-2">
                      <p className="text-xs text-on-surface-variant">A recovery snapshot will be saved first. This uploads whole collections; remote versions with matching keys become archived before replacement. The guest copy stays unchanged.</p>
                      <button type="button" onClick={() => void beginSync(true)} disabled={syncBusy} className="min-h-9 rounded border border-error/50 px-3 py-2 text-xs text-error disabled:opacity-50">{syncBusy ? "Preparing recovery copy..." : "Confirm device-data upload"}</button>
                      <button type="button" onClick={() => setConfirmMigration(false)} disabled={syncBusy} className="ml-2 min-h-9 px-3 py-2 text-xs text-on-surface-variant underline">Cancel</button>
                    </div>
                  )}
                </div>
              )}
              {account.syncStatus === "conflict" && <p className="text-xs text-on-surface-variant">The most recently accepted snapshot is active. Previous versions are retained for recovery.</p>}
              {account.loadConflicts && (
                <div className="space-y-2">
                  {!conflicts && (
                    <button type="button" onClick={() => void account.loadConflicts?.().then(setConflicts).catch((error: unknown) => setPreviewError(getRateLimitMessage(error) ?? "Could not load archived versions."))}
                      className="min-h-9 rounded border border-outline-variant/50 px-3 py-2 text-xs text-on-surface hover:bg-surface-container">
                      Review archived versions
                    </button>
                  )}
                  {conflicts?.length === 0 && <p className="text-xs text-on-surface-variant">No archived versions are available.</p>}
                  {conflicts?.map((conflict) => (
                    <div key={conflict.id} className="space-y-2 rounded border border-outline-variant/30 p-3">
                      <p className="text-xs text-on-surface">{collectionLabels[conflict.recordId] ?? conflict.recordId} · revision {conflict.revision}{conflict.deleted ? " · deleted version" : ""}</p>
                      {selectedConflict === conflict.id ? (
                        <div className="space-y-2">
                          <p className="text-xs text-on-surface-variant">This makes the archived version active on every synced device. The currently active version is archived first.</p>
                          <div className="flex gap-2">
                            <button type="button" onClick={() => void account.restoreConflict?.(conflict).then(async () => { setSelectedConflict(undefined); setConflicts(await account.loadConflicts?.() ?? []); }).catch((error: unknown) => setPreviewError(getRateLimitMessage(error) ?? "Could not restore this version."))} className="min-h-9 rounded border border-primary/50 px-3 py-2 text-xs text-primary hover:bg-primary/10">Restore version</button>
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
              <button type="button" onClick={() => account.switchToGuestWorkspace?.()} className="min-h-9 px-3 py-2 text-xs text-on-surface-variant underline">Return to this device's guest data</button>
              {account.hasMigrationRecovery && (
                <button type="button" onClick={() => account.downloadMigrationRecovery?.()} className="flex min-h-9 items-center gap-2 px-3 py-2 text-xs text-on-surface-variant underline">
                  <Download size={14} aria-hidden="true" /> Download migration recovery copy
                </button>
              )}
              <p className="text-xs leading-relaxed text-on-surface-variant">Pausing and signing out retain this account's cache and pending operations. Returning to guest hides this account's local cache without deleting it.</p>
            </div>
          )}
          {previewError && <p role="alert" className="text-xs text-error">{previewError}</p>}
        </section>
      )}
      <div className="space-y-2 border-t border-outline-variant/20 pt-4 text-xs leading-relaxed text-on-surface-variant">
        <p>
          Cloud synchronization is not enabled. Signing in does not upload,
          download, or assign your practice data to an account.
        </p>
        <p>
          Your data stays in this browser and is shared by anyone using this
          browser profile, regardless of which account is signed in. Signing out
          does not remove it from this device.
        </p>
        <p>
          Google handles account creation and returning sign-ins. Account
          sessions are limited to this browser tab.
        </p>
      </div>
    </section>
  );
}
