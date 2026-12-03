"use client";

import Link from "@/components/site-link";
import { SiteBrand } from "@/components/site-brand";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Notice } from "@/components/account-ui";
import { errorMessage, mutate } from "@/lib/auth-api";
import styles from "./dashboard-navbar.module.css";

export function DashboardNavbar({ accountLabel, name, leading }: { accountLabel: string; name?: string; leading?: ReactNode }) {
  const router = useRouter();
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const initials = name?.trim().split(/\s+/).slice(0, 2)
    .map((part) => Array.from(part)[0]).join("").toLocaleUpperCase();

  async function signOut() {
    setSigningOut(true);
    setError("");
    try {
      await mutate("/auth/logout");
      router.replace("/login");
    } catch (cause) {
      setError(errorMessage(cause));
      setSigningOut(false);
    }
  }

  return (
    <header className={styles.topBar}>
      <div className={styles.topBarInner}>
        {leading ?? <SiteBrand />}
        <nav aria-label={accountLabel}>
          <details ref={menu} className={styles.accountMenu} onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }} onKeyDown={(event) => {
            if (event.key !== "Escape" || !event.currentTarget.open) return;
            event.currentTarget.open = false;
            trigger.current?.focus();
          }}>
            <summary ref={trigger} className={styles.accountTrigger}>
              <span className={styles.avatar} aria-hidden="true">
                {initials || (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                    <circle cx="12" cy="7" r="3.5" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" />
                  </svg>
                )}
              </span>
              <span className={styles.accountName}>{name || "Account"}</span>
              <span className={styles.chevron} aria-hidden="true" />
            </summary>
            <div className={styles.accountOptions}>
              <Link href="/dashboard/settings" onClick={() => { if (menu.current) menu.current.open = false; }}>Settings</Link>
              <Link href="/dashboard/notifications" onClick={() => { if (menu.current) menu.current.open = false; }}>Notifications</Link>
              <Link href="/dashboard/support" onClick={() => { if (menu.current) menu.current.open = false; }}>Help and support</Link>
              <button type="button" disabled={signingOut} onClick={() => void signOut()}>
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
          </details>
        </nav>
      </div>
      {error && <div className={styles.accountNotice}><Notice error message={error} /></div>}
    </header>
  );
}
