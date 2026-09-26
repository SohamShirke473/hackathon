# Backend authentication

The civic API now uses Clerk session authentication. `clerkMiddleware` verifies tokens and `getAuth` supplies the user ID used for every plan, state, source, evidence, message, explanation and run operation. Missing, invalid or pending sessions are rejected with HTTP 401 JSON. Another user's resources return 404. Client-supplied owner headers cannot select an identity.

Configure these server variables privately:

```dotenv
AUTH_MODE=clerk
CLERK_PUBLISHABLE_KEY=pk_test_xxx
CLERK_SECRET_KEY=sk_test_xxx
CLERK_AUTHORIZED_PARTIES=http://localhost:5173,http://localhost:3000
```

`CLERK_AUTHORIZED_PARTIES` accepts exact frontend origins and defaults to `CORS_ORIGIN`. Include deployed origins explicitly. `CLERK_JWT_KEY` optionally supplies the Clerk PEM public key for networkless verification; otherwise the SDK retrieves signing keys. Never put secret keys in browser configuration.

Clients send their current Clerk session token in `Authorization: Bearer <session-token>`, including when reconnecting SSE. Use Clerk session tokens, not API keys or machine tokens. This backend change does not alter the frontend or its configuration.

`/health` and `/ready` remain public. `/api/inngest` uses Inngest's own signing protocol rather than Clerk; production requires Inngest signing/event configuration and must not enable its development mode. The demo `/api/hello` route requires a Clerk session too.

Explicit `AUTH_MODE=local-test` is retained for loopback-only provider checks and is forbidden in production. Local-test plans belong to `local-api-test`; they are not automatically reassigned to any signed-in user. Test-only service/identity injection remains limited to `NODE_ENV=test`.

Run `npm run typecheck -w api`, `npm run lint -w api`, `npm run build -w api` and `npm test -w api`. The Clerk test uses an ephemeral RSA key to exercise the actual installed middleware, including signatures, expiry, allowed origins, pending sessions, and ownership across all civic routes. It does not prove a live Clerk account or the external research providers are configured.

Reference: [Clerk Express middleware](https://clerk.com/docs/reference/express/clerk-middleware) and [getAuth](https://clerk.com/docs/reference/express/get-auth). Earlier root handoff documents describing the Clerk integration as deferred predate this backend-only update.
