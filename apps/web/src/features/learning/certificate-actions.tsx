"use client";

import Link from "@/components/site-link";
import { useState } from "react";
import { buttonClass, linkClass, Notice } from "@/components/account-ui";
import { accountPdf, errorMessage } from "@/lib/auth-api";

export function CertificateActions({ enrollmentId, code }: { enrollmentId: string; code: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    try {
      const file = await accountPdf(`/enrollments/${enrollmentId}/certificate/pdf`);
      const url = URL.createObjectURL(file);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "course-certificate.pdf";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && <Notice error message={error} />}
      <div className="flex flex-wrap items-center gap-4">
        <button className={buttonClass} type="button" disabled={busy} onClick={() => void download()}>
          {busy ? "Preparing certificate…" : "Download certificate"}
        </button>
        <Link className={linkClass} href={`/certificates/verify/${code}`}>Verification link</Link>
      </div>
    </div>
  );
}
