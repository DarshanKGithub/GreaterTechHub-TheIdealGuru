import type { Role } from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { accountView, mfaRequired, type UserRecord } from "./accounts.js";
import type { UserRow } from "./models.js";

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

export async function recentRoleChanges() {
  return db()`SELECT _id, actor_id, target_id, action, before, after, timestamp
    FROM role_audit WHERE action IN ('roles.changed', 'roles.super_admin_bootstrapped') ORDER BY timestamp DESC LIMIT 25`;
}
