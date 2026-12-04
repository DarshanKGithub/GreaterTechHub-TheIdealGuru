"use client";

import type { HomepageDraft, ManagedAnnouncement } from "@tig/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { ConfirmAction } from "@/components/confirm-action";
import { dashboardPanel } from "@/components/dashboard-ui";
import Link from "@/components/site-link";
import { WorkspaceState } from "@/components/workspace-state";
import { SuperAdminWorkspace } from "@/features/dashboards/super-admin-workspace";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";

type ManagedContent = ManagedAnnouncement<HomepageDraft>;
type Change = { action: "save" } & HomepageDraft | { action: "publish" | "unpublish" };

function DraftFields({ draft, onChange }: { draft: HomepageDraft; onChange: (draft: HomepageDraft) => void }) {
  const event = draft.event;
  return <>
    <label className="block text-sm font-medium">{event ? "Event title" : "Announcement title"}
      <input className={fieldClass} required maxLength={120} value={draft.title}
        onChange={(event) => onChange({ ...draft, title: event.target.value })} />
    </label>
    {event && <div className="grid gap-3 sm:grid-cols-2">
      <label className="min-w-0 text-sm font-medium">Event date
        <input className={fieldClass} type="date" min="0001-01-01" max="9999-12-31" required value={event.date}
          onChange={(change) => onChange({ ...draft, event: { ...event, date: change.target.value } })} />
      </label>
      <label className="min-w-0 text-sm font-medium">Venue or online format
        <input className={fieldClass} required maxLength={160} value={event.location}
          onChange={(change) => onChange({ ...draft, event: { ...event, location: change.target.value } })} />
      </label>
    </div>}
    <label className="block text-sm font-medium">{event ? "Event description" : "Announcement message"}
      <textarea className={fieldClass} required maxLength={1000} rows={4} value={draft.body}
        onChange={(event) => onChange({ ...draft, body: event.target.value })} />
    </label>
  </>;
}

function sameDraft(left: HomepageDraft, right?: HomepageDraft | null) {
  return left.title === right?.title && left.body === right.body
    && left.event?.date === right.event?.date && left.event?.location === right.event?.location;
}

function AnnouncementEditor({ record, update, busy }: {
  record: ManagedContent; update: (change: Change) => void; busy: boolean;
}) {
  const [draft, setDraft] = useState<HomepageDraft>({ title: record.title, body: record.body, ...(record.event && { event: record.event }) });
  const dirty = !sameDraft(draft, record);
  const differsFromLive = !sameDraft(record, record.published);
  const item = record.event ? "event" : "announcement";
  return (
    <section className={dashboardPanel} aria-label={record.title}>
      <h3 className="break-words text-lg font-semibold">{record.title}</h3>
      <p className={`my-3 inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${record.published ? "bg-emerald-100 text-emerald-900" : "bg-slate-100 text-slate-800"}`}>
        {record.published ? differsFromLive ? "Published · Draft changes" : "Published" : "Unpublished draft"}
      </p>
      {record.published && differsFromLive && <details className="mb-3 rounded-lg bg-brand-50 p-3 text-sm">
        <summary className="cursor-pointer font-medium">View published version</summary>
        <p className="mt-2 break-words font-semibold">{record.published.title}</p>
        {record.published.event && <p className="break-words">{record.published.event.date} · {record.published.event.location}</p>}
        <p className="whitespace-pre-wrap break-words">{record.published.body}</p>
      </details>}
      <form onSubmit={(event) => {
        event.preventDefault();
        update({ action: "save", ...draft });
      }}>
        <fieldset className="space-y-3" disabled={busy}>
          <DraftFields draft={draft} onChange={setDraft} />
          <div className="flex flex-wrap items-center gap-3">
            <button className={buttonClass} disabled={!dirty}>Save draft</button>
            <ConfirmAction label={record.published ? "Publish changes" : `Publish ${item}`} title={`Publish ${item}?`}
              confirmLabel="Confirm publish" disabled={dirty || !differsFromLive || busy} onConfirm={() => update({ action: "publish" })}>
              <p>{record.event ? `“${record.title}” will be eligible for the Upcoming events section until its event date passes.`
                : `“${record.title}” will appear on the public homepage and count toward its three most recent announcements.`}</p>
            </ConfirmAction>
            {record.published && <ConfirmAction className={linkClass} label="Unpublish" title={`Unpublish ${item}?`}
              confirmLabel="Confirm unpublish" disabled={dirty || busy} onConfirm={() => update({ action: "unpublish" })}>
              <p>“{record.published.title}” will be removed from the public homepage. It will remain available here as a draft.</p>
            </ConfirmAction>}
          </div>
          {dirty && <p className="text-sm text-slate-600">Save your draft to publish these edits.</p>}
        </fieldset>
      </form>
    </section>
  );
}

