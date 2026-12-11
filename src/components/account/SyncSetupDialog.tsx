import React, { useEffect, useMemo, useRef, useState } from "react";
import { Cloud, CloudDownload, GitMerge, Loader2 } from "lucide-react";
import type { SyncSetupView } from "../../contexts/AccountContext";
import { getRateLimitMessage } from "../../lib/accountErrors";
import { UnresolvedMergeError, type MergeChoice, type MergeChoices, type MergeConflict } from "../../lib/syncMerge";
import { SyncSetupError } from "../../lib/syncSetup";

function actionErrorMessage(error: unknown) {
  return getRateLimitMessage(error) ??
    (error instanceof SyncSetupError || error instanceof UnresolvedMergeError
      ? error.message
      : "Could not finish setup. Your original device data is still here; check your connection and retry.");
}

function useAction() {
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const run = async (name: string, action: (() => Promise<void> | void) | undefined) => {
    if (!action || busy) return;
    setBusy(name);
    setError(undefined);
    try {
      await action();
    } catch (caught) {
      if (mounted.current) setError(actionErrorMessage(caught));
    } finally {
      if (mounted.current) setBusy(undefined);
    }
  };
  return { busy, error, run };
}

const optionClass =
  "flex w-full items-start gap-3 rounded-lg border border-outline-variant/40 px-3 py-3 text-left text-sm text-on-surface transition-colors hover:bg-surface-container-highest disabled:cursor-not-allowed disabled:opacity-50";

function ChoiceScreen({ setup, email }: { setup: SyncSetupView; email: string | null }) {
  const { busy, error, run } = useAction();
  const firstOption = useRef<HTMLButtonElement>(null);
  useEffect(() => firstOption.current?.focus(), []);
  const unsent = setup.unsentAccountChanges ?? 0;
  return (
    <>
      <h2 id="sync-setup-title" className="font-mono text-sm font-bold uppercase tracking-[0.14em] text-on-surface">
        Set up sync on this device
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">
        {email ? <>You are signed in as <strong className="text-on-surface">{email}</strong>. </> : null}
        This device has practice data from before you signed in
        {setup.remoteHasData ? ", and your account already has saved data." : ". Your account has no saved practice data."}{" "}
        Choose what this device should use. Nothing is uploaded or deleted until you choose.
      </p>
      {unsent > 0 && (
        <p role="note" className="mt-3 rounded border border-primary/30 bg-primary/10 p-3 text-xs leading-relaxed text-on-surface">
          This device has {unsent} unsent {unsent === 1 ? "change" : "changes"} saved earlier for this account. Use your
          account's data first so {unsent === 1 ? "it is" : "they are"} sent; you can then merge this device's data from
          Settings → Account.
        </p>
      )}
      <div className="mt-4 grid gap-2">
        <button
          ref={firstOption}
          type="button"
          className={optionClass}
          disabled={Boolean(busy)}
          onClick={() => void run("account", setup.chooseAccountData)}
        >
          {busy === "account" ? <Loader2 size={18} className="mt-0.5 shrink-0 animate-spin" /> : <CloudDownload size={18} className="mt-0.5 shrink-0 text-primary" />}
          <span>
            <strong className="block">Use my account's data</strong>
            <span className="text-xs leading-relaxed text-on-surface-variant">
              This device switches to the data saved in your account and sync turns on. The data this device had before you
              signed in is not uploaded or deleted: it stays on this device, and you can merge it later from Settings → Account.
            </span>
          </span>
        </button>
        <button
          type="button"
          className={optionClass}
          disabled={Boolean(busy) || !setup.prepareMerge}
          onClick={() => void run("merge", setup.prepareMerge)}
        >
          {busy === "merge" ? <Loader2 size={18} className="mt-0.5 shrink-0 animate-spin" /> : <GitMerge size={18} className="mt-0.5 shrink-0 text-primary" />}
          <span>
            <strong className="block">Merge this device's data into my account</strong>
            <span className="text-xs leading-relaxed text-on-surface-variant">
              Items that exist on only one side are kept. Where the same item differs, you choose which version to keep, one
              conflict at a time. A recovery copy of both versions is saved on this device before anything changes.
            </span>
          </span>
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-on-surface-variant">“Not now” keeps this device's data without sync until you finish setup in Settings → Account.</p>
        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={() => setup.postpone?.()}
          className="rounded-lg border border-outline-variant/40 px-3 py-2 text-sm text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-50"
        >
          Not now
        </button>
      </div>
    </>
  );
}

function ConflictChoice({
  conflict,
  choice,
  disabled,
  onChoose,
}: {
  conflict: MergeConflict;
  choice: MergeChoice | undefined;
  disabled: boolean;
  onChoose: (choice: MergeChoice) => void;
}) {
  const option = (value: MergeChoice, title: string, preview: string) => (
    <label
      className={`flex cursor-pointer items-start gap-2 rounded border px-2.5 py-2 text-xs ${
        choice === value ? "border-primary/50 bg-primary/10" : "border-outline-variant/40 hover:bg-surface-container-highest"
      }`}
    >
      <input
        type="radio"
        name={`conflict-${conflict.id}`}
        value={value}
        checked={choice === value}
        disabled={disabled}
        onChange={() => onChoose(value)}
        className="mt-0.5"
      />
      <span className="min-w-0">
        <strong className="block text-on-surface">{title}</strong>
        <span className="block break-words text-on-surface-variant">{preview}</span>
      </span>
    </label>
  );
  return (
    <fieldset className="rounded-lg border border-outline-variant/30 p-3">
      <legend className="px-1 text-sm font-semibold text-on-surface">{conflict.label}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {option("account", "Keep account version", conflict.accountPreview)}
        {option("device", "Keep this device's version", conflict.devicePreview)}
      </div>
    </fieldset>
  );
}

