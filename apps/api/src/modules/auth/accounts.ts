import type { Account, Role } from "@tig/contracts";
import { HttpError } from "../../http-error.js";
import { db, newId } from "../../db/database.js";
import { authenticatorCounter, decryptSecret, digest, hashPassword, matchesPassword, newToken } from "./credentials.js";
import type { UserRow } from "./models.js";
import { limit } from "./rate-limit.js";
import type { LoginInput, RegistrationInput, VerificationInput } from "./validation.js";

export type AuthEmail = (email: string, purpose: "verify" | "reset" | "teacher_invite", token: string, teacherName?: string) => Promise<void>;
export type UserRecord = UserRow;

export async function findActiveUser(id: string) {
  const [user] = await db()<UserRow[]>`SELECT * FROM users WHERE _id = ${id} AND status = 'active'`;
  return user;
}

export const mfaRequired = (roles: string[]) =>
  roles.some((role) => ["admin", "super_admin", "finance", "support"].includes(role));

export function accountView(user: UserRecord): Account {
  return {
    id: user._id.toString(), email: user.email, name: user.name,
    roles: user.roles as Role[], mfaEnabled: Boolean(user.mfaSecret),
  };
}

export const invalidCredentials = () => new HttpError(401, "INVALID_CREDENTIALS", "The sign-in details are incorrect.");
const invalidLink = () => new HttpError(400, "INVALID_LINK", "The link is invalid or expired. Request a new one.");

function queueEmail(sendEmail: AuthEmail, email: string, purpose: "verify" | "reset", token: string) {
  void sendEmail(email, purpose, token).catch(() => {
    console.error(`Could not deliver an authentication email (${purpose}).`);
  });
}

export async function register(input: RegistrationInput, sendEmail: AuthEmail) {
  const { email, name, fatherName, motherName, mobile, address, schoolName, alternateMobile, dateOfBirth, password } = input;
  await limit("register", email, 3, 60 * 60_000);
  const passwordHash = await hashPassword(password);
  const token = newToken();
  const now = Date.now();
  const expires = new Date(now + 60 * 60_000);

  // A retry can issue a new link after a short cooldown without changing an active account.
  const [user] = await db()`
    INSERT INTO users (_id, email, name, father_name, mother_name, mobile, address, school_name, alternate_mobile,
      date_of_birth, password_hash, verification_hash, verification_expires_at)
    VALUES (${newId()}, ${email}, ${name}, ${fatherName}, ${motherName}, ${mobile}, ${address}, ${schoolName},
      ${alternateMobile ?? null}, ${dateOfBirth}::date, ${passwordHash}, ${digest(token)}, ${expires})
    ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, father_name = EXCLUDED.father_name,
      mother_name = EXCLUDED.mother_name, mobile = EXCLUDED.mobile, address = EXCLUDED.address,
      school_name = EXCLUDED.school_name, alternate_mobile = EXCLUDED.alternate_mobile, date_of_birth = EXCLUDED.date_of_birth,
      password_hash = EXCLUDED.password_hash, verification_hash = EXCLUDED.verification_hash,
      verification_expires_at = EXCLUDED.verification_expires_at, updated_at = now()
    WHERE users.status = 'pending' AND users.roles = ARRAY['student']::text[] AND
      (users.verification_expires_at IS NULL OR users.verification_expires_at <= ${new Date(expires.getTime() - 60_000)})
    RETURNING _id
  `;

  if (user) queueEmail(sendEmail, email, "verify", token);
}

export async function verifyEmail({ token, name, password, mobile, dateOfBirth }: VerificationInput) {
  const hash = digest(token);
  await limit("verify", hash, 10, 15 * 60_000);
  const [user] = await db()<Pick<UserRow, "_id" | "passwordHash" | "roles">[]>`
    SELECT _id, password_hash, roles FROM users
    WHERE status = 'pending' AND verification_hash = ${hash} AND verification_expires_at > now()
  `;
  if (!user) throw invalidLink();
  const teacherInvitation = user.roles.includes("teacher");
  // A new account requires both the emailed token and the password supplied at registration.
  if (user.passwordHash && !await matchesPassword(password, user.passwordHash)) {
    throw new HttpError(400, "INVALID_INPUT", "Enter the password you chose when registering.");
  }
  if (teacherInvitation && (!mobile || !dateOfBirth)) {
    throw new HttpError(400, "INVALID_INPUT", "Enter your mobile number and date of birth to set up your teacher account.");
  }
  if (!teacherInvitation && !user.passwordHash && !name) {
    throw new HttpError(400, "INVALID_INPUT", "Enter a name for your account.");
  }
  const passwordHash = user.passwordHash ?? await hashPassword(password);
  const legacyName = !teacherInvitation && !user.passwordHash ? name : undefined;
  const [updated] = await db()`
    UPDATE users SET name = COALESCE(${legacyName ?? null}, name), password_hash = ${passwordHash}, status = 'active',
      mobile = COALESCE(${(teacherInvitation && mobile) || null}, mobile),
      date_of_birth = COALESCE(${(teacherInvitation && dateOfBirth) || null}::date, date_of_birth),
      verification_hash = NULL, verification_expires_at = NULL, updated_at = now()
    WHERE _id = ${user._id} AND status = 'pending' AND verification_hash = ${hash} AND verification_expires_at > now()
    RETURNING _id
  `;
  if (!updated) throw invalidLink();
}

