import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OptionalAccounts, useAccount } from "../../contexts/AccountContext";
import { SettingsContext } from "../../contexts/SettingsContext";
import type { AppSettings } from "../../types";
import type { AccountFlow } from "../../lib/pageRoutes";
import { AccountPanel } from "./AccountPanel";
import { AccountAccess } from "./AccountAccess";
import { Navigation } from "../Navigation";
import { AccountAuthPage } from "../../pages/AccountAuthPage";
import { appStorage, type SyncableStorageKey } from "../../lib/localFirstStorage";
import type { RemoteSyncRecord } from "../../lib/syncEngine";
import { getFunctionName, type FunctionArgs } from "convex/server";
import { api } from "../../../convex/_generated/api";

const sdk = vi.hoisted(() => ({
  auth: { isLoading: false, isAuthenticated: false },
  token: null as string | null,
  actions: { signIn: vi.fn(), signOut: vi.fn() },
  verify: vi.fn(),
  query: vi.fn(),
  action: vi.fn(),
  clients: vi.fn(),
  provider: vi.fn(),
  close: vi.fn(),
}));

vi.mock("@convex-dev/auth/react", () => ({
  ConvexAuthProvider: (props: { children: React.ReactNode }) => {
    sdk.provider(props);
    return props.children;
  },
  useAuthActions: () => sdk.actions,
  useAuthToken: () => sdk.token,
}));

vi.mock("convex/react", () => ({
  useConvexAuth: () => sdk.auth,
  ConvexReactClient: class {
    constructor(url: string) {
      sdk.clients(url);
    }
    mutation = (reference: unknown, args: { expectedOwnerId?: string }) =>
      args?.expectedOwnerId ? sdk.query(reference, args) : sdk.verify(reference, args);
    query = sdk.query;
    action = sdk.action;
    close() {
      sdk.close();
      return Promise.resolve();
    }
  },
}));

let root: Root;
let container: HTMLDivElement;
let original: string;

const workspace = (onOpenAuthPage?: (flow: AccountFlow) => void) => (
  <OptionalAccounts>
    <button onClick={() => localStorage.setItem("guest-edit", "saved locally")}>
      Local practice
    </button>
    <AccountPanel onOpenAuthPage={onOpenAuthPage} />
  </OptionalAccounts>
);

function AuthScreen({ initialFlow = "signIn" }: { initialFlow?: AccountFlow }) {
  const account = useAccount();
  const [flow, setFlow] = React.useState(initialFlow);
  return <AccountAccess account={account} initialFlow={flow} onFlowChange={setFlow} />;
}

function PreviewAuthPage() {
  const [flow, setFlow] = React.useState<AccountFlow>("signIn");
  return <AccountAuthPage flow={flow} onFlowChange={setFlow} onBackToStudio={() => {}} />;
}

const authWorkspace = (initialFlow?: AccountFlow) => (
  <OptionalAccounts>
    <button onClick={() => localStorage.setItem("guest-edit", "saved locally")}>
      Local practice
    </button>
    <AuthScreen initialFlow={initialFlow} />
  </OptionalAccounts>
);

const navigationWorkspace = (
  onOpenSettings: (tab?: "general" | "account") => void,
  onOpenAccountPage: () => void,
) => (
  <OptionalAccounts>
    <Navigation
      theme="dark"
      activeTab="dashboard"
      onSelectTab={() => {}}
      isSidebarCollapsed={false}
      onToggleSidebar={() => {}}
      onOpenSettings={onOpenSettings}
      onOpenAccountPage={onOpenAccountPage}
      streakDays={0}
      searchQuery=""
      onSearchChange={() => {}}
      searchResults={[]}
      onSelectSearchResult={() => {}}
    />
  </OptionalAccounts>
);

async function render(onOpenAuthPage?: (flow: AccountFlow) => void) {
  await act(async () => root.render(workspace(onOpenAuthPage)));
  if (!vi.isFakeTimers()) {
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  }
}

async function renderAuth(initialFlow?: AccountFlow) {
  await act(async () => root.render(authWorkspace(initialFlow)));
  if (!vi.isFakeTimers()) {
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  }
}

async function renderNavigation(
  onOpenSettings = vi.fn(),
  onOpenAccountPage = vi.fn(),
) {
  await act(async () => root.render(navigationWorkspace(onOpenSettings, onOpenAccountPage)));
  if (!vi.isFakeTimers()) {
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  }
  return { onOpenSettings, onOpenAccountPage };
}

async function click(label: string) {
  const button = Array.from(container.querySelectorAll("button")).find(
    (element) => element.textContent?.trim() === label,
  );
  expect(button, `Missing button: ${label}`).toBeDefined();
  await act(async () => button!.click());
}

