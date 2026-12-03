# Integration roadmap

| Area | Current interface | Follow-up |
| --- | --- | --- |
| Payments | Razorpay adapter and test simulator, signed events and transactional settlement | Add a first-class isolated demo payment mode. Define the provider contract before adding Stripe or Cashfree. Verify hosted captures, refunds, and reconciliation in staging. |
| Communications | SMTP for verification and resets, in-app support and membership notifications | Add event producers, preferences and provider adapters for email, SMS, WhatsApp and push. |
| Storage | Private encrypted visa storage and scanner interface | Rehearse restoration, separate document categories and access, then validate S3-compatible storage. |
| Academic delivery | Courses, classes and scheduled sessions in the web app | Add a meeting provider contract for Teams, Meet or Zoom when authenticated attendance workflows are ready. |
| Marketplace | Existing learning and career checkout and fulfillment | Build remaining catalog, inventory and booking workflows. Add provider integrations after approvals and partner agreements. |
| Data and operations | PostgreSQL migrations and existing health checks | Design and verify the requested MongoDB data migration. Plan observability, backups and restricted administrative operations. |
