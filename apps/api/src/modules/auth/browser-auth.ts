import { parse } from "cookie";
import type { CookieOptions, Request, RequestHandler } from "express";
import { HttpError } from "../../http-error.js";
import { matchesToken } from "./credentials.js";
import { currentUser } from "./sessions.js";

export function createBrowserAuth(origin: string, accessKey: Buffer) {
  const secure = new URL(origin).protocol === "https:";
  const prefix = secure ? "__Host-tig_" : "tig_";
  const names = {
    access: `${prefix}access`, refresh: `${prefix}refresh`,
    csrf: `${prefix}csrf`, mfa: `${prefix}mfa`,
  };
  const cookieOptions: CookieOptions = { httpOnly: true, secure, sameSite: "strict", path: "/" };
  const cookies = (request: Request) => parse(request.headers.cookie ?? "");
  const signedInUser = (request: Request) => currentUser(cookies(request)[names.access], accessKey);

  const requireCsrf: RequestHandler = (request, _response, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return next();
    const csrf = cookies(request)[names.csrf];
    const header = request.get("X-CSRF-Token");
    if (request.get("Origin") !== origin || !csrf || !header || !matchesToken(csrf, header)) {
      throw new HttpError(403, "CSRF_REJECTED", "Reload the page and try again.");
    }
    next();
  };
  return { names, cookieOptions, cookies, signedInUser, requireCsrf };
}
