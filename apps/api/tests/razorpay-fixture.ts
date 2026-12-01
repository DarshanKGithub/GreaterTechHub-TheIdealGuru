import type { GatewayOrder, GatewayPayment, PaymentGateway } from "../src/modules/checkout/razorpay.js";

export class RazorpayFixture implements PaymentGateway {
  readonly orders = new Map<string, GatewayOrder>();
  readonly payments = new Map<string, GatewayPayment>();
  loseCreateResponse = false;

  async createOrder(receipt: string, amount: number) {
    if ((await this.findOrders(receipt)).length > 0) throw new Error("Duplicate receipt");
    const order: GatewayOrder = {
      id: `order_fixture${this.orders.size + 1}`, receipt, amount, currency: "INR",
      status: "created", amount_paid: 0, amount_due: amount,
    };
    this.orders.set(order.id, order);
    if (this.loseCreateResponse) {
      this.loseCreateResponse = false;
      throw new Error("Order created but response lost");
    }
    return order;
  }

  async findOrders(receipt: string) {
    return [...this.orders.values()].filter((order) => order.receipt === receipt);
  }

  async getOrder(id: string) {
    const order = this.orders.get(id);
    if (!order) throw new Error("Unknown fixture order");
    return order;
  }

  async getPayment(id: string) {
    const payment = this.payments.get(id);
    if (!payment) throw new Error("Unknown fixture payment");
    return payment;
  }

  async getOrderPayments(id: string) {
    return [...this.payments.values()].filter((payment) => payment.order_id === id);
  }

  capture(id: string) {
    const order = this.orders.get(id);
    if (!order) throw new Error("Unknown fixture order");
    order.status = "paid";
    order.amount_due = 0;
    order.amount_paid = order.amount;
    const payment: GatewayPayment = {
      id: `pay_fixture${this.payments.size + 1}`, order_id: id, amount: order.amount, currency: order.currency,
      captured: true, status: "captured", amount_refunded: 0,
    };
    this.payments.set(payment.id, payment);
    return payment;
  }
}
