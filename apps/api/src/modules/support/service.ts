import type {
  SupportCategory, SupportConversation, SupportMessage, SupportPriority, SupportStatus, SupportTicket,
} from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { notify } from "../notifications/service.js";

const pageSize = 25;
const messagePageSize = 30;
const notFound = () => new HttpError(404, "TICKET_NOT_FOUND", "Support ticket not found.");

export type TicketQuery = { after?: string; status?: SupportStatus };
export type NewTicket = { subject: string; category: SupportCategory; body: string; requestKey: string };
export type TicketAction =
  | { action: "reply" | "note"; body: string }
  | { action: "resolve" | "reopen" }
  | { action: "assign"; email: string | null; priority: SupportPriority };
type TicketViewer = { userId: string; staff: boolean };

export async function listTickets(viewer: TicketViewer, { status, after }: TicketQuery) {
  const sql = db();
  const rows = await sql<SupportTicket[]>`SELECT t._id AS id, t.subject, t.category, t.status, t.priority,
      t.created_at, t.updated_at ${viewer.staff ? sql`, a.name AS assignee_name` : sql``}
    FROM support_tickets t
    ${viewer.staff ? sql`LEFT JOIN users a ON t.assignee_id = a._id` : sql``}
    WHERE true
    ${viewer.staff ? sql`` : sql`AND t.owner_id = ${viewer.userId}`}
    ${status ? sql`AND t.status = ${status}` : sql``}
    ${after ? sql`AND t._id < ${after}` : sql``}
    ORDER BY t._id DESC LIMIT ${pageSize + 1}`;
  const tickets = rows.slice(0, pageSize);
  return { tickets, next: rows.length > pageSize ? tickets.at(-1)!.id : null };
}

export async function supportQueue(viewer: TicketViewer, query: TicketQuery) {
  const [page, [totals]] = await Promise.all([
    listTickets(viewer, query),
    db()<{ open: number; resolved: number; unassigned: number }[]>`
      SELECT count(*) FILTER (WHERE status = 'open') AS open,
        count(*) FILTER (WHERE status = 'resolved') AS resolved,
        count(*) FILTER (WHERE status = 'open' AND assignee_id IS NULL) AS unassigned
      FROM support_tickets`,
  ]);
  return { ...page, ...totals };
}

export async function readTicket(viewer: TicketViewer, id: string, before?: number): Promise<SupportConversation> {
  const sql = db();
  const [ticket] = await sql<SupportTicket[]>`SELECT t._id AS id, t.subject, t.category, t.status, t.priority,
      t.created_at, t.updated_at ${viewer.staff ? sql`, a.name AS assignee_name, a.email AS assignee_email` : sql``}
    FROM support_tickets t
    ${viewer.staff ? sql`LEFT JOIN users a ON t.assignee_id = a._id` : sql``}
    WHERE t._id = ${id} ${viewer.staff ? sql`` : sql`AND t.owner_id = ${viewer.userId}`}`;
  if (!ticket) throw notFound();
  const rows = await sql<SupportMessage[]>`SELECT number, kind, author_kind, body, created_at
    FROM support_messages WHERE ticket_id = ${id}
    ${viewer.staff ? sql`` : sql`AND kind <> 'note'`}
    ${before === undefined ? sql`` : sql`AND number < ${before}`}
    ORDER BY number DESC LIMIT ${messagePageSize + 1}`;
  const messages = rows.slice(0, messagePageSize).reverse();
  return { ticket, messages, before: rows.length > messagePageSize ? messages[0].number : null };
}

async function appendMessage(sql: TransactionSql, id: string, viewer: TicketViewer, kind: SupportMessage["kind"], body: string) {
  await sql`INSERT INTO support_messages (ticket_id, author_id, author_kind, kind, body)
    VALUES (${id}, ${viewer.userId}, ${viewer.staff ? "staff" : "customer"}, ${kind}, ${body})`;
}

export async function createTicket(userId: string, { subject, category, body, requestKey }: NewTicket) {
  return db().begin(async (sql) => {
    const [ticket] = await sql<{ id: string }[]>`
      INSERT INTO support_tickets (_id, owner_id, subject, category, request_key)
      VALUES (${newId()}, ${userId}, ${subject}, ${category}, ${requestKey})
      ON CONFLICT (owner_id, request_key) DO NOTHING RETURNING _id AS id`;
    if (ticket) {
      await appendMessage(sql, ticket.id, { userId, staff: false }, "message", body);
      return ticket;
    }
    const [existing] = await sql<{ id: string; subject: string; category: SupportCategory; body: string }[]>`
      SELECT t._id AS id, t.subject, t.category, opening.body FROM support_tickets t
      CROSS JOIN LATERAL (
        SELECT body FROM support_messages WHERE ticket_id = t._id ORDER BY number LIMIT 1
      ) opening
      WHERE t.owner_id = ${userId} AND t.request_key = ${requestKey}`;
    if (existing.subject !== subject || existing.category !== category || existing.body !== body) {
      throw new HttpError(409, "TICKET_REQUEST_CONFLICT", "This request was already used for another ticket.");
    }
    return { id: existing.id };
  });
}

export async function updateTicket(viewer: TicketViewer, id: string, input: TicketAction) {
  const sql = db();
  await sql.begin(async (tx) => {
    const [ticket] = await tx<{ ownerId: string; status: SupportStatus }[]>`
      SELECT owner_id, status FROM support_tickets
      WHERE _id = ${id} ${viewer.staff ? tx`` : tx`AND owner_id = ${viewer.userId}`} FOR UPDATE`;
    if (!ticket) throw notFound();

    if (input.action === "assign") {
      if (!viewer.staff) throw new HttpError(403, "FORBIDDEN", "Only support staff can assign tickets.");
      const [staff] = input.email ? await tx<{ id: string }[]>`SELECT _id AS id FROM users
        WHERE email = ${input.email} AND status = 'active' AND roles && ARRAY['admin','support','super_admin']::text[]` : [];
      if (input.email && !staff) throw new HttpError(422, "SUPPORT_ASSIGNEE_INVALID", "Enter the email of an active support staff account.");
      await tx`UPDATE support_tickets SET assignee_id = ${staff?.id ?? null},
        priority = ${input.priority}, updated_at = now() WHERE _id = ${id}`;
      return;
    }

    if (input.action === "note") {
      if (!viewer.staff) throw new HttpError(403, "FORBIDDEN", "Only support staff can add private notes.");
      await appendMessage(tx, id, viewer, "note", input.body);
      return;
    }

    if (input.action === "reply") {
      if (ticket.status !== "open") throw new HttpError(409, "TICKET_RESOLVED", "Reopen this ticket before replying.");
      await appendMessage(tx, id, viewer, "message", input.body);
      await tx`UPDATE support_tickets SET updated_at = now() WHERE _id = ${id}`;
      if (viewer.staff) await notify(tx, ticket.ownerId, "support", "Support replied to your ticket", id);
      return;
    }

    if (input.action === "resolve" && !viewer.staff) {
      throw new HttpError(403, "FORBIDDEN", "Only support staff can resolve tickets.");
    }
    const status = input.action === "resolve" ? "resolved" : "open";
    if (status === ticket.status) return;
    await tx`UPDATE support_tickets SET status = ${status}, updated_at = now() WHERE _id = ${id}`;
    await appendMessage(tx, id, viewer, status === "resolved" ? "resolved" : "reopened", "");
    if (viewer.staff) await notify(tx, ticket.ownerId, "support",
      status === "resolved" ? "Support resolved your ticket" : "Support reopened your ticket", id);
  });
}
