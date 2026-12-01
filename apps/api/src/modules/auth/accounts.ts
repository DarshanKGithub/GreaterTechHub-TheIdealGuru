import type { Account, Role } from "@tig/contracts";
import { HttpError } from "../../http-error.js";
import { db, newId } from "../../db/database.js";
import { digest, hashPassword, matchesPassword, newToken } from "./credentials.js";
import type { UserRow } from "./models.js";
import { limit } from "./rate-limit.js";

export type AuthEmail = (email: string, purpose: "verify" | "reset", token: string) => Promise<void>;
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

export const invalidCredentials = () => new HttpError(401, "INVALID_CREDENTIALS", "The email or password is incorrect.");
const invalidLink = () => new HttpError(400, "INVALID_LINK", "The link is invalid or expired. Request a new one.");

function queueEmail(sendEmail: AuthEmail, email: string, purpose: "verify" | "reset", token: string) {
  void sendEmail(email, purpose, token).catch(() => {
    console.error(`Could not deliver an authentication email (${purpose}).`);
  });
}

export async function register(email: string, sendEmail: AuthEmail) {
  await limit("register", email, 3, 60 * 60_000);
  const token = newToken();
  const now = Date.now();
  const expires = new Date(now + 60 * 60_000);

  // A retry can issue a new link after a short cooldown without changing an active account.
  const [user] = await db()`
    INSERT INTO users (_id, email, verification_hash, verification_expires_at)
    VALUES (${newId()}, ${email}, ${digest(token)}, ${expires})
    ON CONFLICT (email) DO UPDATE SET verification_hash = EXCLUDED.verification_hash,
      verification_expires_at = EXCLUDED.verification_expires_at, updated_at = now()
    WHERE users.status = 'pending' AND
      (users.verification_expires_at IS NULL OR users.verification_expires_at <= ${new Date(expires.getTime() - 60_000)})
    RETURNING _id
  `;

  if (user) queueEmail(sendEmail, email, "verify", token);
}

export async function verifyEmail(token: string, name: string, password: string) {
  const hash = digest(token);
  const [user] = await db()`SELECT _id FROM users WHERE status = 'pending' AND verification_hash = ${hash} AND verification_expires_at > now()`;
  if (!user) throw invalidLink();
  const passwordHash = await hashPassword(password);
  const [updated] = await db()`
    UPDATE users SET name = ${name}, password_hash = ${passwordHash}, status = 'active',
      verification_hash = NULL, verification_expires_at = NULL, updated_at = now()
    WHERE _id = ${user._id} AND status = 'pending' AND verification_hash = ${hash} AND verification_expires_at > now()
    RETURNING _id
  `;
  if (!updated) throw invalidLink();
}

export async function authenticate(email: string, password: string) {
  await limit("login", email, 10, 15 * 60_000);
  const [user] = await db()<UserRow[]>`SELECT * FROM users WHERE email = ${email} AND status = 'active'`;
  const matches = await matchesPassword(password, user?.passwordHash ?? undefined);
  if (!matches || !user?.passwordHash) throw invalidCredentials();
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
