import "dotenv/config";
import { closeDatabase, migrateDatabase, openDatabase } from "../../db/database.js";
import { parseEnv } from "../../config/env.js";
import { HttpError } from "../../http-error.js";
import { bootstrapSuperAdmin } from "./roles.js";
import { email, validate } from "./validation.js";

try {
  const target = validate(email, process.argv[2]);
  const flags = process.argv.slice(3);
  if (flags.length > 1 || (flags.length === 1 && flags[0] !== "--enroll-at-login")) {
    throw new HttpError(400, "INVALID_ARGUMENTS", "Usage: roles:bootstrap -- <verified-email> [--enroll-at-login]");
  }
  const { AUTH_ENABLED, DATABASE_URL, DATABASE_URL_UNPOOLED } = parseEnv(process.env);
  if (!AUTH_ENABLED || !DATABASE_URL) throw new HttpError(503, "AUTH_DISABLED", "Configure and enable backend authentication first.");

  openDatabase(DATABASE_URL);
  await migrateDatabase(DATABASE_URL_UNPOOLED);
  await bootstrapSuperAdmin(target, { enrollAtLogin: flags.includes("--enroll-at-login") });
  console.info("Super admin access is set. The user must sign in again.");
} catch (error) {
  console.error(error instanceof HttpError ? error.message : "Could not grant super admin access. Check backend configuration and PostgreSQL.");
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
