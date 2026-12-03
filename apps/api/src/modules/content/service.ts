import type { AnnouncementDraft, ManagedAnnouncement, PublishedAnnouncement } from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

type Row = AnnouncementDraft & {
  _id: string; revision: number; updatedAt: Date;
  liveTitle: string | null; liveBody: string | null; publishedAt: Date | null;
};

function view(row: Row): ManagedAnnouncement {
  return {
    id: row._id, title: row.title, body: row.body, revision: row.revision, updatedAt: row.updatedAt.toISOString(),
    published: row.publishedAt && row.liveTitle !== null && row.liveBody !== null ? {
      id: row._id, title: row.liveTitle, body: row.liveBody, publishedAt: row.publishedAt.toISOString(),
    } : null,
  };
}

export async function listAnnouncements() {
  return (await db()<Row[]>`SELECT * FROM homepage_announcements ORDER BY updated_at DESC, _id DESC`).map(view);
}

export async function publicAnnouncements(): Promise<PublishedAnnouncement[]> {
  return db()<PublishedAnnouncement[]>`
    SELECT _id AS id, live_title AS title, live_body AS body, published_at
    FROM homepage_announcements WHERE published_at IS NOT NULL
    ORDER BY published_at DESC, _id DESC LIMIT 3`;
}

export async function createAnnouncement(actor: string, { title, body }: AnnouncementDraft) {
  const [row] = await db()<Row[]>`INSERT INTO homepage_announcements (_id, title, body, updated_by)
    VALUES (${newId()}, ${title}, ${body}, ${actor}) RETURNING *`;
  return view(row);
}

type Change = { action: "save"; title: string; body: string } | { action: "publish" | "unpublish" };

export async function changeAnnouncement(id: string, actor: string, revision: number, change: Change) {
  const sql = db();
  const fields = change.action === "save" ? sql`title = ${change.title}, body = ${change.body}`
    : change.action === "publish" ? sql`live_title = title, live_body = body, published_at = now()`
      : sql`live_title = NULL, live_body = NULL, published_at = NULL`;
  const [row] = await sql<Row[]>`UPDATE homepage_announcements SET ${fields},
    revision = revision + 1, updated_by = ${actor}, updated_at = now()
    WHERE _id = ${id} AND revision = ${revision} RETURNING *`;
  if (row) return view(row);
  const [exists] = await sql`SELECT 1 FROM homepage_announcements WHERE _id = ${id}`;
  if (!exists) throw new HttpError(404, "ANNOUNCEMENT_NOT_FOUND", "Announcement not found.");
  throw new HttpError(409, "ANNOUNCEMENT_CHANGED", "This announcement changed. Reload the latest version before editing.");
}
