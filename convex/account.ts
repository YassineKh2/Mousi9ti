import { ConvexError, v } from "convex/values";
import { action, env, internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { consumeNewAccountMarker } from "./lib/newAccountSetup";
import { enforceSyncRateLimit } from "./lib/rateLimit";
import { requireAccount } from "./lib/requireAccount";

export const current = mutation({
  args: {},
  returns: v.object({
    ownerId: v.id("users"),
    email: v.union(v.string(), v.null()),
    name: v.union(v.string(), v.null()),
    hasPassword: v.boolean(),
  }),
  handler: async (ctx) => {
    const { ownerId, user } = await requireAccount(ctx);
    await enforceSyncRateLimit(ctx, ownerId, "read");
    const password = await ctx.db.query("authAccounts")
      .withIndex("userIdAndProvider", (q) => q.eq("userId", ownerId).eq("provider", "password"))
      .first();
    return { ownerId, email: user.email ?? null, name: user.name ?? null, hasPassword: Boolean(password) };
  },
});

async function hashCode(code: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const requestDeletionCode = action({
  args: {},
  returns: v.null(),
  handler: async (ctx): Promise<null> => {
    if (!env.RESEND_API_KEY || !env.RESEND_FROM) {
      throw new ConvexError("Account deletion email is not configured.");
    }
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const code = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    const email: string = await ctx.runMutation(internal.account.createDeletionChallenge, {
      codeHash: await hashCode(code),
    });
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.RESEND_FROM, to: [email], subject: "Confirm Mousi9ti account deletion",
        text: `Your account deletion code is:\n\n${code}\n\nThis code expires in 15 minutes. It permanently deletes your account, linked sign-ins and synced data. If you did not request this, do not share the code.`,
      }),
    });
    if (!response.ok) throw new ConvexError("Could not send the deletion confirmation email.");
    return null;
  },
});

export const createDeletionChallenge = internalMutation({
  args: { codeHash: v.string() },
  returns: v.string(),
  handler: async (ctx, { codeHash }) => {
    const { ownerId, user, session } = await requireAccount(ctx);
    if (!user.email || !user.emailVerificationTime) throw new ConvexError("A verified email is required.");
    const previous = await ctx.db.query("accountDeletionChallenges")
      .withIndex("by_userId", (q) => q.eq("userId", ownerId)).unique();
    const now = Date.now();
    const sameWindow = previous && now - previous.windowStartedAt < 60 * 60 * 1000;
    if (sameWindow && previous.requestCount >= 3) throw new ConvexError("Too many deletion emails. Try again later.");
    const challenge = {
      userId: ownerId, sessionId: session._id, codeHash, expiresAt: now + 15 * 60 * 1000,
      attempts: 0, windowStartedAt: sameWindow ? previous.windowStartedAt : now,
      requestCount: sameWindow ? previous.requestCount + 1 : 1,
    };
    if (previous) await ctx.db.replace("accountDeletionChallenges", previous._id, challenge);
    else await ctx.db.insert("accountDeletionChallenges", challenge);
    return user.email;
  },
});

export const confirmDeletion = action({
  args: { code: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { code }): Promise<boolean> => {
    if (!/^[0-9a-f]{32}$/i.test(code)) throw new ConvexError("Enter the complete deletion code.");
    return await ctx.runMutation(internal.account.acceptDeletion, { codeHash: await hashCode(code.toLowerCase()) });
  },
});

export const acceptDeletion = internalMutation({
  args: { codeHash: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { codeHash }) => {
    const { ownerId, session } = await requireAccount(ctx);
    const challenge = await ctx.db.query("accountDeletionChallenges")
      .withIndex("by_userId", (q) => q.eq("userId", ownerId)).unique();
    if (!challenge || challenge.sessionId !== session._id || challenge.expiresAt <= Date.now() ||
        challenge.attempts >= 5) return false;
    if (challenge.codeHash !== codeHash) {
      await ctx.db.patch("accountDeletionChallenges", challenge._id, { attempts: challenge.attempts + 1 });
      return false;
    }
    await ctx.db.insert("accountDeletionJobs", { userId: ownerId });
    await ctx.scheduler.runAfter(0, internal.account.processDeletion, { userId: ownerId });
    return true;
  },
});

