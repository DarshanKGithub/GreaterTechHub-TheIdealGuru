import "dotenv/config";
import { closeDatabase, db, migrateDatabase, openDatabase, purgeExpiredAuthRecords } from "./db/database.js";
import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";
import { createAuthEmail } from "./modules/auth/email.js";
import { loadExamBank } from "./modules/membership-exams/bank.js";
import { publishExamVersions } from "./modules/membership-exams/models.js";
import { createRazorpayGateway, type CheckoutOptions } from "./modules/checkout/razorpay.js";
import { createVisaDocumentStore, scanVisaDocument } from "./modules/education-visa/storage.js";

const env = parseEnv(process.env);
const databaseUri = env.DATABASE_URL;
let databaseReady = false;
let maintenance: ReturnType<typeof setInterval> | undefined;
const auth = env.AUTH_ENABLED && env.JWT_ACCESS_SECRET && env.MFA_ENCRYPTION_KEY ? {
  origin: env.WEB_ORIGIN,
  accessKey: Buffer.from(env.JWT_ACCESS_SECRET, "hex"),
  mfaKey: Buffer.from(env.MFA_ENCRYPTION_KEY, "hex"),
  sendEmail: createAuthEmail(env),
  trustProxyHops: env.TRUST_PROXY_HOPS,
} : undefined;
const exams = auth ? loadExamBank(env.MEMBERSHIP_EXAM_BANK_FILE, env.NODE_ENV === "production") : [];
const checkout: CheckoutOptions | undefined =
  env.RAZORPAY_ENABLED && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET ? {
    keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET, webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
    mode: env.RAZORPAY_KEY_ID.startsWith("rzp_test_") ? "test" : "live",
    gateway: createRazorpayGateway(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET),
  } : undefined;
const { EDUCATION_VISA_STORAGE_DIR: visaDirectory, EDUCATION_VISA_STORAGE_KEY: visaKey, EDUCATION_VISA_SCAN_HOST: visaScanHost } = env;
const visaDocuments = visaDirectory && visaKey && visaScanHost ? createVisaDocumentStore({
  directory: visaDirectory, key: Buffer.from(visaKey, "hex"),
  scan: (bytes) => scanVisaDocument(bytes, visaScanHost, env.EDUCATION_VISA_SCAN_PORT),
}) : undefined;
const app = createApp(() => {
  if (!databaseUri) return "disabled";
  return databaseReady ? "connected" : "unavailable";
}, auth, exams, checkout, visaDocuments, env.WEB_ORIGIN);

const server = app.listen(env.PORT, env.HOST, () => {
  console.info(`API listening on ${env.HOST}:${env.PORT}`);
});

if (databaseUri) {
  openDatabase(databaseUri);
  migrateDatabase(env.DATABASE_URL_UNPOOLED)
    .then(async () => {
      await db()`SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1`;
      if (auth) await publishExamVersions(exams);
      databaseReady = true;
      maintenance = setInterval(() => {
        void db()`SELECT 1`.then(() => {
          databaseReady = true;
          if (auth) return purgeExpiredAuthRecords();
        }).catch(() => { databaseReady = false; });
      }, 15_000);
      maintenance.unref();
    })
    .catch(() => {
      console.error("API could not initialize PostgreSQL or the exam catalog. Check the connection and exam versions, then restart.");
    });
}

function shutdown() {
  clearInterval(maintenance);
  server.close(() => {
    closeDatabase().catch(() => {
      console.error("API could not close the PostgreSQL connection pool.");
      process.exitCode = 1;
    });
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
