"use client";

import { reportServices, type OperationsExport, type OperationsReport, type PaymentMode } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { dashboardPanel } from "@/components/dashboard-ui";
import { WorkspaceState } from "@/components/workspace-state";
import { accountFile, accountGet, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { rupees } from "@/features/membership/labels";
import { SuperAdminWorkspace } from "./super-admin-workspace";

const endpoint = "/admin/super-admin/operations";
type Filters = { mode: PaymentMode; from: string; to: string };
const format = new Intl.NumberFormat("en-IN");

function Totals({ report }: { report: OperationsReport }) {
  const { current, previous } = report;
  const metrics = [
    ["Orders placed", current.totals.placed, previous.totals.placed, format.format],
    ["Orders captured", current.totals.captured, previous.totals.captured, format.format],
    ["Gross captured", current.totals.grossPaise, previous.totals.grossPaise, rupees],
    ["Refunds against captured orders", current.totals.refundedPaise, previous.totals.refundedPaise, rupees],
    ["Net captured", current.totals.netPaise, previous.totals.netPaise, rupees],
  ] as const;
  return (
    <section className={dashboardPanel} aria-labelledby="checkout-totals">
      <h2 className="text-xl font-semibold" id="checkout-totals">Checkout totals</h2>
      <p className="my-2 text-sm text-slate-600">
        {current.from} to {current.to} UTC · Previous period {previous.from} to {previous.to} UTC · {report.mode === "test" ? "Test payments" : "Live payments"}
      </p>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {metrics.map(([label, value, prior, display]) => <div className="rounded-lg bg-brand-50 p-3" key={label}>
          <dt className="text-sm font-medium">{label}</dt>
          <dd className="my-1 text-xl font-semibold tabular-nums">{display(value)}</dd>
          <dd className="text-sm text-slate-600">Previous {display(prior)}</dd>
        </div>)}
      </dl>
      <p className="mt-3 text-sm text-slate-600">Payments are grouped by capture date. Refunds are attributed to those orders as of report or export time. Net captured is the amount before fees and taxes.</p>
    </section>
  );
}

export function OperationsReporting() {
  const router = useRouter();
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState<Filters>();
  const [data, setData] = useState<OperationsReport>();
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [revision, setRevision] = useState(0);
  const [downloading, setDownloading] = useState<OperationsExport>();
  const [downloadError, setDownloadError] = useState("");

  useEffect(() => {
    let active = true;
    accountGet<OperationsReport>(`${endpoint}${filter ? `?${filter}` : ""}`)
      .then((report) => {
        if (!active) return;
        setData(report);
        setDraft((previous) => previous ?? { mode: report.mode, from: report.current.from, to: report.current.to });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else if (cause instanceof ApiRequestError && cause.status === 403) setForbidden(true);
        else setError(errorMessage(cause));
      });
    return () => { active = false; };
  }, [filter, revision, router]);

  function refresh() {
    setData(undefined);
    setError("");
    setDownloadError("");
    setRevision((value) => value + 1);
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setFilter(new URLSearchParams(draft).toString());
    refresh();
  }

  async function download(view: OperationsExport, report: OperationsReport) {
    setDownloading(view);
    setDownloadError("");
    const { mode, current: { from, to } } = report;
    try {
      const query = new URLSearchParams({ mode, from, to, view });
      const blob = await accountFile(`${endpoint}/export?${query}`, ["text/csv"]);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `checkout-${view}-${mode}-${from}-${to}.csv`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setDownloadError(errorMessage(cause));
    } finally {
      setDownloading(undefined);
    }
  }

  return (
    <SuperAdminWorkspace title="Platform reporting" authorized={Boolean(draft) && !forbidden}
      fallbackNavigation={<Link className={linkClass} href="/dashboard">Member dashboard</Link>}>
      {draft && !forbidden && <form className={`${dashboardPanel} flex flex-wrap items-end gap-3`} onSubmit={apply} aria-label="Checkout report filters">
        <label className="min-w-32 text-sm font-medium">Payment mode
          <select className={fieldClass} value={draft.mode}
            onChange={(event) => setDraft({ ...draft, mode: event.target.value as PaymentMode })}>
            <option value="test">Test</option><option value="live">Live</option>
          </select>
        </label>
        <label className="text-sm font-medium">From (UTC)
          <input className={fieldClass} type="date" value={draft.from} required
            onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
        </label>
        <label className="text-sm font-medium">Through (UTC)
          <input className={fieldClass} type="date" value={draft.to} required
            onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
        </label>
        <button className={buttonClass} disabled={!data && !error}>Apply filters</button>
      </form>}
      {forbidden && <WorkspaceState title="Access denied" description="Sign in with an MFA-authenticated Super Admin account to view checkout reporting." />}
      {error && <WorkspaceState title="Report couldn’t load" description={error} onRetry={refresh} />}
      {!forbidden && !error && !data && <p role="status">Loading report…</p>}
      {downloadError && <Notice error message={downloadError} />}
      {data && <>
        <Totals report={data} />
        <section className={dashboardPanel} aria-labelledby="service-report">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold" id="service-report">Checkout by service</h2>
            <button className={buttonClass} disabled={Boolean(downloading)} onClick={() => void download("services", data)}>
              {downloading === "services" ? "Downloading…" : "Download service CSV"}
            </button>
          </div>
          {data.current.totals.placed === 0 && data.current.totals.captured === 0 &&
            <p className="mt-3 text-sm text-slate-600">No orders placed or captured in this mode and period.</p>}
          <div className="mt-3 overflow-x-auto" role="region" aria-label="Checkout by service table" tabIndex={0}>
            <table className="w-full min-w-[42rem] text-left text-sm">
              <thead className="bg-brand-50 text-slate-700"><tr>{["Service", "Placed", "Captured", "Gross captured", "Refunds", "Net captured", "Previous net"].map((label) =>
                <th scope="col" className="p-2" key={label}>{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-brand-200">
                {data.current.services.map((row) => {
                  const previous = data.previous.services.find((candidate) => candidate.service === row.service);
                  return <tr key={row.service}>
                    <th scope="row" className="p-2 font-medium">{reportServices[row.service]}</th>
                    <td className="p-2">{row.placed}</td><td className="p-2">{row.captured}</td>
                    <td className="p-2">{rupees(row.grossPaise)}</td><td className="p-2">{rupees(row.refundedPaise)}</td>
                    <td className="p-2">{rupees(row.netPaise)}</td><td className="p-2">{rupees(previous?.netPaise ?? 0)}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </section>
        <section className={dashboardPanel} aria-labelledby="daily-report">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold" id="daily-report">Daily checkout activity</h2>
            <button className={buttonClass} disabled={Boolean(downloading)} onClick={() => void download("daily", data)}>
              {downloading === "daily" ? "Downloading…" : "Download daily CSV"}
            </button>
          </div>
          <p className="mt-2 text-sm text-slate-600">The download includes the current and previous periods, with amounts in paise.</p>
          <details className="mt-3">
            <summary className="cursor-pointer font-medium">View daily totals for the current period</summary>
            <div className="mt-2 overflow-x-auto" role="region" aria-label="Daily checkout activity table" tabIndex={0}>
              <table className="w-full min-w-[29rem] text-left text-sm">
                <thead className="bg-brand-50 text-slate-700"><tr>{["Date (UTC)", "Placed", "Captured", "Net captured"].map((label) =>
                  <th scope="col" className="p-2" key={label}>{label}</th>)}</tr></thead>
                <tbody className="divide-y divide-brand-200">{data.current.daily.map((row) => (
                  <tr key={row.day}>
                    <th scope="row" className="p-2 font-normal">{row.day}</th><td className="p-2">{row.placed}</td>
                    <td className="p-2">{row.captured}</td><td className="p-2">{rupees(row.netPaise)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </details>
        </section>
      </>}
    </SuperAdminWorkspace>
  );
}
