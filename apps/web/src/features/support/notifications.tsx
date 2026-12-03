"use client";

import type { NotificationPage } from "@tig/contracts";
import { useEffect, useState } from "react";
import { AccountShell, buttonClass, linkClass, Notice, servicePanelClass } from "@/components/account-ui";
import Link from "@/components/site-link";
import { accountGet, accountMutation, errorMessage } from "@/lib/auth-api";
import { NotificationSettings } from "./notification-preferences";

const path = "/me/notifications";
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

export function Notifications() {
  const [data, setData] = useState<NotificationPage>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    accountGet<NotificationPage>(path)
      .then((result) => { if (current) setData(result); })
      .catch((cause: unknown) => { if (current) setError(errorMessage(cause)); });
    return () => { current = false; };
  }, []);

  async function load(options: { after?: string; read?: string } = {}) {
    setError("");
    setSaved("");
    setBusy(true);
    try {
      if (options.read) {
        await accountMutation(`${path}/${options.read}`, {});
        setSaved(options.read === "read-all" ? "All notifications marked as read." : "Notification marked as read.");
      }
      const query = options.after ? `?after=${options.after}` : "";
      const page = await accountGet<NotificationPage>(path + query);
      const previous = data?.notifications ?? [];
      if (options.after) {
        setData({ ...page, notifications: [...previous, ...page.notifications] });
      } else if (options.read && data) {
        const fresh = new Map(page.notifications.map((row) => [row.id, row]));
        const readAt = new Date().toISOString();
        const older = previous.filter(({ id }) => !fresh.has(id)).map((row) => ({
          ...row,
          readAt: row.readAt ?? (options.read === "read-all" || options.read === `${row.id}/read` ? readAt : null),
        }));
        setData({ ...page, next: older.length ? data.next : page.next, notifications: [...page.notifications, ...older] });
      } else {
        setData(page);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountShell title="Notifications">
      <NotificationSettings />
      {saved && <Notice message={saved} />}
      {error && <><Notice message={error} error /><button className={buttonClass} disabled={busy} onClick={() => void load()}>Refresh notifications</button></>}
      {!data && !error && <p role="status">Loading notifications…</p>}
      {!!data && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-semibold" role="status">{data.unread} unread</p>
            {!!data.unread && <button className={buttonClass} disabled={busy} onClick={() => void load({ read: "read-all" })}>
              Mark all as read
            </button>}
          </div>
          {data.notifications.length === 0 && <p>New updates will appear here.</p>}
          <ul className="space-y-3">
            {data.notifications.map((row) => (
              <li className={servicePanelClass} key={row.id}>
                <div className="flex flex-wrap justify-between gap-2">
                  <h2 className="font-bold">{row.title}</h2>
                  <time className="text-sm" dateTime={row.createdAt}>{dateFormat.format(new Date(row.createdAt))}</time>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  {row.supportTicketId && <Link className={linkClass} href={`/dashboard/support/${row.supportTicketId}`}>View ticket</Link>}
                  {!row.readAt && <button type="button" className={buttonClass} disabled={busy}
                    onClick={() => void load({ read: `${row.id}/read` })}>Mark as read</button>}
                </div>
              </li>
            ))}
          </ul>
          {data.next && <button className={buttonClass} disabled={busy} onClick={() => void load({ after: data.next ?? undefined })}>Load more notifications</button>}
        </>
      )}
    </AccountShell>
  );
}
