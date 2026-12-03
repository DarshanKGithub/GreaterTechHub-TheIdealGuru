"use client";

import type { PrivilegedMfaEnrollment, PrivilegedMfaSetup } from "@tig/contracts";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import Link from "@/components/site-link";
import { errorMessage, mutate } from "@/lib/auth-api";

export function MfaEnrollment() {
  const [setup, setSetup] = useState<PrivilegedMfaSetup>();
  const [codes, setCodes] = useState<string[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let current = true;
    mutate<PrivilegedMfaSetup>("/auth/mfa/enrollment")
      .then((result) => { if (current) setSetup(result); })
      .catch((cause: unknown) => { if (current) setError(errorMessage(cause)); });
    return () => { current = false; };
  }, []);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { code } = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const result = await mutate<PrivilegedMfaEnrollment>("/auth/mfa/enrollment/confirm", { code });
      setSetup(undefined);
      setCodes(result.recoveryCodes);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountShell title={codes ? "Save your recovery codes" : "Set up your authenticator"}>
      {error && <Notice error message={error} />}
      {codes ? (
        <>
          <p>Keep these codes in a secure place. Each code can be used once if you lose access to your authenticator.</p>
          <ul className="grid gap-2 rounded-lg border border-brand-200 bg-brand-50 p-3 font-mono text-sm wrap-anywhere">
            {codes.map((code) => <li key={code}><code>{code}</code></li>)}
          </ul>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} /> I saved my recovery codes
          </label>
          {saved && <Link className={linkClass} href="/admin/super-admin" replace>Open Super Admin dashboard</Link>}
        </>
      ) : setup ? (
        <form className="space-y-4" onSubmit={confirm}>
          <p>Scan this QR code in your authenticator app, then enter the six-digit code it displays.</p>
          <Image src={setup.qrCode} width={232} height={232} unoptimized alt="Scan this QR code in your authenticator app" />
          <div className="space-y-1">
            <p className="text-sm font-semibold">Manual setup key</p>
            <code className="block break-all rounded-lg bg-brand-50 px-3 py-2">{setup.secret}</code>
          </div>
          <label className="block text-sm font-semibold">Authenticator code
            <input className={fieldClass} name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
              autoComplete="one-time-code" required />
          </label>
          <button className={buttonClass} disabled={busy}>{busy ? "Verifying…" : "Verify and enable authenticator"}</button>
        </form>
      ) : !error && <p role="status">Preparing authenticator setup…</p>}
      {!codes && <Link className={linkClass} href="/login" replace>Back to sign in</Link>}
    </AccountShell>
  );
}
