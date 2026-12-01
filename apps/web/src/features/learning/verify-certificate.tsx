"use client";

import type { CertificateVerification } from "@tig/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, Notice } from "@/components/account-ui";
import { ApiRequestError, errorMessage, publicGet } from "@/lib/auth-api";

const codePattern = /^[a-f0-9]{32}$/;
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "UTC" });

export function VerifyCertificate({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [result, setResult] = useState<CertificateVerification>();
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const validCode = codePattern.test(initialCode);

  useEffect(() => {
    if (!validCode) return;
    let current = true;
    publicGet<CertificateVerification>(`/certificates/verify/${initialCode}`)
      .then((data) => { if (current) setResult(data); })
      .catch((cause: unknown) => {
        if (!current) return;
        setNotice(cause instanceof ApiRequestError && cause.status === 404
          ? "No certificate was found for that code." : errorMessage(cause));
      });
    return () => { current = false; };
  }, [initialCode, retry, validCode]);

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = code.trim().toLowerCase();
    if (!codePattern.test(normalized)) {
      setNotice("Enter a 32-character certificate code.");
      return;
    }
    setResult(undefined);
    setNotice("");
    if (normalized === initialCode) setRetry((value) => value + 1);
    else router.push(`/certificates/verify/${normalized}`);
  }

  return (
    <AccountShell title="Verify a course certificate">
      <form className="flex flex-wrap items-end gap-3" onSubmit={verify}>
        <label className="block min-w-0 flex-1 text-sm font-medium">Certificate code
          <input name="code" className={fieldClass} maxLength={40} required
            autoCapitalize="none" autoComplete="off" spellCheck={false} value={code} onChange={(event) => setCode(event.target.value)} />
        </label>
        <button className={buttonClass}>Verify certificate</button>
      </form>
      {notice && <Notice error message={notice} />}
      {!notice && !result && validCode && <p role="status">Checking this certificate…</p>}
      {result && !notice && (
        <section aria-labelledby="certificate-verification-status" className="space-y-3 rounded-xl border border-slate-200 p-4">
          <h2 id="certificate-verification-status" className="text-xl font-semibold">
            {result.status === "valid" ? "Valid certificate" : "Certificate revoked"}
          </h2>
          {result.test && <p className="font-medium">Test certificate</p>}
          {result.status === "valid" && (
            <dl className="space-y-3">
              <div><dt className="text-sm text-slate-600">Recipient</dt><dd className="break-words font-medium">{result.recipientName}</dd></div>
              <div><dt className="text-sm text-slate-600">Course</dt><dd className="break-words font-medium">{result.courseTitle}</dd></div>
              <div><dt className="text-sm text-slate-600">Issued</dt><dd>{date.format(new Date(result.issuedAt))}</dd></div>
              <div><dt className="text-sm text-slate-600">Certificate code</dt><dd className="break-all">{result.code}</dd></div>
            </dl>
          )}
        </section>
      )}
    </AccountShell>
  );
}
