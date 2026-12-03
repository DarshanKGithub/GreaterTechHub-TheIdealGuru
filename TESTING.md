# Testing

Run `npm run lint`, `npm run typecheck`, and `npm test` from the repository root. Set `TEST_DATABASE_URL` to an isolated PostgreSQL environment before running the workspace integration tests.

For Playwright, build both apps with a loopback `API_INTERNAL_URL`, install Chromium with `npx playwright install chromium`, and run `npm run test:e2e`. You can point `TIG_E2E_BROWSER_EXECUTABLE` to a compatible local Chromium browser. The test fixture creates and removes dedicated schemas and runs its own local API, web and email services. CI uses PostgreSQL 17.

When the development servers are already running, build with a different loopback `API_INTERNAL_URL` and set `TIG_E2E_WEB_PORT` to another free port before running the browser suite. The fixture reads the API port from the built Next.js rewrite.

The new API coverage exercises restricted first-time MFA enrollment, TOTP replay and one-time recovery, password re-verification, session ownership and revocation, duplicate ticket creation, illegal ticket transitions, cross-account ticket access, private note filtering and notification ownership. The new browser journey covers the support conversation, enrollment QR and recovery screen, the resulting student notification, remote session revocation and password changes.

Coverage and verification results are recorded in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). External payment delivery, SMTP, scanner and hosting acceptance follow the [staging runbook](README.md#phase-1-staging-deployment-and-sign-off).
