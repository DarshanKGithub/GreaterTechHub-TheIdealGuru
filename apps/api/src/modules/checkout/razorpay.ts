import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { HttpError } from "../../http-error.js";

export const gatewayOrderId = z.string().regex(/^order_[a-zA-Z0-9]{1,48}$/);
export const gatewayPaymentId = z.string().regex(/^pay_[a-zA-Z0-9]{1,48}$/);
const amount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const currency = z.string().regex(/^[A-Z]{3}$/);
export const gatewayOrder = z.object({
  id: gatewayOrderId, amount, currency, receipt: z.string().nullable(),
  status: z.enum(["created", "attempted", "paid"]), amount_paid: amount, amount_due: amount,
});
export const gatewayPayment = z.object({
  id: gatewayPaymentId, order_id: gatewayOrderId.nullable(), amount, currency, captured: z.boolean(),
  status: z.enum(["created", "authorized", "captured", "refunded", "failed"]),
  amount_refunded: amount,
});
export type GatewayOrder = z.infer<typeof gatewayOrder>;
export type GatewayPayment = z.infer<typeof gatewayPayment>;

export interface PaymentGateway {
  createOrder(receipt: string, amountPaise: number): Promise<GatewayOrder>;
  findOrders(receipt: string): Promise<GatewayOrder[]>;
  getOrder(id: string): Promise<GatewayOrder>;
  getPayment(id: string): Promise<GatewayPayment>;
  getOrderPayments(id: string): Promise<GatewayPayment[]>;
}

const base = "https://api.razorpay.com/v1";
export const gatewayUnavailable = () => new HttpError(502, "GATEWAY_UNAVAILABLE", "Razorpay is temporarily unavailable. Check the order status before retrying.");

export function createRazorpayGateway(keyId: string, secret: string, send = fetch): PaymentGateway {
  const authorization = `Basic ${Buffer.from(`${keyId}:${secret}`).toString("base64")}`;
  async function request<T>(path: string, schema: z.ZodType<T>, body?: object): Promise<T> {
    try {
      const response = await send(base + path, {
        method: body ? "POST" : "GET", headers: { authorization, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(8000), redirect: "error",
      });
      if (!response.ok) throw gatewayUnavailable();
      return schema.parse(await response.json());
    } catch {
      throw gatewayUnavailable();
    }
  }

  return {
    createOrder: (receipt, amount) => request("/orders", gatewayOrder, { receipt, amount, currency: "INR", partial_payment: false }),
    findOrders: async (receipt) => (await request(
      `/orders?${new URLSearchParams({ receipt, count: "2" })}`,
      z.object({ items: z.array(gatewayOrder) }),
    )).items,
    getOrder: (id) => request(`/orders/${encodeURIComponent(id)}`, gatewayOrder),
    getPayment: (id) => request(`/payments/${encodeURIComponent(id)}`, gatewayPayment),
    getOrderPayments: async (id) => (await request(
      `/orders/${encodeURIComponent(id)}/payments`, z.object({ items: z.array(gatewayPayment) }),
    )).items,
  };
}

export function validGatewaySignature(message: string | Buffer, signature: string | undefined, secret: string) {
  if (!signature || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(message).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

export type CheckoutOptions = {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  mode: "test" | "live";
  gateway: PaymentGateway;
};
