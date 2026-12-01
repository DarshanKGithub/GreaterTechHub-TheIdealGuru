import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { NavigationProgress } from "@/components/navigation-progress";
import { PageTransition } from "@/components/page-transition";
import "./globals.css";

export const metadata: Metadata = {
  title: "The Ideal Guru",
  description: "Education, career guidance, and services for students, parents, and professionals.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="bg-white text-slate-900 antialiased">
        <Suspense fallback={null}><NavigationProgress /></Suspense>
        <PageTransition />
        {children}
      </body>
    </html>
  );
}
