import express, { type Request } from "express";
import type { CounsellingOrder, InternshipOrder, ServiceOrder, StudyAbroadOrder, StudyService, VisaOrder } from "@tig/contracts";
import { z } from "zod";
import { HttpError } from "../../http-error.js";
import { db } from "../../db/database.js";
import { readBooking } from "../counselling/bookings.js";
import { createInternshipOrder, internshipApplication } from "../internships/applications.js";
import { createJobPackageOrder, jobPackageOrderView, ownedJobPackageOrder } from "../job-applications/packages.js";
import { ownedStudyAbroadOrder, readStudyCase } from "../study-abroad/cases.js";
import { acceptVisaQuote, ownedVisaOrder, visaPaymentDetails } from "../education-visa/cases.js";
import { readRequest } from "../services/requests.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { limit } from "../auth/rate-limit.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";
import { courseOrderView, createCourseOrder, ownedCourseOrder } from "./course-orders.js";
import type { BookingOrderRecord, InternshipOrderRecord, PayableOrder, ServiceOrderRecord } from "./models.js";
import {
  createOrder, createQuote, listMemberships, listOrders, orderView, ownedOrder, paymentView, preparePayment, requestRefund, reviewOrders,
} from "./orders.js";
import { gatewayOrderId, gatewayPaymentId, type CheckoutOptions } from "./razorpay.js";
import { confirmCheckout, reconcileOrder } from "./settlement.js";
import { handleWebhook } from "./webhooks.js";

const objectId = z.string().regex(/^[a-f0-9]{24}$/);
const quoteForm = z.object({ attemptId: objectId }).strict();
const orderForm = z.object({ quoteId: objectId }).strict();
const courseOrderForm = z.object({ enrollmentId: objectId }).strict();
const refundForm = z.object({ reason: z.string().trim().min(5).max(300) }).strict();
const confirmationForm = z.object({
  razorpay_order_id: gatewayOrderId,
  razorpay_payment_id: gatewayPaymentId,
  razorpay_signature: z.string().regex(/^[a-fA-F0-9]{64}$/),
}).strict();

const checkoutUnavailable = () => new HttpError(503, "CHECKOUT_UNAVAILABLE", "Payments are currently unavailable.");

