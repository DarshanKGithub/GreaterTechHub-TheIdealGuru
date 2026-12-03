import type { Resume, ResumeDraft, ResumeSummary } from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import type { UserRecord } from "../auth/accounts.js";
import type { ResumeUpdate } from "./validation.js";

type ResumeRow = ResumeDraft & { _id: string; updatedAt: Date; revision: number };

function summary(record: Pick<ResumeRow, "_id" | "title" | "template" | "updatedAt">): ResumeSummary {
  return { id: record._id.toString(), title: record.title, template: record.template, updatedAt: record.updatedAt.toISOString() };
}

function view(record: Awaited<ReturnType<typeof ownedResume>>): Resume {
  return { ...summary(record), sections: record.sections, revision: record.revision };
}

const missingResume = () => new HttpError(404, "RESUME_NOT_FOUND", "Resume not found.");

async function ownedResume(userId: string, id: string) {
  const [record] = await db()<ResumeRow[]>`SELECT * FROM resumes WHERE _id = ${id} AND user_id = ${userId}`;
  if (!record) throw missingResume();
  return record;
}

export async function listResumes(userId: string, limit = 0) {
  const sql = db();
  const records = await sql<ResumeRow[]>`SELECT _id, title, template, updated_at FROM resumes WHERE user_id = ${userId}
    ORDER BY updated_at DESC, _id DESC ${limit ? sql`LIMIT ${limit}` : sql``}`;
  return records.map(summary);
}

export async function createResume(user: UserRecord, title: string) {
  const sql = db();
  const sections = {
      personal: {
        fullName: user.name, email: user.email, phone: "", location: "", website: "", headline: "", summary: "",
      },
      education: [], skills: [], projects: [], experience: [], achievements: [],
  };
  const [record] = await sql<ResumeRow[]>`INSERT INTO resumes (_id, user_id, title, template, sections)
    VALUES (${newId()}, ${user._id}, ${title}, 'classic', ${sql.json(sections)}) RETURNING *`;
  return view(record);
}

export async function readResume(userId: string, id: string) {
  return view(await ownedResume(userId, id));
}

export async function duplicateResume(userId: string, id: string, title: string) {
  const [copy] = await db()<ResumeRow[]>`INSERT INTO resumes (_id, user_id, title, template, sections)
    SELECT ${newId()}, user_id, ${title}, template, sections FROM resumes WHERE _id = ${id} AND user_id = ${userId}
    RETURNING *`;
  if (!copy) throw missingResume();
  return view(copy);
}

export async function updateResume(userId: string, id: string, { revision, ...draft }: ResumeUpdate) {
  const sql = db();
  const [updated] = await sql<ResumeRow[]>`UPDATE resumes SET title = ${draft.title}, template = ${draft.template},
    sections = ${sql.json(draft.sections)}, revision = revision + 1, updated_at = now()
    WHERE _id = ${id} AND user_id = ${userId} AND revision = ${revision} RETURNING *`;
  if (updated) return view(updated);
  const [retry] = await sql<ResumeRow[]>`SELECT * FROM resumes WHERE _id = ${id} AND user_id = ${userId}
    AND revision = ${revision + 1} AND title = ${draft.title} AND template = ${draft.template}
    AND sections = ${sql.json(draft.sections)}`;
  if (retry) return view(retry);
  await ownedResume(userId, id);
  throw new HttpError(409, "RESUME_CHANGED", "This resume changed in another tab or device. Reload the saved version before editing again.");
}

export async function deleteResume(userId: string, id: string) {
  const [removed] = await db()`DELETE FROM resumes WHERE _id = ${id} AND user_id = ${userId} RETURNING _id`;
  if (!removed) throw missingResume();
}
