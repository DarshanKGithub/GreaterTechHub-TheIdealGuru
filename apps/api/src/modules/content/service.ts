import type { EventDetails, HomepageDraft, ManagedAnnouncement, PublishedAnnouncement, PublishedEvent } from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

type Row = Pick<HomepageDraft, "title" | "body"> & {
  _id: string; revision: number; updatedAt: Date;
  liveTitle: string | null; liveBody: string | null; publishedAt: Date | null;
  eventDetails: EventDetails | null; liveEventDetails: EventDetails | null;
};

function view(row: Row): ManagedAnnouncement<HomepageDraft> {
  return {
    id: row._id, title: row.title, body: row.body, revision: row.revision, updatedAt: row.updatedAt.toISOString(),
    ...(row.eventDetails && { event: row.eventDetails }),
    published: row.publishedAt && row.liveTitle !== null && row.liveBody !== null ? {
      id: row._id, title: row.liveTitle, body: row.liveBody, publishedAt: row.publishedAt.toISOString(),
      ...(row.liveEventDetails && { event: row.liveEventDetails }),
    } : null,
  };
}

export async function listAnnouncements(events: boolean) {
  return (await db()<Row[]>`SELECT * FROM homepage_announcements WHERE (event_details IS NOT NULL) = ${events}
    ORDER BY updated_at DESC, _id DESC`).map(view);
}

export async function publicAnnouncements(): Promise<PublishedAnnouncement[]> {
  return db()<PublishedAnnouncement[]>`
    SELECT _id AS id, live_title AS title, live_body AS body, published_at
    FROM homepage_announcements WHERE published_at IS NOT NULL AND event_details IS NULL
    ORDER BY published_at DESC, _id DESC LIMIT 3`;
}

export async function publicEvents(): Promise<PublishedEvent[]> {
  return db()<PublishedEvent[]>`
    SELECT _id AS id, live_title AS title, live_body AS body, published_at, live_event_details AS event
    FROM homepage_announcements WHERE live_event_details IS NOT NULL
      AND (live_event_details->>'date') >= to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')
    ORDER BY live_event_details->>'date', _id LIMIT 3`;
}

export async function createAnnouncement(actor: string, { title, body, event }: HomepageDraft) {
  const sql = db();
  const [row] = await sql<Row[]>`INSERT INTO homepage_announcements (_id, title, body, updated_by, event_details)
    VALUES (${newId()}, ${title}, ${body}, ${actor}, ${event ? sql.json(event) : null}) RETURNING *`;
  return view(row);
}

type Change = ({ action: "save" } & HomepageDraft) | { action: "publish" | "unpublish" };

export async function changeAnnouncement(id: string, actor: string, revision: number, change: Change, events: boolean) {
  const sql = db();
  const fields = change.action === "save"
    ? sql`title = ${change.title}, body = ${change.body}, event_details = ${change.event ? sql.json(change.event) : null}`
    : change.action === "publish" ? sql`live_title = title, live_body = body, live_event_details = event_details, published_at = now()`
      : sql`live_title = NULL, live_body = NULL, live_event_details = NULL, published_at = NULL`;
  const [row] = await sql<Row[]>`UPDATE homepage_announcements SET ${fields},
    revision = revision + 1, updated_by = ${actor}, updated_at = now()
    WHERE _id = ${id} AND revision = ${revision} AND (event_details IS NOT NULL) = ${events} RETURNING *`;
  if (row) return view(row);
  const [exists] = await sql`SELECT 1 FROM homepage_announcements WHERE _id = ${id} AND (event_details IS NOT NULL) = ${events}`;
  if (events) {
    if (!exists) throw new HttpError(404, "EVENT_NOT_FOUND", "Event not found.");
    throw new HttpError(409, "EVENT_CHANGED", "This event changed. Reload the latest version before editing.");
  }
  if (!exists) throw new HttpError(404, "ANNOUNCEMENT_NOT_FOUND", "Announcement not found.");
  throw new HttpError(409, "ANNOUNCEMENT_CHANGED", "This announcement changed. Reload the latest version before editing.");
}
