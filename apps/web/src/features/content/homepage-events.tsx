"use client";

import type { PublishedEvent } from "@tig/contracts";
import { useEffect, useState } from "react";
import Link from "@/components/site-link";
import { publicGet } from "@/lib/auth-api";

const calendarDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "UTC" });

export function HomepageEvents({ className }: { className: string }) {
  const [items, setItems] = useState<PublishedEvent[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    publicGet<PublishedEvent[]>("/content/homepage-events")
      .then((data) => { if (active) setItems(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  return <section id="events" className={className} aria-labelledby="homepage-events">
    <h2 id="homepage-events">Upcoming events</h2>
    <Link className="site-link mt-3 inline-block font-semibold text-brand-800 underline" href="/services/events">Browse event tickets</Link>
    {failed && <p className="mt-3">Events are temporarily unavailable.</p>}
    {items?.length === 0 && <p className="mt-3">No upcoming events are scheduled.</p>}
    {Boolean(items?.length) && <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {items?.map(({ id, title, body, event }) => <article key={id} className="min-w-0 rounded-xl border border-brand-200 bg-white p-5">
        <time dateTime={event.date} className="text-sm font-semibold text-brand-800">{calendarDate.format(new Date(event.date))}</time>
        <h3 className="mt-2 break-words">{title}</h3>
        <p className="mt-1 break-words text-sm font-medium text-slate-700">{event.location}</p>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{body}</p>
      </article>)}
    </div>}
  </section>;
}
