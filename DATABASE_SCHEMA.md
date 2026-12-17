# Database schema

The current system of record is PostgreSQL. The migration runner applies versioned changes transactionally and records each applied version in `schema_migrations`. The running API sets the PostgreSQL connection through `DATABASE_URL`.

| Domain | Principal tables |
| --- | --- |
| Identity | `users`, `auth_sessions`, `mfa_challenges`, `mfa_recovery_codes`, `mfa_audit`, `role_audit` |
| Onboarding and commerce | `exam_versions`, `exam_attempts`, `quotes`, `orders`, `payments`, `refunds`, `memberships`, `resumes` |
| Support | `support_tickets`, `support_messages` |
| In-app notification center | `notifications` |
| Program registration | `student_registrations` |

Migration 22 adds the support and notification tables. Ticket creation uses a unique key scoped to the owner for safe retries. Messages have a stable sequence for conversation pagination. Notification reads use account-scoped indexes. Migration 23 adds an encrypted challenge field, hashed recovery codes, and MFA audit events. Migration 24 adds the account enrollment flag and the active-session lookup index, including for databases that already applied migration 23.

Migration 25 adds `notification_preferences`. Accounts without a preference row receive both in-app support and membership updates by default.

Migration 26 adds homepage announcement drafts and their published snapshots. Migration 27 adds live sessions linked to teaching classes, with absolute start and end times, revisions, and optional cancellation timestamps.

Migration 31 adds public student program registrations with generated registration numbers. Administrator list, Excel, and PDF exports read the current records from PostgreSQL.

See the [migration registry](apps/api/src/db/database.ts) for the learning, teaching and career schemas. Keep migrated environments aligned with the API revision and rehearse recovery of the database and private documents together.
