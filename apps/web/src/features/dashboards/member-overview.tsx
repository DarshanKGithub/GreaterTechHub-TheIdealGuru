"use client";

import { roleLabels, type MemberDashboard, type MembershipCategory } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountShell, buttonClass, linkClass } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { WorkspaceState } from "@/components/workspace-state";
import { accountGet, ApiRequestError, errorMessage } from "@/lib/auth-api";
import { categoryLabels, rupees } from "@/features/membership/labels";
import { formatDate, orderStatus } from "@/features/membership/payment-ui";
import { MemberDashboardSkeleton } from "./dashboard-skeleton";
import { StudentHome } from "./student-home";
import { StudentResults } from "./student-learning";

const categories = ["school", "college"] as const;

function Track({ dashboard, category }: { dashboard: MemberDashboard; category: MembershipCategory }) {
  const { exams, checkoutMode } = dashboard;
  const mode = checkoutMode ?? "live";
  const active = dashboard.memberships.find((item) => item.pricing.category === category && item.mode === mode)
    ?? (!checkoutMode ? dashboard.memberships.find((item) => item.pricing.category === category) : undefined);
  const pending = dashboard.orders.find((order) => order.pricing.category === category && order.mode === mode && order.status === "pending")
    ?? (!checkoutMode ? dashboard.orders.find((order) => order.pricing.category === category && order.status === "pending") : undefined);
  const published = exams?.exams.find((item) => item.category === category);
  const attempts = [...(exams?.currentAttempts ?? []), ...(exams?.previousAttempts ?? [])]
    .filter((attempt) => attempt.exam.category === category)
    .sort((left, right) => right.startedAt.localeCompare(left.startedAt));
  const attempt = attempts.find((item) => item.status === "started") ?? attempts[0];
  const result = dashboard.examResults.find((item) => item.attemptId === attempt?.id);
  const attemptPath = attempt && `/membership/exam/${attempt.id}`;
  const related = attempt && dashboard.orders.find((item) => item.attemptId === attempt.id && item.mode === mode);

  let status = "No exam currently available";
  let detail: string | undefined;
  let action: { label: string; href: string } | undefined;
  if (active) {
    status = active.mode === "test" ? "Active membership · Test mode" : "Active membership";
    detail = `Valid until ${formatDate(active.endsAt)}`;
    action = { label: "View receipt", href: `/membership/orders/${active.orderId}` };
  } else if (pending) {
    status = orderStatus(pending);
    detail = `${rupees(pending.pricing.totalPaise)}${pending.mode === "test" ? " · Test mode" : ""}`;
    action = { label: "View payment order", href: `/membership/orders/${pending.id}` };
  } else if (attempt?.status === "started" && attemptPath) {
    status = attempt.exam.practice ? "Practice exam in progress" : "Exam in progress";
    detail = `Submit by ${formatDate(attempt.expiresAt)}`;
    action = { label: "Resume exam", href: attemptPath };
  } else if (attempt?.status === "graded" && attemptPath &&
    (published?.id === attempt.exam.id || (!attempt.exam.practice && !related) || !published)) {
    status = attempt.exam.practice ? "Practice result ready" : "Exam result ready";
    if (related) {
      detail = orderStatus(related);
      action = { label: "View order", href: `/membership/orders/${related.id}` };
    } else if (checkoutMode && !attempt.exam.practice) {
      action = { label: "Continue to checkout", href: `/membership/checkout/${attempt.id}` };
    } else {
      action = { label: "View result", href: attemptPath };
    }
  } else if (attempt?.status === "expired" && attemptPath && published?.id === attempt.exam.id) {
    status = "Attempt expired";
    action = { label: "View attempt", href: attemptPath };
  } else if (published?.acceptingNewAttempts === false) {
    status = "New exam attempts paused";
  } else if (published) {
    status = published.practice ? "Practice exam available" : "Exam available";
    detail = `${published.questionCount} questions · ${published.durationMinutes} minutes`;
    action = { label: `Choose ${categoryLabels[category].toLowerCase()} exam`, href: `/membership/exam#${category}` };
  }

  return (
    <section className={dashboardPanel}>
      <h3 className="text-lg font-semibold">{categoryLabels[category]} membership</h3>
      <p className="mt-3 font-medium text-brand-800">{status}</p>
      {detail && <p className="mt-1 text-sm text-slate-600">{detail}</p>}
      {result && <p className="mt-1 text-sm text-slate-600">{result.scorePercent}% exam score · {result.discountPercent}% discount{attempt?.exam.practice ? " in practice" : ""}</p>}
      {action && <Link className={`${buttonClass} mt-4 inline-block text-sm`} href={action.href}>{action.label}</Link>}
      {attempt?.status === "graded" && attemptPath && action?.href !== attemptPath && (
        <Link className={`${linkClass} mt-3 block text-sm`} href={attemptPath}>View exam result</Link>
      )}
    </section>
  );
}

