"use client";

import type { ExamIntake, ExamIntakeSettings as Settings } from "@tig/contracts";
import { useEffect, useState } from "react";
import { buttonClass, linkClass, Notice } from "@/components/account-ui";
import { dashboardPanel } from "@/components/dashboard-ui";
import { categoryLabels } from "@/features/membership/labels";
import { formatDate } from "@/features/membership/payment-ui";
import { accountGet, accountMutation, errorMessage } from "@/lib/auth-api";

const path = "/admin/super-admin/exam-intake";

export function ExamIntakeSettings() {
  const [settings, setSettings] = useState<Settings>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();

  useEffect(() => {
    let current = true;
    accountGet<Settings>(path).then((data) => { if (current) setSettings(data); })
      .catch((cause: unknown) => { if (current) setNotice({ message: errorMessage(cause), error: true }); });
    return () => { current = false; };
  }, [revision]);

  async function change(track: ExamIntake) {
    setNotice(undefined);
    setBusy(true);
    try {
      const accepting = !track.accepting;
      setSettings(await accountMutation<Settings>(`${path}/${track.category}`, { accepting }, "PUT"));
      setNotice({ message: `${categoryLabels[track.category]} exam intake ${accepting ? "opened" : "paused"}.` });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${dashboardPanel} space-y-3`} aria-labelledby="exam-intake">
      <h2 id="exam-intake" className="text-xl font-semibold">Membership exam intake</h2>
      <p className="text-sm text-slate-600">Set whether new attempts can start for each published exam track. Students can finish attempts already started.</p>
      {notice && <Notice {...notice} />}
      {!settings && !notice && <p role="status">Loading exam intake…</p>}
      {!settings && notice?.error && <button className={linkClass} onClick={() => {
        setNotice(undefined);
        setRevision((value) => value + 1);
      }}>Retry exam intake</button>}
      {settings && <>
        <ul className="divide-y divide-slate-100">
          {settings.tracks.map((track) => {
            const label = categoryLabels[track.category];
            return <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={track.category}>
              <p><strong>{label}</strong> · {track.accepting ? "Open to new attempts" : "New attempts paused"}</p>
              <button className={buttonClass} disabled={busy} onClick={() => void change(track)}>
                {track.accepting ? `Pause ${label} exam intake` : `Open ${label} exam intake`}
              </button>
            </li>;
          })}
        </ul>
        {settings.changes.length > 0 && (
          <details>
            <summary className="cursor-pointer font-semibold">Recent intake changes</summary>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {settings.changes.map((change) => (
                <li className="py-2" key={change.id}>
                  {categoryLabels[change.category]} {change.accepting ? "opened" : "paused"} · {change.actor} · {formatDate(change.changedAt)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </>}
    </section>
  );
}
