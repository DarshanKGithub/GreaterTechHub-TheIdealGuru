import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminPageBack } from "@/features/dashboards/super-admin-workspace";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <><AdminPageBack />{children}</>;
}
