/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import type { GoogleProfile } from "@auth/core/providers/google";
import { normalizePasswordEmail, validatePasswordRequirements, verifiedGoogleProfile } from "./auth";

const modules = import.meta.glob("./**/*.ts");

async function fixture() {
  const backend = convexTest(schema, modules);
  const records = await backend.run(async (ctx) => {
    const userA = await ctx.db.insert("users", {
      email: "a@example.com",
      name: "Account A",
    });
    const userB = await ctx.db.insert("users", {
      email: "b@example.com",
      name: "Account B",
    });
    const sessionA = await ctx.db.insert("authSessions", {
      userId: userA,
      expirationTime: Date.now() + 60000,
    });
    const sessionB = await ctx.db.insert("authSessions", {
      userId: userB,
      expirationTime: Date.now() + 60000,
    });
    return { userA, userB, sessionA, sessionB };
  });
  const identity = (userId: string, sessionId: string) =>
    backend.withIdentity({
      subject: `${userId}|${sessionId}`,
      issuer: "https://test.convex.site",
      tokenIdentifier: `https://test.convex.site|${userId}|${sessionId}`,
    });
  return { backend, ...records, identity };
}

describe("account authentication boundary", () => {
  it("normalizes and validates password-account emails server-side", () => {
    expect(normalizePasswordEmail(" New.User@Example.COM ")).toBe("new.user@example.com");
    expect(() => normalizePasswordEmail("not-an-email")).toThrow("valid email");
    expect(() => normalizePasswordEmail(null)).toThrow("valid email");
  });

  it("enforces password length on the backend, not only in the form", () => {
    expect(() => validatePasswordRequirements("a-secure-passphrase")).not.toThrow();
    expect(() => validatePasswordRequirements("short")).toThrow("12 and 128");
    expect(() => validatePasswordRequirements("x".repeat(129))).toThrow("12 and 128");
  });

  it("only accepts verified Google email addresses", () => {
    const profile: GoogleProfile = {
      aud: "aud", azp: "client", email: " User@Example.com ", email_verified: true,
      exp: 1, given_name: "User", iat: 1, iss: "issuer", name: "User",
      nbf: 1, picture: "https://example.com/image", sub: "google-id",
    };
    expect(verifiedGoogleProfile(profile).email).toBe("user@example.com");
    expect(() => verifiedGoogleProfile({ ...profile, email_verified: false })).toThrow("not verified");
  });

  it("rejects unauthenticated callers", async () => {
    const backend = convexTest(schema, modules);
    await expect(backend.mutation(api.account.current, {})).rejects.toThrow(
      "Authentication required",
    );
  });

  it("returns only the verified caller's minimal identity", async () => {
    const data = await fixture();
    expect(
      await data
        .identity(data.userA, data.sessionA)
        .mutation(api.account.current, {}),
      ).toEqual({ ownerId: data.userA, email: "a@example.com", name: "Account A", hasPassword: false });
    expect(
      await data
        .identity(data.userB, data.sessionB)
        .mutation(api.account.current, {}),
      ).toEqual({ ownerId: data.userB, email: "b@example.com", name: "Account B", hasPassword: false });
  });

  it("rejects client-supplied identity arguments rather than trusting them", async () => {
    const data = await fixture();
    await expect(
      data
        .identity(data.userA, data.sessionA)
        .mutation(api.account.current, { userId: data.userB } as never),
    ).rejects.toThrow();
  });

  it("rejects a session belonging to another user", async () => {
    const data = await fixture();
    await expect(
      data
        .identity(data.userA, data.sessionB)
        .mutation(api.account.current, {}),
    ).rejects.toThrow("Session is no longer available");
  });

  it("rejects revoked sessions even with a still-valid mocked JWT identity", async () => {
    const data = await fixture();
    await data.backend.run((ctx) =>
      ctx.db.delete("authSessions", data.sessionA),
    );
    await expect(
      data
        .identity(data.userA, data.sessionA)
        .mutation(api.account.current, {}),
    ).rejects.toThrow("Session is no longer available");
  });

  it("rejects expired sessions independently of client authentication state", async () => {
    const data = await fixture();
    await data.backend.run((ctx) =>
      ctx.db.patch("authSessions", data.sessionA, {
        expirationTime: Date.now() - 1,
      }),
    );
    await expect(
      data
        .identity(data.userA, data.sessionA)
        .mutation(api.account.current, {}),
    ).rejects.toThrow("Session is no longer available");
  });

  it("requires the requesting session and a valid code before deleting linked accounts and synced data", async () => {
    vi.useFakeTimers();
    try {
      const data = await fixture();
      const ids = await data.backend.run(async (ctx) => {
        await ctx.db.patch("users", data.userA, { emailVerificationTime: Date.now() });
        const password = await ctx.db.insert("authAccounts", {
          userId: data.userA, provider: "password", providerAccountId: "a@example.com", emailVerified: "a@example.com",
        });
        const google = await ctx.db.insert("authAccounts", { userId: data.userA, provider: "google", providerAccountId: "google-a" });
        await ctx.db.insert("authVerificationCodes", {
          accountId: password, provider: "resend-email-verification", code: "hash", expirationTime: Date.now() + 60_000,
        });
        await ctx.db.insert("authRefreshTokens", { sessionId: data.sessionA, expirationTime: Date.now() + 60_000 });
        await ctx.db.insert("authVerifiers", { sessionId: data.sessionA, signature: "state" });
        await ctx.db.insert("syncRecords", {
          ownerId: data.userA, recordId: "mous9iti_tasks", revision: 1, sequence: 1,
          value: "[]", deleted: false, operationId: "op", updatedAt: Date.now(),
        });
        const additionalRecords = [
          "Mousi9ti_settings_v1", "Mousi9ti_sessions_v1", "Mousi9ti_streak_v1",
          "mous9iti_custom_tags", "mous9iti_weekly_schedule", "Mousi9ti_custom_chords_v1",
        ] as const;
        for (const [index, recordId] of additionalRecords.entries()) {
          await ctx.db.insert("syncRecords", {
            ownerId: data.userA, recordId, revision: 1, sequence: index + 2,
            value: "[]", deleted: false, operationId: `record-${index}`, updatedAt: Date.now(),
          });
          await ctx.db.insert("syncConflicts", {
            ownerId: data.userA, recordId, revision: 1, value: "[]", deleted: false,
            operationId: `conflict-${index}`, archivedAt: Date.now(),
          });
        }
        await ctx.db.insert("syncOperationReceipts", {
          ownerId: data.userA, recordId: "mous9iti_tasks", revision: 1, operationId: "op", conflict: false,
        });
        for (let index = 0; index < 101; index++) {
          await ctx.db.insert("syncOperationReceipts", {
            ownerId: data.userA, recordId: "mous9iti_tasks", revision: 1,
            operationId: `receipt-${index}`, conflict: false,
          });
        }
        await ctx.db.insert("passwordResetRateLimits", { accountId: password, count: 1, windowStartedAt: Date.now() });
        await ctx.db.insert("newAccountSyncSetup", { userId: data.userA });
        await ctx.db.insert("syncSetupReceipts", { ownerId: data.userA, setupId: "setup" });
        await ctx.db.insert("emailVerificationRateLimits", { accountId: password, count: 1, windowStartedAt: Date.now() });
        await ctx.db.insert("authRateLimits", { identifier: "a@example.com", lastAttemptTime: Date.now(), attemptsLeft: 5 });
        const other = await ctx.db.insert("syncRecords", {
          ownerId: data.userB, recordId: "mous9iti_tasks", revision: 1, sequence: 1,
          value: "[\"keep\"]", deleted: false, operationId: "other", updatedAt: Date.now(),
        });
        return { password, google, other };
      });
      const owner = data.identity(data.userA, data.sessionA);
      await owner.mutation(internal.account.createDeletionChallenge, { codeHash: "correct" });
      await expect(owner.mutation(internal.account.acceptDeletion, { codeHash: "incorrect" })).resolves.toBe(false);
      await expect(data.identity(data.userB, data.sessionB).mutation(internal.account.acceptDeletion, { codeHash: "correct" })).resolves.toBe(false);
      const anotherSession = await data.backend.run((ctx) => ctx.db.insert("authSessions", {
        userId: data.userA, expirationTime: Date.now() + 60_000,
      }));
      await expect(data.identity(data.userA, anotherSession).mutation(internal.account.acceptDeletion, { codeHash: "correct" })).resolves.toBe(false);
      expect(await owner.mutation(api.account.current, {})).toMatchObject({ hasPassword: true });
      await expect(owner.mutation(internal.account.acceptDeletion, { codeHash: "correct" })).resolves.toBe(true);
      await expect(owner.mutation(api.account.current, {})).rejects.toThrow("deletion is in progress");
      await expect(data.backend.mutation(internal.auth.store, { args: {
        type: "signIn", userId: data.userA, generateTokens: false,
      } })).rejects.toThrow("deletion is in progress");
      await data.backend.finishAllScheduledFunctions(() => vi.runAllTimers(), 100);
      const remaining = await data.backend.run(async (ctx) => ({
        user: await ctx.db.get("users", data.userA),
        password: await ctx.db.get("authAccounts", ids.password),
        google: await ctx.db.get("authAccounts", ids.google),
        other: await ctx.db.get("syncRecords", ids.other),
        sessions: await ctx.db.query("authSessions").withIndex("userId", (q) => q.eq("userId", data.userA)).collect(),
        records: await ctx.db.query("syncRecords").withIndex("by_ownerId_and_recordId", (q) => q.eq("ownerId", data.userA)).collect(),
        receipts: await ctx.db.query("syncOperationReceipts").withIndex("by_ownerId_and_operationId", (q) => q.eq("ownerId", data.userA)).collect(),
        conflicts: await ctx.db.query("syncConflicts").withIndex("by_ownerId_and_archivedAt", (q) => q.eq("ownerId", data.userA)).collect(),
        refresh: await ctx.db.query("authRefreshTokens").withIndex("sessionId", (q) => q.eq("sessionId", data.sessionA)).collect(),
        verifiers: await ctx.db.query("authVerifiers").withIndex("sessionId", (q) => q.eq("sessionId", data.sessionA)).collect(),
        resetLimits: await ctx.db.query("passwordResetRateLimits").withIndex("by_accountId", (q) => q.eq("accountId", ids.password)).collect(),
        verifyLimits: await ctx.db.query("emailVerificationRateLimits").withIndex("by_accountId", (q) => q.eq("accountId", ids.password)).collect(),
        authLimits: await ctx.db.query("authRateLimits").withIndex("identifier", (q) => q.eq("identifier", "a@example.com")).collect(),
        markers: await ctx.db.query("newAccountSyncSetup").withIndex("by_userId", (q) => q.eq("userId", data.userA)).collect(),
        setups: await ctx.db.query("syncSetupReceipts").withIndex("by_ownerId_and_setupId", (q) => q.eq("ownerId", data.userA)).collect(),
      }));
      expect(remaining).toMatchObject({
        user: null, password: null, google: null, sessions: [], records: [], receipts: [], conflicts: [],
        refresh: [], verifiers: [], resetLimits: [], verifyLimits: [], authLimits: [], markers: [], setups: [],
        other: { value: "[\"keep\"]" },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("limits deletion-code guesses and email requests", async () => {
    const data = await fixture();
    await data.backend.run((ctx) => ctx.db.patch("users", data.userA, { emailVerificationTime: Date.now() }));
    const owner = data.identity(data.userA, data.sessionA);
    await owner.mutation(internal.account.createDeletionChallenge, { codeHash: "correct" });
    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(owner.mutation(internal.account.acceptDeletion, { codeHash: "wrong" })).resolves.toBe(false);
    }
    await expect(owner.mutation(internal.account.acceptDeletion, { codeHash: "correct" })).resolves.toBe(false);
    await owner.mutation(internal.account.createDeletionChallenge, { codeHash: "next" });
    await owner.mutation(internal.account.createDeletionChallenge, { codeHash: "last" });
    await expect(owner.mutation(internal.account.createDeletionChallenge, { codeHash: "extra" })).rejects.toThrow("Too many deletion emails");
    expect(await data.backend.run((ctx) => ctx.db.get("users", data.userA))).not.toBeNull();
  });

  it("emails a deletion code only for the authenticated verified account", async () => {
    vi.useFakeTimers();
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubEnv("RESEND_FROM", "Mousi9ti <test@example.com>");
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const data = await fixture();
      await data.backend.run((ctx) => ctx.db.patch("users", data.userA, { emailVerificationTime: Date.now() }));
      await expect(data.backend.action(api.account.requestDeletionCode, {})).rejects.toThrow("Authentication required");
      const owner = data.identity(data.userA, data.sessionA);
      await owner.action(api.account.requestDeletionCode, {});
      const request = fetchMock.mock.calls[0]?.[1];
      if (!request) throw new Error("Missing deletion email");
      const body = JSON.parse(String(request.body)) as { to: string[]; text: string };
      expect(body.to).toEqual(["a@example.com"]);
      const code = body.text.match(/\b[0-9a-f]{32}\b/)?.[0];
      expect(code).toBeDefined();
      await expect(owner.action(api.account.confirmDeletion, { code: "0".repeat(32) })).resolves.toBe(false);
      await expect(owner.action(api.account.confirmDeletion, { code: code! })).resolves.toBe(true);
      await data.backend.finishAllScheduledFunctions(() => vi.runAllTimers(), 100);
      expect(await data.backend.run((ctx) => ctx.db.get("users", data.userA))).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      vi.useRealTimers();
    }
  });

  it("does not write account or application records when verifying identity", async () => {
    const data = await fixture();
    const before = await data.backend.run((ctx) =>
      ctx.db.get("users", data.userA),
    );
    await data
      .identity(data.userA, data.sessionA)
      .mutation(api.account.current, {});
    const after = await data.backend.run((ctx) =>
      ctx.db.get("users", data.userA),
    );
    expect(after).toEqual(before);
    expect(Object.keys(schema.tables).sort()).toEqual([
      "accountDeletionChallenges",
      "accountDeletionJobs",
      "authAccounts",
      "authRateLimits",
      "authRefreshTokens",
      "authSessions",
      "authVerificationCodes",
      "authVerifiers",
      "emailVerificationRateLimits",
      "newAccountSyncSetup",
      "passwordResetRateLimits",
      "pendingEmailVerification",
      "syncConflicts",
      "syncOperationReceipts",
      "syncRateLimits",
      "syncRecords",
      "syncSetupReceipts",
      "syncWorkspaces",
      "users",
    ]);
  });

  it("limits password reset emails to three per account each hour", async () => {
    const backend = convexTest(schema, modules);
    const identifier = "reset@example.com";
    await backend.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { email: identifier });
      await ctx.db.insert("authAccounts", {
        userId,
        provider: "password",
        providerAccountId: identifier,
        emailVerified: identifier,
      });
    });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await backend.mutation(internal.auth.consumePasswordResetRateLimit, { identifier });
    }
    await expect(
      backend.mutation(internal.auth.consumePasswordResetRateLimit, { identifier }),
    ).rejects.toThrow("PASSWORD_RESET_RATE_LIMIT");
  });

      it("links a verified Google login to the existing verified password workspace", async () => {
        const backend = convexTest(schema, modules);
        const owner = await backend.run(async (ctx) => {
          const ownerId = await ctx.db.insert("users", { email: "link@example.com", emailVerificationTime: Date.now() });
          await ctx.db.insert("authAccounts", {
            userId: ownerId, provider: "password", providerAccountId: "link@example.com",
            emailVerified: "link@example.com",
          });
          await ctx.db.insert("syncRecords", {
            ownerId, recordId: "mous9iti_tasks", revision: 1, sequence: 1,
            value: "[\"existing task\"]", deleted: false, operationId: "saved", updatedAt: Date.now(),
          });
          await ctx.db.insert("authVerifiers", { signature: "google-signature" });
          return ownerId;
        });
        await backend.mutation(internal.auth.store, { args: {
          type: "userOAuth", provider: "google", providerAccountId: "google-id",
          profile: { email: "link@example.com", emailVerified: true },
          signature: "google-signature",
        } });
        const google = await backend.run((ctx) => ctx.db.query("authAccounts")
          .withIndex("providerAndAccountId", (q) => q.eq("provider", "google").eq("providerAccountId", "google-id"))
          .unique());
        expect(google?.userId).toBe(owner);
        const records = await backend.run((ctx) => ctx.db.query("syncRecords")
          .withIndex("by_ownerId_and_recordId", (q) => q.eq("ownerId", owner))
          .collect());
        expect(records[0]?.value).toBe("[\"existing task\"]");
      });

      it("links a new password account to Google only after email verification", async () => {
        const backend = convexTest(schema, modules);
        const owner = await backend.run(async (ctx) => {
          const ownerId = await ctx.db.insert("users", { email: "link@example.com", emailVerificationTime: Date.now() });
          await ctx.db.insert("authAccounts", { userId: ownerId, provider: "google", providerAccountId: "google-id" });
          return ownerId;
        });
        const created = await backend.mutation(internal.auth.store, { args: {
          type: "createAccountFromCredentials", provider: "password",
          account: { id: "link@example.com", secret: "a-secure-passphrase" },
          profile: { email: "link@example.com" }, shouldLinkViaEmail: true,
        } });
        if (!created || typeof created !== "object" || !("account" in created)) throw new Error("Account was not created");
        const account = created.account;
        expect(account.userId).not.toBe(owner);
        const markerFor = (userId: typeof owner) => backend.run((ctx) => ctx.db.query("newAccountSyncSetup")
          .withIndex("by_userId", (q) => q.eq("userId", userId)).collect());
        expect(await markerFor(account.userId)).toHaveLength(1);
        await backend.mutation(internal.auth.store, { args: {
          type: "createVerificationCode", accountId: account._id, provider: "resend-email-verification",
          email: "link@example.com", code: "verification-code", expirationTime: Date.now() + 60_000,
          allowExtraProviders: true,
        } });
        const invalid = await backend.mutation(internal.auth.store, { args: {
          type: "verifyCodeAndSignIn", provider: "resend-email-verification",
          params: { email: "link@example.com", code: "wrong-code" },
          generateTokens: false, allowExtraProviders: true,
        } });
        expect(invalid).toBeNull();
        const unverified = await backend.run((ctx) => ctx.db.get("authAccounts", account._id));
        expect(unverified?.userId).not.toBe(owner);
        await backend.mutation(internal.auth.store, { args: {
          type: "verifyCodeAndSignIn", provider: "resend-email-verification",
          params: { email: "link@example.com", code: "verification-code" },
          generateTokens: false, allowExtraProviders: true,
        } });
        const linked = await backend.run((ctx) => ctx.db.get("authAccounts", account._id));
        expect(linked?.userId).toBe(owner);
        expect(linked?.emailVerified).toBe("link@example.com");
        expect(await markerFor(account.userId)).toEqual([]);
        expect(await markerFor(owner)).toEqual([]);
      });

      it("does not automatically merge an existing account with workspace data", async () => {
        const backend = convexTest(schema, modules);
        const { accountId, source } = await backend.run(async (ctx) => {
          const target = await ctx.db.insert("users", { email: "link@example.com", emailVerificationTime: Date.now() });
          await ctx.db.insert("authAccounts", { userId: target, provider: "google", providerAccountId: "google-id" });
          const source = await ctx.db.insert("users", { email: "link@example.com" });
          const accountId = await ctx.db.insert("authAccounts", {
            userId: source, provider: "password", providerAccountId: "link@example.com",
          });
          await ctx.db.insert("syncRecords", {
            ownerId: source, recordId: "mous9iti_tasks", revision: 1, sequence: 1,
            value: "[]", deleted: false, operationId: "saved", updatedAt: Date.now(),
          });
          return { accountId, source };
        });
        await backend.mutation(internal.auth.store, { args: {
          type: "createVerificationCode", accountId, provider: "resend-email-verification",
          email: "link@example.com", code: "verification-code", expirationTime: Date.now() + 60_000,
          allowExtraProviders: true,
        } });
        await expect(backend.mutation(internal.auth.store, { args: {
          type: "verifyCodeAndSignIn", provider: "resend-email-verification",
          params: { email: "link@example.com", code: "verification-code" },
          generateTokens: false, allowExtraProviders: true,
        } })).rejects.toThrow("existing data");
        const account = await backend.run((ctx) => ctx.db.get("authAccounts", accountId));
        expect(account?.userId).toBe(source);
      });

      it("limits verification emails independently of password reset", async () => {
        const backend = convexTest(schema, modules);
        await backend.run(async (ctx) => {
          const userId = await ctx.db.insert("users", { email: "verify@example.com" });
          await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: "verify@example.com", emailVerified: "verify@example.com" });
        });
        for (let attempt = 0; attempt < 3; attempt++) {
          await backend.mutation(internal.auth.consumeVerificationRateLimit, { identifier: "verify@example.com" });
        }
        await expect(backend.mutation(internal.auth.consumeVerificationRateLimit, { identifier: "verify@example.com" }))
          .rejects.toThrow("Too many verification emails");
        await expect(backend.mutation(internal.auth.consumePasswordResetRateLimit, { identifier: "verify@example.com" }))
          .resolves.toBeNull();
      });
});
