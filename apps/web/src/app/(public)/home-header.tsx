"use client";

import Link from "@/components/site-link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./home.module.css";

const sections = [
  { label: "Learning", href: "#learning" },
  { label: "Careers", href: "#careers" },
  { label: "Admissions", href: "#admissions" },
];

function SectionLinks({ onSelect }: { onSelect?: () => void }) {
  return sections.map(({ label, href }) => (
    <a key={href} href={href} onClick={onSelect}>{label}</a>
  ));
}

function AccountLinks({ onSelect }: { onSelect?: () => void }) {
  return (
    <div className={styles.account}>
      <Link href="/login" className={styles.signIn} onClick={onSelect}>Sign in</Link>
      <Link href="/register" className={styles.headerButton} onClick={onSelect}>
        Get started <span className={styles.diagonalArrow} aria-hidden="true" />
      </Link>
    </div>
  );
}

export function HomeHeader({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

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
    <header ref={header} className={styles.header}>
      <div className={`${styles.shell} ${styles.headerInner}`}>
        {children}
        <nav className={styles.navigation} aria-label="Main navigation">
          <SectionLinks />
        </nav>
        <AccountLinks />
        <button
          ref={toggle}
          type="button"
          className={styles.menuToggle}
          aria-label={isOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={isOpen}
          aria-controls="home-mobile-navigation"
          onClick={() => setIsOpen((open) => !open)}
        >
          <span className={styles.menuIcon} aria-hidden="true"><span /><span /><span /></span>
        </button>
      </div>
      <nav
        id="home-mobile-navigation"
        className={styles.mobilePanel}
        aria-label="Main navigation"
        data-open={isOpen}
        inert={!isOpen}
      >
        <div className={`${styles.shell} ${styles.mobilePanelInner}`}>
          <div className={styles.mobileLinks}><SectionLinks onSelect={closeMenu} /></div>
          <AccountLinks onSelect={closeMenu} />
        </div>
      </nav>
    </header>
  );
}
