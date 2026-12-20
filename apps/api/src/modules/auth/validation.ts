import { roles } from "@tig/contracts";
import { z } from "zod";
import { HttpError } from "../../http-error.js";

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(1).max(128);
const newPassword = password.min(12, "Use at least 12 characters for your password.");
const name = z.string().trim().min(1).max(100);
const mobile = z.string().trim().max(32)
  .transform((value) => value.replace(/[ ().-]/g, ""))
  .pipe(z.string().regex(/^\+?[0-9]{7,15}$/, "Enter a valid mobile number."));
const dateOfBirth = z.iso.date().refine((value) => value >= "0001-01-01" && value <= new Date().toISOString().slice(0, 10),
  "Enter a valid date of birth.");
const token = z.string().regex(/^[\w-]{43}$/, "The link is invalid or expired.");
const authenticatorCode = z.string().regex(/^\d{6}$/, "Enter a six-digit code.");
export const totpCode = z.object({ code: authenticatorCode }).strict();
export const recoveryCode = z.strictObject({
  code: z.string().trim().toLowerCase().regex(/^[a-f0-9]{32}$/, "Enter the 32 characters of your recovery code."),
});
export const emailForm = z.object({ email }).strict();
export const registrationForm = z.strictObject({
  email, password: newPassword, name, fatherName: name, motherName: name, mobile, dateOfBirth,
  address: z.string().trim().min(1).max(500), schoolName: z.string().trim().min(1).max(160),
  alternateMobile: mobile.optional(),
});
export const loginForm = z.strictObject({
  email, password, name: name.optional(), mobile: mobile.optional(), dateOfBirth: dateOfBirth.optional(),
});
export const verifyForm = z.strictObject({
  token, name: name.optional(), password: newPassword, mobile: mobile.optional(), dateOfBirth: dateOfBirth.optional(),
});
export const teacherInviteForm = z.strictObject({
  name: name.refine((value) => !/[\r\n\u0000]/u.test(value), "Enter a single-line teacher name."), email,
});
export type RegistrationInput = z.output<typeof registrationForm>;
export type LoginInput = z.output<typeof loginForm>;
export type VerificationInput = z.output<typeof verifyForm>;
export const resetForm = z.object({ token, password: newPassword }).strict();
export const changePasswordForm = z.strictObject({ currentPassword: password, password: newPassword, code: authenticatorCode.optional() })
  .refine((input) => input.currentPassword !== input.password, "Choose a different password.");
export const profileForm = z.object({ name }).strict();
export const mfaSetupForm = z.object({ password }).strict();
export const superAdminGrantForm = z.strictObject({ password, code: authenticatorCode });
export const rolesForm = z.object({
  roles: z.array(z.enum(roles).exclude(["super_admin"])).min(1).max(roles.length - 1)
    .refine((values) => new Set(values).size === values.length, "Select each role once."),
}).strict();

export function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new HttpError(400, "INVALID_INPUT", result.error.issues[0].message);
  }
  return result.data;
}
