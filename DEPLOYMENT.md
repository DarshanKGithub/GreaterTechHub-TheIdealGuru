# Deployment

Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` before packaging. Start the services independently using `npm run start -w @tig/api` and `npm run start -w @tig/web`.

Configure the API from [its environment example](apps/api/.env.example). Set `API_INTERNAL_URL` in the web build to the deployment's API URL including `/api/v1`. Set the exact HTTPS browser origin in `WEB_ORIGIN`. Use distinct secrets for access signing, MFA encryption, gateway API access, webhook verification and private document encryption.

Verify `/api/v1/health/live` and `/api/v1/health/ready` through the web proxy. Use an isolated staging database and verify SMTP delivery, the reviewed question bank, payment webhooks, scanner configuration and coordinated database and document recovery using the [staging runbook](README.md#phase-1-staging-deployment-and-sign-off).

For Neon Postgres, set `DATABASE_URL` to the pooled connection string and `DATABASE_URL_UNPOOLED` to the direct connection string for the same branch and database. The API uses the direct connection for migrations and the pooled connection for requests. Set both variables in the backend host's secret store.

To use the variables pulled by `neon deploy` locally, build the app and run `npm run start:neon -w @tig/api`. This command reads the root `.env.local` or `.env` and starts the API in production mode. Supply the production API settings, including an HTTPS `WEB_ORIGIN`, through the environment or `apps/api/.env`. Check the linked Neon branch before starting because the API applies migrations on startup.

Production release and Docker packaging remain open. Provisioning external infrastructure requires explicit authorization.
