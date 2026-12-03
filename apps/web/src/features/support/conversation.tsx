"use client";

import { supportPriorities, type SupportConversation } from "@tig/contracts";
import { useEffect, useState, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice, servicePanelClass } from "@/components/account-ui";
import Link from "@/components/site-link";
import { accountGet, accountMutation, errorMessage } from "@/lib/auth-api";
import { categoryLabels, supportPaths } from "./tickets";

const timestamp = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

export function TicketConversation({ id, staff = false }: { id: string; staff?: boolean }) {
  const { api, page } = supportPaths(staff);
  const path = `${api}/${id}`;
  const [data, setData] = useState<SupportConversation>();
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    accountGet<SupportConversation>(path)
      .then((result) => { if (active) setData(result); })
      .catch((cause: unknown) => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; };
  }, [path, retry]);

  async function submit(input: object, clearDraft = false) {
    setError("");
    setSaved("");
    setBusy(true);
    try {
      await accountMutation(`${path}/actions`, input);
      if (clearDraft) setDraft("");
      setSaved("Ticket updated.");
      try {
        setData(await accountGet<SupportConversation>(path));
      } catch {
        setData(undefined);
        setError("The update was saved. Reload the conversation to view it.");
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function reply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit({ action: note || data?.ticket.status === "resolved" ? "note" : "reply", body: draft }, true);
  }

  async function olderMessages() {
    if (!data?.before) return;
    setBusy(true);
    setSaved("");
    setError("");
    try {
      const older = await accountGet<SupportConversation>(`${path}?before=${data.before}`);
      setData({ ...older, messages: [...older.messages, ...data.messages] });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountShell title={data?.ticket.subject ?? "Support ticket"}>
      <Link className={linkClass} href={page}>{staff ? "Back to support queue" : "Back to help and support"}</Link>
      {saved && <Notice message={saved} />}
      {error && <Notice message={error} error />}
      {!data && error && <button className={buttonClass} onClick={() => {
        setError(""); setRetry((value) => value + 1);
      }}>Reload conversation</button>}
      {!data && !error && <p role="status">Loading conversation…</p>}
      {data && (
        <>
          <p className="text-sm font-semibold">{categoryLabels[data.ticket.category]} · {data.ticket.status === "open" ? "Open" : "Resolved"}</p>
          {data.before && <button type="button" className={buttonClass} disabled={busy} onClick={olderMessages}>Load earlier messages</button>}
          <ol className="space-y-3" aria-label="Conversation">
            {data.messages.map(({ number, kind, authorKind, body, createdAt }) => (
              <li className={servicePanelClass} key={number}>
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <p className="font-bold">{kind === "note" ? "Internal note" : authorKind === "staff" ? "Support" : staff ? "Requester" : "You"}</p>
                  <time dateTime={createdAt}>{timestamp.format(new Date(createdAt))}</time>
                </div>
                <p className="whitespace-pre-wrap wrap-anywhere">
                  {kind === "resolved" ? "Ticket resolved." : kind === "reopened" ? "Ticket reopened." : body}
                </p>
              </li>
            ))}
          </ol>
          {(staff || data.ticket.status === "open") && (
            <form className={servicePanelClass} onSubmit={reply}>
              {staff && data.ticket.status === "open" && (
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={note} disabled={busy} onChange={(event) => setNote(event.target.checked)} />
                  Internal note
                </label>
              )}
              <label className="block text-sm font-semibold">{data.ticket.status === "resolved" || note ? "Private note" : "Reply"}
                <textarea className={fieldClass} value={draft} onChange={(event) => setDraft(event.target.value)}
                  rows={4} maxLength={3000} required disabled={busy} />
              </label>
              <button className={buttonClass} disabled={busy || !draft.trim()}>
                {data.ticket.status === "resolved" || note ? "Save note" : "Send reply"}
              </button>
            </form>
          )}
          {staff && <form className={servicePanelClass} key={`${data.ticket.assigneeEmail ?? ""}:${data.ticket.priority}`} onSubmit={(event) => {
            event.preventDefault();
            const input = new FormData(event.currentTarget);
            void submit({ action: "assign", email: String(input.get("email")).trim() || null, priority: input.get("priority") });
          }}>
            <h2 className="text-lg font-bold">Assignment</h2>
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
              <label className="text-sm font-semibold">Staff email
                <input className={fieldClass} name="email" type="email" defaultValue={data.ticket.assigneeEmail ?? ""} />
              </label>
              <label className="text-sm font-semibold">Priority
                <select className={fieldClass} name="priority" defaultValue={data.ticket.priority}>
                  {supportPriorities.map((priority) => <option key={priority} value={priority}>{priority === "normal" ? "Normal" : "High"}</option>)}
                </select>
              </label>
            </div>
            <p className="text-sm">Leave the staff email empty to unassign the ticket.</p>
            <button className={buttonClass} disabled={busy}>Save assignment</button>
          </form>}
          {(staff || data.ticket.status === "resolved") && <button type="button" className={buttonClass} disabled={busy}
            onClick={() => void submit({ action: data.ticket.status === "resolved" ? "reopen" : "resolve" })}>
            {data.ticket.status === "resolved" ? "Reopen ticket" : "Resolve ticket"}
          </button>}
        </>
      )}
    </AccountShell>
  );
}
