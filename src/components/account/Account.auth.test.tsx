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
import { appStorage } from "../../lib/localFirstStorage";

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

  it("checks identity server-side and never sends local content", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.textContent).toContain("Signed in as a@example.com");
    expect(
      sdk.verify.mock.calls.every((call) => JSON.stringify(call[1]) === "{}"),
    ).toBe(true);
    expect(sdk.actions.signIn).not.toHaveBeenCalled();
    expect(container.textContent).toContain(
      "Cloud synchronization is not enabled",
    );
    preserved();
  });

  it("does not start sync or query remote data merely because the user signed in", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    expect(container.textContent).toContain("Signed in as a@example.com");
    expect(container.textContent).toContain("Review sync setup");
    expect(sdk.query).not.toHaveBeenCalled();
    expect(appStorage.activeOwnerId).toBeNull();
    preserved();
  });

  it("keeps guest data intact when the user explicitly selects the account workspace", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    await click("Review sync setup");
    expect(sdk.query).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("This device has 2 saved collections");
    await click("Keep device data separate");
    expect(appStorage.activeOwnerId).toBe("user-a");
    expect(appStorage.getPendingOperations()).toEqual([]);
    preserved();
  });

  it("loads a populated remote baseline into the account cache before switching views", async () => {
    const remoteSettings = '{"theme":"light","defaultInstrument":"piano"}';
    sdk.query.mockImplementation(async (_reference, args) => {
      if ("afterSequence" in args) {
        return args.afterSequence === 0
          ? { records: [{ recordId: "Mousi9ti_settings_v1", revision: 1, sequence: 1, value: remoteSettings, deleted: false, operationId: "remote-settings", updatedAt: 1 }], nextSequence: 1, hasMore: false }
          : { records: [], nextSequence: 1, hasMore: false };
      }
      return {
        collections: [{ recordId: "Mousi9ti_settings_v1", revision: 1, deleted: false, bytes: remoteSettings.length }],
        hasMore: false,
        hasConflicts: false,
      };
    });
    sdk.verify.mockResolvedValue({ ownerId: "user-a", name: "Account A", email: "a@example.com" });
    sdk.actions.signIn.mockResolvedValue({ signingIn: false });
    sdk.actions.signOut.mockResolvedValue(undefined);
    sdk.query.mockClear();
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    await click("Review sync setup");
    await click("Keep device data separate");
    expect(appStorage.activeOwnerId).toBe("user-a");
    expect(appStorage.getItem("Mousi9ti_settings_v1")).toBe(remoteSettings);
    expect(appStorage.getPendingOperations()).toEqual([]);
    expect(localStorage.getItem("Mousi9ti_settings_v1")).toBe('{"theme":"dark","defaultInstrument":"guitar"}');
    expect(localStorage.getItem("mous9iti_tasks")).toBe(original);
  });

  it("hides account A's cache during auth re-initialization and never opens it for account B", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    await click("Review sync setup");
    await click("Keep device data separate");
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

  it("requires separate migration confirmation and keeps the original guest copy", async () => {
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    await click("Review sync setup");
    await click("Preview device-data upload");
    expect(container.textContent).toContain("Confirm separate device-data upload");
    expect(appStorage.activeOwnerId).toBeNull();
    await click("Confirm upload of listed collections");
    expect(appStorage.activeOwnerId).toBe("user-a");
    expect(appStorage.getPendingOperations()).toHaveLength(2);
    expect(appStorage.getItem("mous9iti_tasks")).toBe(original);
    expect(localStorage.getItem("mous9iti_tasks")).toBe(original);
  });

  it("blocks migration instead of overwriting an overlapping account-local cache", async () => {
    appStorage.selectVerifiedAccountWorkspace("user-a", false);
    appStorage.setItem("mous9iti_tasks", '[{"id":"existing-account-cache"}]');
    const accountValue = appStorage.getItem("mous9iti_tasks");
    const accountQueue = appStorage.getPendingOperations();
    appStorage.activateGuestWorkspace();
    sdk.auth = { isLoading: false, isAuthenticated: true };
    await render();
    await click("Review guest-data migration");
    expect(container.textContent).toContain("Migration is paused to protect existing account-local collections");
    expect(Array.from(container.querySelectorAll("button")).some(button => button.textContent?.trim() === "Confirm device-data upload")).toBe(false);
    expect(localStorage.getItem("mous9iti_tasks")).toBe(original);
    appStorage.activateAccountWorkspace("user-a", false);
    expect(appStorage.getItem("mous9iti_tasks")).toBe(accountValue);
    expect(appStorage.getPendingOperations()).toEqual(accountQueue);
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
    await click("Return to this device's guest data");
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
