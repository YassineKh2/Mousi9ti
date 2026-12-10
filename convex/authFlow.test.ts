/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

vi.hoisted(() => {
  process.env.RESEND_API_KEY = "test-key";
  process.env.RESEND_FROM = "Mousi9ti <test@example.com>";
  process.env.CONVEX_SITE_URL = "https://test.convex.site";
  process.env.SITE_URL = "https://example.com";
});

const modules = import.meta.glob("./**/*.ts");

afterEach(() => vi.unstubAllGlobals());

describe("password verification flow", () => {
  it("sends a code, rejects an invalid code, and signs in after verification", async () => {
    const key = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    );
    const bytes = new Uint8Array(await crypto.subtle.exportKey("pkcs8", key.privateKey));
    const encoded = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
    process.env.JWT_PRIVATE_KEY = `-----BEGIN PRIVATE KEY-----\n${encoded.match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----`;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const backend = convexTest(schema, modules);
    const email = "test@example.com";
    const signup = await backend.action(api.auth.signIn, {
      provider: "password", params: { flow: "signUp", email, password: "a-secure-passphrase" },
    });
    expect(signup.tokens).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
    const request = fetchMock.mock.calls[0][1];
    if (!request) throw new Error("Missing email request");
    const body = JSON.parse(String(request.body)) as { to: string[]; text: string };
    expect(body.to).toEqual([email]);
    const code = body.text.match(/\b[0-9a-f]{32}\b/)?.[0];
    expect(code).toBeDefined();
    await expect(backend.action(api.auth.signIn, {
      provider: "password", params: { flow: "email-verification", email, code: "wrong-code" },
    })).rejects.toThrow("Could not verify code");
    const verified = await backend.action(api.auth.signIn, {
      provider: "password", params: { flow: "email-verification", email, code },
    });
    expect(verified.tokens?.token).toBeTruthy();
    const token = verified.tokens?.token;
    if (!token) throw new Error("Missing verified token");
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { sub: string };
    const signedIn = backend.withIdentity({
      subject: payload.sub, issuer: "https://test.convex.site",
      tokenIdentifier: `https://test.convex.site|${payload.sub}`,
    });
    fetchMock.mockClear();
    await signedIn.action(api.auth.signIn, { provider: "password", params: { flow: "reset", email } });
    const changeRequest = fetchMock.mock.calls[0]?.[1];
    if (!changeRequest) throw new Error("Missing password change email");
    const changeBody = JSON.parse(String(changeRequest.body)) as { text: string };
    const changeCode = changeBody.text.match(/\b[0-9a-f]{32}\b/)?.[0];
    expect(changeCode).toBeDefined();
    const changed = await signedIn.action(api.auth.signIn, { provider: "password", params: {
      flow: "reset-verification", email, code: changeCode, newPassword: "a-different-secure-passphrase",
    } });
    expect(changed.tokens?.token).toBeTruthy();
    await expect(backend.action(api.auth.signIn, {
      provider: "password", params: { flow: "signIn", email, password: "a-secure-passphrase" },
    })).rejects.toThrow();
    const newLogin = await backend.action(api.auth.signIn, {
      provider: "password", params: { flow: "signIn", email, password: "a-different-secure-passphrase" },
    });
    expect(newLogin.tokens?.token).toBeTruthy();

    const googleOwner = await backend.run(async (ctx) => {
      const ownerId = await ctx.db.insert("users", { email: "google@example.com", emailVerificationTime: Date.now() });
      await ctx.db.insert("authAccounts", { userId: ownerId, provider: "google", providerAccountId: "google-id" });
      await ctx.db.insert("syncRecords", {
        ownerId, recordId: "mous9iti_tasks", revision: 1, sequence: 1,
        value: "[\"saved task\"]", deleted: false, operationId: "saved", updatedAt: Date.now(),
      });
      return ownerId;
    });
    fetchMock.mockClear();
    await backend.action(api.auth.signIn, {
      provider: "password", params: {
        flow: "signUp", email: "google@example.com", password: "a-secure-passphrase",
      },
    });
    const verificationRequest = fetchMock.mock.calls[0]?.[1];
    if (!verificationRequest) throw new Error("Missing email request");
    const verificationBody = JSON.parse(String(verificationRequest.body)) as { text: string };
    const googleCode = verificationBody.text.match(/\b[0-9a-f]{32}\b/)?.[0];
    expect(googleCode).toBeDefined();
    const linked = await backend.action(api.auth.signIn, {
      provider: "password", params: {
        flow: "email-verification", email: "google@example.com", code: googleCode,
      },
    });
    expect(linked.tokens?.token).toBeTruthy();
    const passwordAccount = await backend.run((ctx) => ctx.db.query("authAccounts")
      .withIndex("providerAndAccountId", (q) =>
        q.eq("provider", "password").eq("providerAccountId", "google@example.com"))
      .unique());
    expect(passwordAccount?.userId).toBe(googleOwner);
    const records = await backend.run((ctx) => ctx.db.query("syncRecords")
      .withIndex("by_ownerId_and_recordId", (q) => q.eq("ownerId", googleOwner))
      .collect());
    expect(records[0]?.value).toBe("[\"saved task\"]");

    await backend.run(async (ctx) => {
      const ownerId = await ctx.db.insert("users", { email: "reset@example.com", emailVerificationTime: Date.now() });
      await ctx.db.insert("authAccounts", { userId: ownerId, provider: "google", providerAccountId: "reset-google-id" });
    });
    await backend.action(api.auth.signIn, {
      provider: "password", params: {
        flow: "signUp", email: "reset@example.com", password: "a-secure-passphrase",
      },
    });
    fetchMock.mockClear();
    await expect(backend.action(api.auth.signIn, {
      provider: "password", params: { flow: "reset", email: "reset@example.com" },
    })).rejects.toThrow("Verify the email address");
    expect(fetchMock).not.toHaveBeenCalled();
    await backend.action(api.auth.signIn, {
      provider: "password", params: { flow: "email-verification", email: "reset@example.com" },
    });
    const verifyRequest = fetchMock.mock.calls[0]?.[1];
    if (!verifyRequest) throw new Error("Missing verification email");
    const verifyBody = JSON.parse(String(verifyRequest.body)) as { text: string };
    const verifyCode = verifyBody.text.match(/\b[0-9a-f]{32}\b/)?.[0];
    expect(verifyCode).toBeDefined();
    await backend.action(api.auth.signIn, {
      provider: "password", params: {
        flow: "email-verification", email: "reset@example.com", code: verifyCode,
      },
    });
    fetchMock.mockClear();
    await backend.action(api.auth.signIn, {
      provider: "password", params: { flow: "reset", email: "reset@example.com" },
    });
    const resetRequest = fetchMock.mock.calls[0]?.[1];
    if (!resetRequest) throw new Error("Missing reset email");
    const resetBody = JSON.parse(String(resetRequest.body)) as { text: string };
    const resetCode = resetBody.text.match(/\b[0-9a-f]{32}\b/)?.[0];
    expect(resetCode).toBeDefined();
    const reset = await backend.action(api.auth.signIn, {
      provider: "password", params: {
        flow: "reset-verification", email: "reset@example.com", code: resetCode,
        newPassword: "a-new-secure-passphrase",
      },
    });
    expect(reset.tokens?.token).toBeTruthy();
  });
});
