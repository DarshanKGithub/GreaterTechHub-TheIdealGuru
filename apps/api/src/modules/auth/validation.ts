import { roles } from "@tig/contracts";
import { z } from "zod";
import { HttpError } from "../../http-error.js";

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(1).max(128);
const newPassword = password.min(12, "Use at least 12 characters for your password.");
const name = z.string().trim().min(1).max(100);
const token = z.string().regex(/^[\w-]{43}$/, "The link is invalid or expired.");
const authenticatorCode = z.string().regex(/^\d{6}$/, "Enter a six-digit code.");
export const totpCode = z.object({ code: authenticatorCode }).strict();
export const recoveryCode = z.strictObject({
  code: z.string().trim().toLowerCase().regex(/^[a-f0-9]{32}$/, "Enter the 32 characters of your recovery code."),
});
export const emailForm = z.object({ email }).strict();
export const loginForm = z.object({ email, password }).strict();
export const verifyForm = z.object({ token, name, password: newPassword }).strict();
export const resetForm = z.object({ token, password: newPassword }).strict();
export const changePasswordForm = z.strictObject({ currentPassword: password, password: newPassword, code: authenticatorCode.optional() })
  .refine((input) => input.currentPassword !== input.password, "Choose a different password.");
export const profileForm = z.object({ name }).strict();
export const mfaSetupForm = z.object({ password }).strict();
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
