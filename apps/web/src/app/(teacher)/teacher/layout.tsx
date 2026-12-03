import type { Metadata } from "next";
import type { ReactNode } from "react";
import { TeacherLayoutWorkspace } from "@/features/teaching/teacher-workspace";

export const metadata: Metadata = {
  title: "Teacher dashboard | The Ideal Guru",
  robots: { index: false, follow: false },
};

export default function TeacherLayout({ children }: { children: ReactNode }) {
  return <TeacherLayoutWorkspace>{children}</TeacherLayoutWorkspace>;
}
