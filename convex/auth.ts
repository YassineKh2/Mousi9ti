import Google from "@auth/core/providers/google";
import { Email } from "@convex-dev/auth/providers/Email";
import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import { env } from "./_generated/server";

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
  async sendVerificationRequest({ identifier, provider, token }) {
    if (!provider.apiKey || !provider.from) {
      throw new Error("Password reset email is not configured for this deployment.");
    }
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
