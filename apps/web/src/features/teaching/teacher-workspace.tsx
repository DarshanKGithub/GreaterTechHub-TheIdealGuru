"use client";

import type { Account } from "@tig/contracts";
import type { ReactNode } from "react";
import { AccountShell } from "@/components/account-ui";
import { WorkspaceState } from "@/components/workspace-state";
import { accountNavigation, RoleWorkspace } from "@/features/dashboards/role-workspace";
import { useClassData } from "./class-ui";

export function TeacherLayoutWorkspace({ children }: { children: ReactNode }) {
  const { data: account, loadError, retry } = useClassData<Account>("/me");
  if (loadError) return <AccountShell title="Teacher workspace"><WorkspaceState
    title="Your account couldn’t load" description={loadError} onRetry={retry} /></AccountShell>;
  if (!account) return <AccountShell title="Teacher workspace"><p role="status">Opening your workspace…</p></AccountShell>;
  if (!account.roles.includes("teacher")) return <AccountShell title="Teacher workspace"><WorkspaceState
    title="Teacher access required" description="Sign in with an account that has the teacher role." /></AccountShell>;
  return <TeacherRoleWorkspace account={account}>{children}</TeacherRoleWorkspace>;
}

export function TeacherRoleWorkspace({ account, children }: { account: Account; children: ReactNode }) {
  return <RoleWorkspace role="Teacher" root="/teacher" account={account} groups={[
    { label: "Teaching", links: [["My Classes", "/teacher/classes"]] },
    ...(account.roles.includes("student") ? [{ label: "Student workspace", links: [["Student dashboard", "/dashboard"]] as const }] : []),
    accountNavigation,
  ]}>{children}</RoleWorkspace>;
}
