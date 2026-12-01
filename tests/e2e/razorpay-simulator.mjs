import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";

export function razorpaySimulator() {
  const keyId = "rzp_test_e2e";
  const keySecret = randomBytes(32).toString("hex");
  const webhookSecret = randomBytes(32).toString("hex");
  const orders = new Map();
  const payments = new Map();
  const signature = (secret, value) => createHmac("sha256", secret).update(value).digest("hex");

  async function send(url, request) {
    const { origin, pathname, searchParams } = new URL(url);
    assert.equal(origin, "https://api.razorpay.com");
    assert.equal(request.headers.authorization, `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`);
    if (pathname === "/v1/orders" && request.method === "POST") {
      const input = JSON.parse(request.body);
      assert.equal(input.partial_payment, false);
      assert.equal(input.currency, "INR");
      if ([...orders.values()].some((order) => order.receipt === input.receipt)) {
        return Response.json({ error: { code: "BAD_REQUEST_ERROR" } }, { status: 400 });
      }
      const order = {
        id: `order_qa${orders.size + 1}`, receipt: input.receipt, amount: input.amount, currency: input.currency,
        status: "created", amount_paid: 0, amount_due: input.amount,
      };
      orders.set(order.id, order);
      return Response.json(order);
    }
    assert.equal(request.method, "GET");
    if (pathname === "/v1/orders") {
      return Response.json({ items: [...orders.values()].filter((order) => order.receipt === searchParams.get("receipt")) });
    }
    const [, , resource, id, child] = pathname.split("/");
    if (resource === "orders" && child === "payments" && orders.has(id)) {
      return Response.json({ items: [...payments.values()].filter((payment) => payment.order_id === id) });
    }
    const found = resource === "orders" ? orders.get(id) : resource === "payments" ? payments.get(id) : undefined;
    return found ? Response.json(found) : Response.json({ error: { code: "BAD_REQUEST_ERROR" } }, { status: 404 });
  }

  function authorize(orderId) {
    const order = orders.get(orderId);
    assert.ok(order);
    order.status = "attempted";
    const payment = {
      id: `pay_qa${payments.size + 1}`, order_id: orderId, amount: order.amount, currency: order.currency,
      status: "authorized", captured: false, amount_refunded: 0,
    };
    payments.set(payment.id, payment);
    return payment;
  }

  function capture(payment) {
    const order = orders.get(payment.order_id);
    payment.status = "captured";
    payment.captured = true;
    Object.assign(order, { status: "paid", amount_paid: payment.amount, amount_due: 0 });
    return order;
  }

  function checkoutConfirmation(payment) {
    return {
      razorpay_order_id: payment.order_id,
      razorpay_payment_id: payment.id,
      razorpay_signature: signature(keySecret, `${payment.order_id}|${payment.id}`),
    };
  }

  async function webhook(origin, id, event, entities) {
    const body = JSON.stringify({ event, created_at: Math.floor(Date.now() / 1000), payload: entities }, null, 2);
    const response = await fetch(`${origin}/api/v1/webhooks/razorpay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json", "X-Razorpay-Event-Id": id,
        "X-Razorpay-Signature": signature(webhookSecret, body),
      },
      body,
    });
    assert.equal(response.status, 204, await response.text());
  }

  return { keyId, keySecret, webhookSecret, orders, send, authorize, capture, checkoutConfirmation, webhook };
}

export async function interceptCheckout(page) {
  await page.route("https://checkout.razorpay.com/v1/checkout.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.Razorpay = class {
      constructor(options) { this.options = options; }
      on() {}
      open() {
        window.qaCheckout = this.options;
        const dialog = document.createElement("dialog");
        dialog.setAttribute("aria-label", "Simulated Razorpay Checkout");
        for (const [label, complete] of [["Close checkout", false], ["Return payment confirmation", true]]) {
          const button = document.createElement("button");
          button.textContent = label;
          button.onclick = () => {
            dialog.close();
            dialog.remove();
            if (complete) this.options.handler(window.qaConfirmation);
            this.options.modal.ondismiss();
          };
          dialog.append(button);
        }
        document.body.append(dialog);
        dialog.showModal();
      }
    };`,
  }));
}
