import type { Role } from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { accountView, invalidCredentials, mfaRequired, type AuthEmail, type UserRecord } from "./accounts.js";
import { authenticatorCounter, decryptSecret, digest, matchesPassword, newToken } from "./credentials.js";
import type { UserRow } from "./models.js";
import { limit } from "./rate-limit.js";

export function requireRoles(user: UserRecord, ...allowed: Role[]) {
  if (!allowed.some((role) => user.roles.includes(role))) {
    throw new HttpError(403, "FORBIDDEN", "Your role does not allow this action.");
  }
}

const missing = () => new HttpError(404, "ACCOUNT_NOT_FOUND", "No verified account was found.");

export async function findAccount(email: string) {
  const [user] = await db()<UserRow[]>`SELECT * FROM users WHERE email = ${email} AND status = 'active'`;
  if (!user) throw missing();
  return accountView(user);
}

export async function inviteTeacher(actor: UserRecord, { name, email }: { name: string; email: string }, sendEmail: AuthEmail) {
  await limit("teacher-invite", email, 5, 60 * 60_000);
  const token = newToken();
  const id = newId();
  const resent = await db().begin(async (sql) => {
    const [teacher] = await sql<{ _id: string }[]>`
      INSERT INTO users (_id, name, email, roles, verification_hash, verification_expires_at)
      VALUES (${id}, ${name}, ${email}, ARRAY['teacher']::text[], ${digest(token)}, now() + interval '24 hours')
      ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, verification_hash = EXCLUDED.verification_hash,
        verification_expires_at = EXCLUDED.verification_expires_at, updated_at = now()
      WHERE users.status = 'pending' AND users.roles = ARRAY['teacher']::text[]
      RETURNING _id
    `;
    if (!teacher) throw new HttpError(409, "ACCOUNT_EXISTS", "This email already has an account. Use Roles and audit to grant teacher access to a verified account.");
    const isResend = teacher._id !== id;
    await sql`INSERT INTO role_audit (_id, actor_id, action, target_id, before, after)
      VALUES (${newId()}, ${actor._id}, 'teacher.invited', ${teacher._id}, ${isResend ? ["teacher"] : []}::text[], ARRAY['teacher']::text[])`;
    return isResend;
  });
  try {
    await sendEmail(email, "teacher_invite", token, name);
  } catch {
    throw new HttpError(502, "INVITATION_EMAIL_FAILED", "The invitation email could not be sent. Submit the form again to retry.");
  }
  return { email, resent };
}

export async function grantRoles(actor: UserRecord, targetId: string, nextRoles: Role[]) {
  return db().begin(async (sql) => {
    const [user] = await sql<UserRow[]>`SELECT * FROM users WHERE _id = ${targetId} AND status = 'active' FOR UPDATE`;
    if (!user) throw missing();
    if (user.roles.includes("super_admin") || nextRoles.includes("super_admin")) {
      throw new HttpError(403, "FORBIDDEN", "Super admin roles are managed by a database operator.");
    }
    if (mfaRequired(nextRoles) && !user.mfaSecret) {
      throw new HttpError(409, "MFA_ENROLLMENT_REQUIRED", "The account must enable an authenticator first.");
    }

    const before = [...user.roles];
    if (before.length === nextRoles.length && before.every((role) => nextRoles.includes(role as Role))) {
      return accountView(user);
    }
    await sql`UPDATE users SET roles = ${nextRoles}::text[], auth_version = auth_version + 1, updated_at = now() WHERE _id = ${user._id}`;
    await sql`INSERT INTO role_audit (_id, actor_id, action, target_id, before, after)
      VALUES (${newId()}, ${actor._id}, 'roles.changed', ${user._id}, ${before}::text[], ${nextRoles}::text[])`;
    return accountView({ ...user, roles: nextRoles });
  });
}

export async function bootstrapSuperAdmin(email: string, options: { enrollAtLogin?: boolean } = {}) {
  return db().begin(async (sql) => {
    const [user] = await sql<UserRow[]>`SELECT * FROM users WHERE email = ${email} AND status = 'active' FOR UPDATE`;
    if (!user) throw missing();
    if (!user.mfaSecret && !options.enrollAtLogin) {
      throw new HttpError(409, "MFA_ENROLLMENT_REQUIRED", "The account must enable an authenticator first.");
    }
    if (user.roles.includes("super_admin")) return;
    const before = [...user.roles];
    const after = [...before, "super_admin"];
    await sql`UPDATE users SET roles = ${after}::text[], privileged_mfa_enrollment = ${!user.mfaSecret},
      auth_version = auth_version + 1, updated_at = now() WHERE _id = ${user._id}`;
    await sql`INSERT INTO role_audit (_id, action, target_id, before, after)
      VALUES (${newId()}, 'roles.super_admin_bootstrapped', ${user._id}, ${before}::text[], ${after}::text[])`;
  });
}

export async function grantSuperAdmin(actor: UserRecord, targetId: string, password: string, code: string, key: Buffer) {
  requireRoles(actor, "super_admin");
  await limit("super-admin-grant", actor._id, 5, 15 * 60_000);
  if (!actor.mfaSecret || !await matchesPassword(password, actor.passwordHash ?? undefined)) {
    throw invalidCredentials();
  }
  const counter = authenticatorCounter(decryptSecret(actor.mfaSecret, key, actor._id), code);
  if (counter === null) throw new HttpError(400, "INVALID_CODE", "Enter a fresh authenticator code.");

  return db().begin(async (sql) => {
    const [authorized] = await sql`UPDATE users SET mfa_last_counter = ${counter}
      WHERE _id = ${actor._id} AND auth_version = ${actor.authVersion} AND status = 'active'
        AND 'super_admin' = ANY(roles) AND mfa_secret = ${actor.mfaSecret}
        AND (mfa_last_counter IS NULL OR mfa_last_counter < ${counter}) RETURNING _id`;
    if (!authorized) throw new HttpError(400, "INVALID_CODE", "Enter a fresh authenticator code.");

    const [target] = await sql<UserRow[]>`SELECT * FROM users WHERE _id = ${targetId} AND status = 'active' FOR UPDATE`;
    if (!target) throw missing();
    if (!target.mfaSecret) throw new HttpError(409, "MFA_ENROLLMENT_REQUIRED", "The account must enable an authenticator first.");
    if (target.roles.includes("super_admin")) throw new HttpError(409, "ROLE_EXISTS", "This account is already a Super Admin.");

    const before = [...target.roles];
    const after: Role[] = [...before, "super_admin"];
    await sql`UPDATE users SET roles = ${after}::text[], auth_version = auth_version + 1, updated_at = now()
      WHERE _id = ${targetId}`;
    await sql`INSERT INTO role_audit (_id, actor_id, action, target_id, before, after)
      VALUES (${newId()}, ${actor._id}, 'roles.super_admin_granted', ${targetId}, ${before}::text[], ${after}::text[])`;
    return accountView({ ...target, roles: after });
  });
}

export async function recentRoleChanges() {
  return db()`SELECT _id, actor_id, target_id, action, before, after, timestamp
    FROM role_audit WHERE action IN ('roles.changed', 'roles.super_admin_bootstrapped', 'roles.super_admin_granted', 'teacher.invited') ORDER BY timestamp DESC LIMIT 25`;
}