function MergeReviewScreen({ setup }: { setup: SyncSetupView }) {
  const { busy, error, run } = useAction();
  const conflicts = useMemo(() => setup.conflicts ?? [], [setup.conflicts]);
  const [choices, setChoices] = useState<MergeChoices>({});
  const groups = useMemo(() => {
    const byCollection = new Map<string, MergeConflict[]>();
    for (const conflict of conflicts) {
      byCollection.set(conflict.collection, [...(byCollection.get(conflict.collection) ?? []), conflict]);
    }
    return [...byCollection.entries()];
  }, [conflicts]);
  const remaining = conflicts.filter((conflict) => !choices[conflict.id]).length;
  const combined = setup.combinedCollections ?? [];
  const chooseAll = (choice: MergeChoice) =>
    setChoices(Object.fromEntries(conflicts.map((conflict) => [conflict.id, choice])));
  const setupMode = setup.mode === "setup";
  return (
    <>
      <h2 id="sync-setup-title" className="font-mono text-sm font-bold uppercase tracking-[0.14em] text-on-surface">
        {setupMode ? "Review merge" : "Merge this device's data"}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">
        Items that exist on only one side are kept. Nothing changes until you choose “{setupMode ? "Merge and turn on sync" : "Merge"}”,
        and a recovery copy of both versions is saved on this device first.
      </p>
      {setup.planNotice && (
        <p role="status" className="mt-3 rounded border border-primary/30 bg-primary/10 p-3 text-xs text-on-surface">{setup.planNotice}</p>
      )}
      <div className="mt-4 space-y-3">
        {combined.length > 0 ? (
          <p className="text-xs leading-relaxed text-on-surface-variant">
            Added from this device whatever you choose below: <span className="text-on-surface">{combined.join(", ")}</span>.
          </p>
        ) : conflicts.length === 0 ? (
          <p className="text-sm text-on-surface">Your account already has everything from this device. Nothing will be uploaded.</p>
        ) : null}
        {conflicts.length === 0 ? (
          <p className="text-sm font-semibold text-on-surface">No conflicts.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-on-surface" aria-live="polite">
                {conflicts.length} {conflicts.length === 1 ? "conflict" : "conflicts"}
                {remaining > 0 ? ` · ${remaining} still need a choice` : " · all chosen"}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => chooseAll("account")}
                  className="rounded border border-outline-variant/40 px-2 py-1 text-xs text-on-surface hover:bg-surface-container-highest disabled:opacity-50"
                >
                  Use account version for all
                </button>
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => chooseAll("device")}
                  className="rounded border border-outline-variant/40 px-2 py-1 text-xs text-on-surface hover:bg-surface-container-highest disabled:opacity-50"
                >
                  Use this device's version for all
                </button>
              </div>
            </div>
            {groups.map(([collection, items]) => (
              <section key={collection} aria-label={collection} className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-on-surface-variant">{collection}</h3>
                {items.map((conflict) => (
                  <ConflictChoice
                    key={conflict.id}
                    conflict={conflict}
                    choice={choices[conflict.id]}
                    disabled={Boolean(busy)}
                    onChoose={(choice) => setChoices((current) => ({ ...current, [conflict.id]: choice }))}
                  />
                ))}
              </section>
            ))}
          </>
        )}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {setupMode ? (
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => setup.backToChoice?.()}
            className="rounded-lg border border-outline-variant/40 px-3 py-2 text-sm text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-50"
          >
            Back
          </button>
        ) : (
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => setup.close?.()}
            className="rounded-lg border border-outline-variant/40 px-3 py-2 text-sm text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-50"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          disabled={Boolean(busy) || remaining > 0 || !setup.applyMerge}
          onClick={() => void run("apply", () => setup.applyMerge?.(choices))}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-on-primary transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === "apply" && <Loader2 size={15} className="animate-spin" />}
          {setupMode ? "Merge and turn on sync" : "Merge"}
        </button>
      </div>
    </>
  );
}

export default function SyncSetupDialog({ setup, email }: { setup: SyncSetupView; email: string | null }) {
  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4 font-mono backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-setup-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-outline-variant/30 bg-surface p-5 shadow-2xl">
        <div className="mb-3 flex items-center gap-2 text-primary">
          <Cloud size={16} aria-hidden="true" />
          <span className="text-[11px] font-bold uppercase tracking-[0.14em]">Account sync</span>
        </div>
        {setup.stage === "merge-review"
          ? <MergeReviewScreen key={setup.planId} setup={setup} />
          : <ChoiceScreen key={setup.ownerId} setup={setup} email={email} />}
      </div>
    </div>
  );
}
