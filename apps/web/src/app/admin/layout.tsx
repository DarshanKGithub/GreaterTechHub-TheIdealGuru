import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageBack } from "@/components/page-back";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <><PageBack />{children}</>;
}
