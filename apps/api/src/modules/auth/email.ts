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

  return async (email, purpose, token, teacherName) => {
    const verify = purpose === "verify";
    const teacher = purpose === "teacher_invite";
    const url = new URL(verify || teacher ? "/verify-email" : "/reset-password", env.WEB_ORIGIN);
    if (verify || teacher) url.searchParams.set(teacher ? "teacher" : "signup", "1");
    url.hash = new URLSearchParams({ token }).toString();
    const message = teacher ? {
      subject: "Set up your Ideal Guru teacher account",
      text: `You’ve been invited to teach on The Ideal Guru. Use the link below within 24 hours to set up your account:\n${url}\n\n${teacherName ? `When signing in, use the name ${teacherName}.\n\n` : ""}If you weren’t expecting this invitation, you can ignore this email.`,
    } : verify ? {
      subject: "Finish creating your Ideal Guru account",
      text: `Verify your email within one hour using the link below and the password you chose at registration:\n${url}\n\nIf you did not request an account, you can ignore this email.`,
    } : {
      subject: "Reset your Ideal Guru password",
      text: `Set a new password using this link within 30 minutes:\n${url}\n\nIf you did not request a reset, you can ignore this email.`,
    };
    await mailer.sendMail({
      from: env.EMAIL_FROM, to: email, ...message,
    });
  };
}