export async function authenticate({ email, password, name, mobile, dateOfBirth }: LoginInput) {
  await limit("login", email, 10, 15 * 60_000);
  const [user] = await db()<(UserRow & { mobile: string | null; loginDateOfBirth: string | null })[]>`
    SELECT users.*, to_char(date_of_birth, 'YYYY-MM-DD') AS login_date_of_birth
    FROM users WHERE email = ${email} AND status = 'active'
  `;
  const matches = await matchesPassword(password, user?.passwordHash ?? undefined);
  if (!matches || !user?.passwordHash) throw invalidCredentials();
  if ((user.mobile !== null || user.loginDateOfBirth !== null) && (
    name?.normalize().toLowerCase() !== user.name.normalize().toLowerCase() || mobile !== user.mobile || dateOfBirth !== user.loginDateOfBirth
  )) throw invalidCredentials();
  return user;
}

export async function forgotPassword(email: string, sendEmail: AuthEmail) {
  await limit("forgot", email, 3, 60 * 60_000);
  const token = newToken();
  const now = Date.now();
  const expires = new Date(now + 30 * 60_000);
  const [updated] = await db()`
    UPDATE users SET reset_hash = ${digest(token)}, reset_expires_at = ${expires}, updated_at = now()
    WHERE email = ${email} AND status = 'active'
      AND (reset_expires_at IS NULL OR reset_expires_at <= ${new Date(expires.getTime() - 60_000)})
    RETURNING _id
  `;
  if (updated) queueEmail(sendEmail, email, "reset", token);
}

export async function resetPassword(token: string, password: string) {
  const hash = digest(token);
  const [user] = await db()`SELECT _id FROM users WHERE status = 'active' AND reset_hash = ${hash} AND reset_expires_at > now()`;
  if (!user) throw invalidLink();
  const passwordHash = await hashPassword(password);
  const [updated] = await db()`
    UPDATE users SET password_hash = ${passwordHash}, reset_hash = NULL, reset_expires_at = NULL,
      pending_mfa_secret = NULL, pending_mfa_expires_at = NULL, auth_version = auth_version + 1, updated_at = now()
    WHERE _id = ${user._id} AND status = 'active' AND reset_hash = ${hash} AND reset_expires_at > now()
    RETURNING _id
  `;
  if (!updated) throw invalidLink();
}

export async function changePassword(user: UserRecord, input: { currentPassword: string; password: string; code?: string }, key: Buffer) {
  await limit("change-password", user._id, 8, 15 * 60_000);
  if (!await matchesPassword(input.currentPassword, user.passwordHash ?? undefined)) throw invalidCredentials();
  const invalidCode = () => new HttpError(400, "INVALID_CODE", "Enter a fresh code from your authenticator app.");
  let counter: number | null = null;
  if (user.mfaSecret) {
    if (!input.code) throw invalidCode();
    counter = authenticatorCounter(decryptSecret(user.mfaSecret, key, user._id), input.code);
    if (counter === null) throw invalidCode();
  }
  const hash = await hashPassword(input.password);
  const result = await db()`UPDATE users SET password_hash = ${hash}, auth_version = auth_version + 1,
    reset_hash = NULL, reset_expires_at = NULL, pending_mfa_secret = NULL, pending_mfa_expires_at = NULL,
    mfa_last_counter = COALESCE(${counter}::integer, mfa_last_counter), updated_at = now()
    WHERE _id = ${user._id} AND status = 'active' AND auth_version = ${user.authVersion}
      AND (${counter}::integer IS NULL OR mfa_last_counter IS NULL OR mfa_last_counter < ${counter})
    RETURNING _id`;
  if (result.count === 0) throw new HttpError(409, "PASSWORD_CHANGE_RETRY", "The account or authenticator code changed. Sign in and try again with a fresh code.");
}
