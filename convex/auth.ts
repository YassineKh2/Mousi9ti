import Google from "@auth/core/providers/google";
import { Email } from "@convex-dev/auth/providers/Email";
import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalMutation, type ActionCtx } from "./_generated/server";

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

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  signIn: { maxFailedAttempsPerHour: 10 },
  providers: [
    Google({
      allowDangerousEmailAccountLinking: false,
      authorization: {
        params: { scope: "openid email profile", prompt: "select_account" },
      },
    }),
    Password({
      reset: ResendPasswordReset,
      profile(params) {
        return { email: normalizePasswordEmail(params.email) };
      },
      validatePasswordRequirements,
    }),
  ],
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
