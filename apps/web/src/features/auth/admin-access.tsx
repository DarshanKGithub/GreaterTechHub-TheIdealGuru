"use client";

import { roles, roleLabels, type Account, type Role } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { ConfirmAction } from "@/components/confirm-action";
import { dashboardPanel } from "@/components/dashboard-ui";
import { WorkspaceState } from "@/components/workspace-state";
import { SuperAdminWorkspace } from "@/features/dashboards/super-admin-workspace";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";

type AuditEntry = {
  _id: string;
  timestamp: string;
  actorId: string | null;
  action: string;
  targetId: string;
  before: Role[];
  after: Role[];
};

const listRoles = (values: Role[]) => values.map((role) => roleLabels[role]).join(", ");
const auditLabels: Record<string, string> = {
  "roles.super_admin_bootstrapped": "Super Admin access granted",
  "roles.super_admin_granted": "Super Admin access granted",
  "teacher.invited": "Teacher invited",
};

export function AdminAccess() {
  const router = useRouter();
  const [access, setAccess] = useState<{ canManageRoles: boolean }>();
  const [account, setAccount] = useState<Account>();
  const [selected, setSelected] = useState<Role[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [accessError, setAccessError] = useState("");
  const [auditError, setAuditError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [accessAttempt, setAccessAttempt] = useState(0);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let mounted = true;
    accountGet<{ canManageRoles: boolean }>("/admin/access")
      .then((result) => { if (mounted) setAccess(result); })
      .catch((error: unknown) => {
        if (!mounted) return;
        if (error instanceof ApiRequestError && error.status === 401) router.replace("/login");
        else if (error instanceof ApiRequestError && error.status === 403) setForbidden(true);
        else setAccessError(errorMessage(error));
      });
    return () => { mounted = false; };
  }, [accessAttempt, router]);

  const canManageRoles = Boolean(access?.canManageRoles) && !forbidden;
  useEffect(() => {
    if (!canManageRoles) return;
    let mounted = true;
    accountGet<AuditEntry[]>("/admin/role-audit").then((entries) => { if (mounted) setAudit(entries); })
      .catch((error: unknown) => {
        if (!mounted) return;
        if (error instanceof ApiRequestError && error.status === 401) router.replace("/login");
        else if (error instanceof ApiRequestError && error.status === 403) setForbidden(true);
        else setAuditError(errorMessage(error));
      });
    return () => { mounted = false; };
  }, [canManageRoles, revision, router]);

  function reloadAudit() {
    setAudit(undefined);
    setAuditError("");
    setRevision((value) => value + 1);
  }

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

  function save() {
    if (!account) return;
    void run(async () => {
      const result = await accountMutation<Account>(`/admin/users/${account.id}/roles`, { roles: selected }, "PATCH");
      setAccount(result);
      setSelected(result.roles);
      setNotice({ message: "Roles saved. The account must sign in again if its roles changed." });
      reloadAudit();
    });
  }

  async function promote(password: string, code: string) {
    if (!account) return;
    await run(async () => {
      const result = await accountMutation<Account>(`/admin/users/${account.id}/super-admin`, { password, code });
      setAccount(result);
      setSelected(result.roles);
      setNotice({ message: "Super Admin access granted. The account must sign in again." });
      reloadAudit();
    });
  }

  const added = selected.filter((role) => !account?.roles.includes(role));
  const removed = account?.roles.filter((role) => !selected.includes(role)) ?? [];

  return (
    <SuperAdminWorkspace title="Roles and audit" authorized={canManageRoles}
      fallbackNavigation={<Link className={linkClass} href={access ? "/admin" : "/dashboard"}>{access ? "Admin dashboard" : "Member dashboard"}</Link>}>
      {notice && <Notice {...notice} />}
      {!access && !accessError && !forbidden && <p role="status">Checking your access…</p>}
      {accessError && <WorkspaceState title="Access check couldn’t load" description={accessError} onRetry={() => {
        setAccessError("");
        setAccessAttempt((value) => value + 1);
      }} />}
      {(forbidden || (access && !access.canManageRoles)) && <WorkspaceState title="Access denied"
        description="Sign in with an MFA-authenticated Super Admin account to manage roles and view the audit history." />}
      {canManageRoles && (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <div className="min-w-0 space-y-4">
            <form onSubmit={lookup} className={`${dashboardPanel} space-y-3`}>
              <h2 className="text-xl font-semibold text-brand-900">Account lookup</h2>
              <label className="block text-sm font-medium">Find an account by email
                <input className={fieldClass} type="email" name="email" maxLength={254} required />
              </label>
              <button className={buttonClass} disabled={pending}>Find account</button>
            </form>
            {account && (
              <section className={`${dashboardPanel} space-y-3`}>
                <h2 className="break-words text-xl font-semibold">{account.name}</h2>
                <p className="break-words text-sm text-slate-600">{account.email} · Authenticator {account.mfaEnabled ? "enabled" : "required for privileged roles"}</p>
                <p className="text-sm"><strong>Current roles</strong> {listRoles(account.roles)}</p>
                {account.roles.includes("super_admin") ? (
                  <p className="text-sm text-slate-600">This account already has Super Admin access.</p>
                ) : (
                  <div className="space-y-4">
                    <SuperAdminGrant key={account.id} account={account} pending={pending} onGrant={promote} />
                    <fieldset className="grid gap-2 sm:grid-cols-2" disabled={pending}>
                      <legend className="mb-2 text-sm font-semibold">Edit roles</legend>
                      {roles.filter((role) => role !== "super_admin").map((role) => (
                        <label key={role} className="flex items-center gap-2 text-sm">
                          <input type="checkbox" className="size-4 accent-brand-700" checked={selected.includes(role)}
                            onChange={(event) => setSelected(event.target.checked
                              ? [...selected, role] : selected.filter((value) => value !== role))} />
                          {roleLabels[role]}
                        </label>
                      ))}
                    </fieldset>
                    <ConfirmAction label="Save roles" title="Save role changes?" confirmLabel="Confirm role changes"
                      disabled={pending || selected.length === 0 || (!added.length && !removed.length)} onConfirm={save}>
                      <p>Account {account.email}</p>
                      {added.length > 0 && <p><strong>Grant</strong> {listRoles(added)}</p>}
                      {removed.length > 0 && <p><strong>Revoke</strong> {listRoles(removed)}</p>}
                      <p>This account will need to sign in again.</p>
                    </ConfirmAction>
                  </div>
                )}
              </section>
            )}
          </div>
          <section className={`${dashboardPanel} space-y-3`}>
            <h2 className="text-xl font-semibold text-brand-900">Recent role changes</h2>
            {auditError && <WorkspaceState compact title="Role history couldn’t load" description={auditError} onRetry={reloadAudit} />}
            {!audit && !auditError && <p role="status">Loading role history…</p>}
            {audit?.length === 0 && <p className="text-sm text-slate-600">No role changes yet.</p>}
            <ul className="space-y-3">
              {audit?.map((entry) => (
                <li key={entry._id} className="space-y-1 rounded-lg bg-brand-50 p-3 text-sm">
                  <p className="font-semibold">{auditLabels[entry.action] ?? "Roles changed"}</p>
                  <time className="text-slate-600" dateTime={entry.timestamp}>{new Date(entry.timestamp).toLocaleString("en-IN")}</time>
                  <p><strong>Before</strong> {listRoles(entry.before)}</p>
                  <p><strong>After</strong> {listRoles(entry.after)}</p>
                  <p className="break-all text-xs text-slate-600">Account {entry.targetId} · Changed by {entry.actorId ?? "Database operator"}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </SuperAdminWorkspace>
  );
}

function SuperAdminGrant({ account, pending, onGrant }: {
  account: Account; pending: boolean; onGrant: (password: string, code: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");

  if (!account.mfaEnabled) {
    return <p className="text-sm text-slate-600">To grant Super Admin access, the account holder must first enable an authenticator in account settings.</p>;
  }

  return (
    <div className="space-y-3 rounded-lg border border-brand-200 p-3">
      {!open ? (
        <button type="button" className={buttonClass} disabled={pending} onClick={() => setOpen(true)}>
          Grant Super Admin access
        </button>
      ) : (
        <>
          <h3 className="font-semibold">Grant Super Admin access</h3>
          <p className="text-sm text-slate-600">Confirm your own credentials to authorize access for {account.email}.</p>
          <label className="block text-sm font-medium">Your password
            <input className={fieldClass} type="password" autoComplete="current-password"
              value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <label className="block text-sm font-medium">Your authenticator code
            <input className={fieldClass} inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} />
          </label>
          <div className="flex flex-wrap gap-3">
            <ConfirmAction label="Continue" title="Grant Super Admin access?" confirmLabel="Confirm grant"
              disabled={pending || !password || code.length !== 6} onConfirm={() => {
                const submittedPassword = password;
                const submittedCode = code;
                setPassword("");
                setCode("");
                void onGrant(submittedPassword, submittedCode);
              }}>
              <p>Grant full Super Admin access to {account.email}?</p>
              <p>The account must sign in again.</p>
            </ConfirmAction>
            <button type="button" className={linkClass} disabled={pending} onClick={() => {
              setOpen(false);
              setPassword("");
              setCode("");
            }}>Cancel</button>
          </div>
        </>
      )}
    </div>
  );
}
