"use client";

import type { AdminReport, PaymentMode, ReportDays } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { fieldClass, linkClass } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { WorkspaceState } from "@/components/workspace-state";
import { categoryLabels, rupees } from "@/features/membership/labels";
import { formatDate, orderStatus } from "@/features/membership/payment-ui";
import { accountGet, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { AdminReportSkeleton } from "./dashboard-skeleton";
import { ExamIntakeSettings } from "./exam-intake-settings";
import { SuperAdminWorkspace } from "./super-admin-workspace";

function Conversion({ funnel }: { funnel: AdminReport["funnel"] }) {
  const steps = [
    { name: "Registered accounts", value: funnel.registered },
    { name: "Started an exam", value: funnel.startedExam },
    { name: "Paid for membership", value: funnel.paid },
  ];
  const rate = (count: number, base: number) =>
    base ? `${new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 1 }).format(count / base)}` : "—";

  return (
    <section className={dashboardPanel} aria-labelledby="conversion">
      <h2 className="text-xl font-semibold" id="conversion">Registration to payment</h2>
      <p className="mt-1 text-sm text-slate-600">Tracks accounts registered in this period through published exams and captured orders.</p>
      <dl className="mt-4 space-y-3">
        {steps.map((step) => (
          <div className="relative flex justify-between gap-2 pb-3 text-sm" key={step.name}>
            <dt>{step.name}</dt>
            <dd className="font-semibold tabular-nums">
              {step.value.toLocaleString("en-IN")}
              <span className="absolute inset-x-0 bottom-0 h-2 rounded-full bg-brand-50" aria-hidden="true">
                <span className="block h-full rounded-full bg-brand-700" style={{ width: `${funnel.registered ? step.value / funnel.registered * 100 : 0}%` }} />
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <dl className="mt-4 grid gap-3 border-t border-slate-100 pt-3 text-sm sm:grid-cols-2">
        <div><dt className="text-slate-600">Registration to exam</dt><dd className="font-semibold">{rate(funnel.startedExam, funnel.registered)}</dd></div>
        <div><dt className="text-slate-600">Exam to payment</dt><dd className="font-semibold">{rate(funnel.paid, funnel.startedExam)}</dd></div>
      </dl>
    </section>
  );
}

function PaymentTotals({ report }: { report: AdminReport }) {
  const { payments } = report;
  return (
    <section className={dashboardPanel}>
      <h2 className="text-xl font-semibold">Payment totals</h2>
      <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
        <div><dt className="text-slate-600">Captured order value</dt><dd className="mt-1 text-xl font-semibold">{rupees(payments.grossPaise)}</dd></div>
        <div><dt className="text-slate-600">Refunded against these orders</dt><dd className="mt-1 text-xl font-semibold">{rupees(payments.refundedPaise)}</dd></div>
        <div><dt className="text-slate-600">Net captured before fees and taxes</dt><dd className="mt-1 text-xl font-semibold">{rupees(payments.netCapturedPaise)}</dd></div>
        <div><dt className="text-slate-600">Active memberships now</dt><dd className="mt-1 text-xl font-semibold">{report.activeMemberships.toLocaleString("en-IN")}</dd></div>
      </dl>
      <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600">
        {payments.ordersPlaced} orders placed · {payments.pendingOrders} pending · {payments.capturedOrders} captured in this period
      </p>
    </section>
  );
}

export function AdminOverview({ superAdmin = false }: { superAdmin?: boolean }) {
  const router = useRouter();
  const [access, setAccess] = useState<{ canManageRoles: boolean }>();
  const [report, setReport] = useState<{ data: AdminReport; attempt: number }>();
  const [mode, setMode] = useState<PaymentMode>();
  const [days, setDays] = useState<ReportDays>(30);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const title = superAdmin ? "Super Admin dashboard" : "Admin dashboard";

  const handleError = useCallback((cause: unknown) => {
    if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
    else if (superAdmin && cause instanceof ApiRequestError && cause.status === 403) setForbidden(true);
    else setError(errorMessage(cause));
  }, [router, superAdmin]);

  useEffect(() => {
    if (access) return;
    let mounted = true;
    accountGet<{ canManageRoles: boolean }>("/admin/access").then((value) => { if (mounted) setAccess(value); })
      .catch((cause: unknown) => { if (mounted) handleError(cause); });
    return () => { mounted = false; };
  }, [access, attempt, handleError]);

  useEffect(() => {
    if (!access || (superAdmin && !access.canManageRoles)) return;
    let mounted = true;
    const params = new URLSearchParams({ days: String(days), ...(mode && { mode }) });
    const path = superAdmin ? "/admin/super-admin/reports" : "/admin/reports";
    accountGet<AdminReport>(`${path}?${params}`).then((data) => { if (mounted) setReport({ data, attempt }); })
      .catch((cause: unknown) => { if (mounted) handleError(cause); });
    return () => { mounted = false; };
  }, [access, attempt, days, handleError, mode, superAdmin]);

  const data = report?.data;
  const authorized = !forbidden && (superAdmin ? Boolean(access?.canManageRoles) : Boolean(access));
  const accessDenied = forbidden || (superAdmin && access && !access.canManageRoles);
  const current = authorized && !error && report?.attempt === attempt && data?.days === days && (!mode || mode === data.mode)
    ? data : undefined;

  const content = <>
    {superAdmin && authorized && <ExamIntakeSettings />}
    {accessDenied && <WorkspaceState title="Access denied"
      description={superAdmin ? "Sign in with an MFA-authenticated Super Admin account to use this workspace." : "This workspace requires administrator access."} />}
    {authorized && <section className={`${dashboardPanel} flex flex-wrap items-center justify-between gap-4`}>
      <div><h2 className="text-lg font-semibold">Program registrations</h2>
        <p className="mt-1 text-sm text-slate-600">View student registrations and download the Excel workbook.</p></div>
      <Link className={linkClass} href="/admin/student-registrations">Open student registrations</Link>
    </section>}
    {superAdmin && authorized && <h2 className="text-2xl font-semibold tracking-tight text-brand-900">Membership performance</h2>}
    {authorized && data && (
      <div className={`${superAdmin ? dashboardPanel : ""} flex flex-wrap items-end gap-4`}>
        <label className="text-sm font-medium">Payment mode
          <select className={fieldClass} value={mode ?? data.mode}
            onChange={(event) => { setError(""); setMode(event.target.value as PaymentMode); }}>
            <option value="test">Test</option><option value="live">Live</option>
          </select>
        </label>
        <label className="text-sm font-medium">Reporting period
          <select className={fieldClass} value={days}
            onChange={(event) => { setError(""); setDays(Number(event.target.value) as ReportDays); }}>
            {[7, 30, 90].map((days) => <option key={days} value={days}>Last {days} days</option>)}
          </select>
        </label>
        {current && <p className="pb-2.5 text-sm text-slate-600">Updated {formatDate(current.generatedAt)}</p>}
      </div>
    )}
    {error && (
      <WorkspaceState
        title={authorized ? "Dashboard report couldn’t load" : `${title} couldn’t load`}
        description={error}
        onRetry={() => { setError(""); setAttempt((value) => value + 1); }}
      />
    )}
    {!current && !error && !accessDenied && <AdminReportSkeleton showFilters={!authorized || !data} />}
    {current && (
      <>
        <div className="grid gap-4 lg:grid-cols-2">
          <Conversion funnel={current.funnel} />
          <PaymentTotals report={current} />
        </div>
        <section className={dashboardPanel}>
          <h2 className="text-xl font-semibold">Recent orders</h2>
          {!current.orders.length ? (
            <div className="mt-3">
              <WorkspaceState title="No orders in this mode and period" description="Choose a different payment mode or reporting period to view other orders." compact />
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto" role="region" aria-label="Recent orders table" tabIndex={0}>
              <table className="w-full min-w-[36rem] text-left text-sm">
                <thead className="border-b border-slate-200 text-slate-600">
                  <tr>{["Order reference", "Membership", "Status", "Total", "Placed"].map((label) =>
                    <th scope="col" key={label} className="px-2 py-2">{label}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">{current.orders.map((order) => (
                  <tr key={order.id}>
                    <td className="px-2 py-3 font-medium">{order.orderNumber}</td>
                    <td className="px-2 py-3">{categoryLabels[order.pricing.category]}</td>
                    <td className="px-2 py-3">{orderStatus(order)}</td>
                    <td className="px-2 py-3 tabular-nums">{rupees(order.pricing.totalPaise)}</td>
                    <td className="px-2 py-3">{formatDate(order.createdAt)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
        <section className={dashboardPanel}>
          <h2 className="text-xl font-semibold">Exam catalogue and pricing</h2>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <ul className="space-y-3">
              {current.membershipPlans.plans.map((plan) => {
                const exam = current.examCatalog.find((exam) => exam.category === plan.category);
                return (
                  <li key={plan.category} className="rounded-lg border border-slate-200 p-3 text-sm">
                    <h3 className="font-semibold">{categoryLabels[plan.category]}</h3>
                    <p>{rupees(plan.basePricePaise)} per {plan.billingPeriod} · Pricing version {plan.version}</p>
                    <p className="mt-1 text-slate-600">{exam
                      ? `${exam.practice ? "Practice exam" : "Published exam"} · Version ${exam.version} · ${exam.questionCount} questions · ${exam.durationMinutes} minutes`
                      : "No exam currently published"}</p>
                  </li>
                );
              })}
            </ul>
            <table className="w-full text-left text-sm">
              <thead className="text-slate-600"><tr><th scope="col" className="py-2">Minimum score</th><th scope="col">Discount</th></tr></thead>
              <tbody>{current.membershipPlans.discountTiers.map((tier) => (
                <tr key={tier.minimumScorePercent} className="border-t border-slate-100">
                  <td className="py-2">{tier.minimumScorePercent}%</td><td>{tier.discountPercent}%</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      </>
    )}
  </>;

  if (superAdmin) return <SuperAdminWorkspace title={title} authorized={authorized}
    fallbackNavigation={<Link className={linkClass} href="/dashboard">Member dashboard</Link>}>
    {content}
  </SuperAdminWorkspace>;

  return (
    <DashboardShell title={title} navigation={<>
      <Link className={linkClass} href="/dashboard">Member dashboard</Link>
      {authorized && <>
        {access?.canManageRoles && <Link className={linkClass} href="/admin/super-admin">Super Admin dashboard</Link>}
        <Link className={linkClass} href="/admin/users">Users</Link>
        <Link className={linkClass} href="/admin/courses">Manage courses</Link>
        <Link className={linkClass} href="/admin/classes">Manage classes</Link>
        <Link className={linkClass} href="/admin/support">Support queue</Link>
        <Link className={linkClass} href="/admin/career-counselling">Manage Career Counselling</Link>
        <Link className={linkClass} href="/admin/internships">Manage internships</Link>
        <Link className={linkClass} href="/admin/job-applications">Manage job applications</Link>
        <Link className={linkClass} href="/admin/job-information">Manage Job Information</Link>
        <Link className={linkClass} href="/admin/study-abroad">Manage Study Abroad</Link>
        <Link className={linkClass} href="/admin/education-visa">Manage Education Visa</Link>
        <Link className={linkClass} href="/admin/study-in-india">Manage Study in India</Link>
        <Link className={linkClass} href="/finance/payment-review">Payment review</Link>
        {access?.canManageRoles && <Link className={linkClass} href="/admin/roles">Roles and audit</Link>}
      </>}
    </>}>
      {content}
    </DashboardShell>
  );
}
