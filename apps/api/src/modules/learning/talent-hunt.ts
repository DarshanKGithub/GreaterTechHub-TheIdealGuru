import { talentAcademicCategories, talentHuntTiers, type PaymentMode, type TalentAcademicCategory, type TalentEntry,
  type TalentHunt, type TalentHuntSchedule, type TalentRank, type TalentRankings } from "@tig/contracts";
import type { Sql, TransactionSql } from "postgres";
import { db } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { entitledEnrollment } from "./progress.js";

export function talentDetails(sql: Sql | TransactionSql) {
  return sql`CASE WHEN th.course_id IS NOT NULL THEN jsonb_build_object(
    'tier', th.tier, 'location', th.location, 'opensAt', th.opens_at, 'closesAt', th.closes_at
  ) || CASE WHEN th.minimum_grade IS NULL THEN '{}'::jsonb
    ELSE jsonb_build_object('minimumGrade', th.minimum_grade, 'maximumGrade', th.maximum_grade) END END`;
}

export async function saveTalentHunt(sql: TransactionSql, courseId: string, hunt: TalentHuntSchedule) {
  await sql`INSERT INTO learning_talent_hunts (course_id, tier, location, opens_at, closes_at)
    VALUES (${courseId}, ${hunt.tier}, ${hunt.location}, ${new Date(hunt.opensAt)}, ${new Date(hunt.closesAt)})`;
}

const normalize = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();

export async function requireTalentRegistration(sql: Sql | TransactionSql, courseId: string, entry?: TalentEntry, required = false) {
  const [hunt] = await sql<{ minimumGrade: number | null; maximumGrade: number | null; location: string | null; accepting: boolean }[]>`
    SELECT th.minimum_grade, th.maximum_grade, th.location,
      c.status = 'published' AND th.assessment_id IS NOT NULL AND th.opens_at > clock_timestamp() AS accepting
    FROM learning_talent_hunts th JOIN learning_courses c ON c._id = th.course_id WHERE th.course_id = ${courseId}
  `;
  if (!hunt && !required) return;
  if (!hunt?.accepting) throw new HttpError(409, "TALENT_REGISTRATION_CLOSED", "Registration for this Talent Hunt is closed.");
  if (!required) return;
  const grade = entry && "grade" in entry ? entry.grade : undefined;
  const category = entry && "category" in entry ? entry.category : grade === undefined ? undefined : `grade-${grade}`;
  const { minimumGrade, maximumGrade } = hunt;
  const eligible = minimumGrade === null
    ? category && Object.hasOwn(talentAcademicCategories, category)
    : grade !== undefined && maximumGrade !== null && grade >= minimumGrade && grade <= maximumGrade;
  if (!entry || !category || !eligible ||
    (hunt.location && (!entry.location || normalize(entry.location) !== normalize(hunt.location)))) {
    throw new HttpError(403, "TALENT_INELIGIBLE", "Your academic category or location does not match this Talent Hunt’s eligibility rules.");
  }
  return category;
}

export async function pinTalentExam(sql: TransactionSql, courseId: string) {
  const [hunt] = await sql<{ assessmentId: string | null; canPublish: boolean }[]>`
    SELECT assessment_id, opens_at > clock_timestamp() AS can_publish FROM learning_talent_hunts WHERE course_id = ${courseId}
  `;
  if (!hunt) throw new HttpError(409, "TALENT_SETUP_REQUIRED", "Create a Talent Hunt with a level and schedule before publishing.");
  if (!hunt.canPublish) throw new HttpError(409, "TALENT_ALREADY_OPENED", "This Talent Hunt can only be published before the exam opens.");
  if (hunt.assessmentId) return;
  const exams = await sql<{ id: string; version: number; timed: boolean }[]>`
    SELECT a._id AS id, v.version, v.definition->>'durationMinutes' IS NOT NULL AS timed
    FROM learning_assessments a JOIN learning_assessment_versions v ON v.assessment_id = a._id
    WHERE a.course_id = ${courseId} AND NOT a.archived AND v.status = 'published'
  `;
  if (exams.length !== 1 || !exams[0].timed) {
    throw new HttpError(409, "TALENT_EXAM_REQUIRED", "Publish exactly one timed assessment before publishing this Talent Hunt.");
  }
  const [{ id, version }] = exams;
  await sql`UPDATE learning_talent_hunts SET assessment_id = ${id}, version = ${version} WHERE course_id = ${courseId}`;
}

