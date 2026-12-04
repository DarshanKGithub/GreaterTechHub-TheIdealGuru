# The Ideal Guru — Development Plan

Repository alignment review · 30 November 2026. Product baseline is the supplied **The Idealguru finalplan.docx**. The delivery roadmap uses the agreed sequence of two web phases followed by the mobile app.

The core membership workflow and prices broadly align with the Word plan. Of the 24 numbered modules, 14 are implemented and ten are planned. Implementation status reflects source, browser routes, and test coverage in the repository. Launch status still depends on published content, production configuration, and staging acceptance.

## 1. Product vision

Build a membership-led education, career and service marketplace for students, parents and professionals. Deliver the responsive website across Phases 1 and 2. Begin the mobile app in Phase 3 after the complete website passes its release checks. Revenue comes from memberships, courses, bookings, service fees and product sales. Partner commissions require agreement. No employment, visa, admission, loan or medical outcome is guaranteed.

## 2. Architecture

The repository uses Next.js App Router, TypeScript, Tailwind CSS, a separate Node.js Express API, PostgreSQL, npm workspaces, REST `/api/v1`, Zod, and Razorpay. Visa document storage uses a private encrypted filesystem volume with ClamAV scanning. Object storage and Redis workers remain deployment options.

``` mermaid
flowchart TD
  U[Users and administrators] --> W[Next.js frontend]
  W --> A[Node.js Express API]
  A --> M[(PostgreSQL)]
  A --> P[Razorpay]
  P --> A
  A --> S[Private file storage]
  A --> Q[Background jobs and notifications]
```

The API owns authorization, pricing, exam grading and state transitions. Use HTTPS, same-origin proxy, secure HttpOnly cookies, short-lived JWT access tokens, rotating refresh tokens and CSRF protection. Separate development, staging and production environments.

## 3. Roles

| Role                   | Access                                                |
|------------------------|-------------------------------------------------------|
| Student/customer       | Own profile, courses, exams, orders, resume, bookings |
| Parent                 | Linked child records and consent only                 |
| Teacher                | Assigned lessons, assessments, attendance             |
| Counsellor/clinician   | Assigned appointments; clinical records restricted    |
| Employer/institute     | Own listings and consented applications               |
| Service partner/seller | Own offerings, bookings and fulfillment               |
| Finance                | Reconciliation, refunds, settlements                  |
| Support                | Limited case metadata                                 |
| Admin                  | Catalog, users, exams, reports                        |
| Super admin            | Role grants, configuration, audit; MFA required       |

Enforce ownership and organization boundaries at the API. Deny by default.

## 4. User journey and screens

New users create and verify an account before signing in. Student-only accounts then take a published 50-question membership exam, pay for membership, save their first resume, and open the member dashboard. Sign-in resumes the first incomplete step, including an open attempt, a pending membership payment, or an unsaved resume draft. The API enforces confirmed payment for the resume builder and a saved resume for the member dashboard. Staff and other non-student-only roles reach their authorized workspaces after sign-in.

The onboarding check uses existing account records. A qualifying payment is a captured membership purchase in the current Razorpay mode that has not been fully refunded. An expired term still counts as a completed payment. If the account loses its last qualifying payment or saved resume, it returns to the corresponding step. Public catalogs and individual services have their own access and payment rules. Search visibility and deployment at the proposed domain require staging or production verification.

The repository includes home and module catalogs, registration and recovery, member and admin dashboards, exam results, checkout and receipts, resumes, and module-specific workspaces. The owner approved the Privacy, Refunds, Cancellations, and Support wording and the service-specific refund and cancellation rules. The public footer links to the approved previews. Additional public information pages, the notification center, and the partner portal remain follow-up scope.

## 5. Membership rules

| Minimum score | Discount | School/year | College/semester |
|--------------:|---------:|------------:|-----------------:|
|            0% |       0% |       ₹2500 |            ₹3000 |
|           70% |      10% |       ₹2250 |            ₹2700 |
|           80% |      20% |       ₹2000 |            ₹2400 |
|           90% |      40% |       ₹1500 |            ₹1800 |
|           95% |      50% |       ₹1250 |            ₹1500 |
|           98% |      80% |        ₹500 |             ₹600 |

