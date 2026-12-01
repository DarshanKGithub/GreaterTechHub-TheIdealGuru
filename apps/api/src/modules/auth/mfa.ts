import { HttpError } from "../../http-error.js";
import { findActiveUser, invalidCredentials, type UserRecord } from "./accounts.js";
import {
  authenticatorCounter, decryptSecret, digest, encryptSecret, matchesPassword, newAuthenticator, newToken,
} from "./credentials.js";
import { db } from "../../db/database.js";
import { limit } from "./rate-limit.js";
import { notAuthenticated } from "./sessions.js";

export const challengeLifetime = 5 * 60_000;
const setupLifetime = 10 * 60_000;
const invalidCode = () => new HttpError(400, "INVALID_CODE", "The code is invalid or already used. Try the next code.");

export async function beginMfaLogin(user: UserRecord) {
  const token = newToken();
  await db()`INSERT INTO mfa_challenges (_id, user_id, auth_version, expires_at)
    VALUES (${digest(token)}, ${user._id}, ${user.authVersion}, ${new Date(Date.now() + challengeLifetime)})`;
  return token;
}

export async function completeMfaLogin(token: string | undefined, code: string, key: Buffer) {
  if (!token || !/^[\w-]{43}$/.test(token)) throw notAuthenticated();
  const id = digest(token);
  const [challenge] = await db()<{ userId: string; authVersion: number }[]>`
    SELECT user_id, auth_version FROM mfa_challenges WHERE _id = ${id} AND expires_at > now()
  `;
  if (!challenge) throw notAuthenticated();
  const user = await findActiveUser(challenge.userId.toString());
  if (!user?.mfaSecret || user.authVersion !== challenge.authVersion) throw notAuthenticated();
  await limit("mfa", user._id.toString(), 8, 15 * 60_000);

  const counter = authenticatorCounter(decryptSecret(user.mfaSecret, key, user._id.toString()), code);
  if (counter === null) throw invalidCode();

  await db().begin(async (sql) => {
    const [result] = await sql`UPDATE users SET mfa_last_counter = ${counter}
      WHERE _id = ${user._id} AND auth_version = ${user.authVersion}
        AND (mfa_last_counter IS NULL OR mfa_last_counter < ${counter}) RETURNING _id`;
    if (!result) throw invalidCode();
    const [consumed] = await sql`DELETE FROM mfa_challenges WHERE _id = ${id} AND expires_at > now() RETURNING _id`;
    if (!consumed) throw notAuthenticated();
  });
  return user;
}

export async function beginMfaSetup(user: UserRecord, password: string, key: Buffer) {
  if (user.mfaSecret) throw new HttpError(409, "MFA_ALREADY_ENABLED", "An authenticator is already enabled.");
  await limit("mfa-setup", user._id.toString(), 8, 15 * 60_000);
  if (!await matchesPassword(password, user.passwordHash ?? undefined)) throw invalidCredentials();

  const secret = newAuthenticator();
  const [updated] = await db()`UPDATE users SET pending_mfa_secret = ${encryptSecret(secret, key, user._id)},
      pending_mfa_expires_at = ${new Date(Date.now() + setupLifetime)}
    WHERE _id = ${user._id} AND auth_version = ${user.authVersion} AND mfa_secret IS NULL RETURNING _id`;
  if (!updated) throw notAuthenticated();
  return secret;
}

export async function enableMfa(user: UserRecord, code: string, key: Buffer) {
  if (user.mfaSecret) throw new HttpError(409, "MFA_ALREADY_ENABLED", "An authenticator is already enabled.");
  if (!user.pendingMfaSecret || !user.pendingMfaExpiresAt || user.pendingMfaExpiresAt.getTime() <= Date.now()) {
    throw new HttpError(400, "MFA_SETUP_EXPIRED", "Start authenticator setup again.");
  }
  await limit("mfa-enable", user._id.toString(), 8, 15 * 60_000);
  const counter = authenticatorCounter(decryptSecret(user.pendingMfaSecret, key, user._id.toString()), code);
  if (counter === null) throw invalidCode();

  const [updated] = await db()`UPDATE users SET mfa_secret = pending_mfa_secret, mfa_last_counter = ${counter},
      pending_mfa_secret = NULL, pending_mfa_expires_at = NULL, auth_version = auth_version + 1
    WHERE _id = ${user._id} AND auth_version = ${user.authVersion} AND mfa_secret IS NULL
      AND pending_mfa_secret = ${user.pendingMfaSecret} AND pending_mfa_expires_at > now() RETURNING _id`;
  if (!updated) throw new HttpError(409, "MFA_SETUP_CHANGED", "Start authenticator setup again.");
}
