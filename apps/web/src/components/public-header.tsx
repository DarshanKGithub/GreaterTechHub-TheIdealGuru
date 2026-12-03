"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "@/components/site-link";
import { publicDestinations } from "@/lib/public-destinations";
import { BackButton } from "./page-back";
import { SiteBrand } from "./site-brand";
import styles from "./public-header.module.css";

export function PublicHeader() {
  const pathname = usePathname();
  return <PublicNavigation key={pathname} isHome={pathname === "/"} />;
}

function PublicNavigation({ isHome }: { isHome: boolean }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  function closeMenu() {
    setMobileOpen(false);
    setExpanded(null);
  }

  useEffect(() => {
    if (!mobileOpen && !expanded) return;

    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (expanded) {
        setExpanded(null);
        document.getElementById(`public-trigger-${expanded}`)?.focus();
      } else {
        setMobileOpen(false);
        toggle.current?.focus();
      }
    }

    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !header.current?.contains(event.target)) closeMenu();
    }

    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", outside);
    };
  }, [expanded, mobileOpen]);

  return (
    <header ref={header} className={styles.header} onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) closeMenu();
    }}>
      <Link href="#main-content" className={styles.skipLink}
        onNavigate={() => document.getElementById("main-content")?.focus({ preventScroll: true })}>
        Skip to content
      </Link>
      <div className={styles.shell}>
        <div className={styles.leading}>
          <SiteBrand />
          {!isHome && <BackButton onBack={closeMenu} />}
        </div>
        <button ref={toggle} type="button" className={styles.toggle}
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileOpen} aria-controls="public-navigation"
          onClick={() => { setMobileOpen(!mobileOpen); setExpanded(null); }}>
          <span className={styles.menuIcon} aria-hidden="true"><span /></span>
        </button>
        <nav id="public-navigation" className={styles.navigation} data-open={mobileOpen} aria-label="Main navigation">
          {publicDestinations.map(({ id, label, links }) => (
            <div className={styles.group} key={id}>
              <button type="button" className={styles.navLink} id={`public-trigger-${id}`}
                aria-expanded={expanded === id} aria-controls={`public-links-${id}`}
                onClick={() => setExpanded(expanded === id ? null : id)}>
                {label}<span className={styles.chevron} aria-hidden="true" />
              </button>
              <ul className={styles.dropdown} id={`public-links-${id}`} hidden={expanded !== id}>
                {links.map(([name, href]) => <li key={href}><Link href={href} onClick={closeMenu}>{name}</Link></li>)}
              </ul>
            </div>
          ))}
          <Link href="/#membership" className={styles.navLink} onClick={closeMenu}>Membership</Link>
        </nav>
        <div className={styles.actions}>
          <Link href="/login" className={styles.signIn} onClick={closeMenu}>Sign in</Link>
          <Link href="/register" className={styles.register} onClick={closeMenu}>Create an account</Link>
        </div>
      </div>
    </header>
  );
}
