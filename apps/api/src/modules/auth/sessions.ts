import { randomUUID } from "node:crypto";
import type { ActiveSession } from "@tig/contracts";
import { jwtVerify, SignJWT } from "jose";
import { HttpError } from "../../http-error.js";
import { findActiveUser, mfaRequired, type UserRecord } from "./accounts.js";
import { digest, newToken } from "./credentials.js";
import { db } from "../../db/database.js";
import type { AuthSessionRow } from "./models.js";

export const accessLifetime = 15 * 60_000;
const refreshLifetime = 7 * 24 * 60 * 60_000;
const tokenParts = /^([a-f0-9-]{36})\.([\w-]{43})$/;
const issuer = "the-ideal-guru-api";
const audience = "the-ideal-guru-web";

export const notAuthenticated = () => new HttpError(401, "AUTH_REQUIRED", "Sign in to continue.");

async function accessToken(userId: string, sessionId: string, key: Buffer) {
  return new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(issuer).setAudience(audience).setSubject(userId)
    .setIssuedAt().setExpirationTime(Math.floor((Date.now() + accessLifetime) / 1000)).sign(key);
}

export async function createSession(user: UserRecord, key: Buffer) {
  const id = randomUUID();
  const refresh = `${id}.${newToken()}`;
  const expiresAt = new Date(Date.now() + refreshLifetime);
  await db()`INSERT INTO auth_sessions (_id, user_id, auth_version, refresh_hash, expires_at)
    VALUES (${id}, ${user._id}, ${user.authVersion}, ${digest(refresh)}, ${expiresAt})`;
  return { refresh, expiresAt, access: await accessToken(user._id.toString(), id, key) };
}

async function identity(access: string | undefined, key: Buffer) {
  if (!access) return;
  try {
    const { payload } = await jwtVerify(access, key, {
      algorithms: ["HS256"], issuer, audience, typ: "JWT", requiredClaims: ["exp", "iat", "sub"],
    });
    if (typeof payload.sid === "string" && /^[a-f0-9-]{36}$/.test(payload.sid) &&
      payload.sub && /^[0-9a-f]{24}$/.test(payload.sub)) {
      return { id: payload.sid, userId: payload.sub };
    }
  } catch {
    return;
  }
}

export async function currentUser(access: string | undefined, key: Buffer) {
  const claim = await identity(access, key);
  if (!claim) throw notAuthenticated();
  const [[session], user] = await Promise.all([
    db()<AuthSessionRow[]>`SELECT * FROM auth_sessions WHERE _id = ${claim.id} AND user_id = ${claim.userId} AND expires_at > now()`,
    findActiveUser(claim.userId),
  ]);
  if (!session || !user || user.authVersion !== session.authVersion ||
    (mfaRequired(user.roles) && !user.mfaSecret)) throw notAuthenticated();
  return user;
}

export async function refreshSession(refresh: string | undefined, key: Buffer) {
  const id = refresh?.match(tokenParts)?.[1];
  if (!id || !refresh) throw notAuthenticated();
  const now = new Date();
  const [session] = await db()<AuthSessionRow[]>`SELECT * FROM auth_sessions WHERE _id = ${id} AND expires_at > ${now}`;
  if (!session) throw notAuthenticated();
  const user = await findActiveUser(session.userId.toString());
  if (!user || user.authVersion !== session.authVersion ||
    (mfaRequired(user.roles) && !user.mfaSecret)) throw notAuthenticated();

  const presentedHash = digest(refresh);
  const replacement = `${id}.${newToken()}`;
  const [updated] = await db()<AuthSessionRow[]>`
    UPDATE auth_sessions SET refresh_hash = ${digest(replacement)}, previous_refresh_hash = ${presentedHash}, rotated_at = ${now}
    WHERE _id = ${id} AND refresh_hash = ${presentedHash} AND auth_version = ${user.authVersion} AND expires_at > now()
    RETURNING *
  `;
  if (!updated) {
    const [latest] = await db()<AuthSessionRow[]>`SELECT * FROM auth_sessions WHERE _id = ${id}`;
    if (latest?.previousRefreshHash === presentedHash && latest.rotatedAt) {
      // Allow a competing browser request to observe the winning rotation without returning any token.
      if (Date.now() - latest.rotatedAt.getTime() < 5000) {
        throw new HttpError(409, "REFRESH_IN_PROGRESS", "A session refresh is already in progress.");
      }
      await db()`DELETE FROM auth_sessions WHERE _id = ${id} AND previous_refresh_hash = ${presentedHash}`;
    }
    throw notAuthenticated();
  }
  return {
    refresh: replacement, expiresAt: updated.expiresAt,
    access: await accessToken(user._id.toString(), id, key), user,
  };
}

export async function removeSession(access: string | undefined, refresh: string | undefined, key: Buffer) {
  const claim = await identity(access, key);
  if (claim) {
    await db()`DELETE FROM auth_sessions WHERE _id = ${claim.id} AND user_id = ${claim.userId}`;
  }
  const refreshId = refresh?.match(tokenParts)?.[1];
  if (refresh && refreshId && refreshId !== claim?.id) {
    await db()`DELETE FROM auth_sessions WHERE _id = ${refreshId} AND refresh_hash = ${digest(refresh)}`;
  }
}

export async function listActiveSessions(user: UserRecord, access: string | undefined, key: Buffer): Promise<ActiveSession[]> {
  const claim = await identity(access, key);
  if (!claim || claim.userId !== user._id) throw notAuthenticated();
  const sessions = await db()<{ id: string; rotatedAt: Date | null; expiresAt: Date }[]>`
    SELECT _id AS id, rotated_at, expires_at FROM auth_sessions
    WHERE user_id = ${user._id} AND auth_version = ${user.authVersion} AND expires_at > now()
    ORDER BY (_id = ${claim.id}) DESC, expires_at DESC, _id DESC`;
  return sessions.map(({ id, rotatedAt, expiresAt }) => ({
    id, current: id === claim.id, lastRefreshedAt: rotatedAt?.toISOString() ?? null, expiresAt: expiresAt.toISOString(),
  }));
}

export async function revokeActiveSession(user: UserRecord, id: string, access: string | undefined, key: Buffer) {
  const claim = await identity(access, key);
  if (!claim || claim.userId !== user._id) throw notAuthenticated();
  if (claim.id === id) throw new HttpError(409, "CURRENT_SESSION", "Use Sign out to end your current session.");
  const result = await db()`DELETE FROM auth_sessions
    WHERE _id = ${id} AND user_id = ${user._id} AND auth_version = ${user.authVersion} AND expires_at > now()`;
  if (!result.count) throw new HttpError(404, "SESSION_NOT_FOUND", "Session not found.");
}
