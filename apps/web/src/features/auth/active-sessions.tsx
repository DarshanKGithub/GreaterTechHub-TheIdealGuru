"use client";

import type { ActiveSession } from "@tig/contracts";
import { buttonClass, Notice, servicePanelClass } from "@/components/account-ui";
import { accountGet, accountMutation } from "@/lib/auth-api";
import { useAccountAction, useAccountData } from "@/lib/account-workflow";

const loadSessions = () => accountGet<ActiveSession[]>("/me/sessions");
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

export function ActiveSessions() {
  const { data, refresh, error } = useAccountData(loadSessions);
  const { busy, notice, run } = useAccountAction(refresh);

  return (
    <section className="space-y-3 border-t border-slate-200 pt-5" aria-labelledby="active-sessions">
      <h2 className="text-lg font-semibold" id="active-sessions">Active sessions</h2>
      {error && <Notice message={error} error />}
      {notice && <Notice {...notice} />}
      {!data && !error && <p role="status">Loading sessions…</p>}
      {data?.length === 0 && <p>No sessions found.</p>}
      {data && <ul className="space-y-2">
        {data.map((session) => (
          <li key={session.id} className={servicePanelClass}>
            <p className="font-semibold">{session.current ? "This session" : "Other session"}</p>
            {session.lastRefreshedAt && <p className="text-sm">Last refreshed <time dateTime={session.lastRefreshedAt}>
              {date.format(new Date(session.lastRefreshedAt))}
            </time></p>}
            <p className="text-sm">Expires <time dateTime={session.expiresAt}>{date.format(new Date(session.expiresAt))}</time></p>
            {!session.current && <button className={buttonClass} type="button" disabled={busy} onClick={() =>
              void run(() => accountMutation(`/me/sessions/${session.id}`, {}, "DELETE"), "Session revoked.")}>
              Revoke session
            </button>}
          </li>
        ))}
      </ul>}
    </section>
  );
}
