"use client";

import type { ExamIntake, ExamIntakeSettings as Settings } from "@tig/contracts";
import { useEffect, useState } from "react";
import { linkClass, Notice } from "@/components/account-ui";
import { ConfirmAction } from "@/components/confirm-action";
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
      <p className="text-sm text-slate-600">Control new attempts for each published exam track. Existing attempts can continue through submission and eligible checkout.</p>
      {notice && <Notice {...notice} />}
      {!settings && !notice && <p role="status">Loading exam intake…</p>}
      {!settings && notice?.error && <button className={linkClass} onClick={() => {
        setNotice(undefined);
        setRevision((value) => value + 1);
      }}>Retry exam intake</button>}
      {settings && <>
        <ul className="grid gap-3 sm:grid-cols-2">
          {settings.tracks.map((track) => {
            const label = categoryLabels[track.category];
            const action = track.accepting ? "Pause" : "Open";
            const actionLabel = `${action} ${label} exam intake`;
            return <li className="flex flex-col items-start gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4" key={track.category}>
              <h3 className="text-lg font-semibold text-brand-900">{label}</h3>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${track.accepting ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>
                {track.accepting ? "Open to new attempts" : "New attempts paused"}
              </span>
              <ConfirmAction label={actionLabel} title={`${actionLabel}?`} confirmLabel={`Confirm ${action.toLowerCase()}`}
                disabled={busy} onConfirm={() => void change(track)}>
                <p>{track.accepting
                  ? `Students will be unable to start a new published ${label} exam attempt.`
                  : `Eligible students will be able to start new published ${label} exam attempts.`}</p>
                <p>Existing attempts can continue through submission and eligible checkout.</p>
              </ConfirmAction>
            </li>;
          })}
        </ul>
        <details className="rounded-lg border border-brand-200 px-3 py-2">
          <summary className="cursor-pointer font-semibold text-brand-800">Recent intake changes</summary>
          {settings.changes.length === 0 && <p className="mt-2 text-sm text-slate-600">No intake changes recorded yet.</p>}
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {settings.changes.map((change) => (
              <li className="py-2" key={change.id}>
                {categoryLabels[change.category]} {change.accepting ? "opened" : "paused"} · {change.actor} · {formatDate(change.changedAt)}
              </li>
            ))}
          </ul>
        </details>
      </>}
    </section>
  );
}
