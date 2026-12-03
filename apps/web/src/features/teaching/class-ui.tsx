"use client";

import type { ClassSummary } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { linkClass, Notice } from "@/components/account-ui";
import { dashboardPanel } from "@/components/dashboard-ui";
import { accountGet, ApiRequestError, errorMessage } from "@/lib/auth-api";

export const formText = (fields: FormData, key: string) => String(fields.get(key) ?? "");

export function useClassData<T>(path: string) {
  const router = useRouter();
  const [record, setRecord] = useState<{ path: string; data: T }>();
  const [error, setError] = useState<{ path: string; message: string }>();
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    accountGet<T>(path).then((data) => {
      if (current) {
        setRecord({ path, data });
        setError(undefined);
      }
    }).catch((cause: unknown) => {
      if (!current) return;
      if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
      else {
        setRecord(undefined);
        setError({ path, message: errorMessage(cause) });
      }
    });
    return () => { current = false; };
  }, [path, revision, router]);

  async function run(action: () => Promise<unknown>, message: string, clear?: HTMLFormElement) {
    setBusy(true);
    setNotice(undefined);
    try {
      await action();
      clear?.reset();
      setNotice({ message });
      setRevision((value) => value + 1);
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.status === 401) router.replace("/login");
      else {
        setNotice({ message: errorMessage(cause), error: true });
        if (cause instanceof ApiRequestError && ["CLASS_NOT_FOUND", "CLASS_STUDENT_NOT_FOUND"].includes(cause.code)) {
          setRecord(undefined);
          setRevision((value) => value + 1);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  const data = record?.path === path ? record.data : undefined;
  const loadError = error?.path === path ? error.message : undefined;
  function retry() {
    setError(undefined);
    setRevision((value) => value + 1);
  }
  return { data, lastData: record?.data, loadError, notice, busy, run, retry };
}

export function ClassFeedback({ loading, loadError, notice }: {
  loading: boolean; loadError?: string; notice?: { message: string; error?: boolean };
}) {
  return <>
    {notice && <Notice {...notice} />}
    {loadError && <Notice message={loadError} error />}
    {loading && !loadError && <p role="status">Loading classes…</p>}
  </>;
}

export function ClassList({ classes, base, empty }: {
  classes: (Omit<ClassSummary, "studentCount"> & { studentCount?: number })[]; base: string; empty: string;
}) {
  if (!classes.length) return <p className={dashboardPanel}>{empty}</p>;
  return <ul className="grid gap-4 md:grid-cols-2">
    {classes.map(({ id, title, teacher, studentCount }) => (
      <li className={dashboardPanel} key={id}>
        <Link className={`${linkClass} break-words text-lg`} href={`${base}/${id}`}>{title}</Link>
        <p className="mt-2 break-words text-sm text-slate-600">{teacher.name}
          {studentCount !== undefined && ` · ${studentCount} ${studentCount === 1 ? "student" : "students"}`}
        </p>
      </li>
    ))}
  </ul>;
}
