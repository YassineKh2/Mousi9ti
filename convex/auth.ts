import Google from "@auth/core/providers/google";
import type { GoogleProfile } from "@auth/core/providers/google";
import { Email } from "@convex-dev/auth/providers/Email";
import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalMutation, type ActionCtx, type MutationCtx } from "./_generated/server";
import { consumeNewAccountMarker } from "./lib/newAccountSetup";

export function normalizePasswordEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ConvexError("Enter a valid email address.");
  }
  return email;
}

export function validatePasswordRequirements(password: string) {
  if (password.length < 12 || password.length > 128) {
    throw new ConvexError("Password must be between 12 and 128 characters.");
  }
}

export function verifiedGoogleProfile(profile: GoogleProfile) {
  if (profile.email_verified !== true) {
    throw new Error("Google email address is not verified.");
  }
  return {
    id: profile.sub,
    name: profile.name,
    email: normalizePasswordEmail(profile.email),
    image: profile.picture,
    emailVerified: true,
  };
}

const ResendPasswordReset = Email({
  id: "resend-password-reset",
  apiKey: env.RESEND_API_KEY,
  from: env.RESEND_FROM,
  maxAge: 15 * 60,
  async generateVerificationToken() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  },
  async sendVerificationRequest({ identifier, provider, token }, ctx?: ActionCtx) {
    if (!provider.apiKey || !provider.from) {
      throw new Error("Password reset email is not configured for this deployment.");
    }
    if (!ctx) throw new Error("Password reset rate limiter is unavailable.");
    await ctx.runMutation(internal.auth.consumePasswordResetRateLimit, { identifier });
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: provider.from,
        to: [identifier],
        subject: "Reset your Mousi9ti password",
        text: `Your Mousi9ti password reset code is:\n\n${token}\n\nThis code expires in 15 minutes. If you did not request a reset, you can ignore this email.`,
      }),
    });
    if (!response.ok) {
      throw new Error("Password reset email could not be sent.");
    }
  },
});

const ResendEmailVerification = Email({
  id: "resend-email-verification",
  apiKey: env.RESEND_API_KEY,
  from: env.RESEND_FROM,
  maxAge: 15 * 60,
  async generateVerificationToken() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  },
  async sendVerificationRequest({ identifier, provider, token }, ctx?: ActionCtx) {
    if (!provider.apiKey || !provider.from) {
      throw new Error("Verification email is not configured for this deployment.");
    }
    if (!ctx) throw new Error("Verification email rate limiter is unavailable.");
    await ctx.runMutation(internal.auth.consumeVerificationRateLimit, { identifier });
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: provider.from,
        to: [identifier],
        subject: "Verify your Mousi9ti email address",
        text: `Your Mousi9ti verification code is:\n\n${token}\n\nThis code expires in 15 minutes. If you did not request it, you can ignore this email.`,
      }),
    });
    if (!response.ok) throw new Error("Verification email could not be sent.");
  },
});

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  signIn: { maxFailedAttempsPerHour: 10 },
  callbacks: {
    async beforeSessionCreation(ctx, { userId }) {
      const db = (ctx as MutationCtx).db;
      const job = await db.query("accountDeletionJobs")
        .withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
      if (job) throw new ConvexError("Account deletion is in progress.");
    },
    async createOrUpdateUser(ctx, { existingUserId, type, provider, profile }) {
      const db = (ctx as MutationCtx).db;
      if (existingUserId) {
        const job = await db.query("accountDeletionJobs")
          .withIndex("by_userId", (q) => q.eq("userId", existingUserId)).unique();
        if (job) throw new ConvexError("Account deletion is in progress.");
      }
      const email = typeof profile.email === "string"
        ? normalizePasswordEmail(profile.email)
        : undefined;
      const verified = profile.emailVerified === true;
      let userId = existingUserId;
      const pending = existingUserId && type === "verification" && verified
        ? await db.query("pendingEmailVerification")
          .withIndex("by_userId", (q) => q.eq("userId", existingUserId))
          .unique()
        : null;
      if (email && verified && (type === "oauth" || type === "verification")) {
        const matches = await db.query("users")
          .withIndex("email", (q) => q.eq("email", email))
          .filter((q) => q.neq(q.field("emailVerificationTime"), undefined))
          .take(3);
        const others = matches.filter((user) => user._id !== existingUserId);
        if (others.length > 1) throw new ConvexError("Multiple verified accounts need manual review.");
        const target = others[0];
        if (target) {
          const job = await db.query("accountDeletionJobs")
            .withIndex("by_userId", (q) => q.eq("userId", target._id)).unique();
          if (job) throw new ConvexError("Account deletion is in progress.");
        }
        if (target && !existingUserId && provider.id === "google") {
          userId = target._id;
        } else if (target && existingUserId && type === "verification") {
          const source = await db.get("users", existingUserId);
          const accounts = await db.query("authAccounts")
            .withIndex("userIdAndProvider", (q) => q.eq("userId", existingUserId))
            .take(2);
          const sessions = await db.query("authSessions")
            .withIndex("userId", (q) => q.eq("userId", existingUserId))
            .take(1);
          const records = await db.query("syncRecords")
            .withIndex("by_ownerId_and_recordId", (q) => q.eq("ownerId", existingUserId))
            .take(1);
          const conflicts = await db.query("syncConflicts")
            .withIndex("by_ownerId_and_archivedAt", (q) => q.eq("ownerId", existingUserId))
            .take(1);
          const workspace = await db.query("syncWorkspaces")
            .withIndex("by_ownerId", (q) => q.eq("ownerId", existingUserId))
            .take(1);
          const receipts = await db.query("syncOperationReceipts")
            .withIndex("by_ownerId_and_operationId", (q) => q.eq("ownerId", existingUserId))
            .take(1);
          const setups = await db.query("syncSetupReceipts")
            .withIndex("by_ownerId_and_setupId", (q) => q.eq("ownerId", existingUserId))
            .take(1);
          if (!source || !pending || source.emailVerificationTime || accounts.length !== 1 ||
              sessions.length || records.length || conflicts.length || workspace.length || receipts.length || setups.length) {
            throw new ConvexError("These accounts have existing data and need manual review before linking.");
          }
          userId = target._id;
          await consumeNewAccountMarker({ db }, existingUserId);
          await db.delete("users", existingUserId);
        }
      }
      const update = {
        ...(email ? { email } : {}),
        ...(verified ? { emailVerificationTime: Date.now() } : {}),
        ...(typeof profile.name === "string" ? { name: profile.name } : {}),
        ...(typeof profile.image === "string" ? { image: profile.image } : {}),
      };
      if (pending) await db.delete("pendingEmailVerification", pending._id);
      if (userId) {
        await db.patch("users", userId, update);
        return userId;
      }
      const created = await db.insert("users", update);
      await db.insert("newAccountSyncSetup", { userId: created });
      if (type === "credentials") await db.insert("pendingEmailVerification", { userId: created });
      return created;
    },
  },
  providers: [
    Google({
      allowDangerousEmailAccountLinking: false,
      profile: verifiedGoogleProfile,
      authorization: {
        params: { scope: "openid email profile", prompt: "select_account" },
      },
    }),
    Password({
      reset: ResendPasswordReset,
      verify: ResendEmailVerification,
      profile(params) {
        return { email: normalizePasswordEmail(params.email) };
      },
      validatePasswordRequirements,
    }),
  ],
});

