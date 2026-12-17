"use client";

import { useState, type FormEvent } from "react";
import { buttonClass, fieldClass, Notice } from "@/components/account-ui";
import { errorMessage, publicMutation } from "@/lib/auth-api";

type RegistrationReceipt = { registrationNo: number; createdAt: string };

export function StudentRegistrationForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<RegistrationReceipt>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    setError("");
    const fields = new FormData(form);
    const values = Object.fromEntries(fields.entries());
    try {
      const result = await publicMutation<RegistrationReceipt>("/student-registrations", {
        ...values,
        consent: fields.get("consent") === "on",
      });
      setReceipt(result);
      form.reset();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  if (receipt) return <section className="site-card rounded-2xl border border-brand-200 bg-white p-6 shadow-sm sm:p-8" role="status">
    <p className="text-sm font-semibold uppercase tracking-wide text-brand-700">Registration received</p>
    <h2 className="mt-2 text-2xl font-bold text-brand-900">You’re registered</h2>
    <p className="mt-2 text-slate-700">Please save your registration number for the program.</p>
    <p className="mt-4 inline-block rounded-lg bg-brand-50 px-4 py-3 font-mono text-xl font-bold text-brand-900">
      TIG-{String(receipt.registrationNo).padStart(5, "0")}
    </p>
    <button className={`${buttonClass} mt-5 block`} onClick={() => setReceipt(undefined)}>Register another student</button>
  </section>;

  return <form onSubmit={submit} className="site-card grid gap-5 rounded-2xl border border-brand-200 bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-8">
    {error && <div className="sm:col-span-2"><Notice error message={error} /></div>}
    <label className="text-sm font-semibold text-slate-800">Program name
      <input className={fieldClass} name="programName" autoComplete="off" minLength={2} maxLength={160} required />
    </label>
    <label className="text-sm font-semibold text-slate-800">Student’s full name
      <input className={fieldClass} name="studentName" autoComplete="name" minLength={2} maxLength={160} required />
    </label>
    <label className="text-sm font-semibold text-slate-800">Class or course
      <input className={fieldClass} name="classCourse" maxLength={120} required />
    </label>
    <label className="text-sm font-semibold text-slate-800">School or college
      <input className={fieldClass} name="institution" autoComplete="organization" minLength={2} maxLength={200} required />
    </label>
    <label className="text-sm font-semibold text-slate-800">Student phone
      <input className={fieldClass} name="phone" type="tel" autoComplete="tel" minLength={7} maxLength={24} required />
    </label>
    <label className="text-sm font-semibold text-slate-800">Email (optional)
      <input className={fieldClass} name="email" type="email" autoComplete="email" maxLength={254} />
    </label>
    <label className="text-sm font-semibold text-slate-800">Parent or guardian name (optional)
      <input className={fieldClass} name="guardianName" autoComplete="off" maxLength={160} />
    </label>
    <label className="text-sm font-semibold text-slate-800">Parent or guardian phone (optional)
      <input className={fieldClass} name="guardianPhone" type="tel" autoComplete="off" maxLength={24} />
    </label>
    <label className="text-sm font-semibold text-slate-800 sm:col-span-2">City (optional)
      <input className={fieldClass} name="city" autoComplete="address-level2" maxLength={120} />
    </label>
    <label className="flex items-start gap-3 text-sm leading-6 text-slate-700 sm:col-span-2">
      <input className="mt-1 size-4 accent-brand-700" name="consent" type="checkbox" required />
      <span>I confirm that these details are correct and that I am permitted to provide them for this program registration.</span>
    </label>
    <div className="sm:col-span-2">
      <button className={buttonClass} type="submit" disabled={pending}>
        {pending ? "Submitting registration…" : "Submit registration"}
      </button>
    </div>
  </form>;
}
