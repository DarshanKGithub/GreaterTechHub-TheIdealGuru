"use client";

import type { LiveSession, LiveSessionDraft, UpcomingLiveSession } from "@tig/contracts";
import { type FormEvent } from "react";
import { buttonClass, fieldClass, linkClass, servicePanelClass } from "@/components/account-ui";
import { dashboardPanel } from "@/components/dashboard-ui";
import Link from "@/components/site-link";
import { accountMutation } from "@/lib/auth-api";
import { ClassFeedback, formText, useClassData } from "./class-ui";

const dateTime = new Intl.DateTimeFormat(undefined, {
  day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
});

function displayTime(value: string) {
  return dateTime.format(new Date(value));
}

function localInput(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function SessionTimes({ startsAt, endsAt }: Pick<LiveSession, "startsAt" | "endsAt">) {
  return <div className="text-sm text-slate-600">
    <p>Starts <time dateTime={startsAt}>{displayTime(startsAt)}</time></p>
    <p>Ends <time dateTime={endsAt}>{displayTime(endsAt)}</time></p>
  </div>;
}

function SessionForm({ session, busy, submit }: {
  session?: LiveSession; busy: boolean; submit: (draft: LiveSessionDraft, form: HTMLFormElement) => void;
}) {
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form);
    const starts = new Date(formText(input, "startsAt"));
    const ends = new Date(formText(input, "endsAt"));
    const startInput = form.elements.namedItem("startsAt") as HTMLInputElement;
    const endInput = form.elements.namedItem("endsAt") as HTMLInputElement;
    if (formText(input, "startsAt") !== localInput(Number.isFinite(starts.getTime()) ? starts.toISOString() : undefined)) {
      startInput.setCustomValidity("Choose a valid time in your local time zone.");
      startInput.reportValidity();
      return;
    }
    if (formText(input, "endsAt") !== localInput(Number.isFinite(ends.getTime()) ? ends.toISOString() : undefined) || ends <= starts) {
      endInput.setCustomValidity("Choose a valid local end time after the start.");
      endInput.reportValidity();
      return;
    }
    submit({ title: formText(input, "title"), meetingUrl: formText(input, "meetingUrl"),
      startsAt: starts.toISOString(), endsAt: ends.toISOString() }, form);
  }

  return <form onSubmit={save} className="mt-3">
    <fieldset disabled={busy} className="space-y-3">
      <label className="block text-sm font-medium">Session title
        <input className={fieldClass} name="title" maxLength={140} required defaultValue={session?.title} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2" onChange={(event) => {
        const form = (event.target as HTMLInputElement).form;
        (form?.elements.namedItem("startsAt") as HTMLInputElement | null)?.setCustomValidity("");
        (form?.elements.namedItem("endsAt") as HTMLInputElement | null)?.setCustomValidity("");
      }}>
        <label className="block min-w-0 text-sm font-medium">Starts (local time)
          <input className={fieldClass} name="startsAt" type="datetime-local" required defaultValue={localInput(session?.startsAt)} />
        </label>
        <label className="block min-w-0 text-sm font-medium">Ends (local time)
          <input className={fieldClass} name="endsAt" type="datetime-local" required defaultValue={localInput(session?.endsAt)} />
        </label>
      </div>
      <label className="block text-sm font-medium">Meeting link
        <input className={fieldClass} name="meetingUrl" type="url" maxLength={2048} required defaultValue={session?.meetingUrl ?? ""} />
      </label>
      <p className="text-sm text-slate-600">Use an HTTPS link from your meeting provider. The class opens it on the provider’s site.</p>
      <button className={buttonClass}>{session ? "Save session changes" : "Schedule session"}</button>
    </fieldset>
  </form>;
}

