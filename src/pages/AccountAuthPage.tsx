import { ArrowLeft, LoaderCircle, RotateCcw } from "lucide-react";
import { useAccount } from "../contexts/AccountContext";
import type { AccountState } from "../contexts/AccountContext";
import { useSettingsContext } from "../contexts/SettingsContext";
import type { AccountFlow } from "../lib/pageRoutes";
import { AccountAccess } from "../components/account/AccountAccess";
import { MusicSideGraphic } from "../components/account/MusicSideGraphic";
import "./AccountAuthPage.css";

const statusCardClass =
  "rounded-xl border border-outline-variant/30 bg-surface-container p-6 font-mono shadow-xl";

export function AccountAuthPage({
  flow,
  onFlowChange,
  onBackToStudio,
}: {
  flow: AccountFlow;
  onFlowChange: (flow: AccountFlow) => void;
  onBackToStudio: () => void;
}) {
  const account = useAccount();
  const previewOnly = account.status === "unavailable" &&
    account.message === "Optional accounts are not enabled for this installation.";
  const pageAccount: AccountState = previewOnly
    ? { status: "guest" }
    : account;
  const settings = useSettingsContext();
  const pageTitle = flow === "signIn"
    ? "Sign in to your practice space"
    : flow === "signUp"
      ? "Create your practice space"
      : "Recover account access";

  return (
    <div className="account-auth bg-background text-on-background">
      <header className="account-auth__header flex h-20 items-center justify-between gap-4 px-5 sm:px-10 lg:px-14">
        <img
          className="h-14 w-auto object-contain"
          src={settings.theme === "light" ? "/Mousi9ti.svg" : "/Mousi9tiWhite.svg"}
          alt="Mousi9ti"
        />
        <button
          type="button"
          onClick={onBackToStudio}
          className="flex min-h-9 items-center gap-2 rounded border border-transparent px-3 font-mono text-[11px] uppercase tracking-[0.16em] text-on-surface-variant transition-colors hover:border-outline-variant/30 hover:bg-surface-container-low hover:text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
        >
          <ArrowLeft size={15} aria-hidden="true" /> Back to studio
        </button>
      </header>

      <div className="account-auth__stage">
        <MusicSideGraphic flow={flow} />
      </div>

      <main className="account-auth__form flex items-center px-5 py-10 sm:px-10 lg:px-14 lg:py-4">
        <div className="mx-auto w-full max-w-md lg:mx-0">
          {previewOnly || pageAccount.passwordSignIn ? (
            <AccountAccess
              key="account-access"
              account={pageAccount}
              initialFlow={flow}
              onFlowChange={onFlowChange}
              previewOnly={previewOnly}
            />
          ) : pageAccount.status === "authenticated" ? (
            <section className={statusCardClass} aria-live="polite">
              <h1 className="text-lg font-semibold text-on-surface">You are signed in.</h1>
              <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">
                {pageAccount.identity?.email ?? "Your account"} is ready. Return to your studio to manage sync and workspace settings.
              </p>
              <button
                type="button"
                onClick={onBackToStudio}
                className="mt-5 min-h-11 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary shadow-lg shadow-primary/20 transition-colors hover:bg-primary-container hover:text-on-primary-container focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
              >
                Open studio
              </button>
            </section>
          ) : pageAccount.status === "initializing" ? (
            <section className={statusCardClass}>
              <h1 className="text-lg font-semibold text-on-surface">{pageTitle}</h1>
              <p role="status" className="mt-3 flex items-center gap-2 text-xs text-on-surface-variant">
                <LoaderCircle size={16} className="animate-spin text-primary" aria-hidden="true" />
                Connecting to account services...
              </p>
            </section>
          ) : (
            <section className={statusCardClass} aria-live="polite">
              <h1 className="text-lg font-semibold text-on-surface">Account access is unavailable.</h1>
              <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">
                {pageAccount.message ?? "You can return to the studio and continue practicing locally."}
              </p>
              {pageAccount.retry && (
                <button
                  type="button"
                  onClick={pageAccount.retry}
                  className="mt-4 flex min-h-9 items-center gap-2 rounded border border-outline-variant/40 px-3 text-xs text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <RotateCcw size={14} aria-hidden="true" /> Retry connection
                </button>
              )}
            </section>
          )}
        </div>
      </main>

      <footer className="account-auth__footer px-5 pb-6 sm:px-10 lg:px-14">
        <p className="flex items-center gap-2 border-t border-outline-variant/20 pt-4 font-mono text-[11px] text-on-surface-variant">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-tertiary" aria-hidden="true" />
          Local practice remains available without an account.
        </p>
      </footer>
    </div>
  );
}
