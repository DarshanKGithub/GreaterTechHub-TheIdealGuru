import type { LoginResult, PrivilegedMfaEnrollment, PrivilegedMfaSetup } from "@tig/contracts";
import express, { type Request, type Response } from "express";
import QRCode from "qrcode";
import { HttpError } from "../../http-error.js";
import {
  accountView, authenticate, changePassword, forgotPassword, mfaRequired, register, resetPassword, verifyEmail,
  type AuthEmail,
} from "./accounts.js";
import { createBrowserAuth } from "./browser-auth.js";
import { authenticatorUri, digest, encryptSecret, newAuthenticator, newToken } from "./credentials.js";
import {
  beginMfaLogin, beginMfaSetup, challengeLifetime, completeMfaLogin, completePrivilegedMfaSetup, enableMfa,
  privilegedMfaSetup, recoverMfaLogin,
} from "./mfa.js";
import { db } from "../../db/database.js";
import type { UserRow } from "./models.js";
import { limit } from "./rate-limit.js";
import { findAccount, grantRoles, grantSuperAdmin, inviteTeacher, recentRoleChanges, requireRoles } from "./roles.js";
import { accessLifetime, createSession, listActiveSessions, refreshSession, removeSession, revokeActiveSession } from "./sessions.js";
import {
  changePasswordForm, emailForm, loginForm, mfaSetupForm, profileForm, recoveryCode, registrationForm, resetForm, rolesForm,
  superAdminGrantForm, teacherInviteForm, totpCode, validate, verifyForm,
} from "./validation.js";

export type AuthOptions = {
  origin: string;
  accessKey: Buffer;
  mfaKey: Buffer;
  sendEmail: AuthEmail;
  trustProxyHops?: number;
};

