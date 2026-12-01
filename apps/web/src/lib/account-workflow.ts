"use client";

import { useEffect, useState, type FormEvent } from "react";
import { errorMessage } from "./auth-api";

export function useAccountData<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    load().then((result) => { if (current) setData(result); })
      .catch((cause: unknown) => { if (current) setError(errorMessage(cause)); });
    return () => { current = false; };
  }, [load]);
  async function refresh() {
    setData(await load());
    setError("");
  }
  return { data, refresh, error };
}

export function useAccountAction(refresh?: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  async function run(action: () => Promise<unknown>, message?: string, form?: HTMLFormElement) {
    setBusy(true);
    setNotice(undefined);
    try {
      await action();
      form?.reset();
      await refresh?.();
      if (message) setNotice({ message });
    } catch (cause) {
      setNotice({ message: errorMessage(cause), error: true });
    } finally {
      setBusy(false);
    }
  }
  return { busy, notice, run };
}

export function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
}
