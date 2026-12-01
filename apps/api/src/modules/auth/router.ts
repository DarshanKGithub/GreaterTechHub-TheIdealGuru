import type { LoginResult } from "@tig/contracts";
import express, { type Request, type Response } from "express";
import { HttpError } from "../../http-error.js";
import {
  accountView, authenticate, forgotPassword, mfaRequired, register, resetPassword, verifyEmail,
  type AuthEmail,
} from "./accounts.js";
import { createBrowserAuth } from "./browser-auth.js";
import { digest, newToken } from "./credentials.js";
import { beginMfaLogin, beginMfaSetup, challengeLifetime, completeMfaLogin, enableMfa } from "./mfa.js";
import { db } from "../../db/database.js";
import type { UserRow } from "./models.js";
import { limit } from "./rate-limit.js";
import { findAccount, grantRoles, recentRoleChanges, requireRoles } from "./roles.js";
import { accessLifetime, createSession, refreshSession, removeSession } from "./sessions.js";
import {
  emailForm, loginForm, mfaSetupForm, profileForm, resetForm, rolesForm, totpCode, validate, verifyForm,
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
    const { email } = validate(emailForm, request.body);
    await register(email, options.sendEmail);
    success(response, { accepted: true }, 202);
  });

  router.post("/auth/verify", async (request, response) => {
    const { token, name, password } = validate(verifyForm, request.body);
    await verifyEmail(token, name, password);
    success(response, { verified: true });
  });

  router.post("/auth/login", async (request, response) => {
    const { email, password } = validate(loginForm, request.body);
    const user = await authenticate(email, password);
    if (mfaRequired(user.roles) && !user.mfaSecret) {
      throw new HttpError(403, "MFA_ENROLLMENT_REQUIRED", "Contact support to restore authenticator access.");
    }
    await discardCredentials(request);
    if (user.mfaSecret) {
      clearCredentials(response);
      response.cookie(names.mfa, await beginMfaLogin(user), { ...cookieOptions, maxAge: challengeLifetime });
      success(response, { status: "mfa_required" } satisfies LoginResult);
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

  router.patch("/admin/users/:id/roles", async (request, response) => {
    const actor = await signedInUser(request);
    requireRoles(actor, "super_admin");
    const id = request.params.id;
    if (!/^[0-9a-f]{24}$/.test(id)) throw new HttpError(400, "INVALID_INPUT", "Invalid account ID.");
    const { roles } = validate(rolesForm, request.body);
    success(response, await grantRoles(actor, id, roles));
  });

  router.get("/admin/role-audit", async (request, response) => {
    requireRoles(await signedInUser(request), "super_admin");
    success(response, await recentRoleChanges());
  });

  return router;
}
