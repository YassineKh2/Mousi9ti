import { useEffect, useId, useState } from "react";
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  HardDrive,
  Hash,
  LockKeyhole,
  LogIn,
  LoaderCircle,
  Mail,
  Play,
  RotateCcw,
} from "lucide-react";
import type { AccountState } from "../../contexts/AccountContext";
import type { AccountFlow } from "../../lib/pageRoutes";

type PasswordFlow = AccountFlow | "reset-verification" | "email-verification";

const MIN_PASSWORD_LENGTH = 12;
// Chromatic steps that fall on black piano keys (C# D# F# G# A#).
const BLACK_KEY_STEPS = new Set([1, 3, 6, 8, 10]);

const fieldLabelClass =
  "font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-on-surface-variant";
const inputClass =
  "peer min-h-12 w-full rounded-lg border border-outline-variant/40 bg-surface-container-low pl-10 pr-3 font-mono text-sm text-on-surface outline-none transition-colors placeholder:text-on-surface-variant/60 hover:border-outline-variant focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/30";
const inputIconClass =
  "pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant transition-colors peer-focus-visible:text-primary";

function OctaveMeter({ id, length }: { id: string; length: number }) {
  const filled = Math.min(length, MIN_PASSWORD_LENGTH);
  const complete = length >= MIN_PASSWORD_LENGTH;

  return (
    <div className="grid gap-1.5">
      <div aria-hidden="true" className="flex h-3.5 items-start gap-1">
        {Array.from({ length: MIN_PASSWORD_LENGTH }, (_, step) => {
          const blackKey = BLACK_KEY_STEPS.has(step);
          const lit = step < filled;
          const tone = !lit
            ? blackKey ? "bg-outline-variant/30" : "bg-outline-variant/55"
            : complete
              ? blackKey ? "bg-tertiary/70" : "bg-tertiary"
              : blackKey ? "bg-primary/70" : "bg-primary";
          return (
            <span
              key={step}
              className={`flex-1 rounded-[2px] transition-colors duration-200 ${blackKey ? "h-2" : "h-3.5"} ${tone}`}
            />
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-3 font-mono text-[11px] text-on-surface-variant">
        <span id={id}>Use at least 12 characters, one per semitone.</span>
        <span className={`flex shrink-0 items-center gap-1 tabular-nums ${complete ? "text-tertiary" : ""}`}>
          {complete ? (
            <>
              <Check size={12} aria-hidden="true" /> Octave
            </>
          ) : (
            `${String(filled).padStart(2, "0")}/${MIN_PASSWORD_LENGTH}`
          )}
        </span>
      </div>
    </div>
  );
}

export function AccountAccess({
  account,
  initialFlow,
  onFlowChange,
  previewOnly = false,
}: {
  account: AccountState;
  initialFlow: AccountFlow;
  onFlowChange: (flow: AccountFlow) => void;
  previewOnly?: boolean;
}) {
  const [passwordFlow, setPasswordFlow] = useState<PasswordFlow>(initialFlow);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");
  const fieldId = useId();
  const emailId = `${fieldId}-email`;
  const codeId = `${fieldId}-code`;
  const passwordId = `${fieldId}-password`;
  const confirmId = `${fieldId}-confirm`;
  const meterId = `${fieldId}-meter`;
  const matchId = `${fieldId}-match`;

  useEffect(() => {
    const flowMatchesRoute = passwordFlow === initialFlow ||
      (initialFlow === "reset" && passwordFlow === "reset-verification") ||
      ((initialFlow === "signIn" || initialFlow === "signUp") && passwordFlow === "email-verification");
    if (!flowMatchesRoute) {
      setPasswordFlow(initialFlow);
      setPassword("");
      setConfirmPassword("");
      setResetCode("");
      setPasswordError("");
    }
  }, [initialFlow, passwordFlow]);

  const changeFlow = (flow: PasswordFlow) => {
    setPasswordFlow(flow);
    if (flow !== "reset-verification" && flow !== "email-verification") onFlowChange(flow);
    setPassword("");
    setConfirmPassword("");
    setResetCode("");
    setPasswordError("");
    setPasswordNotice("");
    setPasswordVisible(false);
  };

  const isRecovery = passwordFlow === "reset" || passwordFlow === "reset-verification";
  const isResetVerification = passwordFlow === "reset-verification";
  const isEmailVerification = passwordFlow === "email-verification";
  const isSignUp = passwordFlow === "signUp";
  const primaryLabel = isSignUp
    ? "Create account"
    : passwordFlow === "signIn"
      ? "Sign in"
      : passwordFlow === "reset"
        ? "Send reset code"
        : isEmailVerification ? "Verify email" : "Save new password";
  const passwordsMatch = confirmPassword.length > 0 && confirmPassword === password;
  const passwordsDiffer = confirmPassword.length > 0 && !passwordsMatch &&
    (confirmPassword.length >= password.length || !password.startsWith(confirmPassword));

  const submitPassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError("");
    setPasswordNotice("");
    if (isSignUp && password !== confirmPassword) {
      setPasswordError("Those passwords do not match.");
      return;
    }

    if (previewOnly) {
      if (passwordFlow === "reset") {
        setPasswordFlow("reset-verification");
        setPasswordNotice("Preview only. No reset email was sent.");
      } else if (isResetVerification) {
        changeFlow("signIn");
        setPasswordNotice("Preview only. The password was not changed.");
      } else {
        setPasswordNotice(
          isSignUp
            ? "Preview only. No account was created."
            : "Preview only. Sign-in was not attempted.",
        );
      }
      return;
    }

    const result = await account.passwordSignIn?.(
      passwordFlow,
      email.trim(),
      password,
      resetCode,
    );
    if (!result || result === "error") return;

    if (result === "verification") {
      setPasswordFlow("email-verification");
      setPasswordNotice("Check your email for a verification code.");
    } else if (passwordFlow === "reset") {
      setPasswordFlow("reset-verification");
      onFlowChange("reset");
      setPasswordNotice("If a password account exists for that email, a reset code has been sent.");
    } else if (isResetVerification) {
      setPasswordFlow("signIn");
      onFlowChange("signIn");
      setPasswordNotice("Password reset complete. Sign in with your new password.");
    }
    setPassword("");
    setConfirmPassword("");
    setResetCode("");
  };

  const passwordField = (name: "password" | "newPassword", label: string) => {
    const showMeter = passwordFlow !== "signIn";
    return (
      <div className="grid gap-2">
        <div className="flex min-h-5 items-end justify-between gap-3">
          <label htmlFor={passwordId} className={fieldLabelClass}>{label}</label>
          {passwordFlow === "signIn" && (
            <button
              type="button"
              onClick={() => changeFlow("reset")}
              className="font-mono text-[11px] text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
            >
              Forgot password?
            </button>
          )}
        </div>
        <div className="relative">
          <input
            id={passwordId}
            type={passwordVisible ? "text" : "password"}
            name={name}
            autoComplete={name === "password" && passwordFlow === "signIn" ? "current-password" : "new-password"}
            required
            minLength={passwordFlow === "signIn" ? 1 : MIN_PASSWORD_LENGTH}
            maxLength={128}
            value={password}
            aria-describedby={showMeter ? meterId : undefined}
            onChange={(event) => {
              setPassword(event.target.value);
              setPasswordError("");
            }}
            className={`${inputClass} pr-12`}
          />
          <LockKeyhole size={16} className={inputIconClass} aria-hidden="true" />
          <button
            type="button"
            aria-label={passwordVisible ? "Hide password" : "Show password"}
            aria-pressed={passwordVisible}
            onClick={() => setPasswordVisible((visible) => !visible)}
            className="absolute inset-y-1 right-1 flex aspect-square items-center justify-center rounded-md text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
          >
            {passwordVisible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
          </button>
        </div>
        {showMeter && <OctaveMeter id={meterId} length={password.length} />}
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-md">
        {(passwordFlow === "signIn" || isSignUp) ? (
          <div
            role="group"
            aria-label="Account access mode"
            className="mb-7 grid grid-cols-2 gap-1 rounded-lg border border-outline-variant/30 bg-surface-container-low p-1"
          >
            <button
              type="button"
              aria-pressed={!isSignUp}
              onClick={() => changeFlow("signIn")}
              className={`min-h-10 rounded border font-mono text-[11px] uppercase tracking-[0.16em] transition-colors focus-visible:outline-2 focus-visible:outline-primary ${!isSignUp ? "border-primary/50 bg-primary/20 font-bold text-primary" : "border-transparent text-on-surface-variant hover:bg-outline-variant/10 hover:text-on-surface"}`}
            >
              Sign in
            </button>
            <button
              type="button"
              aria-pressed={isSignUp}
              onClick={() => changeFlow("signUp")}
              className={`min-h-10 rounded border font-mono text-[11px] uppercase tracking-[0.16em] transition-colors focus-visible:outline-2 focus-visible:outline-primary ${isSignUp ? "border-primary/50 bg-primary/20 font-bold text-primary" : "border-transparent text-on-surface-variant hover:bg-outline-variant/10 hover:text-on-surface"}`}
            >
              Create account
            </button>
          </div>
        ) : (
          <div className="mb-6">
            <button
              type="button"
              onClick={() => changeFlow("signIn")}
              className="mb-6 flex min-h-9 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-on-surface-variant hover:text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
            >
              <ArrowLeft size={14} aria-hidden="true" /> Back to sign in
            </button>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-primary">
              {isEmailVerification ? "Email verification" : "Account recovery"}
            </p>
          </div>
        )}

        <h1 className="font-mono text-[1.75rem] font-semibold leading-tight tracking-tight text-on-surface">
          {passwordFlow === "signIn" ? "Welcome back" : isSignUp ? "Start your journey" : isEmailVerification ? "Verify your email" : isResetVerification ? "Choose a new password" : "Reset your password"}
        </h1>
        <p className="mt-3 font-mono text-[13px] leading-relaxed text-on-surface-variant">
          {passwordFlow === "signIn"
            ? "Sign in to pick up where you left off."
            : isSignUp
              ? "Create an account to carry your routines, streaks, and progress across devices."
              : isEmailVerification
                ? "Enter the verification code sent to your email."
              : isResetVerification
                ? "Enter the code from your email and set a new password."
                : "We will send a short-lived reset code to your email."}
        </p>
        {previewOnly && (
          <p role="status" className="mt-5 flex items-start gap-2.5 rounded-lg border border-outline-variant/30 bg-surface-container-low p-3 font-mono text-[11px] leading-relaxed text-on-surface-variant">
            <span className="mt-px shrink-0 rounded border border-secondary/30 bg-secondary/10 px-1.5 py-px text-[9px] font-semibold uppercase tracking-[0.16em] text-secondary">
              Dev
            </span>
            <span>Preview mode. Account actions are disabled until a Convex deployment is configured.</span>
          </p>
        )}

        <form onSubmit={(event) => void submitPassword(event)} className="mt-6 grid gap-4">
          <div className="grid gap-2">
            <label htmlFor={emailId} className={fieldLabelClass}>Email address</label>
            <div className="relative">
              <input
                id={emailId}
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={inputClass}
              />
              <Mail size={16} className={inputIconClass} aria-hidden="true" />
            </div>
          </div>

          {(isResetVerification || isEmailVerification) && (
            <div className="grid gap-2">
              <label htmlFor={codeId} className={fieldLabelClass}>{isEmailVerification ? "Verification code" : "Reset code"}</label>
              <div className="relative">
                <input
                  id={codeId}
                  type="text"
                  name="code"
                  autoComplete="one-time-code"
                  inputMode="text"
                  required
                  maxLength={32}
                  value={resetCode}
                  onChange={(event) => setResetCode(event.target.value)}
                  className={`${inputClass} tracking-[0.2em]`}
                />
                <Hash size={16} className={inputIconClass} aria-hidden="true" />
              </div>
            </div>
          )}

          {passwordFlow !== "reset" && !isEmailVerification && passwordField(isResetVerification ? "newPassword" : "password", isResetVerification ? "New password" : "Password")}
          {isSignUp && (
            <div className="grid gap-2">
              <label htmlFor={confirmId} className={fieldLabelClass}>Confirm password</label>
              <div className="relative">
                <input
                  id={confirmId}
                  type={passwordVisible ? "text" : "password"}
                  name="confirmPassword"
                  autoComplete="new-password"
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  maxLength={128}
                  value={confirmPassword}
                  aria-describedby={passwordsMatch || passwordsDiffer ? matchId : undefined}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    setPasswordError("");
                  }}
                  className={inputClass}
                />
                <LockKeyhole size={16} className={inputIconClass} aria-hidden="true" />
              </div>
              <p aria-live="polite" className="min-h-4 font-mono text-[11px]">
                {passwordsMatch ? (
                  <span id={matchId} className="flex items-center gap-1.5 text-tertiary">
                    <Check size={12} aria-hidden="true" /> In tune: passwords match.
                  </span>
                ) : passwordsDiffer ? (
                  <span id={matchId} className="text-on-surface-variant">
                    Out of tune: passwords don't match yet.
                  </span>
                ) : null}
              </p>
            </div>
          )}

          {passwordError && (
            <p role="alert" className="rounded-lg border border-error/30 bg-error/10 px-3 py-2 font-mono text-xs text-error">
              {passwordError}
            </p>
          )}
          {passwordNotice && <p role="status" className="font-mono text-xs leading-relaxed text-on-surface-variant">{passwordNotice}</p>}
          {account.status === "unavailable" && <p role="status" className="font-mono text-xs text-on-surface-variant">Authentication unavailable</p>}
          {account.message && (
            <p role="alert" className="rounded-lg border border-error/30 bg-error/10 px-3 py-2 font-mono text-xs leading-relaxed text-error">
              {account.message}
            </p>
          )}
          {account.status === "unavailable" && account.retry && (
            <button
              type="button"
              onClick={account.retry}
              className="flex min-h-10 items-center gap-2 font-mono text-xs text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <RotateCcw size={15} aria-hidden="true" /> Retry account connection
            </button>
          )}

          <button
            type="submit"
            disabled={account.status === "initializing" || !email.trim() || (passwordFlow !== "reset" && !isEmailVerification && !password) || ((isResetVerification || isEmailVerification) && !resetCode) || (isSignUp && !confirmPassword)}
            className="mt-1 flex min-h-12 w-full items-center justify-center gap-2.5 rounded-lg bg-primary px-4 font-mono text-sm font-bold text-on-primary shadow-lg shadow-primary/20 transition-[background-color,color,box-shadow,transform] enabled:hover:bg-primary-container enabled:hover:text-on-primary-container enabled:hover:shadow-primary/30 enabled:active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          >
            {account.status === "initializing" ? (
              <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
            ) : isRecovery ? (
              <RotateCcw size={16} aria-hidden="true" />
            ) : isSignUp ? (
              <Play size={15} fill="currentColor" aria-hidden="true" />
            ) : (
              <LogIn size={17} aria-hidden="true" />
            )}
            {account.status === "initializing" ? "Working..." : primaryLabel}
          </button>
        </form>

        {passwordFlow === "reset" && !previewOnly && (
          <button
            type="button"
            className="mt-4 font-mono text-xs text-primary underline"
            disabled={account.status === "initializing" || !email.trim()}
            onClick={() => void (async () => {
              const result = await account.passwordSignIn?.("email-verification", email.trim());
              if (result === "verification") {
                onFlowChange("signIn");
                setPasswordFlow("email-verification");
                setPasswordNotice("Check your email for a verification code.");
              }
            })()}
          >
            Verify email first
          </button>
        )}

        {isEmailVerification && !previewOnly && (
          <button
            type="button"
            className="mt-4 font-mono text-xs text-primary underline"
            disabled={account.status === "initializing"}
            onClick={() => void (async () => {
              const result = await account.passwordSignIn?.("email-verification", email.trim());
              if (result === "verification") setPasswordNotice("A new verification code was sent.");
            })()}
          >
            Resend verification code
          </button>
        )}

        {(account.signIn || previewOnly) && !isRecovery && (
          <>
            <div className="my-5 flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-variant" aria-hidden="true">
              <span className="h-px flex-1 bg-outline-variant/40" />
              <span>or continue with</span>
              <span className="h-px flex-1 bg-outline-variant/40" />
            </div>
            <button
              type="button"
              onClick={() => void account.signIn?.()}
              disabled={previewOnly || account.status === "initializing"}
              className="flex min-h-12 w-full items-center justify-center gap-3 rounded-lg border border-outline-variant/50 bg-surface-container-low px-4 font-mono text-sm font-medium text-on-surface transition-colors enabled:hover:border-primary/40 enabled:hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              <svg width="20" height="20" viewBox="0 0 48 48" fill="currentColor" aria-hidden="true" focusable="false">
                <path d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11c-.5 2.5-1.9 4.7-4.1 6.1v5.1h6.6c3.9-3.6 6.1-8.8 6.1-14.9z" />
                <path d="M24 44.5c5.5 0 10.1-1.8 13.5-5l-6.6-5.1c-1.8 1.2-4.2 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3C9.2 40 16.1 44.5 24 44.5z" />
                <path d="M12.6 28c-.4-1.2-.6-2.6-.6-4s.2-2.8.6-4v-5.3H5.8A20.5 20.5 0 0 0 3.5 24c0 3.3.8 6.5 2.3 9.3l6.8-5.3z" />
                <path d="M24 11.6c3 0 5.7 1 7.8 3l5.8-5.8C34.1 5.5 29.5 3.5 24 3.5 16.1 3.5 9.2 8 5.8 14.7l6.8 5.3c1.6-4.8 6.1-8.4 11.4-8.4z" />
              </svg>
              Log in with Google
            </button>
          </>
        )}

        <p className="mt-6 flex gap-3 rounded-lg border border-outline-variant/30 bg-surface-container-low/60 p-3.5 font-mono text-[11px] leading-relaxed text-on-surface-variant">
          <HardDrive size={15} className="mt-0.5 shrink-0 text-tertiary" aria-hidden="true" />
          <span>Your practice stays on this device unless you choose to enable sync. Passwords are never stored in app local storage.</span>
        </p>
    </div>
  );
}
