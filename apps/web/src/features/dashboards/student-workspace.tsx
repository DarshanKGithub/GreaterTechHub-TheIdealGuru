"use client";

import type { Account, Role } from "@tig/contracts";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { PageBack } from "@/components/page-back";
import { getAccount } from "@/lib/auth-api";
import { TeacherRoleWorkspace } from "@/features/teaching/teacher-workspace";
import { accountNavigation, matchesSection, RoleWorkspace, type NavigationGroup } from "./role-workspace";

const groups: NavigationGroup[] = [
  { label: "Learning", links: [
    ["My Courses", "/learning/my"], ["Classes", "/classes"], ["Results", "/dashboard/results"],
  ] },
  { label: "Career & Admissions", links: [
    ["Counselling appointments", "/career-counselling/my"], ["Internship applications", "/internships/my"],
    ["Job application requests", "/job-applications/my"], ["Saved jobs", "/job-information/saved"],
    ["Study abroad", "/study-abroad/my"], ["Education visa", "/education-visa/my"], ["Study in India", "/study-in-india/my"],
  ] },
  { label: "Membership & Documents", links: [
    ["Membership", "/dashboard/membership"], ["Orders and receipts", "/membership/orders"], ["Resume Builder", "/resumes"],
    ["My service requests", "/services/my"],
  ] },
];

const workspaces: { roles: Role[]; link: readonly [string, string] }[] = [
  { roles: ["teacher"], link: ["Teacher dashboard", "/teacher"] },
  { roles: ["admin", "super_admin"], link: ["Administration", "/admin"] },
  { roles: ["super_admin"], link: ["Super Admin dashboard", "/admin/super-admin"] },
  { roles: ["finance"], link: ["Payment review", "/finance/payment-review"] },
  { roles: ["support"], link: ["Support queue", "/admin/support"] },
  { roles: ["counsellor"], link: ["Assigned Study Abroad cases", "/staff/study-abroad"] },
  { roles: ["counsellor"], link: ["Assigned Study in India cases", "/staff/study-in-india"] },
];
const accountPaths = accountNavigation.links.map(([, href]) => href);
const featurePaths = groups.flatMap(({ links }) => links.map(([, href]) => href));

export function DashboardWorkspace({ children }: { children: ReactNode }) {
  const path = usePathname();
  const accountPage = accountPaths.some((href) => matchesSection(path, href));
  const studentPage = path === "/dashboard" || featurePaths.some((href) => matchesSection(path, href));
  return studentPage || accountPage ? <MemberWorkspace accountPage={accountPage}>{children}</MemberWorkspace>
    : <><PageBack />{children}</>;
}

function MemberWorkspace({ children, accountPage }: { children: ReactNode; accountPage: boolean }) {
  const path = usePathname();
  const [account, setAccount] = useState<Account | null>();
  useEffect(() => {
    let current = true;
    getAccount().then((value) => { if (current) setAccount(value); })
      .catch(() => { if (current) setAccount(null); });
    return () => { current = false; };
  }, [path]);

  if (account === undefined) return <p role="status" className="p-6">Opening your workspace…</p>;
  if (!account?.roles.includes("student")) {
    if (accountPage && account?.roles.includes("teacher")) return <TeacherRoleWorkspace account={account}>{children}</TeacherRoleWorkspace>;
    return <><PageBack />{children}</>;
  }

  const staffLinks = workspaces.filter(({ roles }) => roles.some((role) => account.roles.includes(role))).map(({ link }) => link);
  const navigation = [...groups, ...(staffLinks.length ? [{ label: "Staff workspaces", links: staffLinks }] : []), accountNavigation];
  return <RoleWorkspace role="Student" root="/dashboard" account={account} groups={navigation}>{children}</RoleWorkspace>;
}
