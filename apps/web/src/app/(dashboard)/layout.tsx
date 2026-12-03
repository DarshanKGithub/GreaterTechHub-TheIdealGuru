import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DashboardWorkspace } from "@/features/dashboards/student-workspace";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
};

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <DashboardWorkspace>{children}</DashboardWorkspace>;
}
