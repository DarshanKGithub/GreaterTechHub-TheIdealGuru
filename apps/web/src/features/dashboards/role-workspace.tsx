"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { DashboardNavbar } from "@/components/dashboard-navbar";
import { SiteBrand } from "@/components/site-brand";
import Link from "@/components/site-link";
import styles from "./role-workspace.module.css";

export type NavigationGroup = { label: string; links: readonly (readonly [label: string, href: string])[] };
export const accountNavigation = {
  label: "Account & Support",
  links: [
    ["Settings", "/dashboard/settings"],
    ["Notifications", "/dashboard/notifications"],
    ["Help and support", "/dashboard/support"],
  ],
} as const;

export function matchesSection(path: string, href: string) {
  return path === href || path.startsWith(`${href}/`);
}

export function RoleWorkspace({ children, account, role, root, groups }: {
  children: ReactNode; account?: { name: string }; role: "Student" | "Teacher" | "Super Admin"; root: string; groups: NavigationGroup[];
}) {
  const path = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const viewport = window.matchMedia("(min-width: 901px)");
    function closeOnDesktop() {
      if (viewport.matches) drawer.current?.close();
    }
    viewport.addEventListener("change", closeOnDesktop);
    return () => viewport.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => { drawer.current?.close(); }, [path]);

  function navigation() {
    return (
      <nav className={styles.navigation} aria-label={`${role} navigation`}>
        <Link href={root} className={styles.sideLink} aria-current={path === root ? "page" : undefined}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z" />
          </svg>
          {role === "Super Admin" ? "Super Admin dashboard" : "Overview"}
        </Link>
        {groups.map(({ label, links }) => (
          <div className={styles.group} key={label}>
            <p>{label}</p>
            <ul>
              {links.map(([name, href]) => (
                <li key={href}>
                  <Link href={href} className={styles.sideLink}
                    aria-current={path === href ? "page" :
                      matchesSection(path, href) && !root.startsWith(`${href}/`) ? "location" : undefined}>{name}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    );
  }

  return (
    <div className={styles.workspace}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}><SiteBrand /></div>
        {navigation()}
      </aside>
      <div className={styles.body}>
        <DashboardNavbar accountLabel={`${role} account`} name={account?.name} leading={
          <div className={styles.leading}>
            <button ref={toggle} className={styles.menuButton} type="button" aria-haspopup="dialog"
              aria-controls="role-drawer" onClick={() => drawer.current?.showModal()}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
              {role} menu
            </button>
            <span className={styles.roleLabel}>{role} workspace</span>
          </div>
        } />
        <div className={styles.content}>{children}</div>
      </div>
      <dialog id="role-drawer" ref={drawer} className={styles.drawer} aria-label={`${role} menu`} onClose={() => toggle.current?.focus()}
        onClick={(event) => {
          if (event.target === event.currentTarget || (event.target instanceof Element && event.target.closest("a[href]"))) {
            drawer.current?.close();
          }
        }}>
        <div className={styles.drawerInner}>
          <div className={styles.drawerHeader}>
            <SiteBrand />
            <button className={styles.close} type="button" aria-label="Close menu" onClick={() => drawer.current?.close()}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          {navigation()}
        </div>
      </dialog>
    </div>
  );
}
