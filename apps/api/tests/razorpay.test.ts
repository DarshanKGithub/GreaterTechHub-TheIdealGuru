import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { validGatewaySignature } from "../src/modules/checkout/razorpay.js";
import { membershipEnd } from "../src/modules/checkout/settlement.js";
import { parseEnv } from "../src/config/env.js";

describe("Razorpay primitives", () => {
  it("validates the exact raw bytes and rejects malformed signatures", () => {
    const raw = Buffer.from('{ "event": "payment.captured" }');
    const secret = "test webhook secret";
    const signature = createHmac("sha256", secret).update(raw).digest("hex");
    expect(validGatewaySignature(raw, signature, secret)).toBe(true);
    expect(validGatewaySignature(Buffer.from(JSON.stringify(JSON.parse(raw.toString()))), signature, secret)).toBe(false);
    expect(validGatewaySignature(raw, "error", secret)).toBe(false);
  });

  it("clamps provisional calendar periods to the end of the target UTC month", () => {
    expect(membershipEnd(new Date("2024-02-29T10:30:00Z"), 12).toISOString()).toBe("2025-02-28T10:30:00.000Z");
    expect(membershipEnd(new Date("2025-08-31T10:30:00Z"), 6).toISOString()).toBe("2026-02-28T10:30:00.000Z");
  });

  it("requires explicit live enablement and distinct checkout and webhook credentials", () => {
    const options = {
      AUTH_ENABLED: "true", DATABASE_URL: "postgresql://localhost/test",
      JWT_ACCESS_SECRET: "ab".repeat(32), MFA_ENCRYPTION_KEY: "cd".repeat(32),
      SMTP_HOST: "localhost", EMAIL_FROM: "test@example.test",
      RAZORPAY_ENABLED: "true", RAZORPAY_KEY_ID: "rzp_live_example",
      RAZORPAY_KEY_SECRET: "key secret", RAZORPAY_WEBHOOK_SECRET: "webhook secret",
    };
    expect(() => parseEnv(options)).toThrow("RAZORPAY_ALLOW_LIVE");
    expect(parseEnv({ ...options, RAZORPAY_KEY_ID: "rzp_test_example" }).RAZORPAY_ENABLED).toBe(true);
    expect(() => parseEnv({ ...options, RAZORPAY_ALLOW_LIVE: "true" })).toThrow("WEB_ORIGIN");
    expect(() => parseEnv({
      ...options, RAZORPAY_ALLOW_LIVE: "true", RAZORPAY_WEBHOOK_SECRET: options.RAZORPAY_KEY_SECRET,
    })).toThrow("RAZORPAY_WEBHOOK_SECRET");
  });
});
