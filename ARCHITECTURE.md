# Architecture

The Ideal Guru is an npm workspace. The Next.js App Router in `apps/web` serves public pages and account workspaces. It proxies same-origin `/api/v1` requests to the Express API in `apps/api`. `packages/contracts` contains the TypeScript types used across the two applications.

The API is a modular monolith. Express routers enforce authentication, role and input checks. Domain services own workflows and resource-level authorization. PostgreSQL transactions and constraints enforce capacity, credit deduction, payment reconciliation, and other invariants. Database access and versioned migrations live in `apps/api/src/db`.

Checkout verifies signed payment events and applies settlement in a transaction. The notification service accepts the caller's transaction so a support reply or membership activation and its in-app notification commit together. Outgoing authentication email runs through the configured SMTP adapter. Education Visa document storage and scanning have separately configured adapters.

See the [development plan](Plan.md) for module boundaries and the [implementation status](IMPLEMENTATION_STATUS.md) for the MongoDB transition and remaining services.
