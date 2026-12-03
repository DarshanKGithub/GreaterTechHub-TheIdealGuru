export const policyLinks = [
  { policy: "privacy", label: "Privacy" },
  { policy: "refunds", label: "Refunds" },
  { policy: "cancellations", label: "Cancellations" },
  { policy: "support", label: "Support" },
] as const;

type Policy = {
  title: string;
  summary: string;
  sections: {
    heading: string;
    paragraphs: string[];
    links?: { href: string; label: string }[];
  }[];
};

export const policies: Record<(typeof policyLinks)[number]["policy"], Policy> = {
  privacy: {
    title: "Privacy policy",
    summary: "How The Ideal Guru handles information when you use your account or request a service.",
    sections: [
      {
        heading: "Information we use",
        paragraphs: [
          "We use your name, email address and account information to verify your account, sign you in and keep it secure. Session and security cookies help maintain sign-in and protect account actions.",
          "Depending on the services you use, we keep exam answers and results, course progress, class assessments and attendance, resumes, appointment details, applications and case records. For visa cases, we also handle the documents you choose to upload. Payment records include order details, payment references, status and refunds. Razorpay handles payment details entered at its checkout.",
        ],
      },
      {
        heading: "Who can see your information",
        paragraphs: [
          "Assigned teachers and staff use the information they need to deliver classes, review documents or manage your case. Resumes are private by default. If you consent to share a resume with a job application, authorized staff can use the copy attached to that application. Anyone with a valid course certificate code can see the recipient name, course and issue date.",
          "Visa files are scanned on upload and accepted files are stored encrypted. Use the designated visa upload screen for passports and other visa files.",
        ],
      },
      {
        heading: "Account changes and privacy requests",
        paragraphs: [
          "You can update account details in Settings and edit or delete your own resumes. For other requests about your information, including corrections or deletion, use the support details on the Support page once they are published. The final policy will include the organization responsible for your information, the privacy contact, retention periods and how parent or guardian consent is handled.",
        ],
        links: [{ href: "/policies/support", label: "Support" }],
      },
    ],
  },
  refunds: {
    title: "Refund policy",
    summary: "Where to request a refund, how payments are reviewed and what happens to paid access.",
    sections: [
      {
        heading: "Request a review",
        paragraphs: [
          "For membership, sign in, open Memberships and orders, select the paid order and choose Request refund when the option is available. Give a short reason. For a course or career service, find the order or case reference in the relevant account area and use the support contact once it is published.",
          "Staff review captured payments and process approved refunds through Razorpay. If a payment shows as pending or you believe you paid twice, keep the order and payment references so staff can reconcile the charge.",
        ],
      },
      {
        heading: "Rules for every paid service",
        paragraphs: [
          "We refund duplicate charges and payments captured for an order we cannot fulfil. If we or our provider cancel a service, you can choose a full refund for the affected service or accept a replacement. We review complaints about missing or materially misdescribed services based on what was delivered. These terms preserve your rights under applicable law.",
        ],
      },
      {
        heading: "Membership and learning",
        paragraphs: [
          "School and College membership. Request a full refund within seven calendar days of payment if you have yet to save a resume or use another membership benefit. The pre-payment exam does not count as membership use. After that, we review billing and service issues individually.",
          "English Language, Competitive Coaching, Certified Courses and Foreign Languages. Request a full refund within seven calendar days of payment if you have yet to complete a lesson or mock test, submit an assessment, attend a live session or receive a certificate. Opening a course page alone does not count as use.",
          "Schooling and College Programs. Request a full refund before the published program start date. After the start date, staff review the undelivered portion using the course schedule, attendance and the values disclosed before payment.",
          "Talent Hunt. Request a full refund before the competition exam opens. After it opens, staff review platform failures and entry errors individually.",
        ],
      },
      {
        heading: "Counselling, internships and job applications",
        paragraphs: [
          "Career Counselling. Cancelling before the appointment starts qualifies for a full refund. For a late cancellation or missed appointment, you can request one reschedule if a slot is available. Staff review exceptional cases.",
          "Internships. Withdraw before the placement starts for a full refund. Once it starts, staff review any undelivered portion against the published placement schedule.",
          "Job Application packages. Request a full refund before the first application is sent. This includes unlimited packages. After the first application is sent, you can still withdraw individual requests under the cancellation policy. Staff review failures to deliver the purchased service separately.",
        ],
      },
      {
        heading: "Study and visa services",
        paragraphs: [
          "Study Abroad and Study in India. Request a full refund before the first paid milestone in the offer is completed. After that, staff refund undelivered milestones at the amounts disclosed before payment. If admission is declined, staff review the case when the promised guidance was incomplete or misrepresented.",
          "Education Visa. Request a full refund before the first paid milestone in the quote is completed. After that, staff refund undelivered milestones. Staff may deduct a third-party fee only if you approved it in advance, it was already paid, and the third party cannot return it. If a visa is refused, staff review the case when the promised service was incomplete or misrepresented.",
        ],
      },
      {
        heading: "After a refund",
        paragraphs: [
          "A full refund removes the membership or paid course access linked to that payment. It also revokes a paid course certificate where applicable. A partial refund preserves membership or course access. The order history records a processed refund after confirmation.",
          "We aim to initiate approved refunds within three business days and share the refund reference. Razorpay returns the money to the original payment method. The credit date depends on the bank and payment method.",
        ],
        links: [
          { href: "/policies/cancellations", label: "Cancellation policy" },
          { href: "/policies/support", label: "Support" },
        ],
      },
    ],
  },
  cancellations: {
    title: "Cancellation policy",
    summary: "How to cancel an appointment or withdraw from an application, and when payment review applies.",
    sections: [
      {
        heading: "Cancellation fees and refunds",
        paragraphs: [
          "We charge no separate cancellation fee. If we or our provider cancel a paid service, you can choose a full refund for the affected service or accept a replacement. See the Refund policy for service-specific deadlines and how staff calculate refunds for work already started.",
        ],
        links: [{ href: "/policies/refunds", label: "Refund rules by service" }],
      },
      {
        heading: "Appointments, courses and internships",
        paragraphs: [
          "Cancel a career counselling appointment in My counselling appointments before it starts. In My learning, you can cancel a course enrollment request before a payment order exists. If checkout has already started, you can close it and return to the same order. Check the order status before retrying a payment.",
          "You can withdraw from an internship application in My internships before completion. Captured payments for cancelled counselling appointments or withdrawn internships go to staff refund review. If you cancel late or miss a counselling appointment, you can request one reschedule if a slot is available.",
        ],
      },
      {
        heading: "Applications and cases",
        paragraphs: [
          "For job application requests, withdrawing before the request is sent restores the application credit. After it is sent, withdrawal ends access to the resume copy attached to the request, and the credit remains used.",
          "For study or visa services, open the relevant case to check its stage and available options. If a cancellation option is unavailable, use the Support page. Have your case reference ready so staff can review which paid milestones were delivered.",
        ],
        links: [
          { href: "/policies/refunds", label: "Refund policy" },
          { href: "/policies/support", label: "Support" },
        ],
      },
    ],
  },
  support: {
    title: "Support",
    summary: "Find help with account access, payments, courses, applications and privacy requests.",
    sections: [
      {
        heading: "Start with your account",
        paragraphs: [
          "If you cannot sign in, request a password reset using your registered email. For an order, booking or application, sign in and open its details to check its status and copy the reference. For a membership refund, use Request refund on the paid order when it is available.",
        ],
        links: [{ href: "/login", label: "Sign in" }, { href: "/forgot-password", label: "Reset your password" }],
      },
      {
        heading: "What to include in a support request",
        paragraphs: [
          "Include your registered email address, the order or case reference, what happened, and what you need help with. Keep passwords, one-time codes, full card details and visa documents out of support messages. Use the document upload in your case for visa files.",
        ],
      },
      {
        heading: "Support and complaints contact",
        paragraphs: [
          "We aim to acknowledge complaints within 48 hours and resolve them within one month of receipt. The published page will list the support and complaints contacts and support hours. Use those details for help with a service, a payment concern or a privacy request.",
        ],
        links: [
          { href: "/policies/privacy", label: "Privacy policy" },
          { href: "/policies/refunds", label: "Refund policy" },
          { href: "/policies/cancellations", label: "Cancellation policy" },
        ],
      },
    ],
  },
};
