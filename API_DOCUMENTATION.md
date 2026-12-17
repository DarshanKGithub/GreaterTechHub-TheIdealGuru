# API documentation

The Express API uses `/api/v1`. The [OpenAPI document](docs/openapi.yaml) describes routes and payloads. Successful JSON responses use `data` and `meta`. Errors include `error.code`, `error.message`, and `error.requestId`. The response also carries an `X-Request-Id` header.

Browser requests use same-origin session cookies. Call `GET /auth/csrf` for a CSRF token before a write and send it in `X-CSRF-Token` alongside the configured browser Origin. The Razorpay callback uses a separate signature verification path.

| Workflow | Routes |
| --- | --- |
| First-time privileged MFA | `POST /auth/mfa/enrollment`, `POST /auth/mfa/enrollment/confirm` |
| Subsequent MFA | `POST /auth/mfa/verify`, `POST /auth/mfa/recover` |
| Password and sessions | `POST /me/password`, `GET /me/sessions`, `DELETE /me/sessions/:id` |
| Customer support | `GET/POST /support/tickets`, `GET /support/tickets/:id`, `POST /support/tickets/:id/actions` |
| Staff queue | `GET /admin/support/tickets`, `GET /admin/support/tickets/:id`, `POST /admin/support/tickets/:id/actions` |
| Notifications | `GET /me/notifications`, `POST /me/notifications/:id/read`, `POST /me/notifications/read-all` |
| Student program registration | `POST /student-registrations`; administrator list and exports at `GET /admin/student-registrations/records`, `/admin/student-registrations/export.xlsx`, and `/admin/student-registrations/export.pdf` |

Student submissions are stored in PostgreSQL and viewed in the admin workspace. Excel and PDF downloads are generated from the current database records.

Ticket and notification lists return up to 25 items and a `next` cursor. Send the cursor as the next request's `after` parameter. Conversations return up to 30 messages and an optional `before` cursor for earlier messages. Staff notes never appear on the account-facing endpoint.
