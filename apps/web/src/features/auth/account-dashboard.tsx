"use client";

import { roleLabels, type Account } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { accountMutation, ApiRequestError, errorMessage, getAccount, mutate } from "@/lib/auth-api";
import { ActiveSessions } from "./active-sessions";

export function AccountDashboard() {
  const router = useRouter();
  const [account, setAccount] = useState<Account>();
  const [secret, setSecret] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();

  useEffect(() => {
    let mounted = true;
    getAccount().then((value) => { if (mounted) setAccount(value); }).catch((error: unknown) => {
      if (!mounted) return;
      if (error instanceof ApiRequestError && error.status === 401) router.replace("/login");
      else setNotice({ message: errorMessage(error), error: true });
    });
    return () => { mounted = false; };
  }, [router]);

  async function run(action: () => Promise<void>) {
    setPending(true);
    setNotice(undefined);
    try {
      await action();
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === "AUTH_REQUIRED") router.replace("/login");
      else setNotice({ message: errorMessage(error), error: true });
    } finally {
      setPending(false);
    }
  }

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get("name");
    void run(async () => {
      setAccount(await accountMutation<Account>("/me", { name }, "PATCH"));
      setNotice({ message: "Profile updated." });
    });
  }

  function setupMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = new FormData(form).get("password");
    form.reset();
    void run(async () => {
      const result = await accountMutation<{ secret: string }>("/me/mfa/setup", { password });
      setSecret(result.secret);
    });
  }

  function enableMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get("code");
    void run(async () => {
      await accountMutation("/me/mfa/enable", { code });
      router.replace("/login");
    });
  }

  function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    void run(async () => {
      await accountMutation("/me/password", fields);
      router.replace("/login");
    });
  }

  return (
    <AccountShell title="My account">
      {account?.roles.includes("teacher") && <Link className={linkClass} href="/teacher">Teacher dashboard</Link>}
      {account && (account.roles.length !== 1 || account.roles[0] !== "teacher") &&
        <Link className={linkClass} href="/dashboard">Member dashboard</Link>}
      {notice && <Notice {...notice} />}
      {!account && !notice && <p role="status">Loading your account…</p>}
      {account && (
        <>
          <div className="text-sm text-slate-600">
            <p>{account.email}</p>
            <p className="mt-1">{account.roles.map((role) => roleLabels[role]).join(", ")}</p>
          </div>
          <form className="space-y-3" onSubmit={saveProfile}>
            <label className="block text-sm font-medium">Name
              <input className={fieldClass} name="name" defaultValue={account.name} maxLength={100} autoComplete="name" required />
            </label>
            <button className={buttonClass} disabled={pending}>Save profile</button>
          </form>
          <section className="space-y-3 border-t border-slate-200 pt-5" aria-labelledby="authenticator">
            <h2 className="text-lg font-semibold" id="authenticator">Authenticator app</h2>
            {account.mfaEnabled ? <p className="text-sm text-slate-600">Two-step verification is enabled.</p>
              : secret ? (
                <form className="space-y-3" onSubmit={enableMfa}>
                  <p className="text-sm text-slate-600">
                    Add a time-based account named The Ideal Guru in your authenticator app. Enter the setup key, then confirm with the six-digit code. You’ll sign in again after setup.
                  </p>
                  <label className="block text-sm font-medium">Setup key
                    <input className={`${fieldClass} font-mono text-sm`} value={secret} readOnly spellCheck={false} />
                  </label>
                  <label className="block text-sm font-medium">Authenticator code
                    <input className={fieldClass} name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required />
                  </label>
                  <div className="flex flex-wrap items-center gap-4">
                    <button className={buttonClass} disabled={pending}>Enable authenticator</button>
                    <button type="button" className={linkClass} disabled={pending} onClick={() => setSecret("")}>Start over</button>
                  </div>
                </form>
              ) : (
                <form className="space-y-3" onSubmit={setupMfa}>
                  <p className="text-sm text-slate-600">Add a second step to sign-in with a code from your authenticator app.</p>
                  <label className="block text-sm font-medium">Current password
                    <input className={fieldClass} name="password" type="password" maxLength={128} autoComplete="current-password" required />
                  </label>
                  <button className={buttonClass} disabled={pending}>Set up authenticator</button>
                </form>
              )}
          </section>
          <section className="space-y-3 border-t border-slate-200 pt-5" aria-labelledby="change-password">
            <h2 className="text-lg font-semibold" id="change-password">Change password</h2>
            <p className="text-sm text-slate-600">Updating your password signs you out of all sessions.</p>
            <form className="space-y-3" onSubmit={updatePassword}>
              <label className="block text-sm font-medium">Existing password
                <input className={fieldClass} type="password" name="currentPassword" maxLength={128}
                  autoComplete="current-password" required />
              </label>
              <label className="block text-sm font-medium">New password
                <input className={fieldClass} type="password" name="password" minLength={12} maxLength={128}
                  autoComplete="new-password" required />
              </label>
              {account.mfaEnabled && <label className="block text-sm font-medium">Fresh authenticator code
                <input className={fieldClass} name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
                  autoComplete="one-time-code" required />
              </label>}
              <button className={buttonClass} disabled={pending}>Update password</button>
            </form>
          </section>
          <ActiveSessions />
          <div className="flex flex-wrap items-center gap-5 border-t border-slate-200 pt-5 text-sm">
            <Link className={linkClass} href="/dashboard/notifications">Notifications</Link>
            <Link className={linkClass} href="/dashboard/support">Help and support</Link>
            {account.roles.includes("support") && <Link className={linkClass} href="/admin/support">Support queue</Link>}
            {account.roles.includes("student") && <Link className={linkClass} href="/membership/exam">Membership exam</Link>}
            {account.roles.includes("student") && <Link className={linkClass} href="/resumes">Resume builder</Link>}
            <Link className={linkClass} href="/membership/orders">Memberships and orders</Link>
            {account.roles.some((role) => role === "admin" || role === "super_admin") &&
              <Link className={linkClass} href="/admin">Administration</Link>}
            {account.roles.some((role) => ["finance", "admin", "super_admin"].includes(role)) &&
              <Link className={linkClass} href="/finance/payment-review">Payment review</Link>}
            <button className={linkClass} disabled={pending} onClick={() => run(async () => {
              await mutate("/auth/logout");
              router.replace("/login");
            })}>Sign out</button>
          </div>
        </>
      )}
    </AccountShell>
  );
}