const blankAnnouncement = { title: "", body: "" };
const blankEvent = { ...blankAnnouncement, event: { date: "", location: "" } };

export function ContentManagement({ events = false }: { events?: boolean }) {
  const item = events ? "event" : "announcement";
  const endpoint = `/admin/super-admin/content/${item}s`;
  const blank = events ? blankEvent : blankAnnouncement;
  const router = useRouter();
  const [records, setRecords] = useState<ManagedContent[]>();
  const [draft, setDraft] = useState<HomepageDraft>(blank);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [forbidden, setForbidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    accountGet<ManagedContent[]>(endpoint)
      .then((result) => { if (active) setRecords(result); })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else if (cause instanceof ApiRequestError && cause.status === 403) setForbidden(true);
        else setNotice({ message: errorMessage(cause), error: true });
      });
    return () => { active = false; };
  }, [endpoint, reload, router]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(undefined);
    try {
      const record = await accountMutation<ManagedContent>(endpoint, draft);
      setRecords((previous) => [record, ...(previous ?? [])]);
      setDraft(blank);
      setNotice({ message: events ? "Event draft created." : "Announcement draft created." });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }

  async function update(record: ManagedAnnouncement, change: Change) {
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await accountMutation<ManagedContent>(`${endpoint}/${record.id}`, { ...change, revision: record.revision }, "PATCH");
      setRecords((previous) => previous?.map((item) => item.id === result.id ? result : item));
      const kind = events ? "Event" : "Announcement";
      setNotice({ message: change.action === "save" ? "Draft saved." : `${kind} ${change.action === "publish" ? "published" : "unpublished"}.` });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }

  return <SuperAdminWorkspace title={events ? "Homepage events" : "Content management"} authorized={Boolean(records) && !forbidden}
    fallbackNavigation={<Link href="/dashboard" className={linkClass}>Member dashboard</Link>}>
    {forbidden && <WorkspaceState title="Access denied" description={`Sign in with an MFA-authenticated Super Admin account to manage homepage ${item}s.`} />}
    {notice && <Notice {...notice} />}
    {notice?.error && <button className={linkClass} type="button" disabled={busy} onClick={() => {
      setNotice(undefined); setReload((value) => value + 1);
    }}>Reload {item}s</button>}
    {!forbidden && !records && !notice && <p role="status">Loading homepage {item}s…</p>}
    {!forbidden && records && <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <form className={dashboardPanel} onSubmit={save} aria-labelledby="new-announcement">
        <h2 id="new-announcement" className="text-lg font-semibold">New homepage {item}</h2>
        <p className="my-2 text-sm text-slate-600">{events ? "The homepage shows up to three upcoming published events, starting with the earliest date."
          : "The homepage shows the three most recently published announcements."}</p>
        <fieldset className="space-y-3" disabled={busy}>
          <DraftFields draft={draft} onChange={setDraft} />
          <button className={buttonClass}>Create draft</button>
        </fieldset>
      </form>
      <section className="min-w-0 space-y-3" aria-labelledby="homepage-content-list">
        <h2 id="homepage-content-list" className="text-xl font-semibold text-brand-900">{events ? "Event drafts and published events" : "Homepage announcements"}</h2>
        {records.length === 0 && <WorkspaceState compact title={`No ${item}s yet`}
          description={`Create a draft to start a homepage ${item}.`} />}
        {records.map((record) => <AnnouncementEditor key={`${record.id}/${record.revision}`} record={record} busy={busy}
          update={(change) => void update(record, change)} />)}
      </section>
    </div>}
  </SuperAdminWorkspace>;
}