function SessionSummary({ session }: { session: LiveSession }) {
  return <>
    <h3 className="break-words font-semibold">{session.title}</h3>
    <SessionTimes {...session} />
    {session.cancelledAt && <p className="text-sm font-medium">Cancelled</p>}
    {session.meetingUrl && <a className={linkClass} href={session.meetingUrl} target="_blank" rel="noreferrer">Open meeting link</a>}
  </>;
}

export function TeacherLiveSessions({ classPath }: { classPath: string }) {
  const endpoint = `${classPath}/sessions`;
  const { data, busy, loadError, notice, run, retry } = useClassData<LiveSession[]>(endpoint);
  return <>
    <ClassFeedback loading={!data} loadError={loadError} notice={notice} />
    {(loadError || notice?.error) && <button type="button" className={linkClass} disabled={busy} onClick={retry}>Reload schedule</button>}
    {data && <>
      <details className={servicePanelClass}>
        <summary className="cursor-pointer font-semibold">New live session</summary>
        <SessionForm busy={busy} submit={(draft, form) => void run(() => accountMutation(endpoint, draft), "Live session scheduled.", form)} />
      </details>
      {!data.length && <p>No live sessions scheduled.</p>}
      <ul className="space-y-3">{data.map((session) => (
        <li key={`${session.id}/${session.revision}`} className={servicePanelClass}>
          <SessionSummary session={session} />
          {!session.cancelledAt && <>
            {session.canReschedule && <details>
              <summary className="cursor-pointer font-medium">Edit session</summary>
              <SessionForm busy={busy} session={session} submit={(draft) => void run(
                () => accountMutation(`${endpoint}/${session.id}`, { action: "reschedule", revision: session.revision, draft }, "PATCH"),
                "Live session updated.",
              )} />
            </details>}
            <details>
              <summary className="cursor-pointer font-medium">Cancel session</summary>
              <p className="my-2 text-sm">The session will show as cancelled and its meeting link will be removed from the class view.</p>
              <button className={buttonClass} disabled={busy} onClick={() => void run(
                () => accountMutation(`${endpoint}/${session.id}`, { action: "cancel", revision: session.revision }, "PATCH"),
                "Live session cancelled.",
              )}>Confirm cancellation</button>
            </details>
          </>}
        </li>
      ))}</ul>
    </>}
  </>;
}

export function StudentLiveSessions({ classId }: { classId: string }) {
  const { data, loadError, retry } = useClassData<LiveSession[]>(`/me/classes/${encodeURIComponent(classId)}/sessions`);
  return <section className={`${dashboardPanel} space-y-3`} aria-labelledby="student-live-sessions">
    <h2 className="text-xl font-semibold" id="student-live-sessions">Live sessions</h2>
    <ClassFeedback loading={!data} loadError={loadError} />
    {loadError && <button type="button" className={linkClass} onClick={retry}>Reload schedule</button>}
    {data?.length === 0 && <p>No live sessions scheduled.</p>}
    {Boolean(data?.length) && <ul className="space-y-3">{data?.map((session) => (
      <li className={servicePanelClass} key={session.id}><SessionSummary session={session} /></li>
    ))}</ul>}
  </section>;
}

export function UpcomingLiveSessions({ sessions, teacher = false }: { sessions?: UpcomingLiveSession[]; teacher?: boolean }) {
  return <section className={dashboardPanel} aria-labelledby="upcoming-live-sessions">
    <h2 className="text-lg font-semibold" id="upcoming-live-sessions">Upcoming live sessions</h2>
    {!sessions?.length ? <p className="mt-2 text-sm text-slate-600">No upcoming live sessions.</p> :
      <ul className="mt-2 divide-y divide-brand-200">
        {sessions.map((item) => <li className="py-3" key={item.id}>
          <Link className={`${linkClass} break-words`}
            href={teacher ? `/teacher/classes/${item.classId}/live-sessions` : `/classes/${item.classId}`}>{item.title}</Link>
          <p className="break-words text-sm">{item.classTitle}</p>
          <SessionTimes {...item} />
        </li>)}
      </ul>}
  </section>;
}
