# The Ideal Guru

Education, career and multi-service marketplace. The repository implements the core membership journey. Of the 24 modules in the supplied Word plan, 14 are implemented and ten are planned. [Plan.md](./Plan.md) records the comparison, pricing, and outstanding product decisions.

For student-only accounts, sign-in starts or resumes the Word plan’s onboarding sequence. Take the 50-question membership exam, pay for membership, and save a private resume before opening the member dashboard.

## Three-phase delivery roadmap

| Phase | Scope | Current status |
|---|---|---|
| 1 · Web Core, Learning and Career | Membership, onboarding, the Super Admin, Teacher, and Student dashboards, and 14 learning and career modules | Implementation and local checks passed. Approved content and staging acceptance are pending. |
| 2 · Web Marketplace and Full Web Release | Build the remaining ten modules and validate all 24 on the responsive website | Planned after Phase 1 acceptance. |
| 3 · Mobile App | Build and release the app against the completed web platform’s APIs | Planned after Phase 2 web acceptance. |

Start development with Phase 1 web acceptance. The detailed roadmap lists each phase’s deliverables and completion gates. [Plan.md roadmap](./Plan.md#10-roadmap)

The end-to-end product brief and its current engineering checkpoints are tracked in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## Technology

Next.js App Router, TypeScript, Tailwind CSS, Node.js, Express, PostgreSQL, the Postgres.js driver, Razorpay, and npm workspaces.

## Repository structure

``` text
the-ideal-guru/
  apps/
    web/
      src/app/
        (public)/
        (auth)/
        (dashboard)/
        admin/
      src/components/
      src/features/
        auth/
        membership/
        resumes/
        dashboards/
      src/lib/
      .env.local.example
    api/
      src/
        config/
        db/
        modules/auth/
        modules/membership-exams/
        modules/checkout/
        modules/resumes/
        modules/dashboards/
        app.ts
        server.ts
      tests/
      .env.example
  packages/contracts/
  docs/openapi.yaml
  .github/workflows/ci.yml
  package.json
  package-lock.json
  Plan.md
  README.md
```

Express owns database access. As backend modules are added, controllers handle HTTP, services enforce business rules, and models persist data.

The frontend and backend each have their own package scripts, TypeScript settings, ESLint config, and environment file. Frontend settings live in `apps/web`, including the Next.js proxy and Tailwind setup. Backend settings live in `apps/api`, including runtime environment validation in `src/config/env.ts`. The root workspace coordinates installs and checks.

## Prerequisites

Use Node.js 24.7 or newer within the Node 24 release line, npm, and Git. Health checks run locally without service credentials. Authentication uses PostgreSQL and an SMTP server. Set up a Razorpay test account when working with payments.

## Local development

From the repository root, install dependencies and start Express:

```bash
npm ci
npm run dev:api
```

In a second terminal, start Next.js:

```bash
npm run dev:web
```

Open <http://localhost:3000>. Next.js proxies requests under `/api/v1` to Express at <http://localhost:4000>. Check both paths with:

```bash
curl http://localhost:4000/api/v1/health/live
curl http://localhost:3000/api/v1/health/ready
```

With the default settings, readiness reports `"database": "disabled"`. With PostgreSQL configured, readiness returns HTTP 503 while the database is unavailable. See [the OpenAPI contract](./docs/openapi.yaml) for response details.

## PostgreSQL setup

1. Create a local or managed PostgreSQL database for the API. CI uses PostgreSQL 17.
2. Set `DATABASE_URL` in `apps/api/.env`, for example `postgresql://tig:password@localhost:5432/ideal_guru`. URL-encode special characters in credentials. Use separate databases and credentials for development, staging, and production. Follow your hosting provider's TLS requirements.
3. Start the API. It applies versioned schema migrations on startup. The migration connection needs permission to create the application's tables and indexes. Use a dedicated database or schema for the API.

The initial migration creates the PostgreSQL schema. Transferring existing records from a previous datastore requires an explicit export and verified import before switching a populated environment.

## Environment variables

- Copy [`apps/api/.env.example`](./apps/api/.env.example) to `apps/api/.env` to configure the listener and `DATABASE_URL`. PostgreSQL is required in production. Set `HOST=0.0.0.0` if the hosting platform needs to reach the listener across a container boundary.
- Copy [`apps/web/.env.local.example`](./apps/web/.env.local.example) to `apps/web/.env.local` to override `API_INTERNAL_URL`. Set it before building the web app for deployment. Include the API prefix `/api/v1`.

## Authentication and roles

1. Set `AUTH_ENABLED=true` and `DATABASE_URL` in `apps/api/.env`. Role changes and their audit records use PostgreSQL transactions.
2. Generate each of `JWT_ACCESS_SECRET` and `MFA_ENCRYPTION_KEY` separately with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep the keys in the API environment.
3. Configure `SMTP_HOST`, `SMTP_PORT`, and `EMAIL_FROM`. Supply `SMTP_USER` and `SMTP_PASSWORD` together if the server requires credentials. Set `SMTP_SECURE=true` for implicit TLS. For local development you can use an SMTP mail catcher on loopback and open the verification and reset messages there.
4. Set `WEB_ORIGIN` to the exact browser origin, such as `http://localhost:3000`. An HTTPS origin is required in production. Set `TRUST_PROXY_HOPS` only when your ingress topology is fixed and the ingress replaces untrusted forwarded IP headers.
5. Start both apps, visit `/register`, and follow the email link to choose a name and password. New accounts receive the Student / customer role. Manage your name and authenticator app at `/dashboard/settings`.

For the initial super admin, have the intended operator verify their account, sign in, and enable an authenticator at `/dashboard/settings`. Then run the following from the repository root using the intended environment's API configuration and database credentials:

```bash
npm run roles:bootstrap -w @tig/api -- operator@example.com
```

After signing in again with their authenticator, the super admin can manage roles and review recent audit records at `/admin/roles`, linked from `/admin`. Admin, finance, and support roles require prior authenticator enrollment. To grant Super Admin access from this page, look up an active account that has enabled its authenticator, choose **Grant Super Admin access**, and confirm with your own password and a fresh authenticator code. The grant is recorded in the role audit history and invalidates the recipient's existing sessions. The bootstrap command remains available for the first Super Admin or operator provisioning. Password reset preserves authenticator enrollment. Future course, booking, partner, and organization resources must enforce their own ownership and organization checks in the API.

To provision a verified Super Admin account for first-time enrollment, run `npm run roles:bootstrap -w @tig/api -- operator@example.com --enroll-at-login` before the operator enables an authenticator. The next password sign-in opens `/mfa/setup` with a QR code and manual setup key. The API grants a full session after the operator confirms a six-digit code. Save the eight displayed recovery codes in an approved secure store. On future sign-ins, use the authenticator or select **Use a recovery code** to use one saved code.

The API uses 15-minute signed access tokens and rotating refresh tokens with a seven-day absolute lifetime. The browser uses HttpOnly cookies and fetches a CSRF token from the same origin for writes. Role changes, password resets, and MFA enrollment invalidate earlier sessions. If email delivery fails, check the SMTP configuration and request a new link after a minute.

**Active sessions** in account settings lists your sessions and lets you revoke another session from your current browser. **Change password** requires your existing password and, when MFA is enabled, a fresh authenticator code. The new password takes effect across all sessions.

## Student onboarding

1. Sign in and choose a published School or College membership exam.
2. Submit the exam and continue to checkout. Wait for Razorpay to confirm captured payment.
3. Open **Resume builder** from the receipt, create a draft, and save it.
4. Select **Open member dashboard** from the resume editor.

Sign-in resumes your open exam, unfinished checkout, or resume draft. The API checks the payment before granting resume access and requires a saved resume before serving the dashboard. Existing qualifying payments and saved resumes count. A fully refunded payment no longer qualifies. Membership expiry by itself does not change onboarding progress. Staff and other roles outside the student-only flow sign in to their authorized workspace. Account settings remain available during onboarding.

## Membership exam and discounts

Sign-in opens **Membership exam** for students starting onboarding. Choose School (₹2,500 per year) or College (₹3,000 per semester). Each exam has 50 equally weighted questions. Answers are saved as you go, and reopening an attempt resumes the same server deadline. Submit before the deadline to see the result. Unanswered questions earn zero points.

The API applies the highest qualifying tier. At 70%, 80%, 90%, 95%, and 98%, the discounts are 10%, 20%, 40%, 50%, and 80%, respectively. With equal weights, 47 correct answers score 94% and 48 score 96%. The 50% discount starts at 48 correct answers. Attempts preserve the pricing version and discount rules in effect when they start. Results record the final amounts in integer paise.

The current policies allow one attempt per account, track, and published exam version, with base pricing available below the first discount tier. An expired attempt ends without a score or discount. The development practice exams use 45 minutes. Confirm retakes, weighting, passing rules, and quote expiry before launch.

### Backend question bank

Development uses the bundled practice questions unless you set `MEMBERSHIP_EXAM_BANK_FILE` in `apps/api/.env`. Set it in production to an absolute path to a reviewed JSON question bank stored outside the repository. Production only opens exams from that configured file. The frontend uses its existing `API_INTERNAL_URL` and receives only public exam data.

The JSON file contains an array with one object for `school` and one for `college`. Each object has `category`, an integer `version`, `durationMinutes`, and exactly 50 `questions`. Each question has a unique `id`, a `prompt`, two to six `options` with distinct `id` and `text` fields, and a `correctOptionId` matching one option. See the [exam bank validator](./apps/api/src/modules/membership-exams/bank.ts) for the full schema.

Bump the track's version when changing questions or duration. Published versions are immutable, and attempts already started can still finish with their original questions and deadline after the API starts serving a newer version. Practice results show example prices.

## Razorpay checkout and membership activation

1. In `apps/api/.env`, set `RAZORPAY_ENABLED=true` and supply the Razorpay Test Mode `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and a distinct `RAZORPAY_WEBHOOK_SECRET`. Use an isolated staging database, working authentication, and a private exam bank. The bundled practice bank produces examples only.
2. In Razorpay Test Mode, enable automatic capture and configure the public HTTPS webhook URL ending in `/api/v1/webhooks/razorpay`. Subscribe to `payment.authorized`, `payment.failed`, `payment.captured`, `order.paid`, `refund.processed`, and the `payment.dispute.*` events you want to review. Enter the same webhook secret as in the API environment. [Payment capture settings](https://razorpay.com/docs/payments/payments/capture-settings/) · [Webhook setup and verification](https://razorpay.com/docs/webhooks/validate-test/)
3. The frontend continues to use `API_INTERNAL_URL` in `apps/web/.env.local`. It receives the public Checkout key ID and order details from the server when the student pays. API and webhook secrets stay in the backend.
4. Grade a published exam and open **Continue to checkout** from its result page. The API copies the student's stored score, tier and price into a 15-minute quote. Once a quote is accepted, the same order can be reopened from **Memberships and orders**, including after an abandoned or failed payment attempt.
5. Verify a Test Mode payment from checkout through the receipt and membership pages. Once your team has approved the live configuration, use separate live credentials and database, keep HTTPS, and explicitly enable `RAZORPAY_ALLOW_LIVE=true`.

The browser confirmation is verified against the stored order and Razorpay payment status. Membership activation comes from a signed server webhook or from an independent Razorpay status check using **Check payment status**. Both paths match the order, INR, amount in paise and captured payment before committing the payment, order and membership together. The receipt appears under **Memberships and orders**.

School memberships last one calendar year. College memberships use a provisional six-month semester. Memberships are one-time purchases. An account can have one open checkout or unexpired membership per track and gateway mode. Refund requests go to **Payment review** for Finance or Admin staff. Staff process approved refunds and respond to disputes in Razorpay. A processed full refund cancels membership access, while a partial refund preserves it. Monitor API error logs for Razorpay reconciliation mismatch alerts.

## Resume builder

Open **Resume builder** from a paid membership receipt or the member dashboard. Create a draft, edit personal details, education, skills, projects, experience, and achievements, then choose Classic or Modern. Select **Save changes** to make the first resume count toward onboarding. The preview updates as you edit. **Download PDF** saves any unsaved changes before requesting the private export.

The web app uses its existing `API_INTERNAL_URL` proxy. The API owns validation, PostgreSQL storage, and PDF generation. Every resume operation checks the caller's role and ownership. Student-only accounts also need a confirmed membership payment in the configured Razorpay mode. Drafts are private, and downloads stay under the account owner's control.

The preview and A4 export use the same section order and omit empty sections. The backend embeds fonts for Latin, Devanagari, Greek, and Cyrillic text and returns a descriptive error when a character has no PDF glyph. PDF exports do not require a browser or a separate rendering service.

## Member and admin dashboards

Phase 1 includes three role-specific dashboards.

- **Super Admin** at `/admin/super-admin` shows membership reports, pricing, and the exam catalog. Pause or reopen new published School and College exam attempts under **Membership exam intake**. Students can complete existing attempts and checkout. PostgreSQL migration 21 adds the controls and their change history. The API requires an MFA-authenticated Super Admin session.
- **Teacher** at `/teacher` lists assigned classes. Teachers post or edit lessons and class assessments, enter marks, and record attendance. Class and student access is checked by the API on every request.
- **Student** at `/dashboard` shows courses, lesson and assessment progress, assigned classes, recent course assessment results, and the student's own class marks after onboarding. Scheduled results appear at the configured release time.

- **Member dashboard** at `/dashboard` shows the signed-in member’s School and College progress, pending payments, active memberships, recent receipts, and resume drafts. Links open the corresponding exam, checkout, receipt, or resume. Profile, authenticator, and sign-out controls are under **Settings**.
- **Admin dashboard** at `/admin` shows the exam catalogue, versioned membership pricing, recent orders, payment totals, and registration-to-payment conversion. Admin and Super admin accounts can search the user directory by exact email, filter verification status, and open the existing payment review. Role changes and their audit trail stay restricted to Super admins.

Reports support rolling 7-, 30-, and 90-day periods and a Test or Live payment mode. The funnel counts accounts registered within the selected period, then accounts from that cohort who started a published exam within the period and made a captured payment from one of those attempts. Practice exams are excluded. Gross and refunded amounts refer to orders captured in the selected period. Refunds reflect the latest amounts recorded against those orders. Active membership totals are current, and net captured is reported before fees and taxes.

The frontend uses its existing API proxy. The backend checks ownership and roles, queries the source records, and computes the report totals. Test and live payment data remain distinguishable.

### Teacher classes and assignments

1. In **Administration → Manage classes**, create a class and assign an active Teacher account by email. Open the class to add active Student accounts, remove students, or reassign the teacher.
2. Teacher-only accounts open **Teacher dashboard** after sign-in. Open an assigned class to post lessons, set assessment instructions and an optional due date, enter points up to the assessment maximum, or record attendance as present, absent, or excused. Attendance dates use UTC.
3. Students use **My classes** at `/classes` to see lessons, assessment instructions, their own marks, and recent attendance. Their access follows the class roster. Reassignment revokes the former teacher’s class access. Removing a student revokes their class access and preserves their historical records.

PostgreSQL migration 20 adds classes, rosters, lessons, class assessments, marks, and attendance. The Teacher browser test covers staff setup, teacher edits, student privacy, out-of-class requests, and access revocation.

## Web learning modules

Open **Course catalog** at `/learning` to browse published offerings in the seven Phase 1 learning modules. Admins and super admins can create drafts with ordered text lessons and publish or archive courses at `/admin/courses`. Published courses are available in the catalog. Archived courses remain available to students with existing lesson access.

Students can enroll in free courses immediately. For a paid course, choose **Enroll in course**, then **Continue to payment**. **My learning** at `/learning/my` shows pending payments, receipts, and lesson progress. Courses without a published price accept requests without checkout. An enrollment request can be cancelled before a payment order exists. After that, students can close checkout and resume the same order. Completing the last lesson marks the course complete.

Course checkout uses the same Razorpay settings and signed webhook endpoint as membership checkout. The frontend keeps using `API_INTERNAL_URL` in `apps/web/.env.local` and receives only the public key and checkout details. Enable payment and configure the API credentials in `apps/api/.env` as described in the membership checkout section.

The API snapshots the stored enrollment fee in INR paise. A signed capture event or independent Razorpay reconciliation activates the linked enrollment after the order, amount, and currency match. A full refund processed in Razorpay removes lesson access. A partial refund keeps access. Course receipts appear under **My learning**. Membership reports continue to cover membership transactions.

PostgreSQL migrations 2 and 3 add the learning tables and link course purchases to the shared payments ledger when the API starts. Existing pending course requests can continue to checkout. The catalog starts empty until an admin publishes course content.

### Course quizzes and assessments

From **Admin → Manage courses → Assessments**, create a multiple-choice quiz, assessment, or mock test. Set the pass mark, attempts per version, optional time limit, and whether passing is required for course completion. Save and publish the draft when it is ready. To edit published questions, create a new version. In-progress attempts keep their original questions and deadline. Archiving closes the assessment to new attempts and keeps existing attempt history.

Students with lesson access can open **Assessments** under **My learning**, start or resume an attempt, save answers, and submit for grading. Each correct answer earns one point. Unanswered questions earn zero. The API validates answers, enforces deadlines and attempt limits, and keeps the answer key private. Results show the score and pass status. Completing every lesson and passing all published, required assessments completes the course. A pass on an earlier version counts toward the same assessment, and previously completed enrollments retain their status.

PostgreSQL migration 4 adds assessment versions and attempts. The browser uses the existing API proxy and requires no new environment settings.

### Course completion certificates

Completing all lessons and passing the course's required assessments automatically issues one certificate per enrollment. Students can download their PDF and open its verification link from **My learning** or the course room. The certificate preserves the recipient's name and course title as they were at issuance. The PDF includes the unique code and a clickable link to the verification page.

Anyone with the code can use `/certificates/verify` to see the validity, recipient name, course title, and issuance date. The page has no public directory or email lookup. PDF downloads require the enrollment owner's session. Paid Test Mode certificates are marked as test certificates and verify in that payment environment. A full refund revokes the certificate and hides the recipient's details from public verification.

PostgreSQL migration 5 issues certificates for existing completed enrollments using the migration date as the issuance date. The API uses its existing `WEB_ORIGIN` setting for the PDF verification link. The frontend keeps using `API_INTERNAL_URL`.

### Talent Hunt

From **Admin → Manage courses**, choose **Talent Hunt**, set a level, applicable school, district, or state, and the exam window. The registration fees are ₹400 for school, ₹800 for district, ₹1,000 for state, and ₹1,500 for national. Publish exactly one timed assessment using the question editor, then publish the competition before its exam window opens. Publishing locks the exam version so all entries in that competition use the same questions.

Students select their academic category from classes 8–12, undergraduate years 1–4, or postgraduate years 1–2. They also provide their school, district, or state when the competition requires it. The API checks eligibility before registration. Registration and new checkout sessions close when the exam opens. Captured payment unlocks one attempt, which ends when the assessment timer or the competition deadline expires. The category is fixed once a student has an open registration.

Students see their score after submission. After the exam closes, paid entrants can switch between academic category leaderboards for their competition’s level. Each board shows up to 50 anonymous entries. Entrants can also see their own rank beyond the top 50. Equal scores share a rank. Expired attempts and fully refunded entries are excluded. Archiving removes the competition from the public catalog and preserves paid entrants’ access.

The catalog shows the three prize amounts for each level. The leaderboard applies those amounts to uncontested top-three ranks in each academic category and flags prize ties for review. Standings update after a full refund. Staff confirm prizes and arrange payouts outside the app. See the [Talent Hunt prize schedule](./Plan.md#610-talent-hunt).

PostgreSQL migration 18 stores the academic category for each entry and backfills existing grades. Previously created grade-range competitions retain their eligibility rules, entry codes, and competition-wide standings. New competitions use all 11 academic categories. Talent Hunt uses the existing assessment engine, Razorpay checkout, and frontend API proxy.

### Schooling and College Programs

From **Admin → Manage courses**, create a Schooling or College Programs session with four subjects and eight lectures per subject. The API sets the program fee at ₹2,500 per Schooling year or College semester. College membership is a separate ₹3,000-per-semester purchase.

Enter a session start date. The API calculates a ten-calendar-month term for both programs. If the target month lacks the start day, the API uses its last day. Schedule the Schooling exam in month nine and the College exam in month five. Publish exactly one timed assessment before publishing the program. Publishing locks the exam version. Previously published College sessions use their recorded dates. Replace an older unpublished College draft if its duration differs from ten months.

Students use the existing Razorpay checkout and open subject-wise lectures from **My learning**. Registration closes when the scheduled exam opens. The exam allows one attempt and ends at its timer or the scheduled close, whichever comes first. Results are released at the configured time, at most ten days after the exam. Leaving the release time blank publishes results when the exam closes.

A released pass opens eligibility for the two-month internship and any published session linked to that previous session. Students register their placement during the internship window and submit their report after it ends. Admins use **Manage courses → Internships** to approve reports or return them with feedback. The certificate requires completed lectures, a passing result, and internship approval. The previous-session prerequisite checks the passing exam result independently of internship completion.

PostgreSQL migration 7 adds academic calendars, subjects, lecture links, and internship tracking. Calendar dates use UTC. The frontend uses the existing API proxy and the backend owns schedule, payment, and eligibility checks.

### English and Foreign Languages

From **Admin → Manage courses**, choose a language option and add grammar, vocabulary, and spoken-practice lessons. The API sets the fees from Plan.md. General English is ₹500, Home English ₹1,000, Daily English ₹1,500, and Business English ₹2,000. German, Spanish, Swedish, and Māori are ₹12,000 each. Māori is the New Zealand option and uses the `mi-NZ` locale for spoken practice.

Use **Assessments** to publish a required quiz for English or a required quiz or assessment for Foreign Languages. Then publish the course. Students can filter the catalog by language option, enroll through the existing Razorpay checkout, and see lesson, speaking, and quiz progress in **My learning**. Admins supply the course content and question banks.

Spoken-practice lessons include a prompt and a model phrase. Playback uses a compatible local browser voice when available. Microphone recording is optional and supports replay in the current tab. PostgreSQL records the student's declared practice completion. Recordings stay in the tab. Course completion requires finished lessons, spoken-practice completion, and passing the required quizzes or assessments.

PostgreSQL migration 8 adds language course options, lesson skills, and speaking progress. Migration 19 adds Māori to the supported options. Earlier generic language courses retain their existing lessons, enrollments, and prices. The frontend uses the existing API proxy and local browser audio. The backend sets prices and enforces paid access and completion.

### Competitive Coaching

From **Admin → Manage courses**, choose **Competitive Coaching** and assign an exam category. The available categories are UPSC, SSC, State PSC, CLAT, IIT-JEE, NEET, NET/JRF, SI, and Constable. Add the course lessons, then publish a required timed mock test in the shared assessment editor before publishing the course. Admins set the mock's time limit, pass mark, and attempts per version.

Plan.md leaves coaching prices open. Use the course's approved fee for Razorpay checkout, set the course to free when applicable, or leave the price blank to collect enrollment requests without checkout.

Students can filter the course catalog by exam category and find lessons and mock tests in **My learning**. The API enforces the timer and attempt limit, grades submissions, and saves pass, fail, and expiry outcomes in attempt history. The course tracks completed lessons and the number of published mock tests attempted and passed. Passing all required assessments and completing all lessons earns the existing completion certificate. Archiving an offering removes it from the catalog while enrolled students retain their progress and results.

PostgreSQL migration 9 adds coaching categories and keeps existing coaching courses and enrollments available. The API uses the existing learning endpoints and Razorpay configuration. The frontend continues to use its API proxy.

### Certified Courses

From **Admin → Manage courses**, choose **Certified Courses**, add the lessons, and publish at least one assessment marked as required. Then publish the course. The backend sets the fee at ₹3,000 per course, and students enroll through the existing Razorpay checkout.

Students must complete every lesson and pass all required assessments. The shared certificate flow issues a certificate automatically when both criteria are met. Students can download the PDF in **My learning**, and anyone with its code can verify it at `/certificates/verify`. A full refund revokes the certificate.

PostgreSQL migration 10 sets existing Certified Course listings to ₹3,000 and preserves existing enrollment and order prices. Earlier published listings become visible to new students once a required assessment is published. Existing students retain access under their enrolled terms. Checkout uses the existing backend Razorpay configuration and the frontend's API proxy.

## Module catalog and status

The paths below are browser entry points in the repository. Learning modules share the `/learning` catalog and open published offerings at `/learning/[module]/[id]`.

| No. | Module | Status | Browser entry |
|---:|---|---|---|
| 1 | English Language | Implemented | `/learning` |
| 2 | Career Counselling | Implemented | `/career-counselling` |
| 3 | Medical Counselling | Implemented | `/services/medical-counselling` |
| 4 | Schooling | Implemented | `/learning` |
| 5 | College Programs | Implemented | `/learning` |
| 6 | Events | Implemented | `/services/events` |
| 7 | Competitive Coaching | Implemented | `/learning` |
| 8 | Certified Courses | Implemented | `/learning` |
| 9 | Yoga and Meditation | Implemented | `/services/yoga-and-meditation` |
| 10 | Talent Hunt | Implemented | `/learning` |
| 11 | Healing and Mental Health | Implemented | `/services/healing-and-mental-health` |
| 12 | Internships | Implemented | `/internships` |
| 13 | Job Applications | Implemented | `/job-applications` |
| 14 | Job Information | Implemented | `/job-information` |
| 15 | Study Abroad | Implemented | `/study-abroad` |
| 16 | Education Visa | Implemented | `/education-visa` |
| 17 | Study in India | Implemented | `/study-in-india` |
| 18 | Travel | Implemented | `/services/travel` |
| 19 | Hotels | Implemented | `/services/hotels` |
| 20 | Bank Loans | Staff-managed referrals | `/services/bank-loans` |
| 21 | Hospital Membership | Implemented | `/services/hospitals` |
| 22 | Foreign Languages | Implemented | `/learning` |
| 23 | iPhone Store | Implemented | `/services/product-selling` |
| 24 | Offers | Implemented for these service catalogs | `/services/offers` |

## Service management

Super Admins publish listings, manage requests and configure promotions from **Super Admin → Service management**. Customers browse the service catalog at `/services`, review quotes, pay through Razorpay, and follow their requests at `/services/my`. Publish real listings after verifying provider arrangements and confirming any staff-entered fees. The app starts with an empty catalog.

- Event reservations include a ₹200 service charge per ticket. Payment issues an owner-only QR ticket and code. Staff use the code to record check-in. Homepage event announcements continue to be managed under **Homepage events**.
- Medical and mental-health bookings use verified providers and consent. Staff schedule sessions and record attendance for paid wellness memberships. Provider links are shared with paid customers.
- Travel and hotel requests use staff-confirmed quotes with separate partner costs and fees. The lender receiving a loan referral collects any documents through its secure portal and makes the loan decision.
- Hospital membership runs for a year. Staff verify the customer's membership code and use the treatment invoice reference to record the 10% benefit once.
- iPhone stock is reserved while payment is pending. The cart checks out each SKU separately. Staff record shipping and approve returns for finance review.
- A published offer can apply one discount to the base price of an eligible service order. Expiry, total redemption limits, and one redemption per account are enforced. Captured payments and refunds use the existing signed Razorpay settlement and finance review flow.

## Career Counselling

Open **Career Counselling** at `/career-counselling`. Customers can choose career group (₹1,000), personal career (₹2,000), parents group (₹1,000), personal parents (₹2,000), or face-to-face counselling (₹4,000). Prices are set by the API. Personal and face-to-face slots have one seat. Group capacity is set per slot.

In **Administration → Manage Career Counselling**, add a counsellor, review their credentials, and mark them verified before publishing an offering. Add slots with a start and end time and private appointment instructions. The scheduler rejects overlapping slots for the same counsellor. Staff can archive offerings and mark ended appointments complete.

Signed-in customers can hold a seat for up to 15 minutes and pay through the existing Razorpay checkout. Confirmed appointments and private instructions appear in **My counselling appointments**. Customers can cancel before the appointment starts. Once funds have been captured, cancellations and late payments go to **Payment review** for a staff-managed refund through Razorpay. The application records refunds from signed payment events. Archiving closes the offering to new reservations while preserving appointment history.

Migration 11 adds counsellors, offerings, slots, and bookings to PostgreSQL and connects bookings to the existing orders table. Enable checkout with the existing Razorpay configuration in `apps/api/.env`. The frontend continues to use only the API proxy configured through `apps/web/.env.local`.

## Internships

Browse verified listings at `/internships` and filter them by institute or company. Institute internships cost ₹4,000 for 45 days or ₹6,000 for 60 days. Company internships cost ₹6,500 for 45 days, ₹8,000 for 60 days, or ₹15,000 for 6 months.

From **Administration → Manage internships**, create a listing with a deadline and eligibility criteria. Staff verify the host and listing before publication and review each student's application before enabling payment. After confirmed payment, staff assign a mentor and placement dates, record attendance, assign work, and review submissions. A placement can be marked complete after its end date, with at least one day marked present and all assigned work accepted.

Students can apply once per listing, track progress and payments in **My internships**, submit assignments, and withdraw before completion. Staff handle refunds through **Payment review** for captured payments on withdrawn applications. Archiving closes the listing to new applications and checkout sessions while preserving application history.

Migration 12 adds internship listings, applications, attendance, and assignments in PostgreSQL. Checkout uses the existing backend Razorpay settings in `apps/api/.env`. The frontend continues to use the API proxy configured through `apps/web/.env.local`.

## Job Applications

At `/job-applications`, customers can purchase packages for 10 companies (₹2,000), 20 companies (₹2,400), 50 companies (₹2,500), or unlimited companies (₹3,200). In **Administration → Manage job applications**, create and publish the packages. Plan.md leaves unlimited validity open, so staff enter the number of days before publishing that option. Validity starts at confirmed payment and the order keeps the terms offered at checkout.

After payment, applicants enter a company and role, select a saved resume, and authorize staff to share that copy with the named company for that role. Staff review applications, download only the consented resume copy, and record when it is sent and what outcome is received. Applicants can see their credits and status history in **My job applications**.

One company uses one credit per package. Duplicate company-and-role requests are blocked while an application is open or accepted. Withdrawal or rejection before sending restores the credit. After sending, withdrawal ends access to the resume copy in the application and the credit remains used. A full refund disables further applications for that order and ends resume access for its applications. Archiving a package closes new checkout while preserving paid credits and application history.

Migration 13 adds job packages, consented applications, and status history in PostgreSQL. Razorpay settings remain in `apps/api/.env` and the frontend continues to use the API proxy in `apps/web/.env.local`.

## Job Information

Open `/job-information` to search government and private vacancies by title, organization, location, or keyword. Filters cover sector, location, employment type, and whether the application deadline is open or closed. Each listing shows eligibility, the deadline in IST, and a link to the source notice.

In **Administration → Manage Job Information**, create a draft with the source URL, review its details, then publish it. Admins can edit or archive existing listings. Search shows open vacancies by default. Use the deadline filter to find closed vacancies. Signed-in members can save or remove listings. An archived listing disappears from public search while existing saves show it as unavailable.

Migration 14 adds vacancies and private saved listings in PostgreSQL. Job Information is a public directory while pricing is open in Plan.md. The frontend uses its existing API proxy configuration, and the backend owns search, authorization, and persistence.

## Study Abroad

Browse published university and program offerings at `/study-abroad`. Students select a university and pay the fixed ₹20,000 service fee through the existing Razorpay checkout. Confirmed payment activates the case in **My study abroad cases**. The checklist records readiness and staff review decisions. Document files are handled outside this checklist workflow.

From **Administration → Manage Study Abroad**, create university offerings, define required and optional checklist items, then publish or archive the offerings. Assign an active account with the counsellor role as the case manager. Counsellors use **Assigned Study Abroad cases** to review their own assigned cases, return checklist items for changes, and record milestones. The case can move to **Ready to apply** after all required items are accepted. Staff then record application submission, the university's decision, and completion.

Each case keeps the university, program, and checklist selected when the case was opened. Archiving an offering stops new cases and checkout sessions while preserving existing case history. Captured payments on cancelled cases go to staff refund review.

Migration 15 adds Study Abroad offerings, cases, checklists, and milestones in PostgreSQL. The API uses the existing Razorpay settings in `apps/api/.env`. The frontend continues to use the API proxy in `apps/web/.env.local`.

## Education Visa

At `/education-visa`, students select a country offering, request and accept a case-specific quote, and pay through the shared Razorpay checkout. Students track the quote, required and optional documents, and application history in **My visa cases**. Staff publish country checklists, issue service quotes with expiry dates, review uploaded documents, and record submission and the visa decision. An accepted quote locks its price while it remains valid. Late payments on expired or replaced quotes are recorded for refund review.

Migration 16 adds visa offerings, cases, quote versions, document metadata, and status history. Prepare a private, persistent volume outside the web root for encrypted document objects. On multi-instance deployments, use a volume shared by the API instances. Set `EDUCATION_VISA_STORAGE_DIR`, a distinct 32-byte hexadecimal `EDUCATION_VISA_STORAGE_KEY`, and `EDUCATION_VISA_SCAN_HOST` in `apps/api/.env`. Set `EDUCATION_VISA_SCAN_PORT` if it differs from 3310. Keep the ClamAV daemon on a private network and set its stream limit to at least 5 MiB. Back up the encrypted volume and storage key with the database. [ClamAV scanner protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html)

The API checks the declared type and signature, scans PDF, PNG, and JPEG uploads up to 5 MB, and encrypts clean files before storage. Upload and download permits expire after five minutes and require a signed-in account with access to the document. Visa checkout requires the backend document store configuration. The frontend continues to use only the existing `API_INTERNAL_URL` proxy.

## Study in India

At `/study-in-india`, search by college, program, or city and filter by state or union territory. Each listing includes eligibility, an application deadline, and a checklist. The fixed ₹2,000 service fee uses the existing Razorpay checkout. After payment, students see their admission guidance and follow document review, application submission, and the recorded decision in **My admission applications**.

In **Administration → Manage Study in India**, create, edit, publish, or archive college offerings. Staff review checklist items and record application milestones. They can assign a counsellor to help manage a case. Staff record submission and decisions after they happen with the college. A deadline or archive blocks new cases and checkout sessions while existing applications remain visible. Captured payments for cancelled cases enter staff refund review.

Migration 17 extends the shared admissions tables and preserves existing Study Abroad fees and case access. Use the existing Razorpay settings in `apps/api/.env` and the existing API proxy in `apps/web/.env.local`.

## Testing and build

``` bash
npm run lint
npm run typecheck
npm test
npm run build
```

The default tests cover health responses, the web proxy configuration, question-bank validation, discount thresholds, payment signatures, membership dates, and resume PDF rendering. Set `TEST_DATABASE_URL` to an isolated PostgreSQL database for integration tests covering authentication, onboarding gates, exams, checkout, private resume access, dashboard role boundaries, and report totals.

Build both apps before running the browser suite. Keep `TEST_DATABASE_URL` set and build the frontend with a loopback `API_INTERNAL_URL` so the browser can use the test API.

```bash
npx playwright install chromium
npm run test:e2e
```

The browser suite covers the Phase 1 member and admin journeys and all seven web learning modules. It checks English and foreign language learning, including Māori publication, catalog filtering, ₹12,000 checkout, and spoken practice. It also covers Competitive Coaching timed mocks and Certified Courses checkout, assessments, and certificate verification and revocation. Schooling and College coverage includes the ten-month term, College month-end dates, exam and result windows, internship approval, and next-session eligibility. Talent Hunt coverage includes all 11 category options, level fees and prize amounts, category and level isolation, prize ties, refunds, and results accessibility. The suite also checks that archiving a course blocks opening checkout while allowing a payment from an already-open checkout to reconcile.

The latest local checks passed all 42 workspace tests and all 19 browser journeys. The browser suite verifies both School and College membership from sign-in through exam submission, payment capture, first resume save, and dashboard access. The College journey checks semester pricing, the exam discount, and dashboard access after the resume is saved. The suite also covers an expired College exam attempt, first-time MFA, support and notifications, session revocation, and a password change.

The suite uses temporary PostgreSQL schemas, a local email inbox, and simulated Razorpay responses. It checks mobile browser layouts, a delayed mock-test save and reload, and accessibility on several learning screens. CI runs the integration and browser suites against PostgreSQL. An earlier learning backup rehearsal restored migrations 1–10 and synthetic enrollment, progress, and certificate records to a fresh database. Gateway-hosted checkout and external webhook delivery still need a Razorpay Test Mode merchant account and staging HTTPS webhook.

The Career Counselling browser journey uses the same PostgreSQL and payment simulator. It covers staff verification, all five prices, concurrent seat reservations, failed payment retries, confirmation, cancellation, refunds, late payments, appointment completion, and archive behaviour.

The Internships browser journey covers host verification, eligibility and approvals, all five duration-based fees, payment retries and refunds, placement dates, attendance, assignment review, and completion.

The Job Applications browser journey covers package publication, all four prices, consent and private resume access, credit exhaustion and withdrawal, expiry, and application status updates.

The Job Information browser journey covers search, combined filters, pagination, source links, publication, and saved-listing ownership.

The Study Abroad browser journey covers university selection, the ₹20,000 checkout, case manager access, checklist revisions, milestones, cancellation, and refunds.

The Education Visa browser journey uses a local scanner protocol simulator. It checks quotes, payment, private document access, rejected or unavailable scans, a delayed upload, and submission milestones. A staff review applies only to the document version displayed in the review form. The suite verifies that an open review tab cannot approve a replacement upload.

The Study in India browser journey covers college discovery, the ₹2,000 checkout, paid guidance, admission progress, and ownership across the domestic and international routes. Replayed capture events leave a single payment milestone in the application's history.

Web career module QA covers all seven career modules with simulated Razorpay and checks mobile browser layouts and accessibility. A local backup rehearsal restored migrations 1–21, class attendance, and audited exam intake settings. An earlier rehearsal restored a synthetic paid visa case and its encrypted document. Hosted Razorpay, deployed visa scanner configuration, and staging acceptance still need a staging environment. Publishing requires approved courses and listings.

## Phase 1 policy previews

The public footer links to `/policies/privacy`, `/policies/refunds`, `/policies/cancellations`, and `/policies/support`. The owner approved the wording and the service-specific refund and cancellation rules. The [approved previews](apps/web/src/features/policies/policy-drafts.ts) are readable without signing in and display a preview notice and `noindex` metadata. Staff review requests through the existing workflows.

## Support tickets and notifications

Signed-in users can open and reopen tickets, follow public replies, and view their own ticket history at `/dashboard/support`. Support staff, Admins, and Super Admins use `/admin/support` to assign tickets, set priority, add private notes, reply and resolve requests. Staff replies and resolution appear in the recipient's notification center at `/dashboard/notifications`. Membership activation also generates a notification. Test payments are labeled in their activation notice.

Before publication, add the operating entity and address, support and privacy contacts, grievance officer details, support hours, data retention and parent or guardian consent practices, and the effective date. Confirm the staff owner for requests that need review and disclose program and case milestone values used to calculate refunds before payment. Check the approved pages in staging before release.

The [browser test](tests/e2e/policies.test.mjs) passed for the approved previews. It covers signed-out access from the footer, direct loads, approved policy wording, cross-links, preview metadata, mobile accessibility, and the response for an unknown policy route.

## Phase 1 staging deployment and sign-off

1. Provision staging hosting for the web app and API, a staging PostgreSQL database, a test SMTP inbox, and an HTTPS staging origin. Grant the deployer access to the repository, deployment logs, and staging secret store. A hosting-provider hostname is sufficient. Keep the Razorpay webhook route reachable over HTTPS if browser access to staging is restricted.
2. From the repository root, install with `npm ci` and build with `npm run build`. Set the web build's `API_INTERNAL_URL` to the deployed API base including `/api/v1`. Run the services with `npm run start -w @tig/web` and `npm run start -w @tig/api`, or use the hosting provider's equivalent start commands. Bind the API to the host and port expected by the provider.
3. Configure the API from [the environment template](apps/api/.env.example). Use `NODE_ENV=production`, `AUTH_ENABLED=true`, and the exact browser HTTPS origin in `WEB_ORIGIN` without a trailing slash. Use separate staging keys for authentication, MFA, and visa storage. Mount the approved School and College exam bank privately and set `MEMBERSHIP_EXAM_BANK_FILE` to its absolute path. The API applies migrations and publishes configured exam versions at startup. Check `/api/v1/health/live` and `/api/v1/health/ready` through the web proxy, then verify test email and bootstrap the staging Super Admin using the role command above.
4. Configure [Razorpay Test Mode](#razorpay-checkout-and-membership-activation) with `RAZORPAY_ALLOW_LIVE=false`. Verify signed callbacks on the public webhook, then complete School and College onboarding through exam submission, payment, receipt, resume, and dashboard. Check failed payment retry and refund reconciliation. Configure [private visa storage and ClamAV](#education-visa), then verify clean and rejected synthetic files, scanner unavailability, private access, and restoration of an encrypted upload using a staging backup.
5. Publish the owner-approved staging catalog. Check that customers can find and use the seven learning and seven career modules with the approved content. Verify staff fulfillment, all three dashboard roles, approved policy pages, and operational monitoring. Record the deployed revision, staging URL, test results, and owner approval in [the Phase 1 plan](Plan.md#phase-1-web-core-learning-and-career).

Use the following owner inputs for staging sign-off.

| Input | What to provide |
|---|---|
| Staging access | The hosting project or provider decision, HTTPS staging URL if one exists, deploy and logs access, and an email address for the first staging Super Admin. Connect staging PostgreSQL, test SMTP, private persistent visa storage and ClamAV. |
| Razorpay Test Mode | Access to configure automatic capture and webhook delivery. Put the Test Mode API credentials and distinct webhook secret in the staging secret store. |
| Exam banks and catalog | Reviewed School and College exam bank JSON through private storage, plus approved launch content for all 14 modules. Include the prices, schedules, eligibility, provider details and document checklists that apply to each offering. |
| Policies and service ownership | Legal entity and address, support and privacy contacts, grievance officer contact, support hours, effective date, retention and parent or guardian consent practices, and designated staff for fulfillment, cancellations, disputes and refunds. Include the Talent Hunt tie and payout procedure and any paid portions or milestone amounts used in refund calculations. |

Publish all seven learning modules from `/admin/courses`, including Talent Hunt competitions. Use the corresponding links in `/admin` to publish the seven career catalogs. For Schooling and College Programs and for Study Abroad and Study in India, include approved refund values in the customer-visible offering details. For Education Visa, include the amounts and any separately approved third-party fees in the quote note the customer sees before accepting.

For the staging restore, take a matching database backup and private document snapshot while test writes are paused, or use a coordinated point-in-time backup. Restore both into isolated targets and configure the matching visa storage key through the secret store. Open the restored paid case, download its synthetic document as an authorized user, and confirm that a different student cannot access it. Record the backup reference and result in the [staging acceptance record](Plan.md#phase-1-staging-acceptance-record).

To rehearse locally, run the [Education Visa browser test](tests/e2e/education-visa.test.mjs) with `TIG_E2E_VISA_RESTORE=1` and a loopback `TEST_DATABASE_URL` whose user can create databases. Put `pg_dump` and `pg_restore` on `PATH` or set `TIG_PG_BIN` to their directory. The test uses synthetic case data, restores the fixture into a temporary database and document directory, verifies recovery through the API, and removes the restore targets.

The 18 local browser journeys use simulated payments and scanning where needed. Phase 1 requires staging evidence for hosted Razorpay, the deployed scanner and restore, and the approved policies, courses, and listings before release sign-off.

## Developer workflow

Feature branches, small pull requests, review, automated checks, updated API contracts and tests. Ignore `.env`, `.env.local`, `node_modules`, `.next`, `dist`, coverage and logs. Commit sanitized environment examples and lockfiles. Never commit customer documents or production dumps.

## Troubleshooting

| Problem           | Check                                                 |
|-------------------|-------------------------------------------------------|
| PostgreSQL connection | Host, port, TLS, encoded password, permissions |
| 401/403           | Session, role, ownership, cookie and CSRF settings    |
| Proxy/CORS        | Origin, rewrite target, HTTPS                         |
| Payment pending   | Webhook signature, reconciliation, order state        |
| Duplicate booking | Atomic reservation and idempotency                    |
| Build failure     | Node version, lockfile, workspace names, TS config    |

## Ownership and status

Open product requirements are in [Plan.md](./Plan.md). Confirm repository ownership, commercial terms, and licensing with the client.