export function authRouter(options?: AuthOptions, isReady: () => boolean = () => true) {
  const router = express.Router();
  router.use(["/auth", "/me", "/admin"], (_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    if (!options || !isReady()) {
      throw new HttpError(503, "AUTH_UNAVAILABLE", "Authentication is currently unavailable.");
    }
    next();
  });
  if (!options) return router;

  const { accessKey } = options;
  const { names, cookieOptions, cookies, signedInUser, requireCsrf } = createBrowserAuth(options.origin, accessKey);
  const success = (response: Response, data: unknown, status = 200) =>
    response.status(status).json({ data, meta: {} });

  function setSession(response: Response, session: Awaited<ReturnType<typeof createSession>>) {
    response.clearCookie(names.mfa, cookieOptions);
    response.cookie(names.access, session.access, { ...cookieOptions, maxAge: accessLifetime });
    response.cookie(names.refresh, session.refresh, { ...cookieOptions, expires: session.expiresAt });
  }

  function clearCredentials(response: Response) {
    for (const name of [names.access, names.refresh, names.mfa]) response.clearCookie(name, cookieOptions);
  }

  async function discardCredentials(request: Request) {
    const tokens = cookies(request);
    await removeSession(tokens[names.access], tokens[names.refresh], accessKey);
    const challenge = tokens[names.mfa];
    if (challenge) await db()`DELETE FROM mfa_challenges WHERE _id = ${digest(challenge)}`;
  }

  router.use(["/auth", "/me", "/admin"], requireCsrf, async (request, _response, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return next();
    if (request.baseUrl.endsWith("/auth")) {
      await limit("auth-ip", request.ip ?? "unknown", 240, 60_000);
    }
    next();
  }, express.json({ limit: "12kb" }));

  router.get("/auth/csrf", (request, response) => {
    const existing = cookies(request)[names.csrf];
    const token = existing && /^[\w-]{43}$/.test(existing) ? existing : newToken();
    if (token !== existing) response.cookie(names.csrf, token, cookieOptions);
    success(response, { token });
  });

  router.post("/auth/register", async (request, response) => {
    await register(validate(registrationForm, request.body), options.sendEmail);
    success(response, { accepted: true }, 202);
  });

  router.post("/auth/verify", async (request, response) => {
    await verifyEmail(validate(verifyForm, request.body));
    success(response, { verified: true });
  });

  router.post("/auth/login", async (request, response) => {
    const user = await authenticate(validate(loginForm, request.body));
    const enrolling = !user.mfaSecret && user.privilegedMfaEnrollment && user.roles.includes("super_admin");
    if (mfaRequired(user.roles) && !user.mfaSecret && !enrolling) {
      throw new HttpError(403, "MFA_ENROLLMENT_REQUIRED", "Contact support to restore authenticator access.");
    }
    await discardCredentials(request);
    if (user.mfaSecret || enrolling) {
      clearCredentials(response);
      const secret = enrolling ? encryptSecret(newAuthenticator(), options.mfaKey, user._id) : null;
      response.cookie(names.mfa, await beginMfaLogin(user, secret), { ...cookieOptions, maxAge: challengeLifetime });
      success(response, { status: enrolling ? "mfa_enrollment_required" : "mfa_required" } satisfies LoginResult);
      return;
    }
    setSession(response, await createSession(user, options.accessKey));
    success(response, { status: "authenticated", account: accountView(user) } satisfies LoginResult);
  });

  router.post("/auth/mfa/verify", async (request, response) => {
    const { code } = validate(totpCode, request.body);
    const user = await completeMfaLogin(cookies(request)[names.mfa], code, options.mfaKey);
    setSession(response, await createSession(user, options.accessKey));
    success(response, { status: "authenticated", account: accountView(user) } satisfies LoginResult);
  });

  router.post("/auth/mfa/enrollment", async (request, response) => {
    const { secret, email } = await privilegedMfaSetup(cookies(request)[names.mfa], options.mfaKey);
    const qrCode = await QRCode.toDataURL(authenticatorUri(secret, email), { width: 232, errorCorrectionLevel: "M" });
    success(response, { secret, qrCode } satisfies PrivilegedMfaSetup);
  });

  router.post("/auth/mfa/enrollment/confirm", async (request, response) => {
    const { code } = validate(totpCode, request.body);
    const { user, recoveryCodes } = await completePrivilegedMfaSetup(cookies(request)[names.mfa], code, options.mfaKey);
    setSession(response, await createSession(user, options.accessKey));
    success(response, { recoveryCodes } satisfies PrivilegedMfaEnrollment);
  });

  router.post("/auth/mfa/recover", async (request, response) => {
    const { code } = validate(recoveryCode, request.body);
    const user = await recoverMfaLogin(cookies(request)[names.mfa], code);
    setSession(response, await createSession(user, options.accessKey));
    success(response, { status: "authenticated", account: accountView(user) } satisfies LoginResult);
  });

  router.post("/auth/refresh", async (request, response) => {
    const refresh = await refreshSession(cookies(request)[names.refresh], options.accessKey);
    setSession(response, refresh);
    success(response, accountView(refresh.user));
  });

  router.post("/auth/logout", async (request, response) => {
    await discardCredentials(request);
    clearCredentials(response);
    response.status(204).end();
  });

  router.post("/auth/forgot-password", async (request, response) => {
    const { email } = validate(emailForm, request.body);
    await forgotPassword(email, options.sendEmail);
    success(response, { accepted: true }, 202);
  });

  router.post("/auth/reset-password", async (request, response) => {
    const { token, password } = validate(resetForm, request.body);
    await resetPassword(token, password);
    success(response, { reset: true });
  });

  router.get("/me", async (request, response) => {
    success(response, accountView(await signedInUser(request)));
  });

  router.post("/me/password", async (request, response) => {
    const user = await signedInUser(request);
    await changePassword(user, validate(changePasswordForm, request.body), options.mfaKey);
    clearCredentials(response);
    response.status(204).end();
  });

  router.get("/me/sessions", async (request, response) => {
    const user = await signedInUser(request);
    success(response, await listActiveSessions(user, cookies(request)[names.access], accessKey));
  });

  router.delete("/me/sessions/:id", async (request, response) => {
    const user = await signedInUser(request);
    const id = request.params.id;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) {
      throw new HttpError(400, "INVALID_INPUT", "Invalid session ID.");
    }
    await revokeActiveSession(user, id, cookies(request)[names.access], accessKey);
    response.status(204).end();
  });

  router.patch("/me", async (request, response) => {
    const user = await signedInUser(request);
    const { name } = validate(profileForm, request.body);
    const [updated] = await db()<UserRow[]>`UPDATE users SET name = ${name}, updated_at = now()
      WHERE _id = ${user._id} AND auth_version = ${user.authVersion} RETURNING *`;
    if (!updated) throw new HttpError(409, "ACCOUNT_CHANGED", "Sign in again to update your account.");
    success(response, accountView(updated));
  });

  router.post("/me/mfa/setup", async (request, response) => {
    const user = await signedInUser(request);
    const { password } = validate(mfaSetupForm, request.body);
    success(response, { secret: await beginMfaSetup(user, password, options.mfaKey) });
  });

  router.post("/me/mfa/enable", async (request, response) => {
    const user = await signedInUser(request);
    const { code } = validate(totpCode, request.body);
    await enableMfa(user, code, options.mfaKey);
    clearCredentials(response);
    success(response, { enabled: true });
  });

  router.get("/admin/access", async (request, response) => {
    const user = await signedInUser(request);
    requireRoles(user, "admin", "super_admin");
    success(response, { canManageRoles: user.roles.includes("super_admin") });
  });

  router.post("/admin/users/lookup", async (request, response) => {
    requireRoles(await signedInUser(request), "super_admin");
    const { email } = validate(emailForm, request.body);
    success(response, await findAccount(email));
  });

  router.post("/admin/users/teachers", async (request, response) => {
    const actor = await signedInUser(request);
    requireRoles(actor, "super_admin");
    const result = await inviteTeacher(actor, validate(teacherInviteForm, request.body), options.sendEmail);
    success(response, result, result.resent ? 200 : 201);
  });

  router.patch("/admin/users/:id/roles", async (request, response) => {
    const actor = await signedInUser(request);
    requireRoles(actor, "super_admin");
    const id = request.params.id;
    if (!/^[0-9a-f]{24}$/.test(id)) throw new HttpError(400, "INVALID_INPUT", "Invalid account ID.");
    const { roles } = validate(rolesForm, request.body);
    success(response, await grantRoles(actor, id, roles));
  });

  router.post("/admin/users/:id/super-admin", async (request, response) => {
    const actor = await signedInUser(request);
    requireRoles(actor, "super_admin");
    const id = request.params.id;
    if (!/^[0-9a-f]{24}$/.test(id)) throw new HttpError(400, "INVALID_INPUT", "Invalid account ID.");
    const { password, code } = validate(superAdminGrantForm, request.body);
    success(response, await grantSuperAdmin(actor, id, password, code, options.mfaKey));
  });

  router.get("/admin/role-audit", async (request, response) => {
    requireRoles(await signedInUser(request), "super_admin");
    success(response, await recentRoleChanges());
  });

  return router;
}
