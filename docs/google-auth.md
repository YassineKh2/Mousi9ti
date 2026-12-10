# Optional Google Authentication

## State and Gate

Google and email/password Convex Auth are implemented, but disabled unless both of these are true:

- `VITE_ACCOUNTS_ENABLED=true`
- `VITE_CONVEX_URL` is a valid Convex HTTPS deployment URL (HTTP loopback is accepted for local development).

The Account tab is shown in Studio Settings only under this explicit gate. Without it, the original four-tab settings UI is retained and the app runs locally. No credentials or deployment are configured in this repository. Do not set the flag in production until a real login has been verified.

Sign-in alone only authenticates. It does not choose an account workspace, turn on sync, download app data, or migrate guest data. Authentication tokens remain under Convex Auth's supported `sessionStorage` integration, separate from the app's localStorage backups.

## Email and Password

The Account panel supports separate **Create account** and **Sign in** flows. Email is trimmed and lowercased server-side. Passwords use Convex Auth's default Scrypt hashing; the backend enforces 12–128 characters, and the browser form applies the same length limits. Passwords are sent only to Convex Auth through its supported sign-in action and are never written to application localStorage.

Password signup and sign-in require email verification. Resend sends a code valid for 15 minutes; until Resend is configured, password signup cannot be completed. Unverified password accounts are prompted for a code when signing in. Password reset also uses Resend and requires the email to be verified first; the reset screen offers a verification option.

### Resend Email Setup

1. Create a Resend account and verify a sender domain. Configure the domain's SPF/DKIM records as Resend instructs.
2. Create a Resend API key with permission to send from that verified sender.
3. In the Convex dashboard for the selected development deployment, set `RESEND_API_KEY` to that secret and `RESEND_FROM` to a sender such as `Mousi9ti <support@your-verified-domain>`.
4. Do not put either value in `.env.local`, any `VITE_` variable, source control, or chat. These values are consumed only by `convex/auth.ts` on the server.
5. Test password signup and enter the verification code. Also test **Forgot password**, then enter its code with a new password. Codes expire after 15 minutes. The reset request response is generic and does not confirm whether the email belongs to an account.

No Resend account, API key, sender domain, or credentials are configured in this repository. Requests fail safely with a setup-related error until the two Convex variables are set. No test email has been sent.

When a user adds Google sign-in with the same verified email as an existing password account, it uses the existing account and workspace. Conversely, a new password account is linked to the existing Google account only after the email code is verified. Google profiles without a verified email are rejected. The automatic link is limited to a new, empty account; existing accounts with separate data are not merged automatically. This does not migrate browser-local data or pending changes.

## Account Security and Deletion

Signed-in users with a password can change it from Account settings using a Resend email code. Google-only accounts have no Mousi9ti password to change. Changing a password invalidates other sessions.

The Account settings danger zone requires an emailed code and a typed confirmation before deletion. Once accepted, account access is blocked immediately and background cleanup removes the account, all linked sign-in methods, sessions, and synced data. Cleanup is retried in the background. The Google account itself is unaffected. Local copies and unsynced changes on this and other devices are not deleted and can no longer sync to the deleted account; export a local backup first if needed.

## Development Setup

1. Select an approved DEVELOPMENT Convex project with `npm run convex:dev`. Do not select production or an unrelated populated deployment.
2. In the Convex dashboard, set `SITE_URL` to the exact frontend origin. `npm run dev` uses `http://localhost:3000`; the provided dev task may use `http://localhost:3001`.
3. Configure Google Auth Platform in a Google Cloud project. For a public app use an External audience, and add test users while the consent screen is in testing mode.
4. Create an OAuth client of type **Web application**. Add the exact localhost origin (without a path) to Authorized JavaScript origins.
5. The redirect URI is the selected Convex deployment's actual HTTP Actions URL plus `/api/auth/callback/google`. Obtain the host from the Convex dashboard; it is not guessed or configured here. For example, if the dashboard shows `https://<deployment>.convex.site`, register `https://<deployment>.convex.site/api/auth/callback/google`.
6. In that Convex deployment's environment variables set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`. Do not put the client secret in a `VITE_` variable.
7. Run `npm run auth:keys` locally and privately. Copy `JWT_PRIVATE_KEY` and `JWKS` into that Convex deployment's environment settings. The command prints secrets; do not paste them into chat or commit its output.
8. In ignored `.env.local`, set `VITE_CONVEX_URL` to the dashboard's `.cloud` deployment URL and `VITE_ACCOUNTS_ENABLED=true`, then restart Vite.

Google scopes are limited to `openid email profile`. No Drive, Gmail, Calendar, or other Google API access is requested. Use separate Google OAuth clients and Convex deployments for development and production. No production setup or deployment has been performed.

## Session and Identity

Backend authorization derives the Convex Auth user from the verified identity. The stable owner key used for account-local storage is server-derived `users._id`, not email or session ID. Sync functions also derive this owner server-side; callers cannot specify another owner.

On sign-out, the active account cache remains the local-only workspace; sync is stopped and its pending queue is retained across browser restart. The remembered local workspace selector is not auth evidence. If a different Google account is verified, the prior workspace is hidden and the app asks before switching to the new account's local/remote data. Account caches and outboxes are namespaced by owner, but remain in this browser's localStorage. The Account UI is gated and should be tested on a non-shared browser profile.


## Verification

`npm run test:auth` tests authentication, linking, and ownership in Convex's emulator. `npm run test:accounts` tests UI boundaries with mocked provider responses. These tests are not real provider flows. Live Google login, verification email delivery, account creation/sign-in, callback/JWKS validation, and sign-out require the manual Convex/Google/Resend configuration above and remain unverified until run against a development deployment.
