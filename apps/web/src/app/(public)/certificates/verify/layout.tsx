import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Verify a course certificate",
  robots: { index: false, follow: false },
};

export default function CertificateVerificationLayout({ children }: { children: ReactNode }) {
  return children;
}