async function fillInput(name: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  expect(input, `Missing input: ${name}`).toBeDefined();
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function submitEmailForm() {
  const form = container.querySelector("form");
  expect(form).toBeDefined();
  await act(async () => form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
}

function button(label: string) {
  return Array.from(container.querySelectorAll("button")).find(
    (element) => element.textContent?.trim() === label,
  );
}

function optionButton(title: string) {
  return Array.from(container.querySelectorAll("button")).find(
    (element) => element.querySelector("strong")?.textContent?.trim() === title,
  );
}

async function clickOption(title: string) {
  const option = optionButton(title);
  expect(option, `Missing option: ${title}`).toBeDefined();
  await act(async () => option!.click());
}

function syncCalls() {
  return sdk.query.mock.calls.map(([reference]) => getFunctionName(reference as never));
}

function remoteRecord(recordId: SyncableStorageKey, value: string | null, sequence = 1, revision = 1): RemoteSyncRecord {
  return { recordId, revision, sequence, value, deleted: value === null, operationId: `remote-${recordId}`, updatedAt: sequence };
}

function mockAccount({ newAccount = false, acceptSetup = true, records = [] as RemoteSyncRecord[] } = {}) {
  const state = { records, newAccount, beforeCommit: undefined as (() => Promise<void> | void) | undefined };
  const receipts = new Set<string>();
  const snapshot = () => ({ records: state.records, cursor: Math.max(0, ...state.records.map((record) => record.sequence)) });
  sdk.query.mockImplementation(async (reference: unknown, args: { afterSequence?: number }) => {
    switch (getFunctionName(reference as never)) {
      case "sync:setupStatus":
        return { newAccount: state.newAccount, hasRecords: state.records.length > 0, hasData: state.records.some((record) => !record.deleted) };
      case "sync:commitSetup": {
        await state.beforeCommit?.();
        const request = args as FunctionArgs<typeof api.sync.commitSetup>;
        if (receipts.has(request.setupId)) return { ...snapshot(), applied: true };
        if (!acceptSetup || (request.newAccount && (!state.newAccount || state.records.length)) ||
          request.expectedRevisions.length !== state.records.length ||
          state.records.some((record) => !request.expectedRevisions.some((expected) => expected.recordId === record.recordId && expected.revision === record.revision))) {
          return { ...snapshot(), applied: false };
        }
        for (const { recordId, value } of request.changes) {
          const previous = state.records.find((record) => record.recordId === recordId);
          const next = remoteRecord(recordId, value, snapshot().cursor + 1, (previous?.revision ?? 0) + 1);
          state.records = [...state.records.filter((record) => record.recordId !== recordId), next];
        }
        receipts.add(request.setupId);
        state.newAccount = false;
        return { ...snapshot(), applied: true };
      }
      case "sync:page":
        return { records: state.records.filter((record) => record.sequence > (args.afterSequence ?? 0)), nextSequence: snapshot().cursor, hasMore: false };
      default:
        return { collections: [], hasMore: false, records: [], nextSequence: 0, hasConflicts: false };
    }
  });
  return state;
}

function preserved() {
  expect(localStorage.getItem("mous9iti_tasks")).toBe(original);
  expect(localStorage.getItem("Mousi9ti_settings_v1")).toBe(
    '{"theme":"dark","defaultInstrument":"guitar"}',
  );
}

beforeEach(() => {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubEnv("VITE_ACCOUNTS_ENABLED", "true");
  vi.stubEnv("VITE_CONVEX_URL", "https://test.convex.cloud");
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  sdk.auth = { isLoading: false, isAuthenticated: false };
  sdk.token = null;
  sdk.actions.signIn.mockReset().mockResolvedValue({ signingIn: false });
  sdk.actions.signOut.mockReset().mockResolvedValue(undefined);
  sdk.verify
    .mockReset()
    .mockResolvedValue({ ownerId: "user-a", name: "Account A", email: "a@example.com" });
  sdk.query.mockReset().mockResolvedValue({
    collections: [],
    hasMore: false,
    records: [],
    nextSequence: 0,
    hasConflicts: false,
  });
  sdk.action.mockReset();
  sdk.clients.mockReset();
  sdk.provider.mockClear();
  sdk.close.mockClear();
  localStorage.clear();
  appStorage.activateGuestWorkspace();
  sessionStorage.clear();
  original = JSON.stringify([
    { id: "legacy-task", text: "Private local practice", completed: false },
  ]);
  localStorage.setItem("mous9iti_tasks", original);
  localStorage.setItem(
    "Mousi9ti_settings_v1",
    '{"theme":"dark","defaultInstrument":"guitar"}',
  );
  window.history.replaceState({}, "", "/");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("optional accounts keep the workspace local", () => {
  it("lets users review auth states locally without calling providers when unconfigured", async () => {
    vi.stubEnv("VITE_ACCOUNTS_ENABLED", "false");
    await act(async () => root.render(
      <SettingsContext.Provider value={{ theme: "dark" } as AppSettings}>
        <OptionalAccounts>
          <PreviewAuthPage />
        </OptionalAccounts>
      </SettingsContext.Provider>,
    ));
    expect(container.querySelector('input[name="email"]')).toBeDefined();
    expect(container.querySelector('input[name="password"]')).toBeDefined();
    expect(container.textContent).toContain("Preview mode.");
    await fillInput("email", "preview@example.com");
    await fillInput("password", "preview-password-123");
    await submitEmailForm();
    expect(container.textContent).toContain("Preview only. Sign-in was not attempted.");
    expect(sdk.actions.signIn).not.toHaveBeenCalled();
    await click("Forgot password?");
    await click("Send reset code");
    expect(container.querySelector('input[name="code"]')).toBeDefined();
    expect(container.textContent).toContain("Preview only. No reset email was sent.");
    await fillInput("code", "preview-code");
    await fillInput("newPassword", "another-preview-password-123");
    await click("Save new password");
    expect(container.textContent).toContain("Preview only. The password was not changed.");
    expect(sdk.actions.signIn).not.toHaveBeenCalled();
    await click("Create account");
    expect(container.querySelector('input[name="confirmPassword"]')).toBeDefined();
    const googleButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Log in with Google"),
    );
    expect(googleButton?.disabled).toBe(true);
    expect(container.textContent).not.toContain("Account access is unavailable");
    preserved();
  });

  it("shows account status in the navigation avatar and opens the right destination", async () => {
    const guest = await renderNavigation();
    const guestAvatar = container.querySelector<HTMLButtonElement>('button[aria-label="Not signed in"]');
    expect(guestAvatar).toBeDefined();
    await act(async () => guestAvatar!.click());
    expect(guest.onOpenAccountPage).toHaveBeenCalledOnce();

    await act(async () => root.render(null));
    sdk.auth = { isLoading: false, isAuthenticated: true };
    const signedIn = await renderNavigation();
    const signedInAvatar = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Signed in as Account A. Open account settings"]',
    );
    expect(signedInAvatar).toBeDefined();
    await act(async () => signedInAvatar!.click());
    expect(signedIn.onOpenSettings).toHaveBeenCalledWith("account");
  });

  it("keeps credentials out of Settings and links to the standalone auth pages", async () => {
    const onOpenAuthPage = vi.fn();
    await render(onOpenAuthPage);
    expect(container.textContent).toContain("Account access");
    expect(container.querySelector('input[name="email"]')).toBeNull();
    await click("Sign in");
    expect(onOpenAuthPage).toHaveBeenLastCalledWith("signIn");
    await click("Create account");
    expect(onOpenAuthPage).toHaveBeenLastCalledWith("signUp");
    preserved();
  });

  it("allows password accounts to change passwords using an emailed code", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.verify.mockResolvedValue({ ownerId: "user-a", email: "a@example.com", name: "Account A", hasPassword: true });
    sdk.action.mockResolvedValueOnce({ tokens: null });
    await render();
    await click("Change password");
    await click("Send password code");
    expect(sdk.action).toHaveBeenCalledWith(expect.anything(), {
      provider: "password", params: { flow: "reset", email: "a@example.com" },
    });
    expect(sdk.actions.signIn).not.toHaveBeenCalled();
    await fillInput("passwordChangeCode", "reset-code");
    await fillInput("newAccountPassword", "a-new-password-123");
    await fillInput("confirmAccountPassword", "a-new-password-123");
    sdk.actions.signIn.mockResolvedValueOnce({ signingIn: true });
    await click("Save new password");
    expect(sdk.actions.signIn).toHaveBeenCalledWith("password", {
      flow: "reset-verification", email: "a@example.com", code: "reset-code", newPassword: "a-new-password-123",
    });
    expect(container.textContent).toContain("Password changed.");
    preserved();
  });

  it("hides password changes for Google-only accounts and prominently warns before deletion", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.verify.mockResolvedValue({ ownerId: "user-a", email: "a@example.com", name: "Account A", hasPassword: false });
    await render();
    expect(container.textContent).not.toContain("Change password");
    expect(container.textContent).toContain("Danger zone: permanently delete account");
    expect(container.textContent).toContain("all linked Google and email/password sign-ins");
    expect(container.textContent).toContain("Copies and pending changes on this and other devices remain");
  });

  it("requires a deletion code and typed confirmation before starting deletion", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.verify.mockResolvedValue({ ownerId: "user-a", email: "a@example.com", name: "Account A", hasPassword: true });
    sdk.action.mockResolvedValueOnce(null).mockResolvedValueOnce(true);
    await render();
    await click("Delete my account");
    await click("Send deletion code");
    expect(sdk.action).toHaveBeenCalledTimes(1);
    await fillInput("deletionCode", "0123456789abcdef0123456789abcdef");
    const deleteButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Permanently delete account",
    );
    expect(deleteButton?.disabled).toBe(true);
    await fillInput("deleteConfirmation", "DELETE");
    await click("Permanently delete account");
    expect(sdk.action).toHaveBeenCalledTimes(2);
    expect(sdk.actions.signOut).toHaveBeenCalledOnce();
    preserved();
  });

  it("keeps the user signed in when the deletion code is rejected", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.verify.mockResolvedValue({ ownerId: "user-a", email: "a@example.com", name: "Account A", hasPassword: false });
    sdk.action.mockResolvedValueOnce(null).mockResolvedValueOnce(false);
    await render();
    await click("Delete my account");
    await click("Send deletion code");
    await fillInput("deletionCode", "0123456789abcdef0123456789abcdef");
    await fillInput("deleteConfirmation", "DELETE");
    await click("Permanently delete account");
    expect(container.textContent).toContain("The deletion code is invalid, expired, or has too many attempts.");
    expect(sdk.actions.signOut).not.toHaveBeenCalled();
    preserved();
  });

  it("does not construct a client when disabled or missing configuration", async () => {
    vi.stubEnv("VITE_CONVEX_URL", "");
    await render();
    expect(container.textContent).toContain("Authentication unavailable");
    expect(sdk.clients).not.toHaveBeenCalled();
    await click("Local practice");
    expect(localStorage.getItem("guest-edit")).toBe("saved locally");
    preserved();
  });

  it("shows Google sign-in for guests and delegates session storage to the library", async () => {
    await renderAuth();
    expect(container.textContent).toContain("Welcome back");
    expect(sdk.provider.mock.lastCall?.[0].storage).toBe(sessionStorage);
    expect(sdk.provider.mock.lastCall?.[0].shouldHandleCode).toBe(false);
    const googleButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Log in with Google",
    );
    expect(googleButton?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    await click("Log in with Google");
    expect(sdk.actions.signIn).toHaveBeenCalledExactlyOnceWith("google", {
      redirectTo: "/?account=callback",
    });
    expect(sdk.verify).not.toHaveBeenCalled();
    preserved();
  });

  it("creates an email/password account using Convex Auth's signUp flow", async () => {
    await renderAuth();
    await click("Create account");
    await fillInput("email", " New.User@Example.com ");
    await fillInput("password", "a-long-password-123");
    await fillInput("confirmPassword", "a-long-password-123");
    await submitEmailForm();
    expect(sdk.actions.signIn).toHaveBeenCalledWith("password", {
      email: "New.User@Example.com",
      password: "a-long-password-123",
      flow: "signUp",
    });
    expect(localStorage.getItem("a-long-password-123")).toBeNull();
    preserved();
  });

  it("requests and submits an email verification code after signup", async () => {
    await renderAuth("signUp");
    await fillInput("email", "new.user@example.com");
    await fillInput("password", "a-long-password-123");
    await fillInput("confirmPassword", "a-long-password-123");
    await submitEmailForm();
    expect(container.textContent).toContain("Check your email for a verification code.");
    expect(container.querySelector('input[name="password"]')).toBeNull();
    await fillInput("code", "verification-code");
    sdk.actions.signIn.mockResolvedValueOnce({ signingIn: true });
    await submitEmailForm();
    expect(sdk.actions.signIn).toHaveBeenLastCalledWith("password", {
      email: "new.user@example.com", flow: "email-verification", code: "verification-code",
    });
    preserved();
  });

  it("resends a verification code without requiring the password", async () => {
    await renderAuth("signUp");
    await fillInput("email", "new.user@example.com");
    await fillInput("password", "a-long-password-123");
    await fillInput("confirmPassword", "a-long-password-123");
    await submitEmailForm();
    await click("Resend verification code");
    expect(sdk.actions.signIn).toHaveBeenLastCalledWith("password", {
      email: "new.user@example.com", flow: "email-verification",
    });
    expect(container.textContent).toContain("A new verification code was sent.");
  });

  it("allows an unverified user to request a verification code from password recovery", async () => {
    await renderAuth();
    await click("Forgot password?");
    await fillInput("email", "new.user@example.com");
    await click("Verify email first");
    expect(sdk.actions.signIn).toHaveBeenLastCalledWith("password", {
      email: "new.user@example.com", flow: "email-verification",
    });
    expect(container.textContent).toContain("Check your email for a verification code.");
  });

  it("reports an invalid verification code without signing in", async () => {
    await renderAuth("signUp");
    await fillInput("email", "new.user@example.com");
    await fillInput("password", "a-long-password-123");
    await fillInput("confirmPassword", "a-long-password-123");
    await submitEmailForm();
    await fillInput("code", "wrong-code");
    await submitEmailForm();
    expect(container.textContent).toContain("The verification code is invalid or expired.");
    expect(container.querySelector<HTMLInputElement>('input[name="code"]')?.value).toBe("wrong-code");
  });

  it("rejects mismatched signup passwords before contacting Convex Auth", async () => {
    await renderAuth();
    await click("Create account");
    await fillInput("email", "new.user@example.com");
    await fillInput("password", "a-long-password-123");
    await fillInput("confirmPassword", "a-different-password");
    await submitEmailForm();
    expect(container.textContent).toContain("Those passwords do not match.");
    expect(sdk.actions.signIn).not.toHaveBeenCalled();
    preserved();
  });

  it("gives live signup password feedback without flagging an unfinished confirmation", async () => {
    await renderAuth("signUp");
    await fillInput("password", "short-pass");
    expect(container.textContent).toContain("10/12");
    await fillInput("password", "a-long-password-123");
    expect(container.textContent).toContain("Octave");
    await fillInput("confirmPassword", "a-long-pass");
    expect(container.textContent).not.toContain("Out of tune");
    expect(container.textContent).not.toContain("In tune");
    await fillInput("confirmPassword", "a-long-password-124");
    expect(container.textContent).toContain("Out of tune: passwords don't match yet.");
    await fillInput("confirmPassword", "a-long-password-123");
    expect(container.textContent).toContain("In tune: passwords match.");
    expect(sdk.actions.signIn).not.toHaveBeenCalled();
  });

  it("signs in an existing email/password account using the signIn flow", async () => {
    await renderAuth();
    await fillInput("email", "returning@example.com");
    await fillInput("password", "a-long-password-123");
    await submitEmailForm();
    expect(sdk.actions.signIn).toHaveBeenCalledWith("password", {
      email: "returning@example.com",
      password: "a-long-password-123",
      flow: "signIn",
    });
    preserved();
  });

  it("handles email/password rejection without affecting guest records", async () => {
    sdk.actions.signIn.mockRejectedValue(new Error("invalid credentials"));
    await renderAuth();
    await fillInput("email", "returning@example.com");
    await fillInput("password", "wrong-password");
    await submitEmailForm();
    expect(container.textContent).toContain("Could not sign in. Check your email and password");
    preserved();
  });

  it("requests a password reset code through Convex Auth without exposing account existence", async () => {
    await renderAuth();
    await click("Forgot password?");
    await fillInput("email", "returning@example.com");
    expect(container.querySelector<HTMLInputElement>('input[name="password"]')).toBeNull();
    await click("Send reset code");
    expect(sdk.actions.signIn).toHaveBeenCalledWith("password", {
      email: "returning@example.com",
      flow: "reset",
    });
    expect(container.textContent).toContain("Choose a new password");
    expect(container.textContent).toContain("If a password account exists for that email, a reset code has been sent.");
    expect(localStorage.getItem("returning@example.com")).toBeNull();
    preserved();
  });

  it("verifies a reset code and new password through Convex Auth", async () => {
    await renderAuth();
    await click("Forgot password?");
    await fillInput("email", "returning@example.com");
    await click("Send reset code");
    await fillInput("code", "a1b2c3d4");
    await fillInput("newPassword", "a-new-long-password-123");
    await click("Save new password");
    expect(sdk.actions.signIn).toHaveBeenLastCalledWith("password", {
      email: "returning@example.com",
      flow: "reset-verification",
      code: "a1b2c3d4",
      newPassword: "a-new-long-password-123",
    });
    expect(container.textContent).toContain("Password reset complete. Sign in with your new password.");
    expect(localStorage.getItem("a-new-long-password-123")).toBeNull();
    preserved();
  });

  it("keeps configured deployments inert unless accounts are explicitly enabled", async () => {
    vi.stubEnv("VITE_ACCOUNTS_ENABLED", "false");
    await render();
    expect(sdk.clients).not.toHaveBeenCalled();
    await click("Local practice");
    preserved();
  });

  it("contains SDK initialization failures without removing local functionality", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sdk.clients.mockImplementation(() => {
      throw new Error("SDK unavailable");
    });
    await render();
    expect(container.textContent).toContain("Authentication unavailable");
    await click("Local practice");
    preserved();
  });

  it("keeps local actions available during authentication loading and timeout", async () => {
    await render();
    vi.useFakeTimers();
    sdk.auth = { isLoading: true, isAuthenticated: false };
    await render();
    expect(container.textContent).toContain("Checking account");
    await click("Local practice");
    expect(localStorage.getItem("guest-edit")).toBe("saved locally");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12001);
    });
    expect(container.textContent).toContain("Authentication unavailable");
    preserved();
  });

  it("handles sign-in network failures without changing local data", async () => {
    sdk.actions.signIn.mockRejectedValue(new Error("network failed"));
    await renderAuth();
    await click("Log in with Google");
    expect(container.textContent).toContain("Google sign-in could not start");
    await click("Local practice");
    preserved();
  });

  it("handles cancellation or denied consent returned without a code", async () => {
    window.history.replaceState({}, "", "/?account=callback");
    await render();
    expect(container.textContent).toContain(
      "cancelled or could not be completed",
    );
    expect(sdk.actions.signIn).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
    preserved();
  });

  it("exchanges callback codes through the library and catches callback failures", async () => {
    window.history.replaceState({}, "", "/?account=callback&code=test-code");
    sdk.actions.signIn.mockRejectedValue(new Error("invalid callback"));
    await render();
    expect(sdk.actions.signIn).toHaveBeenCalledExactlyOnceWith(undefined, {
      code: "test-code",
    });
    expect(container.textContent).toContain("Could not finish Google sign-in");
    expect(window.location.search).toBe("");
    preserved();
  });

  it("checks identity server-side and asks before syncing when this device already has data", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.textContent).toContain("Signed in as a@example.com");
    expect(
      sdk.verify.mock.calls.every((call) => JSON.stringify(call[1]) === "{}"),
    ).toBe(true);
    expect(sdk.actions.signIn).not.toHaveBeenCalled();
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain("Set up sync on this device");
    expect(container.textContent).toContain("Your account has no saved practice data.");
    expect(syncCalls()).toEqual(["sync:setupStatus"]);
    expect(appStorage.activeOwnerId).toBeNull();
    preserved();
  });

  it("downloads the account automatically on a device with no saved data", async () => {
    const remoteSettings = '{"theme":"light","defaultInstrument":"piano"}';
    localStorage.clear();
    mockAccount({ records: [remoteRecord("Mousi9ti_settings_v1", remoteSettings)] });
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(syncCalls()).not.toContain("sync:commitSetup");
    expect(appStorage.activeOwnerId).toBe("user-a");
    expect(appStorage.isSyncEnabled).toBe(true);
    expect(appStorage.getItem("Mousi9ti_settings_v1")).toBe(remoteSettings);
    expect(appStorage.getPendingOperations()).toEqual([]);
    expect(container.textContent).toContain("Sync is on. This device now shows your account's data.");
    expect(localStorage.getItem("mous9iti_tasks")).toBeNull();
  });

  it("asks before replacing generated defaults on an existing account", async () => {
    localStorage.clear();
    localStorage.setItem("mous9iti_tasks", "[]");
    localStorage.setItem("Mousi9ti_chord_selections_v1", '[{"root":"C","type":"major"},{"root":"G","type":"major"},{"root":"A","type":"minor"}]');
    mockAccount({ records: [remoteRecord("mous9iti_tasks", '[{"id":"online"}]')] });
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain("Set up sync on this device");
    expect(appStorage.activeOwnerId).toBeNull();
    expect(syncCalls()).toEqual(["sync:setupStatus"]);
    expect(localStorage.getItem("mous9iti_tasks")).toBe("[]");
  });

  it("copies this device's data to a brand-new account and keeps the guest copy", async () => {
    mockAccount({ newAccount: true });
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(syncCalls()).toEqual(["sync:setupStatus", "sync:commitSetup"]);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(appStorage.activeOwnerId).toBe("user-a");
    expect(appStorage.isSyncEnabled).toBe(true);
    expect(appStorage.getPendingOperations()).toEqual([]);
    expect(appStorage.getRevision("mous9iti_tasks")).toBe(1);
    expect(appStorage.getItem("mous9iti_tasks")).toBe(original);
    expect(appStorage.getLatestMigrationRecovery("user-a")?.guest.mous9iti_tasks).toBe(original);
    expect(container.textContent).toContain("saved to your new account");
    preserved();
  });

  it("asks instead of uploading when another device already set up the new account", async () => {
    mockAccount({ newAccount: true, acceptSetup: false });
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(syncCalls()).toEqual(["sync:setupStatus", "sync:commitSetup"]);
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain("Set up sync on this device");
    expect(appStorage.activeOwnerId).toBeNull();
    expect(appStorage.getPendingOperationsForOwner("user-a")).toEqual([]);
    preserved();
  });

  it("switches to the account's data when chosen and keeps this device's data separately", async () => {
    const remoteSettings = '{"theme":"light","defaultInstrument":"piano"}';
    mockAccount({ records: [remoteRecord("Mousi9ti_settings_v1", remoteSettings)] });
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.textContent).toContain("your account already has saved data");
    expect(syncCalls()).toEqual(["sync:setupStatus"]);

    await clickOption("Use my account's data");
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(appStorage.activeOwnerId).toBe("user-a");
    expect(appStorage.isSyncEnabled).toBe(true);
    expect(appStorage.getDeviceSyncSetup("user-a")).toBe("complete");
    expect(appStorage.getItem("Mousi9ti_settings_v1")).toBe(remoteSettings);
    expect(appStorage.getPendingOperations()).toEqual([]);
    expect(container.textContent).toContain("is kept separately and was not uploaded");
    expect(container.textContent).toContain("Merge this device's data");
    preserved();
  });

  it("merges with a choice for each conflict and uploads only what changed", async () => {
    const remoteSettings = '{"theme":"light","defaultInstrument":"guitar"}';
    const remoteTasks = '[{"id":"remote-task","text":"Account practice","completed":false}]';
    mockAccount({
      records: [
        remoteRecord("Mousi9ti_settings_v1", remoteSettings, 1),
        remoteRecord("mous9iti_tasks", remoteTasks, 2),
        remoteRecord("Mousi9ti_sessions_v1", '[{"id":"remote-session"}]', 3),
      ],
    });
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    await clickOption("Merge this device's data into my account");
    expect(container.textContent).toContain("1 conflict · 1 still need a choice");
    expect(container.textContent).toContain("Practice tasks");
    expect(button("Merge and turn on sync")?.disabled).toBe(true);
    expect(appStorage.activeOwnerId).toBeNull();

    await act(async () => {
      container.querySelector<HTMLInputElement>('input[type="radio"][value="device"]')!.click();
    });
    expect(button("Merge and turn on sync")?.disabled).toBe(false);
    await click("Merge and turn on sync");

    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(appStorage.activeOwnerId).toBe("user-a");
    expect(appStorage.isSyncEnabled).toBe(true);
    expect(JSON.parse(appStorage.getItem("Mousi9ti_settings_v1")!).theme).toBe("dark");
    expect(JSON.parse(appStorage.getItem("mous9iti_tasks")!).map((task: { id: string }) => task.id).sort())
      .toEqual(["legacy-task", "remote-task"]);
    expect(appStorage.getItem("Mousi9ti_sessions_v1")).toBe('[{"id":"remote-session"}]');
    expect(appStorage.getPendingOperations()).toEqual([]);
    const request = sdk.query.mock.calls.find(([reference]) => getFunctionName(reference) === "sync:commitSetup")![1];
    expect(request.changes.map(({ recordId }: { recordId: string }) => recordId).sort())
      .toEqual(["Mousi9ti_settings_v1", "mous9iti_tasks"]);
    expect(request.expectedRevisions).toEqual([
      { recordId: "Mousi9ti_settings_v1", revision: 1 },
      { recordId: "mous9iti_tasks", revision: 1 },
      { recordId: "Mousi9ti_sessions_v1", revision: 1 },
    ]);
    expect(appStorage.getLatestMigrationRecovery("user-a")?.account.Mousi9ti_settings_v1).toBe(remoteSettings);
    expect(container.textContent).toContain("Merged this device's data into 2 collections");
    preserved();
  });

  it("postpones setup for the tab and remembers a choice to keep this device's data separate", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    await click("Not now");
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).toContain("Sync is not set up on this device yet.");
    await render();
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    await click("Keep this device's data separate");
    expect(appStorage.getDeviceSyncSetup("user-a")).toBe("guest");
    sessionStorage.clear();
    sdk.query.mockClear();
    await render();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).toContain("This device shows its own data, kept separate from your account.");
    expect(syncCalls()).toEqual([]);

    await click("Set up sync on this device");
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain("Set up sync on this device");
    expect(appStorage.activeOwnerId).toBeNull();
    preserved();
  });

  it.each(["setup", "guest-merge"] as const)("reopens %s review with cleared choices when another device writes during the commit request", async (mode) => {
    const remote = mockAccount({ records: [remoteRecord("Mousi9ti_settings_v1", '{"theme":"light","defaultInstrument":"guitar"}')] });
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    if (mode === "guest-merge") {
      await clickOption("Use my account's data");
      await click("Merge this device's data");
    } else {
      await clickOption("Merge this device's data into my account");
    }
    await click("Use this device's version for all");
    const applyLabel = mode === "setup" ? "Merge and turn on sync" : "Merge";
    remote.beforeCommit = () => {
      remote.records = [remoteRecord("Mousi9ti_settings_v1", '{"theme":"system","defaultInstrument":"piano"}', 2, 2)];
    };
    await click(applyLabel);
    expect(container.textContent).toContain("Nothing was merged; check the updated list.");
    expect(container.textContent).toContain("2 conflicts · 2 still need a choice");
    expect(button(applyLabel)?.disabled).toBe(true);
    expect(container.querySelectorAll('input[type="radio"]:checked')).toHaveLength(0);
    expect(appStorage.getPendingOperationsForOwner("user-a")).toEqual([]);
    expect(appStorage.activeOwnerId).toBe(mode === "setup" ? null : "user-a");
    expect(remote.records[0].value).toBe('{"theme":"system","defaultInstrument":"piano"}');
    preserved();

    remote.beforeCommit = undefined;
    await click("Use account version for all");
    await click(applyLabel);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(appStorage.getItem("Mousi9ti_settings_v1")).toBe('{"theme":"system","defaultInstrument":"piano"}');
    expect(appStorage.getItem("mous9iti_tasks")).toBe(original);
    expect(appStorage.getPendingOperations()).toEqual([]);
    expect(syncCalls()).not.toContain("sync:applyOperation");
  });

  it("keeps the original and recovery copy after an uncertain upload and retries without queuing a blind overwrite", async () => {
    const remote = mockAccount({ newAccount: true });
    remote.beforeCommit = () => { throw new Error("Connection lost"); };
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.textContent).toContain("Could not confirm the upload");
    expect(appStorage.activeOwnerId).toBeNull();
    expect(appStorage.getPendingOperationsForOwner("user-a")).toEqual([]);
    expect(appStorage.getLatestMigrationRecovery("user-a")?.guest.mous9iti_tasks).toBe(original);
    preserved();
    remote.beforeCommit = undefined;
    await click("Try again");
    expect(appStorage.isSyncEnabled).toBe(true);
    expect(appStorage.getItem("mous9iti_tasks")).toBe(original);
    expect(appStorage.getPendingOperations()).toEqual([]);
  });

  it("does not install a late setup response after signing out", async () => {
    const remote = mockAccount({ newAccount: true });
    let complete!: () => void;
    remote.beforeCommit = () => new Promise<void>((resolve) => { complete = resolve; });
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.actions.signOut.mockImplementation(async () => {
      sdk.auth = { isLoading: false, isAuthenticated: false };
    });
    await render();
    expect(syncCalls()).toContain("sync:commitSetup");
    await click("Sign out");
    await act(async () => complete());
    expect(appStorage.activeOwnerId).toBeNull();
    expect(appStorage.getPendingOperationsForOwner("user-a")).toEqual([]);
    expect(container.textContent).not.toContain("Sync is on");
    preserved();
  });

  it("stops before uploading if a recovery copy cannot be saved", async () => {
    mockAccount({ newAccount: true });
    vi.spyOn(appStorage, "saveMigrationRecovery").mockImplementationOnce(() => { throw new Error("Quota exceeded"); });
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.textContent).toContain("Sync setup could not finish");
    expect(syncCalls()).not.toContain("sync:commitSetup");
    expect(appStorage.activeOwnerId).toBeNull();
    expect(appStorage.getPendingOperationsForOwner("user-a")).toEqual([]);
    preserved();
  });

  it("recovers safely when the server saved setup but installing its local cache fails", async () => {
    const remote = mockAccount({ newAccount: true });
    vi.spyOn(appStorage, "applyRemote").mockImplementationOnce(() => { throw new Error("Quota exceeded"); });
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.textContent).toContain("Sync setup could not finish");
    expect(appStorage.isSyncEnabled).toBe(false);
    expect(appStorage.getPendingOperationsForOwner("user-a")).toEqual([]);
    expect(appStorage.getLatestMigrationRecovery("user-a")?.guest.mous9iti_tasks).toBe(original);
    expect(remote.records.find((record) => record.recordId === "mous9iti_tasks")?.value).toBe(original);
    preserved();
    await click("Try again");
    await clickOption("Use my account's data");
    expect(appStorage.isSyncEnabled).toBe(true);
    expect(appStorage.getItem("mous9iti_tasks")).toBe(original);
    expect(appStorage.getPendingOperations()).toEqual([]);
  });

  it("preserves account edits made locally while a manual merge is being committed", async () => {
    const remote = mockAccount({ records: [remoteRecord("mous9iti_tasks", '[{"id":"online"}]')] });
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    await clickOption("Use my account's data");
    await click("Merge this device's data");
    remote.beforeCommit = () => { appStorage.setItem("mous9iti_tasks", '[{"id":"local-during-commit"}]'); };
    await click("Merge");
    expect(appStorage.getItem("mous9iti_tasks")).toBe('[{"id":"local-during-commit"}]');
    expect(appStorage.getPendingOperations()).toEqual([expect.objectContaining({
      recordId: "mous9iti_tasks", value: '[{"id":"local-during-commit"}]',
    })]);
    expect(JSON.parse(remote.records.find((record) => record.recordId === "mous9iti_tasks")!.value!))
      .toEqual(expect.arrayContaining([{ id: "online" }, { id: "legacy-task", text: "Private local practice", completed: false }]));
    preserved();
  });

  it("keeps edits made to guest data during the initial upload and asks to review them", async () => {
    const remote = mockAccount({ newAccount: true });
    remote.beforeCommit = () => { localStorage.setItem("mous9iti_tasks", '[{"id":"edited-during-upload"}]'); };
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain("Review merge");
    expect(container.textContent).toContain("this device changed while it was being saved");
    expect(appStorage.activeOwnerId).toBeNull();
    expect(localStorage.getItem("mous9iti_tasks")).toBe('[{"id":"edited-during-upload"}]');
    expect(remote.records.find((record) => record.recordId === "mous9iti_tasks")?.value).toBe(original);
    expect(appStorage.getPendingOperationsForOwner("user-a")).toEqual([]);
  });

  it("does not upload a manual merge while paused or while account edits are unsent", async () => {
    mockAccount();
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    await clickOption("Use my account's data");
    await click("Pause sync");
    await click("Merge this device's data");
    expect(container.textContent).toContain("Reconnect and resume sync before merging");
    expect(appStorage.isSyncEnabled).toBe(false);
    expect(syncCalls()).not.toContain("sync:commitSetup");
    await click("Resume sync");
    appStorage.setItem("mous9iti_tasks", '[{"id":"unsent"}]');
    await click("Merge this device's data");
    expect(container.textContent).toContain("Wait for this account's unsent changes to sync");
    expect(appStorage.getItem("mous9iti_tasks")).toBe('[{"id":"unsent"}]');
    expect(syncCalls()).not.toContain("sync:commitSetup");
  });

  it("keeps a pause after signing out and back in", async () => {
    localStorage.clear();
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.actions.signOut.mockImplementation(async () => {
      sdk.auth = { isLoading: false, isAuthenticated: false };
    });
    await render();
    expect(appStorage.isSyncEnabled).toBe(true);
    await click("Pause sync");
    expect(appStorage.isSyncEnabled).toBe(false);
    await click("Sign out");
    await render();

    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.query.mockClear();
    await render();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(appStorage.activeOwnerId).toBe("user-a");
    expect(appStorage.isSyncEnabled).toBe(false);
    expect(container.textContent).toContain("Resume sync");
    expect(syncCalls()).toEqual([]);
  });

  it("hides account A's cache during auth re-initialization and never opens it for account B", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    await clickOption("Use my account's data");
    expect(appStorage.activeOwnerId).toBe("user-a");
    appStorage.setItem("mous9iti_tasks", '[{"id":"private-a"}]');

    sdk.auth = { isLoading: true, isAuthenticated: false };
    await render();
    expect(appStorage.activeOwnerId).toBeNull();
    expect(appStorage.getItem("mous9iti_tasks")).toBe(original);

    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.verify.mockResolvedValue({ ownerId: "user-b", name: "Account B", email: "b@example.com" });
    await render();
    expect(container.textContent).toContain("Signed in as b@example.com");
    expect(appStorage.activeOwnerId).toBeNull();
    expect(appStorage.getItem("mous9iti_tasks")).toBe(original);
    preserved();
  });

  it("never replaces unsent account changes and disables merging until they are sent", async () => {
    appStorage.selectVerifiedAccountWorkspace("user-a", false);
    appStorage.setItem("mous9iti_tasks", '[{"id":"existing-account-cache"}]');
    const accountValue = appStorage.getItem("mous9iti_tasks");
    const accountQueue = appStorage.getPendingOperations();
    appStorage.clearSelectedAccountWorkspace();
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    await click("Set up sync on this device");
    expect(container.textContent).toContain("This device has 1 unsent change saved earlier for this account.");
    expect(optionButton("Merge this device's data into my account")?.disabled).toBe(true);

    await clickOption("Use my account's data");
    expect(syncCalls()).not.toContain("sync:page");
    expect(appStorage.activeOwnerId).toBe("user-a");
    expect(appStorage.getItem("mous9iti_tasks")).toBe(accountValue);
    expect(appStorage.getPendingOperations()).toEqual(accountQueue);
    expect(localStorage.getItem("mous9iti_tasks")).toBe(original);
  });

  it("does not trust authenticated client state when the backend rejects the session", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.verify.mockRejectedValue(new Error("expired session"));
    await render();
    expect(container.textContent).toContain(
      "Your account could not be verified",
    );
    expect(container.textContent).not.toContain("Signed in as");
    await click("Local practice");
    preserved();
  });

  it("bounds a pending backend verification without blocking local work", async () => {
    await render();
    vi.useFakeTimers();
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.verify.mockReturnValue(new Promise(() => {}));
    await render();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12001);
    });
    expect(container.textContent).toContain("Account verification timed out");
    await click("Local practice");
    preserved();
  });

  it("retains local data and hides unverified identity when offline", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.textContent).toContain("unavailable offline");
    expect(sdk.verify).not.toHaveBeenCalled();
    await click("Local practice");
    await click("Sign out");
    expect(sdk.actions.signOut).not.toHaveBeenCalled();
    preserved();
  });

  it("restores only the matching tab-selected local workspace offline without remote calls", async () => {
    appStorage.selectVerifiedAccountWorkspace("user-a", true);
    appStorage.setItem("mous9iti_tasks", '[{"id":"offline-account-task"}]');
    appStorage.activateGuestWorkspace();
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.token = `header.${btoa(JSON.stringify({ sub: "user-a|session-a" })).replace(/=/g, "")}.signature`;
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await render();
    expect(container.textContent).toContain("using its previously selected local account workspace");
    expect(container.textContent).not.toContain("Signed in as");
    expect(appStorage.activeOwnerId).toBe("user-a");
    expect(appStorage.getItem("mous9iti_tasks")).toBe('[{"id":"offline-account-task"}]');
    expect(sdk.query).not.toHaveBeenCalled();
    expect(sdk.verify).not.toHaveBeenCalled();
    await click("Stop syncing and show this device's own data");
    expect(appStorage.activeOwnerId).toBeNull();
    expect(appStorage.getItem("mous9iti_tasks")).toBe(original);
    preserved();
  });

  it("signs out through the library and leaves data unchanged when accounts change", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.actions.signOut.mockImplementation(async () => {
      sdk.auth = { isLoading: false, isAuthenticated: false };
    });
    await render();
    await click("Sign out");
    expect(sdk.actions.signOut).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("Guest / signed out");
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.verify.mockResolvedValue({ ownerId: "user-b", name: "Account B", email: "b@example.com" });
    await render();
    expect(container.textContent).toContain("Signed in as b@example.com");
    preserved();
    expect(localStorage.length).toBe(2);
  });

  it("keeps the active account data local after logout and offers same-account resume", async () => {
    appStorage.selectVerifiedAccountWorkspace("user-a", false);
    appStorage.setItem("mous9iti_tasks", '[{"id":"last-account-work"}]');
    appStorage.markSynced();
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.actions.signOut.mockImplementation(async () => {
      sdk.auth = { isLoading: false, isAuthenticated: false };
    });
    await render();
    expect(container.textContent).toContain("You last synced this account on");
    await click("Sign out");
    await render();
    expect(container.textContent).toContain("Signed out · local data retained on this device");
    expect(appStorage.activeOwnerId).toBe("user-a");
    expect(appStorage.getItem("mous9iti_tasks")).toBe('[{"id":"last-account-work"}]');

    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.textContent).toContain("Signed in as a@example.com");
    expect(container.textContent).toContain("You last synced this account on");
    expect(container.textContent).toContain("Resume sync");
    expect(appStorage.activeOwnerId).toBe("user-a");
    preserved();
  });

  it("keeps local work available after sign-out failure", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.actions.signOut.mockRejectedValue(new Error("unavailable"));
    await render();
    await click("Sign out");
    expect(container.textContent).toContain("Sign-out could not complete");
    await click("Local practice");
    preserved();
  });

  it("ignores a late account verification response after sign-out", async () => {
    let resolveIdentity: (value: { ownerId: string; name: string; email: string }) => void;
    sdk.auth = { isLoading: false, isAuthenticated: true };
    sdk.verify.mockReturnValue(
      new Promise((resolve) => {
        resolveIdentity = resolve;
      }),
    );
    sdk.actions.signOut.mockImplementation(async () => {
      sdk.auth = { isLoading: false, isAuthenticated: false };
    });
    await render();
    await click("Sign out");
    await act(async () => {
      resolveIdentity!({ ownerId: "user-a", name: "Stale A", email: "stale@example.com" });
    });
    expect(container.textContent).toContain("Guest / signed out");
    expect(container.textContent).not.toContain("stale@example.com");
    preserved();
  });

  for (const operation of ["signIn", "signOut"] as const) {
    it(`offers connection recovery for a never-settling ${operation} request`, async () => {
      sdk.auth = { isLoading: false, isAuthenticated: operation === "signOut" };
      sdk.actions[operation].mockReturnValue(new Promise(() => {}));
      if (operation === "signIn") await renderAuth();
      else await render();
      vi.useFakeTimers();
      await click(
        operation === "signOut" ? "Sign out" : "Log in with Google",
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(12001);
      });
      expect(container.textContent).toContain("Authentication unavailable");
      expect(container.textContent).toContain(
        "pending sign-out has not completed",
      );
      await click("Local practice");
      await click("Retry account connection");
      expect(sdk.close).toHaveBeenCalled();
      preserved();
    });
  }
});
