import nodemailer from "nodemailer";
import type { parseEnv } from "../../config/env.js";
import type { AuthEmail } from "./accounts.js";

export function createAuthEmail(env: ReturnType<typeof parseEnv>): AuthEmail {
  const mailer = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    requireTLS: env.NODE_ENV === "production" && !env.SMTP_SECURE,
    auth: env.SMTP_USER && env.SMTP_PASSWORD ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10_000,
  });

  return async (email, purpose, token) => {
    const verify = purpose === "verify";
    const url = new URL(verify ? "/verify-email" : "/reset-password", env.WEB_ORIGIN);
    url.hash = new URLSearchParams({ token }).toString();
    await mailer.sendMail({
      from: env.EMAIL_FROM, to: email,
      subject: verify ? "Finish creating your Ideal Guru account" : "Reset your Ideal Guru password",
      text: verify
        ? `Set up your account using this link within one hour:\n${url}\n\nIf you did not request an account, you can ignore this email.`
        : `Set a new password using this link within 30 minutes:\n${url}\n\nIf you did not request a reset, you can ignore this email.`,
    });
  };
}
