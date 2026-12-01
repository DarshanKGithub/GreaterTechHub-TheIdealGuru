import type { ReactNode } from "react";
import { PageBack } from "@/components/page-back";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <><PageBack branded />{children}</>;
}