export const consumeVerificationRateLimit = internalMutation({
  args: { identifier: v.string() },
  returns: v.null(),
  handler: async (ctx, { identifier }) => {
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) =>
        q.eq("provider", "password").eq("providerAccountId", identifier),
      )
      .unique();
    if (!account) throw new ConvexError("Verification account is unavailable.");
    const now = Date.now();
    const existing = await ctx.db.query("emailVerificationRateLimits")
      .withIndex("by_accountId", (q) => q.eq("accountId", account._id))
      .unique();
    if (!existing || now - existing.windowStartedAt >= 60 * 60 * 1000) {
      if (existing) {
        await ctx.db.patch("emailVerificationRateLimits", existing._id, { windowStartedAt: now, count: 1 });
      } else {
        await ctx.db.insert("emailVerificationRateLimits", { accountId: account._id, windowStartedAt: now, count: 1 });
      }
    } else {
      if (existing.count >= 3) throw new ConvexError("Too many verification emails requested. Try again later.");
      await ctx.db.patch("emailVerificationRateLimits", existing._id, { count: existing.count + 1 });
    }
    return null;
  },
});

const PASSWORD_RESET_LIMIT_PER_HOUR = 3;
const PASSWORD_RESET_WINDOW_MS = 60 * 60 * 1000;

export const consumePasswordResetRateLimit = internalMutation({
  args: { identifier: v.string() },
  returns: v.null(),
  handler: async (ctx, { identifier }) => {
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) =>
        q.eq("provider", "password").eq("providerAccountId", identifier),
      )
      .unique();
    if (!account) throw new ConvexError("Password reset account is unavailable.");
    if (!account.emailVerified) throw new ConvexError("Verify the email address before resetting the password.");

    const now = Date.now();
    const existing = await ctx.db
      .query("passwordResetRateLimits")
      .withIndex("by_accountId", (q) => q.eq("accountId", account._id))
      .unique();
    if (!existing || now - existing.windowStartedAt >= PASSWORD_RESET_WINDOW_MS) {
      if (existing) {
        await ctx.db.patch("passwordResetRateLimits", existing._id, {
          windowStartedAt: now,
          count: 1,
        });
      } else {
        await ctx.db.insert("passwordResetRateLimits", {
          accountId: account._id,
          windowStartedAt: now,
          count: 1,
        });
      }
      return null;
    }

    if (existing.count >= PASSWORD_RESET_LIMIT_PER_HOUR) {
      const minutesLeft = Math.max(
        1,
        Math.ceil(
          (existing.windowStartedAt + PASSWORD_RESET_WINDOW_MS - now) / 60_000,
        ),
      );
      throw new ConvexError(
        `PASSWORD_RESET_RATE_LIMIT: Too many password reset emails were requested. Try again in about ${minutesLeft} minutes.`,
      );
    }
    await ctx.db.patch("passwordResetRateLimits", existing._id, {
      count: existing.count + 1,
    });
    return null;
  },
});