export async function lockAssessmentConfiguration(sql: TransactionSql, courseId: string) {
  const [course] = await sql`
    SELECT _id FROM learning_courses c WHERE c._id = ${courseId} AND (
      EXISTS (SELECT 1 FROM learning_talent_hunts WHERE course_id = c._id)
      OR EXISTS (SELECT 1 FROM learning_academic_programs WHERE course_id = c._id)
      OR EXISTS (SELECT 1 FROM learning_language_courses WHERE course_id = c._id)
      OR EXISTS (SELECT 1 FROM learning_coaching_courses WHERE course_id = c._id)
      OR c.module = 'certified-courses'
    ) FOR NO KEY UPDATE OF c
  `;
  if (course) {
    const [hunt] = await sql<{ assessmentId: string | null }[]>`
      SELECT assessment_id FROM learning_talent_hunts WHERE course_id = ${courseId}
    `;
    if (hunt?.assessmentId) throw new HttpError(409, "TALENT_EXAM_LOCKED", "The ranked exam is locked after the Talent Hunt is published.");
    const [program] = await sql<{ assessmentId: string | null }[]>`
      SELECT assessment_id FROM learning_academic_programs WHERE course_id = ${courseId}
    `;
    if (program?.assessmentId) throw new HttpError(409, "PROGRAM_EXAM_LOCKED", "The scheduled exam is locked after the program is published.");
  }
}

export async function talentCompetition(sql: Sql | TransactionSql, enrollmentId: string) {
  const [hunt] = await sql<{
    details: TalentHunt; assessmentId: string; version: number; entryCode: string; academicCategory: string; canStart: boolean;
  }[]>`
    SELECT ${talentDetails(sql)} AS details, th.assessment_id, th.version, entry.entry_code, entry.academic_category,
      clock_timestamp() >= th.opens_at AND clock_timestamp() < th.closes_at AS can_start
    FROM learning_talent_entries entry JOIN learning_talent_hunts th USING (course_id)
    WHERE entry.enrollment_id = ${enrollmentId} AND th.assessment_id IS NOT NULL
  `;
  return hunt;
}

export async function talentRankings(userId: string, enrollmentId: string, mode: PaymentMode): Promise<TalentRankings> {
  const sql = db();
  const { courseId } = await entitledEnrollment(sql, userId, enrollmentId, mode);
  const hunt = await talentCompetition(sql, enrollmentId);
  if (!hunt) throw new HttpError(404, "TALENT_ENTRY_NOT_FOUND", "Talent Hunt entry not found.");
  const [window] = await sql<{ released: boolean }[]>`
    SELECT clock_timestamp() >= closes_at AS released FROM learning_talent_hunts WHERE course_id = ${courseId}
  `;
  if (!window.released) return { released: false, entryCode: hunt.entryCode, entries: [] };
  const rankedByCategory = hunt.details.minimumGrade === undefined;
  type RankedRow = TalentRank & { category: string | null; tied: boolean; listed: boolean };
  const rows = await sql<RankedRow[]>`
    WITH eligible AS (
      SELECT t.entry_code, CASE WHEN ${rankedByCategory} THEN t.academic_category END AS category,
        (a.result->>'correctCount')::int AS correct_count,
        (a.result->>'scorePercent')::float8 AS score_percent
      FROM learning_talent_entries t
      JOIN learning_enrollments e ON e._id = t.enrollment_id
      JOIN learning_assessment_attempts a ON a.enrollment_id = e._id
      JOIN orders o ON o.enrollment_id = e._id AND o.mode = ${mode}
      WHERE t.course_id = ${courseId} AND a.assessment_id = ${hunt.assessmentId} AND a.version = ${hunt.version}
        AND a.status = 'graded' AND e.status IN ('active', 'completed')
    ), ranked AS (
      SELECT entry_code, category, score_percent,
        rank() OVER (PARTITION BY category ORDER BY correct_count DESC)::int AS rank,
        count(*) OVER (PARTITION BY category, correct_count) > 1 AS tied,
        row_number() OVER (PARTITION BY category ORDER BY correct_count DESC, entry_code) <= 50 AS listed
      FROM eligible
    ),
    results AS (SELECT * FROM ranked WHERE listed OR entry_code = ${hunt.entryCode})
    SELECT * FROM results ORDER BY rank, entry_code
  `;
  const { tier } = hunt.details;
  function publicRow({ entryCode, rank, scorePercent, tied }: RankedRow): TalentRank {
    const result = { entryCode, rank, scorePercent };
    const prizePaise: number | undefined = talentHuntTiers[tier].prizesPaise[rank - 1];
    if (!rankedByCategory || prizePaise === undefined) return result;
    return tied ? { ...result, prizePending: true } : { ...result, prizePaise };
  }

  const own = rows.find(({ entryCode }) => entryCode === hunt.entryCode);
  const result = { released: true, entryCode: hunt.entryCode, ownResult: own ? publicRow(own) : undefined };
  const leaders = rows.filter(({ listed }) => listed);
  if (!rankedByCategory) return { ...result, entries: leaders.map(publicRow) };

  const categories = Object.keys(talentAcademicCategories) as TalentAcademicCategory[];
  const categoryBoards = Object.fromEntries(categories.map((category) =>
    [category, leaders.filter((row) => row.category === category).map(publicRow)]
  )) as Record<TalentAcademicCategory, TalentRank[]>;
  const entryCategory = hunt.academicCategory as TalentAcademicCategory;
  return { ...result, tier, entryCategory, categoryBoards, entries: categoryBoards[entryCategory] };
}
