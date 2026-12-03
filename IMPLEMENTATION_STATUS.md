# The Ideal Guru implementation status

## Repository baseline

The application uses Next.js App Router, TypeScript, Express, shared workspace contracts, and PostgreSQL. The repository includes migration, checkout, email and browser-test infrastructure. See [the development plan](Plan.md) for the existing 14 learning and career workflows and the three role workspaces.

The product brief requires MongoDB. The existing authentication, settlement, enrollment, and application flows depend on PostgreSQL constraints and transactions. This checkpoint keeps their data model and APIs in place. MongoDB delivery still requires an adapter and schema design, a migration rehearsal using isolated data, and verification of authorization, capacity, payment settlement and data parity before cutover.

## Implemented in this checkpoint

- Added a short-lived first-login enrollment challenge for Super Admins explicitly provisioned for setup. Confirmation requires a real authenticator code and delivers eight single-use recovery codes. The normal MFA sign-in challenge cannot retrieve enrollment material.
- Added active-session review, account-scoped revocation and password changes that require the current password and, where enabled, a fresh authenticator code.
- Added owner-scoped support tickets, an authorized staff queue, assignment and priority controls, internal notes, replies, resolution and reopening.
- Added a private in-app notification center for support replies and status updates and membership activation.
- Added Super Admin checkout reporting across services by UTC date and payment mode, with previous-period comparisons and daily and service CSV downloads.
- Added per-account in-app preferences for future support and membership notifications, and private resume duplication.
- Added Super Admin draft, publish, and unpublish workflows for homepage announcements.
- Added assigned-class scheduling, rescheduling, and cancellation with HTTPS meeting links. Students can view their own class schedule, and both role dashboards surface upcoming sessions.
- Resolved the merge markers in the README and added the workflow setup, API contracts, database migration notes and operational documentation.

## Remaining implementation

| Area | Resume from |
| --- | --- |
| Shared catalog and booking | Define service offering, provider, availability, booking and history contracts. Reuse existing capacity and settlement checks. Implement Events publishing, ticket inventory, digital tickets, check-in, cancellation and refunds alongside Yoga schedules, subscriptions and attendance. |
| Travel and Hotels | Implement requests, provider assignment and fee-snapshot quotations with confirmation, cancellation and payment settlement. Keep demonstration inventory separate from partner availability. |
| Marketplace and Offers | Implement the iPhone catalog, variants, inventory, cart, wishlist, shipping and fulfillment. Add versioned promotion rules, stacking checks, atomic redemption and returns and refunds. |
| Medical Counselling, Healing and Mental Health, Bank Loans, and Hospital Membership | Add verified providers and access, consent and retention controls. Implement medical appointments, wellness sessions and subscriptions, education-loan enquiries and partner assignment, and hospital membership benefits and renewal. |
| Existing modules and workspaces | Complete the remaining student, teacher and administrator tools and analytics. Add remaining SEO and public pages, resume version history, exam reattempt controls, and remaining membership operations. |
| Operational tooling | Add remaining notification sources, content editing beyond homepage announcements, reports beyond checkout and membership, audit review, guardian consent, account suspension, authorized MFA reset and other sensitive-action reauthentication. |
| Demo and financial operations | Add first-class demo checkout for success, pending, failure and refund, provision separate demo credentials and data, and verify the full synthetic data volumes. Complete invoice and refund management and reconciliation across services. |
| Data migration and release | Implement the MongoDB migration with data and concurrency parity. Add Docker packaging, verify staging payment and scanning with approved content and business settings, and rehearse restoration of the current schema. |

The detailed module rules and business decisions are in [Plan.md](Plan.md). Production pricing, partner terms, refunds and legal policies need the approvals described there.

## Verification

- Homepage announcements and live class scheduling passed lint, type checking, 42 workspace tests, and five focused browser journeys. The checks covered public visibility after publishing, private draft edits, overlapping time slots, assigned-class permissions, and cancelled links.
- The platform reporting, preferences, and resume duplication increment passed lint, type checking, 42 workspace tests, and three focused browser journeys. The browser checks covered CSV download, preferences applied to future updates, and opening an editable resume copy.
- Workspace lint and type checking passed.
- All 42 workspace tests passed using isolated local PostgreSQL schemas for integration tests.
- All 19 browser journeys passed using local Chrome, disposable PostgreSQL schemas, fixture SMTP, and simulated payment and visa scanning.
- The running development database progressed from migration 23 to 24. A read-only check confirmed the enrollment flag and session index.
- The MFA, support, and account-security browser journey passed again after migration 24. The production build passed with the normal project configuration.
- The OpenAPI YAML parsed and all 84 local references resolved.

Hosted payment settlement, external email and scanning, staging sign-off, and current-schema backup and restore remain open.
