# Demonstration guide

Use an isolated local or staging environment with synthetic records. The automated browser fixture starts Next.js and Express, creates a temporary PostgreSQL schema, captures test verification email, and provides a simulated Razorpay gateway. See [TESTING.md](TESTING.md) for the command.

For a manual walkthrough, create a student via the sign-up form and retrieve verification mail from the configured development mailbox. Assign Teacher through the existing administrative role workflow. Provision a separate verified operator using the first-time enrollment option in the [README](README.md#authentication-and-roles). Use passwords chosen for the isolated demo environment and keep the operator's recovery codes in its secure credential store.

For the support walkthrough, open a ticket from the student workspace. In the Super Admin support queue, assign the ticket, save a private note, and send a public reply. Return to the student's notification center and open the conversation from the notification. The customer should see the reply and their original request.

Demo seed data at the volume specified in the product brief and standalone demo mode remain pending. Hosted payment acceptance requires an isolated Razorpay Test Mode environment.
