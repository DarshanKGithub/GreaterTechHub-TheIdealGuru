"use client";

import type { PublishedAnnouncement } from "@tig/contracts";
import { useEffect, useState } from "react";
import { publicGet } from "@/lib/auth-api";

export function HomepageAnnouncements({ className }: { className: string }) {
  const [items, setItems] = useState<PublishedAnnouncement[]>([]);
  useEffect(() => {
    let active = true;
    publicGet<PublishedAnnouncement[]>("/content/homepage-announcements")
      .then((data) => { if (active) setItems(data); })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  if (!items.length) return null;
  return <section className={className} aria-labelledby="homepage-updates">
    <h2 id="homepage-updates">Latest updates</h2>
    <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {items.map(({ id, title, body }) => <article key={id} className="min-w-0 rounded-xl border border-brand-200 bg-white p-5">
        <h3 className="break-words">{title}</h3>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{body}</p>
      </article>)}
    </div>
  </section>;
}
