"use client";

import type { AnnouncementDraft, ManagedAnnouncement } from "@tig/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import Link from "@/components/site-link";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";

const endpoint = "/admin/super-admin/content/announcements";
type Change = { action: "save" } & AnnouncementDraft | { action: "publish" | "unpublish" };

function DraftFields({ draft, onChange }: { draft: AnnouncementDraft; onChange: (draft: AnnouncementDraft) => void }) {
  return <>
    <label className="block text-sm font-medium">Announcement title
      <input className={fieldClass} required maxLength={120} value={draft.title}
        onChange={(event) => onChange({ ...draft, title: event.target.value })} />
    </label>
    <label className="block text-sm font-medium">Announcement message
      <textarea className={fieldClass} required maxLength={1000} rows={4} value={draft.body}
        onChange={(event) => onChange({ ...draft, body: event.target.value })} />
    </label>
  </>;
}

function AnnouncementEditor({ record, update, busy }: {
  record: ManagedAnnouncement; update: (change: Change) => void; busy: boolean;
}) {
  const [draft, setDraft] = useState({ title: record.title, body: record.body });
  const dirty = draft.title !== record.title || draft.body !== record.body;
  const differsFromLive = record.published?.title !== record.title || record.published?.body !== record.body;
  return (
    <section className={dashboardPanel} aria-label={record.title}>
      <h2 className="break-words text-lg font-semibold">{record.title}</h2>
      <p className="my-2 text-sm">{record.published ? differsFromLive ? "Published · Draft changes" : "Published" : "Unpublished draft"}</p>
      {record.published && differsFromLive && <details className="mb-3 rounded-lg bg-brand-50 p-3 text-sm">
        <summary className="cursor-pointer font-medium">View published version</summary>
        <p className="mt-2 break-words font-semibold">{record.published.title}</p>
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
            <button className={buttonClass} type="button" disabled={dirty || !differsFromLive}
              onClick={() => update({ action: "publish" })}>
              {record.published ? "Publish changes" : "Publish announcement"}
            </button>
            {record.published && <button className={linkClass} type="button" disabled={dirty}
              onClick={() => update({ action: "unpublish" })}>Unpublish</button>}
          </div>
          {dirty && <p className="text-sm text-slate-600">Save your draft to publish these edits.</p>}
        </fieldset>
      </form>
    </section>
  );
}

const blank = { title: "", body: "" };

export function ContentManagement() {
  const router = useRouter();
  const [records, setRecords] = useState<ManagedAnnouncement[]>();
  const [draft, setDraft] = useState<AnnouncementDraft>(blank);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    accountGet<ManagedAnnouncement[]>(endpoint)
      .then((result) => { if (active) setRecords(result); })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else setNotice({ message: errorMessage(cause), error: true });
      });
    return () => { active = false; };
  }, [reload, router]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(undefined);
    try {
      const record = await accountMutation<ManagedAnnouncement>(endpoint, draft);
      setRecords((previous) => [record, ...(previous ?? [])]);
      setDraft(blank);
      setNotice({ message: "Announcement draft created." });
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
      const result = await accountMutation<ManagedAnnouncement>(`${endpoint}/${record.id}`, { ...change, revision: record.revision }, "PATCH");
      setRecords((previous) => previous?.map((item) => item.id === result.id ? result : item));
      setNotice({ message: change.action === "save" ? "Draft saved." : change.action === "publish" ? "Announcement published." : "Announcement unpublished." });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }

  return <DashboardShell title="Content management" navigation={<Link href="/admin/super-admin" className={linkClass}>Super Admin dashboard</Link>}>
    {notice && <Notice {...notice} />}
    {notice?.error && <button className={linkClass} type="button" disabled={busy} onClick={() => {
      setNotice(undefined); setReload((value) => value + 1);
    }}>Reload announcements</button>}
    {!records && !notice && <p role="status">Loading homepage announcements…</p>}
    {records && <>
      <form className={dashboardPanel} onSubmit={save}>
        <h2 className="text-lg font-semibold">New homepage announcement</h2>
        <p className="my-2 text-sm text-slate-600">The homepage shows the three most recently published announcements.</p>
        <fieldset className="space-y-3" disabled={busy}>
          <DraftFields draft={draft} onChange={setDraft} />
          <button className={buttonClass}>Create draft</button>
        </fieldset>
      </form>
      {records.map((record) => <AnnouncementEditor key={`${record.id}/${record.revision}`} record={record} busy={busy}
        update={(change) => void update(record, change)} />)}
    </>}
  </DashboardShell>;
}
