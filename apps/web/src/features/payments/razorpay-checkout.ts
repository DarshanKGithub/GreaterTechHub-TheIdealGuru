import type { RazorpayConfirmation } from "@tig/contracts";

type Settings = {
  key: string; order_id: string; amount: number; currency: "INR"; name: string; description: string;
  handler: (confirmation: RazorpayConfirmation) => void;
  modal: { ondismiss: () => void };
};

type Razorpay = new (settings: Settings) => {
  open(): void;
  on(event: "payment.failed", handler: () => void): void;
};

declare global {
  interface Window { Razorpay?: Razorpay }
}

let loading: Promise<Razorpay> | undefined;

export function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (loading) return loading;
  loading = new Promise<Razorpay>((resolve, reject) => {
    const script = document.createElement("script");
    function fail() {
      window.clearTimeout(timer);
      script.remove();
      reject(new Error("Razorpay Checkout could not be loaded. Try again."));
    }
    const timer = window.setTimeout(fail, 15_000);
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      window.clearTimeout(timer);
      if (window.Razorpay) resolve(window.Razorpay);
      else fail();
    };
    document.head.append(script);
  }).finally(() => { loading = undefined; });
  return loading;
}
