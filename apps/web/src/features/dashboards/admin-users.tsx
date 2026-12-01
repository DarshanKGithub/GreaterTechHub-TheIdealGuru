"use client";

import { roleLabels, type AdminAccounts } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass, fieldClass, linkClass, Notice } from "@/components/account-ui";
import { DashboardShell, dashboardPanel } from "@/components/dashboard-ui";
import { formatDate } from "@/features/membership/payment-ui";
import { accountGet, ApiRequestError, errorMessage } from "@/lib/auth-api";

type Filters = { email: string; status: string; after?: string };

export function AdminUsers() {
  const router = useRouter();
  const [filters, setFilters] = useState<Filters>({ email: "", status: "" });
  const [data, setData] = useState<AdminAccounts>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    accountGet<AdminAccounts>(`/admin/users?${query}`)
      .then((result) => { if (mounted) setData(result); })
      .catch((cause: unknown) => {
        if (!mounted) return;
        if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
        else setError(errorMessage(cause));
      })
      .finally(() => { if (mounted) setBusy(false); });
    return () => { mounted = false; };
  }, [filters, router]);

  function load(filters: Filters) {
    setBusy(true);
    setError("");
    setData(undefined);
    setFilters(filters);
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    load({ email: String(values.get("email") ?? "").trim(), status: String(values.get("status") ?? "") });
  }

  return (
    <DashboardShell title="Users" navigation={<Link className={linkClass} href="/admin">Admin dashboard</Link>}>
      <section className={dashboardPanel}>
        <form className="mb-5 flex flex-wrap items-end gap-4" onSubmit={search}>
          <label className="block text-sm font-medium">Exact email address
            <input type="email" maxLength={254} name="email" className={fieldClass} />
          </label>
          <label className="block text-sm font-medium">Account status
            <select className={fieldClass} name="status">
              <option value="">All statuses</option><option value="active">Verified</option><option value="pending">Pending verification</option>
            </select>
          </label>
          <button className={buttonClass} disabled={busy}>Search users</button>
        </form>
        {error && <Notice message={error} error />}
        {busy && <p role="status">Loading users…</p>}
        {data?.accounts.length === 0 && <p className="text-sm text-slate-600">No accounts matched your filters.</p>}
        {data && data.accounts.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-600"><tr>
                {["Account", "Status", "Roles", "Registered"].map((label) => <th className="px-2 py-2" scope="col" key={label}>{label}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">{data.accounts.map((account) => (
                <tr key={account.id}>
                  <td className="max-w-64 px-2 py-3 break-words">
                    {account.name && <p className="font-semibold">{account.name}</p>}
                    <p className="text-slate-600">{account.email}</p>
                  </td>
                  <td className="px-2 py-3">{account.status === "active" ? "Verified" : "Pending verification"}</td>
                  <td className="px-2 py-3">{account.roles.map((role) => roleLabels[role]).join(", ")}</td>
                  <td className="px-2 py-3">{formatDate(account.registeredAt)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <div className="mt-4 flex gap-4 text-sm">
          {filters.after && <button type="button" className={linkClass}
            onClick={() => load({ email: filters.email, status: filters.status })}>First page</button>}
          {data?.nextCursor && <button type="button" className={linkClass}
            onClick={() => load({ ...filters, after: data.nextCursor ?? undefined })}>Next page</button>}
        </div>
      </section>
    </DashboardShell>
  );
}
