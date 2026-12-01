import { HttpError } from "../../http-error.js";
import { digest } from "./credentials.js";
import { db } from "../../db/database.js";

export async function limit(scope: string, subject: string, maximum: number, windowMs: number) {
  const end = (Math.floor(Date.now() / windowMs) + 1) * windowMs;
  const id = digest(`${scope}:${subject}:${end}`);
  const [entry] = await db()<{ count: number }[]>`INSERT INTO auth_rate_limits (_id, count, expires_at)
    VALUES (${id}, 1, ${new Date(end)}) ON CONFLICT (_id) DO UPDATE
    SET count = LEAST(auth_rate_limits.count + 1, ${maximum + 1}) RETURNING count`;

  if (!entry || entry.count > maximum) {
    const seconds = Math.max(1, Math.ceil((end - Date.now()) / 1000));
    throw new HttpError(429, "RATE_LIMITED", "Too many requests. Try again later.", seconds);
  }
}
