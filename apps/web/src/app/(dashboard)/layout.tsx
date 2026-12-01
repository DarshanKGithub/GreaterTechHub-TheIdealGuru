import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageBack } from "@/components/page-back";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
};

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <><PageBack />{children}</>;
}
