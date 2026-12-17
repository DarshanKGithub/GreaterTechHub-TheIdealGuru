"use client";

import type { PublishedEvent } from "@tig/contracts";
import { useEffect, useState } from "react";
import Link from "@/components/site-link";
import { publicGet } from "@/lib/auth-api";
import styles from "./homepage-events.module.css";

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

  return <section id="events" className={`${className} ${styles.events}`} aria-labelledby="homepage-events">
    <div className={styles.heading}>
      <div><p className={styles.eyebrow}>Stay in the loop</p><h2 id="homepage-events">Upcoming events</h2></div>
      <Link className={styles.browse} href="/services/events">Browse event tickets <span aria-hidden="true">↗</span></Link>
    </div>
    {failed && <p className={styles.empty}>Events are temporarily unavailable. Please check again soon.</p>}
    {items?.length === 0 && <div className={styles.empty}><span className={styles.calendar} aria-hidden="true">✦</span><div><h3>Nothing scheduled just yet</h3><p>New programs and events will show up here as soon as they’re announced.</p></div></div>}
    {Boolean(items?.length) && <div className={styles.list}>
      {items?.map(({ id, title, body, event }) => <article key={id} className={styles.card}>
        <time dateTime={event.date} className={styles.date}>{calendarDate.format(new Date(event.date))}</time>
        <h3>{title}</h3>
        <p className={styles.location}>{event.location}</p>
        <p className={styles.body}>{body}</p>
      </article>)}
    </div>}
  </section>;
}
