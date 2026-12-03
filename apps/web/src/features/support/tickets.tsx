"use client";

import { supportCategories, type SupportQueue, type SupportTicketPage } from "@tig/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AccountShell, buttonClass, fieldClass, linkClass, Notice, servicePanelClass } from "@/components/account-ui";
import Link from "@/components/site-link";
import { accountGet, accountMutation, errorMessage } from "@/lib/auth-api";

export const categoryLabels = {
  account: "Account",
  learning: "Learning",
  payment: "Payment",
  service: "Service",
  other: "Other",
};

export function supportPaths(staff: boolean) {
  return staff
    ? { api: "/admin/support/tickets", page: "/admin/support" }
    : { api: "/support/tickets", page: "/dashboard/support" };
}

function NewTicket() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState<{ payload: string; requestKey: string }>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const draft = { subject: fields.get("subject"), category: fields.get("category"), body: fields.get("body") };
    const payload = JSON.stringify(draft);
    const requestKey = attempt?.payload === payload ? attempt.requestKey : crypto.randomUUID();
    setAttempt({ payload, requestKey });
    setBusy(true);
    setError("");
    try {
      const { id } = await accountMutation<{ id: string }>(supportPaths(false).api, { ...draft, requestKey });
      router.push(`${supportPaths(false).page}/${id}`);
    } catch (cause) {
      setError(errorMessage(cause));
      setBusy(false);
    }
  }

  return (
    <form className={servicePanelClass} onSubmit={submit}>
      <h2 className="text-xl font-bold">Open a ticket</h2>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <label className="text-sm font-semibold">Subject
          <input className={fieldClass} name="subject" required minLength={4} maxLength={120} />
        </label>
        <label className="text-sm font-semibold">Category
          <select className={fieldClass} name="category">
            {supportCategories.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm font-semibold">Message
        <textarea className={fieldClass} name="body" rows={4} required maxLength={3000} aria-describedby="support-privacy" />
      </label>
      <p className="text-sm" id="support-privacy">Keep passwords, card details, and medical or identity documents out of your message.</p>
      {error && <Notice message={error} error />}
      <button className={buttonClass} disabled={busy}>{busy ? "Submitting…" : "Submit ticket"}</button>
    </form>
  );
}

export function SupportTickets({ staff = false }: { staff?: boolean }) {
  const { api, page } = supportPaths(staff);
  const [status, setStatus] = useState("");
  const [data, setData] = useState<SupportTicketPage | SupportQueue>();
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let current = true;
    const suffix = status ? `?status=${status}` : "";
    accountGet<SupportTicketPage | SupportQueue>(api + suffix)
      .then((result) => { if (current) setData(result); })
      .catch((cause: unknown) => { if (current) setError(errorMessage(cause)); });
    return () => { current = false; };
  }, [api, retry, status]);

  async function loadMore() {
    if (!data?.next) return;
    setLoadingMore(true);
    setError("");
    const query = new URLSearchParams({ after: data.next });
    if (status) query.set("status", status);
    try {
      const result = await accountGet<SupportTicketPage | SupportQueue>(`${api}?${query}`);
      setData({ ...result, tickets: [...data.tickets, ...result.tickets] });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <AccountShell title={staff ? "Support queue" : "Help and support"} wide={staff}>
      {!staff && <NewTicket />}
      {data && "unassigned" in data && (
        <dl className="grid gap-3 sm:grid-cols-3">
          {[["Open", data.open], ["Unassigned", data.unassigned], ["Resolved", data.resolved]].map(([label, value]) => (
            <div className={servicePanelClass} key={label}><dt>{label}</dt><dd className="text-2xl font-bold">{value}</dd></div>
          ))}
        </dl>
      )}
      <section className="space-y-4" aria-labelledby="ticket-list-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="ticket-list-title" className="text-xl font-bold">{staff ? "Tickets" : "My tickets"}</h2>
          <label className="text-sm font-semibold">Status
            <select className={fieldClass} value={status} disabled={loadingMore} onChange={(event) => {
              setStatus(event.target.value);
              setData(undefined);
              setError("");
            }}>
              <option value="">All statuses</option><option value="open">Open</option><option value="resolved">Resolved</option>
            </select>
          </label>
        </div>
        {error && <><Notice message={error} error /><button className={buttonClass} onClick={() => {
          setError(""); setData(undefined); setRetry((value) => value + 1);
        }}>Try again</button></>}
        {!data && !error && <p role="status">Loading tickets…</p>}
        {data?.tickets.length === 0 && <p>No tickets in this view.</p>}
        {!!data?.tickets.length && <ul className="divide-y divide-brand-200">
          {data.tickets.map((ticket) => (
            <li key={ticket.id} className="space-y-1 py-3">
              <Link className={`${linkClass} break-words`} href={`${page}/${ticket.id}`}>{ticket.subject}</Link>
              <p className="text-sm">
                {categoryLabels[ticket.category]} · {ticket.status === "open" ? "Open" : "Resolved"}
                {staff && ` · ${ticket.priority === "high" ? "High priority" : "Normal priority"} · ${ticket.assigneeName || "Unassigned"}`}
              </p>
            </li>
          ))}
        </ul>}
        {data?.next && <button className={buttonClass} disabled={loadingMore} onClick={loadMore}>{loadingMore ? "Loading…" : "Load more tickets"}</button>}
      </section>
    </AccountShell>
  );
}
