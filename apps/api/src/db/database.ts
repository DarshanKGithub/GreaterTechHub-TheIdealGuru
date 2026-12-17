import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";
import { academicProgramSchema } from "./academic-program-schema.js";
import { assessmentSchema } from "./assessment-schema.js";
import { bookingSchema } from "./booking-schema.js";
import { certificateSchema } from "./certificate-schema.js";
import { certifiedCourseSchema } from "./certified-course-schema.js";
import { coachingSchema } from "./coaching-schema.js";
import { courseCheckoutSchema } from "./course-checkout-schema.js";
import { educationVisaSchema } from "./education-visa-schema.js";
import { learningSchema } from "./learning-schema.js";
import { languageCourseSchema, maoriLanguageOptionSchema } from "./language-course-schema.js";
import { initialSchema, registrationDetailsSchema } from "./schema.js";
import { internshipSchema } from "./internship-schema.js";
import { jobApplicationsSchema } from "./job-applications-schema.js";
import { jobInformationSchema } from "./job-information-schema.js";
import { studyAbroadSchema } from "./study-abroad-schema.js";
import { studyInIndiaSchema } from "./study-in-india-schema.js";
import { talentAcademicCategoriesSchema, talentHuntSchema } from "./talent-hunt-schema.js";
import { teachingSchema } from "./teaching-schema.js";
import { examIntakeSchema } from "./exam-intake-schema.js";
import { supportSchema } from "./support-schema.js";
import { mfaSchema, privilegedEnrollmentSchema } from "./mfa-schema.js";
import { notificationPreferenceSchema } from "./notification-preference-schema.js";
import { contentSchema, homepageEventsSchema } from "./content-schema.js";
import { sessionScheduleSchema } from "./session-schedule-schema.js";
import { servicesSchema } from "./services-schema.js";
import { studentRegistrationsSchema } from "./student-registrations-schema.js";

let pool: Sql | undefined;

export function openDatabase(url: string, schema?: string) {
  pool = postgres(url, {
    max: 10, connect_timeout: 5, idle_timeout: 30,
    ...(schema && { connection: { search_path: schema } }),
    transform: { column: { from: (name) => name === "_id" ? name : name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()) } },
    types: { bigint: { ...postgres.BigInt, parse: Number } },
  });
  return pool;
}

export function db() {
  if (!pool) throw new Error("PostgreSQL has not been configured.");
  return pool;
}

export async function migrateDatabase(unpooledUrl?: string) {
  const migrationConnection = unpooledUrl ? postgres(unpooledUrl, { max: 1, connect_timeout: 10 }) : undefined;
  try {
    await applyMigrations(migrationConnection ?? db());
  } finally {
    await migrationConnection?.end({ timeout: 5 });
  }
}

async function applyMigrations(connection: Sql) {
  await connection.begin(async (sql) => {
    await sql`SELECT pg_advisory_xact_lock(37432001)`;
    await sql`CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY)`;
    const migrations = [
      initialSchema, learningSchema, courseCheckoutSchema, assessmentSchema, certificateSchema,
      talentHuntSchema, academicProgramSchema, languageCourseSchema, coachingSchema, certifiedCourseSchema,
      bookingSchema,
      internshipSchema,
      jobApplicationsSchema,
      jobInformationSchema,
      studyAbroadSchema,
      educationVisaSchema,
      studyInIndiaSchema,
      talentAcademicCategoriesSchema,
      maoriLanguageOptionSchema,
      teachingSchema,
      examIntakeSchema,
      supportSchema,
      mfaSchema,
      privilegedEnrollmentSchema,
      notificationPreferenceSchema,
      contentSchema,
      sessionScheduleSchema,
      registrationDetailsSchema,
      homepageEventsSchema,
      servicesSchema,
      studentRegistrationsSchema,
    ];
    const applied = new Set((await sql<{ version: number }[]>`SELECT version FROM schema_migrations`).map(({ version }) => version));
    for (const [index, migration] of migrations.entries()) {
      const version = index + 1;
      if (applied.has(version)) continue;
      await sql.unsafe(migration);
      await sql`INSERT INTO schema_migrations (version) VALUES (${version})`;
    }
  });
}

export async function closeDatabase() {
  const current = pool;
  pool = undefined;
  await current?.end({ timeout: 5 });
}

// Preserve the public 24-character ID shape while using PostgreSQL primary keys.
export const newId = () => Math.floor(Date.now() / 1000).toString(16).padStart(8, "0") + randomBytes(8).toString("hex");

export async function purgeExpiredAuthRecords() {
  const sql = db();
  await Promise.all([
    sql`DELETE FROM auth_sessions WHERE expires_at <= now()`,
    sql`DELETE FROM mfa_challenges WHERE expires_at <= now()`,
    sql`DELETE FROM auth_rate_limits WHERE expires_at <= now()`,
  ]);
}
