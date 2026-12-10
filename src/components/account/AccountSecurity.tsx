import { useState } from "react";
import { AlertTriangle, Download, KeyRound, Trash2 } from "lucide-react";
import type { AccountState } from "../../contexts/AccountContext";
import { downloadAppBackup } from "../../lib/appBackup";

export function AccountSecurity({ account }: { account: AccountState }) {
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordCodeSent, setPasswordCodeSent] = useState(false);
  const [passwordCode, setPasswordCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletionCodeSent, setDeletionCodeSent] = useState(false);
  const [deletionCode, setDeletionCode] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const inputClass = "min-h-10 w-full rounded border border-outline-variant/50 bg-surface-container-low px-3 text-sm text-on-surface";

  const run = async (operation: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await operation();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="security-heading" className="space-y-4 border-t border-outline-variant/20 pt-4">
      <h4 id="security-heading" className="font-mono text-xs font-semibold uppercase text-on-surface">Account security</h4>
      {account.requestPasswordChange && account.changePassword && (
        <div className="space-y-3">
          <button type="button" onClick={() => setPasswordOpen((open) => !open)} disabled={busy}
            className="flex min-h-10 items-center gap-2 rounded border border-outline-variant/50 px-3 text-sm text-on-surface">
            <KeyRound size={16} aria-hidden="true" /> Change password
          </button>
          {passwordOpen && (
            <div className="space-y-3 rounded border border-outline-variant/30 p-3">
              <p className="text-xs text-on-surface-variant">We will send a verification code to {account.identity?.email}.</p>
              <button type="button" disabled={busy}
                onClick={() => void run(async () => {
                  await account.requestPasswordChange!();
                  setPasswordCodeSent(true);
                  setMessage("A password change code was sent.");
                }, "Could not send the password change code.")}
                className="min-h-10 rounded border border-primary/50 px-3 text-xs text-primary disabled:opacity-50">
                {passwordCodeSent ? "Resend password code" : "Send password code"}
              </button>
              {passwordCodeSent && (
                <form className="space-y-3" onSubmit={(event) => {
                  event.preventDefault();
                  if (password !== confirmPassword) {
                    setError("Passwords do not match.");
                    return;
                  }
                  void run(async () => {
                    await account.changePassword!(passwordCode.trim(), password);
                    setPassword("");
                    setConfirmPassword("");
                    setPasswordCode("");
                    setPasswordCodeSent(false);
                    setPasswordOpen(false);
                    setMessage("Password changed. Other sessions were signed out.");
                  }, "Could not change the password. Check the code and try again.");
                }}>
                  <label className="block space-y-1 text-xs text-on-surface">Email code
                    <input className={inputClass} name="passwordChangeCode" value={passwordCode} onChange={(event) => setPasswordCode(event.target.value)} required autoComplete="one-time-code" />
                  </label>
                  <label className="block space-y-1 text-xs text-on-surface">New password (12–128 characters)
                    <input className={inputClass} name="newAccountPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} />
                  </label>
                  <label className="block space-y-1 text-xs text-on-surface">Confirm new password
                    <input className={inputClass} name="confirmAccountPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
                  </label>
                  <button type="submit" disabled={busy} className="min-h-10 rounded bg-primary px-4 text-xs font-semibold text-on-primary disabled:opacity-50">Save new password</button>
                </form>
              )}
            </div>
          )}
        </div>
      )}
      {account.requestDeletionCode && account.deleteAccount && (
        <div className="space-y-3 rounded-lg border-2 border-error bg-error/10 p-4">
          <h5 className="flex items-center gap-2 text-sm font-bold uppercase text-error">
            <AlertTriangle size={18} aria-hidden="true" /> Danger zone: permanently delete account
          </h5>
          <p className="text-sm font-semibold text-on-surface">
            This permanently deletes your account, all linked Google and email/password sign-ins, and all synced data. This cannot be undone.
          </p>
          <p className="text-xs text-on-surface-variant">
            Your Google account itself is not deleted. Copies and pending changes on this and other devices remain on those devices but can no longer sync to this account. Download a backup first if needed.
          </p>
          <button type="button" onClick={downloadAppBackup} className="flex min-h-9 items-center gap-2 text-xs text-on-surface underline">
            <Download size={14} aria-hidden="true" /> Download local backup
          </button>
          {!deleteOpen ? (
            <button type="button" onClick={() => setDeleteOpen(true)} disabled={busy}
              className="flex min-h-11 items-center gap-2 rounded border-2 border-error px-4 text-sm font-bold text-error hover:bg-error/10">
              <Trash2 size={16} aria-hidden="true" /> Delete my account
            </button>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-on-surface">A confirmation code will be sent to {account.identity?.email}.</p>
              <button type="button" disabled={busy}
                onClick={() => void run(async () => {
                  await account.requestDeletionCode!();
                  setDeletionCodeSent(true);
                  setMessage("A deletion confirmation code was sent.");
                }, "Could not send the deletion confirmation code.")}
                className="min-h-10 rounded border border-error px-3 text-xs font-bold text-error disabled:opacity-50">
                {deletionCodeSent ? "Resend deletion code" : "Send deletion code"}
              </button>
              {deletionCodeSent && (
                <form className="space-y-3" onSubmit={(event) => {
                  event.preventDefault();
                  if (confirmation !== "DELETE") return;
                  void run(async () => {
                    await account.deleteAccount!(deletionCode.trim());
                    setMessage("Account deletion has started. Local data remains on this device.");
                  }, "Could not confirm whether deletion started. Check account access before retrying.");
                }}>
                  <label className="block space-y-1 text-xs font-semibold text-on-surface">Email confirmation code
                    <input className={inputClass} name="deletionCode" value={deletionCode} onChange={(event) => setDeletionCode(event.target.value)} required autoComplete="one-time-code" pattern="[0-9a-fA-F]{32}" maxLength={32} title="Enter the 32-character code from your email." />
                  </label>
                  <label className="block space-y-1 text-xs font-semibold text-on-surface">Type DELETE to confirm
                    <input className={inputClass} name="deleteConfirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required autoComplete="off" />
                  </label>
                  <button type="submit" disabled={busy || confirmation !== "DELETE"} className="min-h-11 rounded bg-error px-4 text-sm font-bold text-on-error disabled:opacity-50">Permanently delete account</button>
                </form>
              )}
              <button type="button" onClick={() => { setDeleteOpen(false); setDeletionCodeSent(false); setDeletionCode(""); setConfirmation(""); }} disabled={busy}
                className="min-h-10 px-2 text-xs text-on-surface underline">Cancel</button>
            </div>
          )}
        </div>
      )}
      {message && <p role="status" className="text-xs text-on-surface">{message}</p>}
      {error && <p role="alert" className="text-xs text-error">{error}</p>}
    </section>
  );
}
