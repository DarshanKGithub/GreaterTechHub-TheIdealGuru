import type { AccountNotification, NotificationCategory, NotificationPage, NotificationPreferences } from "@tig/contracts";
import type { TransactionSql } from "postgres";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

const pageSize = 25;

export async function notify(sql: TransactionSql, userId: string, category: NotificationCategory,
  title: string, supportTicketId: string | null = null) {
  await sql`INSERT INTO notifications (_id, user_id, category, title, support_ticket_id)
    SELECT ${newId()}, ${userId}, ${category}, ${title}, ${supportTicketId}
    WHERE COALESCE((
      SELECT CASE ${category}::text WHEN 'support' THEN support WHEN 'membership' THEN membership ELSE TRUE END
      FROM notification_preferences WHERE user_id = ${userId}
    ), TRUE)`;
}

export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  const [preferences] = await db()<NotificationPreferences[]>`
    SELECT support, membership FROM notification_preferences WHERE user_id = ${userId}`;
  return preferences ?? { support: true, membership: true };
}

export async function setNotificationPreferences(userId: string, { support, membership }: NotificationPreferences) {
  const [preferences] = await db()<NotificationPreferences[]>`
    INSERT INTO notification_preferences (user_id, support, membership)
    VALUES (${userId}, ${support}, ${membership})
    ON CONFLICT (user_id) DO UPDATE SET support = EXCLUDED.support, membership = EXCLUDED.membership
    RETURNING support, membership`;
  return preferences;
}

export async function listNotifications(userId: string, after?: string): Promise<NotificationPage> {
  const sql = db();
  const [rows, [totals]] = await Promise.all([
    sql<AccountNotification[]>`SELECT _id AS id, category, title, support_ticket_id, created_at, read_at
      FROM notifications WHERE user_id = ${userId} ${after ? sql`AND _id < ${after}` : sql``}
      ORDER BY _id DESC LIMIT ${pageSize + 1}`,
    sql<{ unread: number }[]>`SELECT count(*) AS unread FROM notifications WHERE user_id = ${userId} AND read_at IS NULL`,
  ]);
  const notifications = rows.slice(0, pageSize);
  return { notifications, next: rows.length > pageSize ? notifications.at(-1)!.id : null, unread: totals.unread };
}

export async function markNotificationRead(userId: string, id: string) {
  const result = await db()`UPDATE notifications SET read_at = COALESCE(read_at, now())
    WHERE _id = ${id} AND user_id = ${userId}`;
  if (result.count === 0) throw new HttpError(404, "NOTIFICATION_NOT_FOUND", "Notification not found.");
}

export async function markAllNotificationsRead(userId: string) {
  await db()`UPDATE notifications SET read_at = now() WHERE user_id = ${userId} AND read_at IS NULL`;
}