export const processDeletion = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const job = await ctx.db.query("accountDeletionJobs")
      .withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
    if (!job) return null;
    const next = async () => { await ctx.scheduler.runAfter(0, internal.account.processDeletion, { userId }); };

    const records = await ctx.db.query("syncRecords").withIndex("by_ownerId_and_recordId", (q) => q.eq("ownerId", userId)).take(5);
    if (records.length) {
      for (const row of records) await ctx.db.delete("syncRecords", row._id);
      await next(); return null;
    }
    const conflicts = await ctx.db.query("syncConflicts").withIndex("by_ownerId_and_archivedAt", (q) => q.eq("ownerId", userId)).take(5);
    if (conflicts.length) {
      for (const row of conflicts) await ctx.db.delete("syncConflicts", row._id);
      await next(); return null;
    }
    const receipts = await ctx.db.query("syncOperationReceipts").withIndex("by_ownerId_and_operationId", (q) => q.eq("ownerId", userId)).take(100);
    if (receipts.length) {
      for (const row of receipts) await ctx.db.delete("syncOperationReceipts", row._id);
      await next(); return null;
    }
    const setups = await ctx.db.query("syncSetupReceipts").withIndex("by_ownerId_and_setupId", (q) => q.eq("ownerId", userId)).take(100);
    if (setups.length) {
      for (const row of setups) await ctx.db.delete("syncSetupReceipts", row._id);
      await next(); return null;
    }
    const session = await ctx.db.query("authSessions").withIndex("userId", (q) => q.eq("userId", userId)).first();
    if (session) {
      const tokens = await ctx.db.query("authRefreshTokens").withIndex("sessionId", (q) => q.eq("sessionId", session._id)).take(100);
      const verifiers = await ctx.db.query("authVerifiers").withIndex("sessionId", (q) => q.eq("sessionId", session._id)).take(100);
      for (const row of tokens) await ctx.db.delete("authRefreshTokens", row._id);
      for (const row of verifiers) await ctx.db.delete("authVerifiers", row._id);
      if (tokens.length < 100 && verifiers.length < 100) await ctx.db.delete("authSessions", session._id);
      await next(); return null;
    }
    const account = await ctx.db.query("authAccounts").withIndex("userIdAndProvider", (q) => q.eq("userId", userId)).first();
    if (account) {
      const codes = await ctx.db.query("authVerificationCodes").withIndex("accountId", (q) => q.eq("accountId", account._id)).take(100);
      for (const row of codes) await ctx.db.delete("authVerificationCodes", row._id);
      if (codes.length < 100) {
        const resetLimits = await ctx.db.query("passwordResetRateLimits").withIndex("by_accountId", (q) => q.eq("accountId", account._id)).collect();
        const verifyLimits = await ctx.db.query("emailVerificationRateLimits").withIndex("by_accountId", (q) => q.eq("accountId", account._id)).collect();
        for (const row of resetLimits) await ctx.db.delete("passwordResetRateLimits", row._id);
        for (const row of verifyLimits) await ctx.db.delete("emailVerificationRateLimits", row._id);
        await ctx.db.delete("authAccounts", account._id);
      }
      await next(); return null;
    }
    const workspace = await ctx.db.query("syncWorkspaces").withIndex("by_ownerId", (q) => q.eq("ownerId", userId)).collect();
    const limits = await ctx.db.query("syncRateLimits").withIndex("by_ownerId_and_kind", (q) => q.eq("ownerId", userId)).collect();
    const pending = await ctx.db.query("pendingEmailVerification").withIndex("by_userId", (q) => q.eq("userId", userId)).collect();
    const challenges = await ctx.db.query("accountDeletionChallenges").withIndex("by_userId", (q) => q.eq("userId", userId)).collect();
    await consumeNewAccountMarker(ctx, userId);
    const user = await ctx.db.get("users", userId);
    if (user?.email) {
      const usersWithEmail = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", user.email)).take(2);
      if (usersWithEmail.length === 1) {
        const authLimits = await ctx.db.query("authRateLimits")
          .withIndex("identifier", (q) => q.eq("identifier", user.email!)).collect();
        for (const row of authLimits) await ctx.db.delete("authRateLimits", row._id);
      }
    }
    for (const row of workspace) await ctx.db.delete("syncWorkspaces", row._id);
    for (const row of limits) await ctx.db.delete("syncRateLimits", row._id);
    for (const row of pending) await ctx.db.delete("pendingEmailVerification", row._id);
    for (const row of challenges) await ctx.db.delete("accountDeletionChallenges", row._id);
    await ctx.db.delete("users", userId);
    await ctx.db.delete("accountDeletionJobs", job._id);
    return null;
  },
});

export const retryDeletions = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const jobs = await ctx.db.query("accountDeletionJobs").take(100);
    for (const job of jobs) await ctx.scheduler.runAfter(0, internal.account.processDeletion, { userId: job.userId });
    return null;
  },
});