export function checkoutRouter(isReady: () => boolean, auth?: AuthOptions, config?: CheckoutOptions, visaStorageConfigured = false) {
  const router = express.Router();
  router.post("/webhooks/razorpay", express.raw({ type: "application/json", limit: "256kb", inflate: false }), async (request, response) => {
    if (!config || !isReady()) throw checkoutUnavailable();
    if (!Buffer.isBuffer(request.body)) throw new HttpError(400, "INVALID_WEBHOOK_EVENT", "An application/json webhook body is required.");
    await handleWebhook(request.body, request.get("X-Razorpay-Signature"), request.get("X-Razorpay-Event-Id"), config);
    response.status(204).end();
  });

  const paths = ["/quotes", "/orders", "/course-orders", "/booking-orders", "/internship-orders", "/job-package-orders", "/study-abroad-orders", "/study-in-india-orders",
    "/visa-orders", "/service-orders", "/me/orders", "/me/memberships", "/finance/payment-review"];
  router.use(paths, (_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    if (!auth || !isReady()) throw checkoutUnavailable();
    next();
  });
  if (!auth) return router;

  const { signedInUser, requireCsrf } = createBrowserAuth(auth.origin, auth.accessKey);
  router.use(paths, requireCsrf, express.json({ limit: "12kb" }));

  function checkout() {
    if (!config) throw checkoutUnavailable();
    return config;
  }

  function requireVisaStorage() {
    if (!visaStorageConfigured) throw new HttpError(503, "VISA_STORAGE_UNAVAILABLE", "Secure document storage is required before visa checkout.");
  }

  async function student(request: Request) {
    const user = await signedInUser(request);
    requireRoles(user, "student");
    return user;
  }

  router.post("/quotes", async (request, response) => {
    const { _id } = await student(request);
    const { attemptId } = validate(quoteForm, request.body);
    const options = checkout();
    await limit("membership-quote", _id.toString(), 30, 60_000);
    response.json({ data: await createQuote(_id, attemptId, options.mode), meta: {} });
  });

  router.post("/orders", async (request, response) => {
    const { _id } = await student(request);
    const { quoteId } = validate(orderForm, request.body);
    const order = await createOrder(_id, quoteId, checkout().mode);
    response.json({ data: orderView(order), meta: {} });
  });

  router.post("/course-orders", async (request, response) => {
    const user = await student(request);
    const { enrollmentId } = validate(courseOrderForm, request.body);
    const options = checkout();
    await limit("course-order", user._id, 30, 60_000);
    const order = await createCourseOrder(user._id, enrollmentId, options);
    response.json({ data: courseOrderView(order, options.mode), meta: {} });
  });

  async function ownedBookingOrder(userId: string, id: string) {
    const [order] = await db()<BookingOrderRecord[]>`SELECT * FROM orders WHERE _id = ${id} AND user_id = ${userId} AND kind = 'booking'`;
    if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "Appointment order not found.");
    return order;
  }

  async function ownedInternshipOrder(userId: string, id: string) {
    const [order] = await db()<InternshipOrderRecord[]>`SELECT * FROM orders WHERE _id = ${id} AND user_id = ${userId} AND kind = 'internship'`;
    if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "Internship order not found.");
    return order;
  }

  async function ownedServiceOrder(userId: string, id: string) {
    const [order] = await db()<ServiceOrderRecord[]>`SELECT * FROM orders WHERE _id = ${id} AND user_id = ${userId} AND kind = 'service'`;
    if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "Service order not found.");
    return order;
  }

  async function view(order: PayableOrder, service: StudyService = "study-abroad") {
    if (order.kind === "membership") return orderView(order);
    const mode = config?.mode ?? "live";
    if (order.kind === "course") return courseOrderView(order, mode);
    if (order.kind === "job_package") return jobPackageOrderView(order, mode);
    if (order.kind === "service") {
      const serviceRequest = await readRequest(order.serviceRequestId, order.userId, order.mode);
      const canPay = order.mode === mode && order.status === "pending" && serviceRequest.status === "held" &&
        Boolean(serviceRequest.holdUntil && Date.parse(serviceRequest.holdUntil) > Date.now());
      return { ...paymentView(order), pricing: order.pricing, serviceRequest, canPay } satisfies ServiceOrder;
    }
    if (order.kind === "education_visa") {
      const { caseId, canPay } = await visaPaymentDetails(order.educationVisaQuoteId);
      return { ...paymentView(order), pricing: order.pricing, caseId, quoteId: order.educationVisaQuoteId,
        canPay: canPay && order.mode === mode && order.status === "pending" } satisfies VisaOrder;
    }
    if (order.kind === "study_abroad") {
      const studyCase = await readStudyCase({ kind: "student", userId: order.userId }, mode, order.studyAbroadCaseId, service);
      return { ...paymentView(order), pricing: order.pricing, studyCase } satisfies StudyAbroadOrder;
    }
    if (order.kind === "internship") {
      const application = await internshipApplication(order.userId, mode, order.internshipApplicationId);
      return { ...paymentView(order), pricing: order.pricing, application } satisfies InternshipOrder;
    }
    const booking = await readBooking(order.userId, order.bookingId, mode);
    return { ...paymentView(order), pricing: order.pricing, booking } satisfies CounsellingOrder;
  }

  router.post("/internship-orders", async (request, response) => {
    const user = await student(request);
    const { applicationId } = validate(z.strictObject({ applicationId: objectId }), request.body);
    const options = checkout();
    await limit("internship-order", user._id, 30, 60_000);
    response.json({ data: await view(await createInternshipOrder(user._id, applicationId, options.mode)), meta: {} });
  });

  router.post("/job-package-orders", async (request, response) => {
    const user = await student(request);
    const { packageId } = validate(z.strictObject({ packageId: objectId }), request.body);
    const options = checkout();
    await limit("job-package-order", user._id, 30, 60_000);
    response.json({ data: await view(await createJobPackageOrder(user._id, packageId, options.mode)), meta: {} });
  });
  router.post("/visa-orders", async (request, response) => {
    const user = await student(request);
    const { caseId, quoteId } = validate(z.strictObject({ caseId: objectId, quoteId: objectId }), request.body);
    requireVisaStorage();
    const options = checkout();
    await limit("visa-accept-quote", user._id, 20, 60_000);
    response.json({ data: await view(await acceptVisaQuote(user._id, caseId, quoteId, options.mode)), meta: {} });
  });

  for (const [path, findOrder] of [
    ["/orders", ownedOrder], ["/course-orders", ownedCourseOrder], ["/booking-orders", ownedBookingOrder],
    ["/internship-orders", ownedInternshipOrder], ["/job-package-orders", ownedJobPackageOrder],
    ["/study-abroad-orders", (owner: string, id: string) => ownedStudyAbroadOrder(owner, id, "study-abroad")],
    ["/study-in-india-orders", (owner: string, id: string) => ownedStudyAbroadOrder(owner, id, "study-in-india")],
    ["/visa-orders", ownedVisaOrder], ["/service-orders", ownedServiceOrder],
  ] as const) {
    const service = path === "/study-in-india-orders" ? "study-in-india" : "study-abroad";
    router.get(`${path}/:id`, async (request, response) => {
      const user = await signedInUser(request);
      response.json({ data: await view(await findOrder(user._id, validate(objectId, request.params.id)), service), meta: {} });
    });
    router.post(`${path}/:id/payment`, async (request, response) => {
      const user = path === "/service-orders" ? await signedInUser(request) : await student(request);
      const order = await findOrder(user._id, validate(objectId, request.params.id));
      if (order.kind === "education_visa") requireVisaStorage();
      await limit("prepare-payment", user._id, 20, 60_000);
      response.json({ data: await preparePayment(order, checkout()), meta: {} });
    });
    router.post(`${path}/:id/payment/verify`, async (request, response) => {
      const user = await signedInUser(request);
      const order = await findOrder(user._id, validate(objectId, request.params.id));
      const input = validate(confirmationForm, request.body);
      await limit("verify-payment", user._id, 30, 60_000);
      response.json({ data: await view(await confirmCheckout(order, input, checkout()), service), meta: {} });
    });
    router.post(`${path}/:id/payment/reconcile`, async (request, response) => {
      const user = await signedInUser(request);
      const order = await findOrder(user._id, validate(objectId, request.params.id));
      await limit("reconcile-payment", user._id, 20, 60_000);
      response.json({ data: await view(await reconcileOrder(order, checkout()), service), meta: {} });
    });
  }

  router.get("/me/orders", async (request, response) => {
    const user = await signedInUser(request);
    response.json({ data: await listOrders(user._id), meta: {} });
  });

  router.get("/me/memberships", async (request, response) => {
    const user = await signedInUser(request);
    response.json({ data: await listMemberships(user._id), meta: {} });
  });

  router.post("/orders/:id/refund-requests", async (request, response) => {
    const user = await signedInUser(request);
    const order = await ownedOrder(user._id, validate(objectId, request.params.id));
    const { reason } = validate(refundForm, request.body);
    response.json({ data: orderView(await requestRefund(order, reason)), meta: {} });
  });

  router.get("/finance/payment-review", async (request, response) => {
    requireRoles(await signedInUser(request), "finance", "admin", "super_admin");
    response.json({ data: await reviewOrders(), meta: {} });
  });

  return router;
}
