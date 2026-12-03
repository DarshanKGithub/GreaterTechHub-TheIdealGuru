"use client";

import type { NotificationPreferences } from "@tig/contracts";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass, Notice, servicePanelClass } from "@/components/account-ui";
import { accountGet, accountMutation, errorMessage } from "@/lib/auth-api";

const path = "/me/notifications/preferences";

export function NotificationSettings() {
  const [draft, setDraft] = useState<NotificationPreferences>();
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    accountGet<NotificationPreferences>(path)
      .then((preferences) => { if (active) setDraft(preferences); })
      .catch((cause: unknown) => { if (active) setNotice({ message: errorMessage(cause), error: true }); });
    return () => { active = false; };
  }, [revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setNotice(undefined);
    try {
      setDraft(await accountMutation<NotificationPreferences>(path, draft, "PUT"));
      setNotice({ message: "Notification preferences saved." });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={servicePanelClass}>
      <summary className="cursor-pointer font-semibold">Notification preferences</summary>
      <p className="text-sm">Choose which future updates appear in your in-app notifications. Your existing notifications stay in your history.</p>
      {notice && <Notice {...notice} />}
      {draft ? <form className="space-y-3" onSubmit={save}>
        <fieldset className="space-y-3" disabled={busy}>
          <legend className="sr-only">In-app updates</legend>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={draft.support}
              onChange={(event) => setDraft({ ...draft, support: event.target.checked })} />
            Support ticket updates
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={draft.membership}
              onChange={(event) => setDraft({ ...draft, membership: event.target.checked })} />
            Membership updates
          </label>
        </fieldset>
        <button className={buttonClass} disabled={busy}>{busy ? "Saving…" : "Save preferences"}</button>
      </form> : notice ? <button className={buttonClass} onClick={() => {
        setNotice(undefined); setRevision((value) => value + 1);
      }}>Retry loading preferences</button> : <p role="status">Loading preferences…</p>}
    </details>
  );
}
