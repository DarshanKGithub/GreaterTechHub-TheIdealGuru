"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { dashboardPanel } from "@/components/dashboard-ui";
import Link from "@/components/site-link";
import { WorkspaceState } from "@/components/workspace-state";
import { SuperAdminWorkspace } from "@/features/dashboards/super-admin-workspace";
import { accountGet, accountMutation, ApiRequestError, errorMessage } from "@/lib/auth-api";

export function TeacherAccounts() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState<boolean>();
  const [accessError, setAccessError] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();

  useEffect(() => {
    let active = true;
    accountGet<{ canManageRoles: boolean }>("/admin/access")
      .then(({ canManageRoles }) => { if (active) setAuthorized(canManageRoles); })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiRequestError && error.status === 401) router.replace("/login");
        else if (error instanceof ApiRequestError && error.status === 403) setAuthorized(false);
        else setAccessError(errorMessage(error));
      });
    return () => { active = false; };
  }, [router]);

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setPending(true);
    setNotice(undefined);
    try {
      const { email, resent } = await accountMutation<{ email: string; resent: boolean }>("/admin/users/teachers", {
        name: fields.get("name"), email: fields.get("email"),
      });
      setNotice({ message: resent ? `A new invitation was sent to ${email}.` : `Teacher invitation sent to ${email}.` });
      form.reset();
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) router.replace("/login");
      else setNotice({ message: errorMessage(error), error: true });
    } finally {
      setPending(false);
    }
  }

  return <SuperAdminWorkspace title="Teacher accounts" authorized={authorized === true}
    fallbackNavigation={<Link href="/dashboard" className={linkClass}>Member dashboard</Link>}>
    {accessError && <Notice message={accessError} error />}
    {authorized === undefined && !accessError && <p role="status">Checking your access…</p>}
    {authorized === false && <WorkspaceState title="Access denied" description="Sign in as a Super Admin to create teacher accounts." />}
    {authorized && <form className={`${dashboardPanel} max-w-xl space-y-3`} onSubmit={invite} aria-labelledby="invite-teacher">
      <h2 id="invite-teacher" className="text-xl font-semibold text-brand-900">Create a teacher account</h2>
      <p className="text-sm text-slate-600">The teacher will receive a link to set up their account. Submitting a pending teacher’s email again sends a new link.</p>
      <fieldset className="space-y-3" disabled={pending}>
        <label className="block text-sm font-medium">Teacher name
          <input className={fieldClass} name="name" maxLength={100} required />
        </label>
        <label className="block text-sm font-medium">Teacher email address
          <input className={fieldClass} type="email" name="email" maxLength={254} required />
        </label>
        <button className={buttonClass}>{pending ? "Sending invitation…" : "Send teacher invitation"}</button>
      </fieldset>
      {notice && <Notice {...notice} />}
    </form>}
  </SuperAdminWorkspace>;
}
