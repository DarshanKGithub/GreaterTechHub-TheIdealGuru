"use client";

import { roles, roleLabels, type Account, type Role } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";

type AuditEntry = {
  _id: string;
  timestamp: string;
  actorId?: string;
  targetId: string;
  before: Role[];
  after: Role[];
};

const listRoles = (values: Role[]) => values.map((role) => roleLabels[role]).join(", ");

export function AdminAccess() {
  const router = useRouter();
  const [access, setAccess] = useState<{ canManageRoles: boolean }>();
  const [account, setAccount] = useState<Account>();
  const [selected, setSelected] = useState<Role[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const result = await accountGet<{ canManageRoles: boolean }>("/admin/access");
        if (!mounted) return;
        setAccess(result);
        if (result.canManageRoles) {
          const entries = await accountGet<AuditEntry[]>("/admin/role-audit");
          if (mounted) setAudit(entries);
        }
      } catch (error) {
        if (!mounted) return;
        if (error instanceof ApiRequestError && error.status === 401) router.replace("/login");
        else setNotice({ message: errorMessage(error), error: true });
      }
    }
    void load();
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

  function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    setAccount(undefined);
    void run(async () => {
      const result = await accountMutation<Account>("/admin/users/lookup", { email });
      setAccount(result);
      setSelected(result.roles);
    });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account) return;
    void run(async () => {
      const result = await accountMutation<Account>(`/admin/users/${account.id}/roles`, { roles: selected }, "PATCH");
      setAccount(result);
      setSelected(result.roles);
      setNotice({ message: "Roles saved. The account must sign in again if its roles changed." });
      setAudit(await accountGet<AuditEntry[]>("/admin/role-audit"));
    });
  }

  return (
    <AccountShell title="Roles and audit">
      <Link className={linkClass} href="/admin">Admin dashboard</Link>
      {notice && <Notice {...notice} />}
      {!access && !notice && <p role="status">Checking your access…</p>}
      {access && !access.canManageRoles && <p className="text-slate-600">You have admin access. Role changes require super admin access.</p>}
      {access?.canManageRoles && (
        <>
          <form onSubmit={lookup} className="space-y-3">
            <label className="block text-sm font-medium">Find an account by email
              <input className={fieldClass} type="email" name="email" maxLength={254} required />
            </label>
            <button className={buttonClass} disabled={pending}>Find account</button>
          </form>
          {account && (
            <section className="space-y-3 border-t border-slate-200 pt-5">
              <h2 className="text-lg font-semibold">{account.name}</h2>
              <p className="text-sm text-slate-600">{account.email} · Authenticator {account.mfaEnabled ? "enabled" : "required for privileged roles"}</p>
              {account.roles.includes("super_admin") ? (
                <p className="text-sm text-slate-600">A database operator manages super admin access.</p>
              ) : (
                <form className="space-y-4" onSubmit={save}>
                  <fieldset className="space-y-2" disabled={pending}>
                    <legend className="mb-2 text-sm font-semibold">Roles</legend>
                    {roles.filter((role) => role !== "super_admin").map((role) => (
                      <label key={role} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" className="size-4 accent-indigo-700" checked={selected.includes(role)}
                          onChange={(event) => setSelected(event.target.checked
                            ? [...selected, role] : selected.filter((value) => value !== role))} />
                        {roleLabels[role]}
                      </label>
                    ))}
                  </fieldset>
                  <button className={buttonClass} disabled={pending || selected.length === 0}>Save roles</button>
                </form>
              )}
            </section>
          )}
          <section className="space-y-3 border-t border-slate-200 pt-5">
            <h2 className="text-lg font-semibold">Recent role changes</h2>
            {audit?.length === 0 && <p className="text-sm text-slate-600">No role changes yet.</p>}
            <ul className="space-y-3">
              {audit?.map((entry) => (
                <li key={entry._id} className="rounded-lg bg-slate-50 p-3 text-sm">
                  <time dateTime={entry.timestamp}>{new Date(entry.timestamp).toLocaleString()}</time>
                  <p>{listRoles(entry.before)} → {listRoles(entry.after)}</p>
                  <p className="break-all text-xs text-slate-600">Account {entry.targetId} · Changed by {entry.actorId ?? "database operator"}</p>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </AccountShell>
  );
}