export function MemberOverview({ section }: { section?: "membership" | "results" }) {
  const router = useRouter();
  const [dashboard, setDashboard] = useState<MemberDashboard>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let mounted = true;
    accountGet<MemberDashboard>("/me/dashboard").then((data) => { if (mounted) setDashboard(data); })
      .catch((cause: unknown) => {
        if (!mounted) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else if (cause instanceof ApiRequestError && cause.code === "ONBOARDING_REQUIRED") router.replace("/onboarding");
        else setError(errorMessage(cause));
      });
    return () => { mounted = false; };
  }, [attempt, router]);

  const roles = dashboard?.account.roles ?? [];
  if (!dashboard && !error) return <AccountShell title="Opening your account"><MemberDashboardSkeleton /></AccountShell>;
  const errorState = error && <WorkspaceState title="Your dashboard couldn’t load" description={error} onRetry={() => {
    setError("");
    setAttempt((value) => value + 1);
  }} />;

  if (section) {
    const membership = section === "membership";
    return (
      <DashboardShell title={membership ? "Membership and exams" : "Assessment results"} navigation={membership ?
        <><Link href="/membership/exam">Open membership exam</Link><Link href="/membership/orders">Orders and receipts</Link></> :
        <><Link href="/learning/my">My learning</Link><Link href="/classes">My classes</Link></>}>
        {errorState}
        {dashboard && (dashboard.learning ? membership ? (
          <section aria-label="Membership progress" className="grid gap-4 sm:grid-cols-2">
            {categories.map((category) => <Track key={category} dashboard={dashboard} category={category} />)}
          </section>
        ) : <StudentResults learning={dashboard.learning} /> : <WorkspaceState title="Available to students"
          description="Open the member dashboard to find the workspaces available to your account." />)}
      </DashboardShell>
    );
  }

  if (dashboard?.learning) return <StudentHome dashboard={dashboard} learning={dashboard.learning} />;

  return (
    <DashboardShell title="Member dashboard" navigation={
      <>
        {roles.includes("teacher") && <Link className={linkClass} href="/teacher">Teacher dashboard</Link>}
        <Link className={linkClass} href="/dashboard/settings">Settings</Link>
        <Link className={linkClass} href="/career-counselling/my">My counselling appointments</Link>
        <Link className={linkClass} href="/internships/my">My internships</Link>
        <Link className={linkClass} href="/job-applications/my">My job applications</Link>
        <Link className={linkClass} href="/job-information/saved">Saved job listings</Link>
        {roles.includes("counsellor") && <Link className={linkClass} href="/staff/study-in-india">Assigned Study in India cases</Link>}
        {roles.includes("counsellor") && <Link className={linkClass} href="/staff/study-abroad">Assigned Study Abroad cases</Link>}
        {(roles.includes("admin") || roles.includes("super_admin")) && <Link className={linkClass} href="/admin">Administration</Link>}
        {roles.includes("super_admin") && <Link className={linkClass} href="/admin/super-admin">Super Admin dashboard</Link>}
        {roles.includes("finance") && <Link className={linkClass} href="/finance/payment-review">Payment review</Link>}
      </>
    }>
      {errorState}
      {dashboard && (
        <>
          <p className="break-words text-slate-600">
            <span className="font-medium text-slate-900">{dashboard.account.name}</span>
            {" · "}{roles.map((role) => roleLabels[role]).join(", ")}
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className={dashboardPanel}>
              <h2 className="text-xl font-semibold">Orders and receipts</h2>
              {dashboard.orders.length === 0 ? (
                <div className="mt-3">
                  <WorkspaceState title="No orders yet" description="Membership orders and receipts will appear here after checkout." compact />
                </div>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {dashboard.orders.slice(0, 5).map((order) => (
                    <li key={order.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-3 text-sm">
                      <div>
                        <p className="font-medium">{categoryLabels[order.pricing.category]} · {rupees(order.pricing.totalPaise)}</p>
                        <p className="text-slate-600">{orderStatus(order)}{order.mode === "test" && " · Test mode"}</p>
                      </div>
                      <Link className={linkClass} href={`/membership/orders/${order.id}`}>{order.receipt ? "View receipt" : "View order"}</Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link className={`${linkClass} mt-3 inline-block text-sm`} href="/membership/orders">Memberships and order history</Link>
            </section>
          </div>
        </>
      )}
    </DashboardShell>
  );
}
