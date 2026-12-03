import { randomBytes } from "node:crypto";
import { HttpError } from "../../http-error.js";
import { findActiveUser, invalidCredentials, type UserRecord } from "./accounts.js";
import {
  authenticatorCounter, decryptSecret, digest, encryptSecret, matchesPassword, newAuthenticator, newToken,
} from "./credentials.js";
import { db, newId } from "../../db/database.js";
import type { UserRow } from "./models.js";
import { limit } from "./rate-limit.js";
import { notAuthenticated } from "./sessions.js";

export const challengeLifetime = 5 * 60_000;
const setupLifetime = 10 * 60_000;
const invalidCode = () => new HttpError(400, "INVALID_CODE", "The code is invalid or already used. Try the next code.");

export async function beginMfaLogin(user: UserRecord, enrollmentSecret: string | null = null) {
  const token = newToken();
  await db()`INSERT INTO mfa_challenges (_id, user_id, auth_version, expires_at, enrollment_secret)
    VALUES (${digest(token)}, ${user._id}, ${user.authVersion}, ${new Date(Date.now() + challengeLifetime)}, ${enrollmentSecret})`;
  return token;
}

async function challengeUser(token: string | undefined) {
  if (!token || !/^[\w-]{43}$/.test(token)) throw notAuthenticated();
  const id = digest(token);
  const [challenge] = await db()<{ userId: string; authVersion: number; enrollmentSecret: string | null }[]>`
    SELECT user_id, auth_version, enrollment_secret FROM mfa_challenges WHERE _id = ${id} AND expires_at > now()
  `;
  if (!challenge) throw notAuthenticated();
  const user = await findActiveUser(challenge.userId);
  if (!user || user.authVersion !== challenge.authVersion) throw notAuthenticated();
  return { user, id, enrollmentSecret: challenge.enrollmentSecret };
}

export async function completeMfaLogin(token: string | undefined, code: string, key: Buffer) {
  const { id, user, enrollmentSecret } = await challengeUser(token);
  if (enrollmentSecret || !user.mfaSecret) throw notAuthenticated();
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

async function enrollmentChallenge(token: string | undefined) {
  const challenge = await challengeUser(token);
  const { user, enrollmentSecret } = challenge;
  if (!enrollmentSecret || user.mfaSecret || !user.privilegedMfaEnrollment || !user.roles.includes("super_admin")) {
    throw notAuthenticated();
  }
  return { ...challenge, enrollmentSecret };
}

export async function privilegedMfaSetup(token: string | undefined, key: Buffer) {
  const { user, enrollmentSecret } = await enrollmentChallenge(token);
  return { secret: decryptSecret(enrollmentSecret, key, user._id), email: user.email };
}

export async function completePrivilegedMfaSetup(token: string | undefined, code: string, key: Buffer) {
  const { id, user, enrollmentSecret } = await enrollmentChallenge(token);
  await limit("mfa", user._id, 8, 15 * 60_000);
  const counter = authenticatorCounter(decryptSecret(enrollmentSecret, key, user._id), code);
  if (counter === null) throw invalidCode();
  const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(16).toString("hex"));
  const updated = await db().begin(async (sql) => {
    const [enrolled] = await sql<UserRow[]>`UPDATE users
      SET mfa_secret = ${enrollmentSecret}, mfa_last_counter = ${counter}, auth_version = auth_version + 1,
        privileged_mfa_enrollment = false, pending_mfa_secret = NULL, pending_mfa_expires_at = NULL, updated_at = now()
      WHERE _id = ${user._id} AND auth_version = ${user.authVersion} AND status = 'active'
        AND mfa_secret IS NULL AND privileged_mfa_enrollment AND 'super_admin' = ANY(roles) RETURNING *`;
    if (!enrolled) throw notAuthenticated();
    const consumed = await sql`DELETE FROM mfa_challenges WHERE _id = ${id} AND expires_at > now()`;
    if (!consumed.count) throw notAuthenticated();
    await sql`DELETE FROM mfa_recovery_codes WHERE user_id = ${user._id}`;
    await sql`INSERT INTO mfa_recovery_codes ${sql(recoveryCodes.map((value) => ({
      user_id: user._id, code_hash: digest(value),
    })))}`;
    await sql`INSERT INTO mfa_audit (_id, user_id, action) VALUES (${newId()}, ${user._id}, 'privileged.enrolled')`;
    return enrolled;
  });
  return { user: updated, recoveryCodes };
}

export async function recoverMfaLogin(token: string | undefined, code: string) {
  const { id, user, enrollmentSecret } = await challengeUser(token);
  if (enrollmentSecret || !user.mfaSecret) throw notAuthenticated();
  await limit("mfa", user._id, 8, 15 * 60_000);
  return db().begin(async (sql) => {
    const [current] = await sql<UserRow[]>`SELECT * FROM users
      WHERE _id = ${user._id} AND auth_version = ${user.authVersion} AND status = 'active' FOR UPDATE`;
    if (!current?.mfaSecret) throw notAuthenticated();
    const consumed = await sql`DELETE FROM mfa_challenges WHERE _id = ${id} AND expires_at > now()`;
    if (!consumed.count) throw notAuthenticated();
    const used = await sql`DELETE FROM mfa_recovery_codes WHERE user_id = ${user._id} AND code_hash = ${digest(code)}`;
    if (!used.count) throw new HttpError(400, "INVALID_RECOVERY_CODE", "The recovery code is invalid or already used.");
    await sql`INSERT INTO mfa_audit (_id, user_id, action) VALUES (${newId()}, ${user._id}, 'recovery.used')`;
    return current;
  });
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
