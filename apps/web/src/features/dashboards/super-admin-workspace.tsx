"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { PageBack } from "@/components/page-back";
import { DashboardShell } from "@/components/dashboard-ui";
import { RoleWorkspace, type NavigationGroup } from "./role-workspace";

const root = "/admin/super-admin";
const groups: NavigationGroup[] = [
  { label: "Operations", links: [
    ["Platform reporting", `${root}/reporting`],
    ["Content management", `${root}/content`],
    ["Homepage events", `${root}/events`],
    ["Service management", `${root}/services`],
    ["Payment review", "/finance/payment-review"],
    ["Support queue", "/admin/support"],
  ] },
  { label: "Access", links: [
    ["User directory", "/admin/users"],
    ["Teacher accounts", `${root}/teachers`],
    ["Roles and audit", "/admin/roles"],
  ] },
  { label: "Learning", links: [
    ["Manage courses", "/admin/courses"],
    ["Manage classes", "/admin/classes"],
    ["Career Counselling", "/admin/career-counselling"],
  ] },
  { label: "Career and study", links: [
    ["Internships", "/admin/internships"],
    ["Job applications", "/admin/job-applications"],
    ["Job Information", "/admin/job-information"],
    ["Study Abroad", "/admin/study-abroad"],
    ["Education Visa", "/admin/education-visa"],
    ["Study in India", "/admin/study-in-india"],
  ] },
  { label: "Workspaces", links: [
    ["Administration", "/admin"],
    ["Member dashboard", "/dashboard"],
  ] },
];

export function AdminPageBack() {
  const path = usePathname();
  return path === root || path.startsWith(`${root}/`) || path === "/admin/roles" ? null : <PageBack />;
}

export function SuperAdminWorkspace({ title, authorized, fallbackNavigation, children }: {
  title: string; authorized: boolean; fallbackNavigation?: ReactNode; children: ReactNode;
}) {
  const dashboard = <DashboardShell title={title} compactHeading navigation={authorized ? undefined : fallbackNavigation}>{children}</DashboardShell>;
  return authorized
    ? <RoleWorkspace role="Super Admin" root={root} groups={groups}>{dashboard}</RoleWorkspace>
    : dashboard;
}
