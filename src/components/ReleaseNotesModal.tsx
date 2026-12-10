import {
  ArrowRight,
  ArrowUp,
  Plus,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { useEffect, useRef } from "react";
import {
  ReleaseChange,
  ReleaseChangeCategory,
  ReleaseNotes,
} from "../data/releaseNotes";

interface ReleaseNotesModalProps {
  release: ReleaseNotes;
  onClose: () => void;
  onOpenReleaseNotes: () => void;
}

const categoryLabels: Record<ReleaseChangeCategory, string> = {
  new: "New",
  improved: "Improved",
  fixed: "Fixed",
};

const categoryIcons = {
  new: Plus,
  improved: ArrowUp,
  fixed: Wrench,
};

const AccountSyncArtwork = () => (
  <div
    aria-hidden="true"
    className="overflow-hidden rounded-xl border border-outline-variant/40 bg-gradient-to-br from-primary/10 via-surface-container-low to-tertiary/10"
  >
    <svg
      className="block h-auto w-full"
      viewBox="0 0 760 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <radialGradient id="account-sync-glow">
          <stop stopColor="var(--color-primary)" stopOpacity=".24" />
          <stop
            offset="1"
            stopColor="var(--color-primary)"
            stopOpacity="0"
          />
        </radialGradient>
        <linearGradient id="account-sync-signal" x1="0" x2="1" y1="0" y2="0">
          <stop stopColor="var(--color-primary)" />
          <stop offset=".52" stopColor="var(--color-tertiary)" />
          <stop offset="1" stopColor="var(--color-primary)" />
        </linearGradient>
      </defs>

      <circle cx="380" cy="100" r="95" fill="url(#account-sync-glow)" />
      <path
        d="M0 84h760M0 92h760M0 100h760M0 108h760M0 116h760"
        className="stroke-outline-variant/50"
      />
      <path
        d="M143 100h98l16-15 17 30 18-48 21 66 22-66 18 48 17-30 16 15h117l17-15 17 30 18-48 21 66 21-66 18 48 17-30 17 15h63"
        stroke="url(#account-sync-signal)"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.5"
      />

      <rect
        x="38"
        y="41"
        width="126"
        height="118"
        rx="26"
        className="fill-surface-container stroke-outline-variant"
      />
      <circle
        cx="101"
        cy="92"
        r="31"
        className="fill-primary/10 stroke-primary/60"
      />
      <circle cx="101" cy="86" r="8" className="fill-primary" />
      <path
        d="M85 109c2-9 8-13 16-13s14 4 16 13"
        className="stroke-primary"
        strokeLinecap="round"
        strokeWidth="3"
      />
      <path
        d="M73 135h56"
        className="stroke-outline"
        strokeLinecap="round"
        strokeWidth="3"
      />
      <circle cx="151" cy="54" r="10" className="fill-tertiary" />
      <path
        d="M151 49v7m0 0c-2-2-5 0-3 2 1 1 3 0 3-2zm0 0c2-2 5 0 3 2-1 1-3 0-3-2z"
        className="stroke-surface"
        strokeLinecap="round"
        strokeWidth="1.25"
      />

      <circle
        cx="380"
        cy="100"
        r="57"
        className="fill-surface-container stroke-primary"
        strokeWidth="2"
      />
      <circle cx="380" cy="100" r="49" className="stroke-outline-variant" />
      <circle cx="380" cy="100" r="41" className="stroke-outline-variant" />
      <circle cx="380" cy="100" r="33" className="stroke-outline-variant" />
      <circle
        cx="380"
        cy="100"
        r="20"
        className="fill-primary stroke-primary"
      />
      <path
        d="M378 103V91l13-3v12m-13-5 13-3m-13 11c0 2-2 3-4 3s-3-3 0-4c2-1 4 0 4 1zm13-3c0 2-2 3-4 3s-3-3 0-4c2-1 4 0 4 1z"
        className="stroke-on-primary"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />

      <rect
        x="595"
        y="39"
        width="91"
        height="122"
        rx="17"
        className="fill-surface-container stroke-outline-variant"
      />
      <rect
        x="603"
        y="51"
        width="75"
        height="95"
        rx="8"
        className="fill-surface-container-low stroke-outline-variant/60"
      />
      <path
        d="M617 104h9l5-12 8 24 8-34 8 22h9"
        className="stroke-tertiary"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.5"
      />
      <path
        d="M627 153h27"
        className="stroke-outline"
        strokeLinecap="round"
        strokeWidth="2"
      />
      <circle cx="701" cy="60" r="4" className="fill-primary/70" />
      <circle cx="708" cy="140" r="3" className="fill-tertiary/80" />
    </svg>
  </div>
);

export const ReleaseNotesModal = ({
  release,
  onClose,
  onOpenReleaseNotes,
}: ReleaseNotesModalProps) => {
  const dialogRef = useRef<HTMLElement>(null);
  const featuredChanges = release.changes.filter((change) => change.featured);
  const highlights =
    featuredChanges.length > 0
      ? featuredChanges
      : [
          release.changes.find((change) => change.category === "new") ??
            release.changes[0],
        ].filter((change): change is ReleaseChange => Boolean(change));

  useEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    const closeButton =
      dialog?.querySelector<HTMLButtonElement>(
        '[aria-label="Close release notes"]',
      ) ?? null;
    closeButton?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab" || !dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [onClose]);

  const renderChange = (change: ReleaseChange, isFeatured: boolean) => {
    const CategoryIcon = categoryIcons[change.category];
    return (
      <li
        key={change.id}
        className={
          isFeatured
            ? "flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4"
            : "flex items-start gap-3 rounded-lg bg-surface-container-low p-3"
        }
      >
        <span
          aria-hidden="true"
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            isFeatured
              ? "bg-primary/10 text-primary"
              : "bg-surface-container-high text-on-surface-variant"
          }`}
        >
          <CategoryIcon size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-on-surface">
              {change.title}
            </h3>
            <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] font-medium text-on-surface-variant">
              {categoryLabels[change.category]}
            </span>
          </div>
          <p className="mt-1 text-sm leading-5 text-on-surface-variant">
            {change.description}
          </p>
        </div>
      </li>
    );
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-notes-title"
        ref={dialogRef}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-outline-variant/40 bg-surface font-mono shadow-2xl"
      >
        <header className="flex items-start gap-4 border-b border-outline-variant/30 p-5 sm:p-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Sparkles aria-hidden="true" size={21} />
          </div>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Mousi9ti · v{release.version}
            </p>
            <h2
              id="release-notes-title"
              className="mt-1 text-xl font-bold text-on-surface sm:text-2xl"
            >
              What’s new in your practice
            </h2>
            <p className="mt-1 text-sm leading-5 text-on-surface-variant">
              A quick look at new accounts and keeping your practice in sync.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close release notes"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          {highlights.length > 0 && (
            <section aria-labelledby="release-highlights-heading">
              <AccountSyncArtwork />
              <h3
                id="release-highlights-heading"
                className="mb-3 mt-5 text-xs font-bold uppercase tracking-wider text-on-surface-variant"
              >
                Highlights
              </h3>
              <ul className="grid gap-3 md:grid-cols-2">
                {highlights.map((change) => renderChange(change, true))}
              </ul>
            </section>
          )}

        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/30 p-5 sm:p-6">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-lg px-3 py-2 text-sm font-medium text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          >
            Maybe later
          </button>
          <a
            href="/patch-notes/"
            onClick={(event) => {
              if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              ) {
                return;
              }
              event.preventDefault();
              onOpenReleaseNotes();
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary transition-colors hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          >
            All patch notes
            <ArrowRight aria-hidden="true" size={16} />
          </a>
        </footer>
      </section>
    </div>
  );
};
