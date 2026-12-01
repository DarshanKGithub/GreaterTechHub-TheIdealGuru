"use client";

import Link from "@/components/site-link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BackButton } from "./page-back";
import { SiteBrand } from "./site-brand";
import styles from "./public-header.module.css";

const publicNavSections = [
  { label: "Learning", href: "/learning", section: "#learning" },
  { label: "Careers", href: "/career-counselling", section: "#careers" },
  { label: "Admissions", href: "/study-abroad", section: "#admissions" },
] as const;

export function PublicHeader() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  const isHome = pathname === "/";

  useEffect(() => {
    if (!isOpen) return;

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      toggle.current?.focus();
    }

    function dismissOnOutsidePress(event: PointerEvent) {
      if (event.target instanceof Node && !header.current?.contains(event.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("keydown", dismissOnEscape);
    document.addEventListener("pointerdown", dismissOnOutsidePress);
    return () => {
      document.removeEventListener("keydown", dismissOnEscape);
      document.removeEventListener("pointerdown", dismissOnOutsidePress);
    };
  }, [isOpen]);

  function closeMenu() {
    setIsOpen(false);
  }

  return (
    <header ref={header} className={styles.header} role="banner">
      <Link
        href="#main-content"
        className={styles.skipLink}
        onNavigate={() => document.getElementById("main-content")?.focus({ preventScroll: true })}
      >
        Skip to content
      </Link>
      <div className={`${styles.shell} ${styles.headerInner}`}>
        <div className={styles.leading}>
          {!isHome && <BackButton onBack={closeMenu} />}
          <SiteBrand />
        </div>

        <nav className={styles.navigation} aria-label="Main navigation">
          {publicNavSections.map(({ label, href, section }) => (
            <Link
              key={href}
              href={isHome ? section : href}
              className={`${styles.navLink} ${pathname === href ? styles.active : ""}`}
              onClick={closeMenu}
            >
              {label}
            </Link>
          ))}
        </nav>

        <div className={styles.actions}>
          <div className={styles.accountLinks}>
            <Link href="/login" className={styles.signIn} onClick={closeMenu}>Sign in</Link>
            <Link href="/register" className={styles.headerButton} onClick={closeMenu}>
              Get started
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </Link>
          </div>

        </div>

        <button
          ref={toggle}
          type="button"
          className={styles.menuToggle}
          aria-label={isOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={isOpen}
          aria-controls="public-mobile-navigation"
          onClick={() => setIsOpen((open) => !open)}
        >
          <span className={styles.menuIcon} aria-hidden="true"><span /><span /><span /></span>
        </button>
      </div>

      <nav
        id="public-mobile-navigation"
        className={styles.mobilePanel}
        aria-label="Main navigation"
        data-open={isOpen}
        inert={!isOpen}
      >
        <div className={`${styles.shell} ${styles.mobilePanelInner}`}>
          <div className={styles.mobileLinks}>
            {publicNavSections.map(({ label, href, section }) => (
              <Link key={href} href={isHome ? section : href} onClick={closeMenu}>{label}</Link>
            ))}
          </div>
          <div className={styles.mobileAccount}>
            <Link href="/login" onClick={closeMenu}>Sign in</Link>
            <Link href="/register" onClick={closeMenu}>Get started</Link>
          </div>
        </div>
      </nav>

      </header>
  );
}