The implementation applies the highest qualifying threshold. With 50 equally weighted questions, 48 correct gives 96% and first qualifies for the 50% tier. The API saves answers, enforces deadlines and one attempt per track and exam version, grades on the server, and stores versioned prices in integer paise. The current quote expires after 15 minutes. School membership runs one calendar year and College membership uses a provisional six-month semester. Confirm exam policy, renewal terms, and semester length before launch.

Checkout creates a quote, pending order, and Razorpay order. A signed webhook or independent Razorpay reconciliation verifies captured funds, amount, currency, and order identifiers before the API activates membership and issues a receipt. Refund requests and disputes have a staff review workflow. Finance processes approved refunds in Razorpay.

Resume builder: personal details, education, skills, projects, experience, achievements, template selection, preview and authorized PDF export. Default private; share only with consent.

## 6. All 24 modules

Prices below are INR. TBD means the Word plan leaves a decision open. **Implemented** indicates an application workflow with web and API entry points. **Partial** identifies a remaining Word plan requirement. **Planned** entries list proposed workflows and endpoints. Setup and current browser routes are in the [README module catalog](./README.md#module-catalog-and-status).

### 6.1 English Language

**Phase:** 1. **Pricing:** General 500; Home 1000; Daily 1500; Business 2000.

**Status:** Implemented. The API fixes the four fees and supports grammar, vocabulary, spoken practice, quizzes and progress. Admins supply the lesson content.

**Requirements:** General covers grammar and common words. Home adds short conversations. Daily adds spoken English and common vocabulary. Business covers advanced grammar and fluent spoken English.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/english-language`, `GET /api/v1/english-language/:id`, `POST /api/v1/english-language/requests`, `GET /api/v1/me/english-language`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.2 Career Counselling

**Phase:** 1. **Pricing:** Career group 1000; personal 2000; parents group 1000; personal 2000; face-to-face 4000.

**Status:** Implemented. Staff verify counsellors, publish slots, and manage paid individual and group appointments.

**Requirements:** Verified counsellors, slots, group capacity, appointments.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/career-counselling`, `GET /api/v1/career-counselling/:id`, `POST /api/v1/career-counselling/requests`, `GET /api/v1/me/career-counselling`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.3 Medical Counselling

**Phase:** 2. **Pricing:** Personal 1000; group TBD.

**Status:** Implemented with consent, verified provider listings, scheduled personal and group bookings, and paid access to private provider links. Staff enter the group fee.

**Requirements:** Verified clinicians, consent, confidential appointments.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/medical-counselling`, `GET /api/v1/medical-counselling/:id`, `POST /api/v1/medical-counselling/requests`, `GET /api/v1/me/medical-counselling`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.4 Schooling

**Phase:** 1. **Pricing:** 2500/year.

**Status:** Implemented with a ten-month term, ninth-month exam, result release within ten days, and a two-month internship. The API enforces the passing prerequisite for a next session when staff link it to the prior session.

**Requirements:** 4 subjects, 8 lectures each, 10 months, exam month 9, results within 10 days, 2-month internship; pass required for next session.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/schooling`, `GET /api/v1/schooling/:id`, `POST /api/v1/schooling/requests`, `GET /api/v1/me/schooling`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.5 College Programs

**Phase:** 1. **Pricing:** 2500/semester.

**Status:** Implemented. The API calculates the College session end date ten calendar months after its start date. If the target month lacks the start day, the API uses its last day. The API enforces a fifth-month exam, result release within ten days, a two-month internship after results, and a passing result for enrollment in linked next sessions.

**Requirements:** Four subjects with eight lectures each, a ten-month academic term, an exam in month five, results within ten days, and a two-month internship. College membership has its own price and term. Previously published academic sessions follow their recorded dates. An earlier unpublished draft with a different duration requires a replacement draft before publication.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/college-programs`, `GET /api/v1/college-programs/:id`, `POST /api/v1/college-programs/requests`, `GET /api/v1/me/college-programs`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.6 Events

**Phase:** 2. **Pricing:** Ticket + 200.

**Status:** Implemented with published listings, capacity reservations, checkout, private QR tickets, staff check-in and refund review. The checkout adds ₹200 per ticket.

**Requirements:** Event catalog, capacity, checkout, QR ticket and cancellation.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/events`, `GET /api/v1/events/:id`, `POST /api/v1/events/requests`, `GET /api/v1/me/events`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.7 Competitive Coaching

**Phase:** 1. **Pricing:** TBD.

**Status:** Implemented. Exam categories and timed mock tests are available. Staff publish courses and set approved fees. IIT preparation maps to IIT-JEE, and MBBS preparation maps to NEET in the current catalog.

**Requirements:** UPSC, SSC, State PSC, CLAT, IIT-JEE, NEET, NET/JRF, SI, constable; lessons and mock tests.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/competitive-coaching`, `GET /api/v1/competitive-coaching/:id`, `POST /api/v1/competitive-coaching/requests`, `GET /api/v1/me/competitive-coaching`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.8 Certified Courses

**Phase:** 1. **Pricing:** 3000/course.

**Status:** Implemented with the fixed fee, required assessments, PDF certificates, and public certificate verification by code.

**Requirements:** Enrollment, completion criteria, certificate verification.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/certified-courses`, `GET /api/v1/certified-courses/:id`, `POST /api/v1/certified-courses/requests`, `GET /api/v1/me/certified-courses`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.9 Yoga and Meditation

**Phase:** 2. **Pricing:** 365 days 15000; 6 months 12000; 3 months 11000; 45 days 10000.

**Status:** Implemented with the four priced durations, published schedules, paid enrollment and staff-recorded attendance.

**Requirements:** Schedules, attendance, enrollment.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/yoga-and-meditation`, `GET /api/v1/yoga-and-meditation/:id`, `POST /api/v1/yoga-and-meditation/requests`, `GET /api/v1/me/yoga-and-meditation`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.10 Talent Hunt

**Phase:** 1. **Pricing:** School 400; district 800; state 1000; national 1500.

**Status:** Implemented. New competitions accept classes 8–12, undergraduate years 1–4, and postgraduate years 1–2 at all four levels. Each competition runs one timed exam and ranks paid entrants separately by academic category within that competition’s level and eligible location. The results show the top 50 per category and the entrant’s own rank, using anonymous entry codes.

**Requirements:** Run a paid timed exam and award the following prizes in each eligible class or academic-year category at each level.

| Level | Registration | First prize | Second prize | Third prize |
|---|---:|---:|---:|---:|
| School | ₹400 | ₹21,000 | ₹15,000 | ₹11,000 |
| District | ₹800 | ₹31,000 | ₹25,000 | ₹21,000 |
| State | ₹1,000 | ₹51,000 | ₹41,000 | ₹31,000 |
| National | ₹1,500 | ₹1,00,000 | ₹81,000 | ₹71,000 |

Equal scores share a rank. An uncontested top-three rank shows the scheduled amount. A tie affecting a prize shows a pending review instead of assigning an amount. A full refund removes the entry and updates the standings. Staff confirm awards and arrange payment outside the app. Migration 18 preserves existing grade-range competitions, entry codes, and their original rankings.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/talent-hunt`, `GET /api/v1/talent-hunt/:id`, `POST /api/v1/talent-hunt/requests`, `GET /api/v1/me/talent-hunt`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.11 Healing and Mental Health

**Phase:** 2. **Pricing:** 30 days 4500; 3 months 5500; unspecified duration 6500.

**Status:** Implemented with consent, verified provider listings, paid packages and staff-recorded attendance. Staff enter the approved duration for the ₹6,500 package.

**Requirements:** Qualified professionals, confidential bookings, crisis escalation.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/healing-and-mental-health`, `GET /api/v1/healing-and-mental-health/:id`, `POST /api/v1/healing-and-mental-health/requests`, `GET /api/v1/me/healing-and-mental-health`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.12 Internships

**Phase:** 1. **Pricing:** Institute 45 days 4000, 60 days 6000; company 45 days 6500, 60 days 8000, 6 months 15000.

**Status:** Implemented with all five fees, listing verification, applications, approved checkout, and placement progress.

**Requirements:** Verified listings, applications, assignments, attendance, completion.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/internships`, `GET /api/v1/internships/:id`, `POST /api/v1/internships/requests`, `GET /api/v1/me/internships`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.13 Job Applications

**Phase:** 1. **Pricing:** 10 companies 2000; 20 2400; 50 2500; unlimited 3200.

**Status:** Implemented with all four package prices and a consented resume workflow. Staff handle submissions and enter a validity period when publishing an unlimited package.

**Requirements:** Package credits, consent, resume selection, application tracking.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/job-applications`, `GET /api/v1/job-applications/:id`, `POST /api/v1/job-applications/requests`, `GET /api/v1/me/job-applications`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.14 Job Information

**Phase:** 1. **Pricing:** TBD.

**Status:** Implemented as a public directory for government and private vacancies, with source links and private saved listings.

**Requirements:** Government/private vacancies, deadlines, eligibility, source links.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/job-information`, `GET /api/v1/job-information/:id`, `POST /api/v1/job-information/requests`, `GET /api/v1/me/job-information`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.15 Study Abroad

**Phase:** 1. **Pricing:** 20000.

**Status:** Implemented with the fixed fee, university selection, assigned case managers, checklist review, and milestones. Staff handle document files outside this checklist workflow.

**Requirements:** University selection, case manager, document checklist, milestones.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/study-abroad`, `GET /api/v1/study-abroad/:id`, `POST /api/v1/study-abroad/requests`, `GET /api/v1/me/study-abroad`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.16 Education Visa

**Phase:** 1. **Pricing:** Country-dependent.

**Status:** Implemented with country offerings, staff-issued quotes, private scanned document uploads, and case milestones.

**Requirements:** Country-specific checklist, quotes, secure documents, status.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/education-visa`, `GET /api/v1/education-visa/:id`, `POST /api/v1/education-visa/requests`, `GET /api/v1/me/education-visa`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.17 Study in India

**Phase:** 1. **Pricing:** 2000.

**Status:** Implemented with the fixed fee, searchable college offerings, paid guidance, and staff-managed application milestones.

**Requirements:** College discovery, admission guidance and applications.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/study-in-india`, `GET /api/v1/study-in-india/:id`, `POST /api/v1/study-in-india/requests`, `GET /api/v1/me/study-in-india`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.18 Travel

**Phase:** 2. **Pricing:** 1000 + service charges.

**Status:** Implemented with the four vehicle options, itinerary requests, partner-confirmed quotes, checkout and staff fulfillment.

**Requirements:** Car, traveller, bus, bike; itinerary, partner quote and booking.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/travel`, `GET /api/v1/travel/:id`, `POST /api/v1/travel/requests`, `GET /api/v1/me/travel`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.19 Hotels

**Phase:** 2. **Pricing:** 1000 + service charges.

**Status:** Implemented with city-based listings, stay details, partner-confirmed quotes, checkout and staff fulfillment.

**Requirements:** City, dates, guests, partner quote and confirmation.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/hotels`, `GET /api/v1/hotels/:id`, `POST /api/v1/hotels/requests`, `GET /api/v1/me/hotels`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.20 Bank Loans

**Phase:** 2. **Pricing:** 5000 + platform fee.

**Status:** Implemented as consent-based paid referrals. Customers submit documents through the lender’s verified HTTPS portal and the lender makes the decision.

**Requirements:** Authorized lender referrals, consent, secure documents, fee disclosure.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/bank-loans`, `GET /api/v1/bank-loans/:id`, `POST /api/v1/bank-loans/requests`, `GET /api/v1/me/bank-loans`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.21 Hospitals

**Phase:** 2. **Pricing:** 15000/year; 10% treatment discount.

**Status:** Implemented with verified partners, an annual membership code and staff recording of the 10% benefit against an eligible treatment invoice.

**Requirements:** Partner hospitals, membership verification, eligible treatment redemption.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/hospitals`, `GET /api/v1/hospitals/:id`, `POST /api/v1/hospitals/requests`, `GET /api/v1/me/hospitals`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.22 Foreign Languages

**Phase:** 1. **Pricing:** 12000 each.

**Status:** Implemented. Admins can publish German, Spanish, Swedish, and Māori courses. The API sets all four fees at ₹12,000. Māori is the New Zealand option and uses `mi-NZ` for spoken practice. PostgreSQL migration 19 adds the option to existing databases.

**Requirements:** Grammar, vocabulary, and spoken-practice lessons with a required quiz or assessment for each published course. The repository interprets the source label “Swedan” as Swedish.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/foreign-languages`, `GET /api/v1/foreign-languages/:id`, `POST /api/v1/foreign-languages/requests`, `GET /api/v1/me/foreign-languages`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.23 Product Selling

**Phase:** 2. **Pricing:** Product-dependent.

**Status:** Implemented with SKU inventory, a cart with per-SKU checkout, shipping tracking and staff-approved return requests.

**Requirements:** iPhones initially; SKU, inventory, cart, checkout, shipping and returns.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/product-selling`, `GET /api/v1/product-selling/:id`, `POST /api/v1/product-selling/requests`, `GET /api/v1/me/product-selling`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

### 6.24 Offers

**Phase:** 2. **Pricing:** Admin-configured.

**Status:** Implemented with service-specific percent-off codes, expiry and redemption caps. Each eligible order can use one code.

**Proposed requirements:** Coupon eligibility, expiry, caps, stacking and redemption.

**Screens:** Published catalog, detail, relevant enrollment/request form, checkout where applicable, personal history, admin management.

**API:** `GET /api/v1/offers`, `GET /api/v1/offers/:id`, `POST /api/v1/offers/requests`, `GET /api/v1/me/offers`. Use shared checkout and booking engines where applicable.

**Acceptance:** Admin can publish and archive offerings; eligible users see correct terms and complete the applicable workflow; users see their own status; unauthorized access and duplicate requests are blocked. Verify the specific rules above and failure/cancellation paths.

## 7. PostgreSQL data design

The table below describes the proposed domain model across all phases. The [database schema and migrations](./apps/api/src/db) describe the current PostgreSQL implementation.

Use primary and foreign keys for related records and JSONB for bounded snapshots such as exam content, pricing and resume sections. Add timestamps and owner and organization IDs. Use constraints, indexes and transactions for payment activation and reservations. Do not store card data.

| Table or record group | Key fields                                        | Indexes                          |
|-----------------------|---------------------------------------------------|----------------------------------|
| users                 | email, passwordHash, roles, status                | unique normalized email          |
| profiles              | userId, education, category, guardianId           | unique userId                    |
| organizations         | ownerId, type, verification                       | ownerId/status                   |
| plans                 | category, pricePaise, period, version             | category/version unique          |
| memberships           | userId, planId, orderId, startAt, endAt, status   | orderId unique; userId/status    |
| exams                 | type, version, questionRefs, duration, rules      | type/status                      |
| questions             | prompt, options, answerKey, marks, version        | category/version                 |
| attempts              | userId, examId, answers, expiresAt, score, status | userId/examId                    |
| quotes                | userId, items, discount, totalPaise, expiresAt    | userId/status                    |
| orders                | userId, itemsSnapshot, totalPaise, status         | unique orderNumber               |
| payments              | orderId, gatewayOrderId, gatewayPaymentId, status | unique gateway IDs where present |
| webhookEvents         | provider, eventId, status                         | provider/eventId unique          |
| refunds               | paymentId, amountPaise, status                    | paymentId                        |
| resumes               | userId, sections, template                        | userId                           |
| offerings             | module, providerId, pricePaise, status            | module/status                    |
| courses               | offeringId, curriculum, rules                     | offeringId                       |
| lessons               | courseId, sequence, videoKey                      | courseId/sequence unique         |
| enrollments           | userId, courseId, orderId, status                 | userId/courseId                  |
| progress              | enrollmentId, lessonId, completion                | pair unique                      |
| certificates          | enrollmentId, verificationCode                    | unique verificationCode          |
| providers             | userId, credentials, verification                 | userId/status                    |
| slots                 | providerId, startAt, capacity, reserved           | providerId/startAt               |
| bookings              | userId, slotId, orderId, status                   | userId/status                    |
| jobs / internships    | organizationId, eligibility, deadline             | status/deadline                  |
| applications          | userId, listingId, resumeId, status               | userId/listingId                 |
| entitlements          | userId, orderId, remaining, expiresAt             | userId/type                      |
| cases                 | userId, type, assignedTo, checklist, status       | assignedTo/status                |
| documents             | ownerId, storageKey, scanStatus                   | unique storageKey                |
| consents              | subjectId, guardianId, purpose, policyVersion     | subjectId/purpose                |
| events / tickets      | capacity, schedule / eventId, QR token            | unique ticket token              |
| products / inventory  | SKU, price / available, reserved                  | unique SKU                       |
| coupons / redemptions | code, rules / couponId, orderId                   | unique code; couponId/orderId    |
| notifications         | userId, readAt, deliveryStatus                    | userId/createdAt                 |
| auditLogs             | actorId, action, target, timestamp                | actorId/timestamp                |

Extend with cohorts, sessions, hospitals, hotels and referrals as needed. Use atomic capacity updates, unique idempotency keys and bounded arrays. TTL only for disposable sessions/locks, not financial records. Clinical records need separate permissions and retention policies.

## 8. Core REST API

The prefix is `/api/v1`. Success responses use `{ data, meta }` and errors use `{ error: { code, message, requestId } }`. The table includes proposed cross-module endpoints. Use the [OpenAPI file](./docs/openapi.yaml) for the documented core contract and the [mounted routers](./apps/api/src/app.ts) for current module endpoints.

| Method       | Endpoint                                                  | Purpose                 |
|--------------|-----------------------------------------------------------|-------------------------|
| POST         | /auth/register, /auth/login, /auth/refresh, /auth/logout  | Session lifecycle       |
| POST         | /auth/verify, /auth/forgot-password, /auth/reset-password | Recovery                |
| GET/PATCH    | /me                                                       | Profile                 |
| GET          | /plans                                                    | Membership plans        |
| POST         | /exams/:id/attempts                                       | Start exam              |
| PATCH        | /attempts/:id/answers                                     | Save answers            |
| POST         | /attempts/:id/submit                                      | Grade                   |
| GET          | /attempts/:id/result                                      | Result                  |
| POST         | /quotes, /orders                                          | Price and order         |
| POST         | /orders/:id/payment                                       | Gateway checkout        |
| POST         | /webhooks/razorpay                                        | Signed raw-body webhook |
| GET          | /me/orders, /me/memberships                               | History                 |
| POST         | /orders/:id/refund-requests                               | Refund request          |
| GET/POST     | /resumes                                                  | List/create             |
| PATCH/DELETE | /resumes/:id                                              | Edit/delete             |
| GET          | /resumes/:id/pdf                                          | Export                  |
| GET          | /courses/:id/lessons                                      | Entitled content        |
| PUT          | /enrollments/:id/progress/:lessonId                       | Progress                |
| GET          | /providers/:id/slots                                      | Availability            |
| POST         | /bookings, /bookings/:id/cancel                           | Booking lifecycle       |
| POST         | /applications                                             | Consented application   |
| POST         | /documents/upload-intents                                 | Private upload          |
| GET          | /documents/:id/download                                   | Authorized download     |
| GET          | /admin/reports                                            | Reports                 |
| POST/PATCH   | /admin/offerings, /admin/offerings/:id                    | Catalog                 |
| GET          | /health/live, /health/ready                               | Health checks           |

States: membership pending → active → expired/cancelled; attempt started → submitted → graded or expired; order pending → paid → fulfilled or failed/cancelled; paid → refund_pending → refunded/partially_refunded; booking held → confirmed → completed or cancelled/expired; application draft → submitted → reviewing → accepted/rejected/withdrawn. Validate every transition.

## 9. Security and compliance

- Argon2id password hashing, rate limits, token rotation, privileged MFA, audit logs.
- Validate input, use parameterized SQL, prevent XSS, CSRF and IDOR, restrict CORS and use CSP.
- PostgreSQL TLS, restricted network access, least privilege, encrypted backups and restore tests.
- Private uploads, malware scanning, size/type limits, short-lived signed URLs; no sensitive logs.
- Guardian consent, data minimization, deletion/retention procedures and age-appropriate UI. Obtain legal review of applicable Indian privacy, tax, consumer, healthcare, lending and marketplace rules.
- Verify partners; distinguish paid training from employment; disclose fees and refunds; qualified clinical professionals and emergency escalation.
- Deduplicate signed webhooks, reconcile payments, handle out-of-order events and alert on discrepancies.

## 10. Roadmap

The [implementation checkpoint](IMPLEMENTATION_STATUS.md) records engineering progress against the end-to-end brief. Local implementation can proceed alongside Phase 1 staging acceptance. Release sign-off still follows the gates below.

| Phase | Deliverable | Completion gate |
|---|---|---|
| 1 · Web Core, Learning and Career | Complete membership and onboarding, the Super Admin, Teacher, and Student dashboards, seven learning modules, and seven career modules. | The three dashboards pass role and access checks, all 14 modules pass staging acceptance, and the first web release is ready. |
| 2 · Web Marketplace and Full Web Release | Build the ten remaining modules, integrate them into the same website, and finish the full 24-module web scope. | All 24 modules pass end-to-end web acceptance, production smoke tests, payment and fulfillment checks, and rollback and restore verification. |
| 3 · Mobile App | Build the mobile app after Phase 2 web acceptance. Reuse the web platform’s APIs and business rules. | Approved mobile scope, passed device and production API tests, and completion of store release requirements. |

### Phase 1 Web Core Learning and Career

The repository already has the core web journey and workflows for 14 modules. Start here by turning those workflows into a release-ready website.

| Dashboard | Phase 1 scope | Repository status |
|---|---|---|
| Super Admin | Manage role grants, review audit history, and access administrative reports and configuration. Require MFA and enforce Super Admin permissions on the API. | Implemented at `/admin/super-admin`. Super Admins can pause or reopen new published attempts per track and review the intake change history. Existing attempts continue through submission and checkout. |
| Teacher | View assigned classes and students, manage assigned lessons and assessments, and record attendance. Limit access to the teacher’s assigned classes and students. | Implemented at `/teacher`. Staff create classes and assign teachers and students at `/admin/classes`. Teachers post and edit lessons and assessments, enter marks, and record attendance. Students view class materials and their own records at `/classes`. |
| Student | Continue from onboarding into membership, receipts, resumes, enrolled courses, assessments, results, and progress. Limit records to the signed-in student. | Implemented at `/dashboard`. The learning overview combines accessible courses, assigned classes, recent course assessments, and the student's own class marks. Scheduled course results appear after release. |

1. On 3 December 2026, local verification passed the production build, all 39 workspace tests and all 18 browser journeys, including signed-out policy access and mobile accessibility. Both School and College membership journeys cover sign-in, exam submission, captured payment, first resume save, and dashboard access. The College journey also verifies semester pricing and the exam discount. The browser suite used disposable PostgreSQL, simulated Razorpay, and a visa scanner simulator. The production-mode API passed liveness and database readiness, set a Secure CSRF cookie, and loaded both private synthetic exam banks.
2. Verify both membership tracks in staging with reviewed exam banks and hosted Razorpay Test Mode, including interrupted attempts, failed payments, the receipt in Memberships and orders, resume saving, and dashboard access.
3. Publish approved offerings for English Language, Schooling, College Programs, Competitive Coaching, Certified Courses, Talent Hunt, and Foreign Languages. Confirm the Talent Hunt prize tie and payout procedure.
4. Publish approved offerings for Career Counselling, Internships, Job Applications, Job Information, Study Abroad, Education Visa, and Study in India. Confirm who handles bookings, applications, document review, cancellations, and refunds. Verify visa scanning and document restore in staging.
5. Verify all three dashboards in staging, including teacher assignment boundaries, Super Admin MFA and exam intake controls, and the Student dashboard onboarding and result release gates.
6. Add the operating entity and address, support and privacy contacts, grievance officer details, support hours, data retention and parent or guardian consent practices, and the effective date. Confirm who handles refund and cancellation requests that need review, and disclose any paid program or case milestone values used to calculate refunds before payment. Verify the approved pages in staging alongside deployment, monitoring, and backup restore. The 3 December 2026 local backup rehearsal restored migrations 1–21, class attendance, an audited exam intake change, and a synthetic paid visa case with a byte-for-byte check of the decrypted document.

Release sign-off requires a deployed staging environment with hosted Razorpay Test Mode and visa scanning, plus approved courses, listings, and policies from the project owner. Use the [staging deployment and sign-off runbook](README.md#phase-1-staging-deployment-and-sign-off) to perform and record acceptance.

#### Phase 1 staging acceptance record

Record the staging web URL, deployed revision, test date, and reviewer with the results below. Link to test evidence or record the relevant staging order, case, or deployment reference. Record owner approval and its date after the staging checks are complete.

| Area | Staging evidence to record | Status |
|---|---|---|
| Deployment | HTTPS web origin, API liveness and readiness through the web proxy, test email delivery, and monitoring visibility | Pending |
| Membership | School and College runs with the reviewed exam banks, interrupted and expired attempts, hosted Razorpay Test Mode checkout, failed payment retry, signed capture and refund events, the in-app receipt, first resume, and dashboard access | Pending |
| Learning | Approved offerings and completion of the customer and fulfillment journeys for English Language, Schooling, College Programs, Competitive Coaching, Certified Courses, Talent Hunt, and Foreign Languages. Record the Talent Hunt tie and payout procedure. | Pending |
| Career | Approved listings and completion of the customer and staff journeys for Career Counselling, Internships, Job Applications, Job Information, Study Abroad, Education Visa, and Study in India | Pending |
| Role boundaries | Super Admin MFA, role controls and exam intake audit, Teacher assignment boundaries, and Student onboarding, record ownership and result release | Pending |
| Visa and recovery | Deployed scanner accepts a clean synthetic upload and rejects a scanner test file, scanner outage blocks uploads, documents stay private, and an isolated restore recovers a paid case and its encrypted document | Pending |
| Policies and fulfillment | Published approved policies, verified support and grievance contacts, before-payment disclosures, and staff ownership for requests requiring review | Pending |

On 3 December 2026, the configured Razorpay Test Mode credentials authenticated to the orders API. Verification and password reset emails reached the local SMTP inbox, and both links worked. The local visa test used a ClamAV protocol simulator to verify clean uploads and rejection on malware or scanner error. A local PostgreSQL backup restored through migration 27 into an isolated database alongside a copy of the encrypted document snapshot. The case and payment records were recovered, the owner downloaded the restored document byte-for-byte, and a different student was denied access. The staging deployment and provider checks are pending.

### Phase 2 Web Marketplace and Full Web Release

Build these groups in order once Phase 1 is accepted. Each group needs its published catalog, customer workflow, staff fulfillment and support, and checkout or refund tests where applicable.

1. **Events and Yoga and Meditation** use shared scheduling, capacity, payments, and cancellation. Add tickets for Events and enrollment and attendance for Yoga.
2. **Travel and Hotels** add provider availability or quotes, fee disclosure, confirmation, and cancellation.
3. **Product Selling and Offers** add the initial iPhone catalog, inventory, checkout, order fulfillment, returns, and promotional rules.
4. **Medical Counselling, Healing and Mental Health, Bank Loans, and Hospitals** add verified providers or partners, consent and eligibility checks, and the service-specific booking, referral, or discount workflows. Release each service once its terms, partners, and information-handling procedures are approved.

Re-test the entire member journey and all 24 modules on the deployed web platform. Verify finance reconciliation, fulfillment and support handoffs, accessibility, monitoring, and rollback. Close Phase 2 with full web acceptance before mobile development begins.

### Phase 3 Mobile App

After both web phases are accepted, agree the mobile release scope and target platforms. Reuse the production API for sign-in, onboarding, membership, resumes, and the selected learning, booking, and application journeys. Verify account security, payments, connectivity, accessibility, and upgrades on supported devices before store submission.

Delivery dates depend on scope approval, content, partner agreements, provider access, hosting, and release acceptance.

## 11. Testing and release

Unit: score thresholds, rounding, eligibility, state transitions. Integration: PostgreSQL transactions, concurrent reservations, webhook replay, wrong amount, refunds and ownership. E2E: registration to membership, failed payment, expired attempt, resume export, course completion, booking cancellation and admin restrictions. Use Vitest, Supertest and Playwright. Test accessibility, mobile, slow networks and load against agreed targets. Release only after UAT, security review, monitoring, backup restore and rollback readiness.

## 12. Deployment and operations

Next.js on Vercel or equivalent, Express on managed Node hosting, managed PostgreSQL, private object storage and optional Redis. CI runs lint, typecheck, tests and build. Deploy staging first, smoke test, approve production. Monitor latency, errors, webhook lag, payment failures, database capacity, backups and support queues. Free tiers are prototype options, not production guarantees.

## 13. Business reporting

Track registration-to-exam and exam-to-paid conversion, renewals, revenue by module, refunds, course completion, booking fulfillment and support resolution. Separate gross transaction value, platform revenue, taxes and partner payables.

## 14. Open decisions

- Confirm any membership requirements for individual services, whether course fees are additional, and what production domain to use. The source lists College membership at ₹3,000 per semester and College Programs at ₹2,500 per semester as distinct charges.
- Confirm membership exam weighting, retakes, pass marks, quote expiry, renewals, and the provisional College membership term.
- Confirm the operational procedure for Talent Hunt prize ties, award approval, and payouts before launch.
- Confirm group medical and coaching prices, the duration of the ₹6,500 mental health package, and unlimited job package validity.
- Travel/hotel base charges, loan platform fee, hospital exclusions, taxes, commissions and refunds.
- Partner APIs versus manual fulfillment, content ownership, professional verification, consent, retention, support SLA and mobile scope.

## 15. Definition of done

Release requires approved acceptance criteria, reviewed code, passing tests, documented APIs, verified permissions, responsive accessible UI, monitoring, rollback readiness, and stakeholder approval. See the [README testing and build section](./README.md#testing-and-build) for local and CI coverage.
