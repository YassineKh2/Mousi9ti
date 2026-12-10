/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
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
      ).toEqual({ ownerId: data.userA, email: "a@example.com", name: "Account A" });
    expect(
      await data
        .identity(data.userB, data.sessionB)
        .mutation(api.account.current, {}),
      ).toEqual({ ownerId: data.userB, email: "b@example.com", name: "Account B" });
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
      "authAccounts",
      "authRateLimits",
      "authRefreshTokens",
      "authSessions",
      "authVerificationCodes",
      "authVerifiers",
      "emailVerificationRateLimits",
      "passwordResetRateLimits",
      "pendingEmailVerification",
      "syncConflicts",
      "syncOperationReceipts",
      "syncRateLimits",
      "syncRecords",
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
