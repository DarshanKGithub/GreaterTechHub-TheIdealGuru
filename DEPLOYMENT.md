# Deployment

Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` before packaging. Start the services independently using `npm run start -w @tig/api` and `npm run start -w @tig/web`.

Configure the API from [its environment example](apps/api/.env.example). Set `API_INTERNAL_URL` in the web build to the deployment's API URL including `/api/v1`. Set the exact HTTPS browser origin in `WEB_ORIGIN`. Use distinct secrets for access signing, MFA encryption, gateway API access, webhook verification and private document encryption.

Verify `/api/v1/health/live` and `/api/v1/health/ready` through the web proxy. Use an isolated staging database and verify SMTP delivery, the reviewed question bank, payment webhooks, scanner configuration and coordinated database and document recovery using the [staging runbook](README.md#phase-1-staging-deployment-and-sign-off).

Production release and Docker packaging remain open. Provisioning external infrastructure requires explicit authorization.
