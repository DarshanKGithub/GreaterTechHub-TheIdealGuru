"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "@/components/site-link";
import { publicDestinations, publicServiceGroups } from "@/lib/public-destinations";
import { BackButton } from "./page-back";
import { SiteBrand } from "./site-brand";
import styles from "./public-header.module.css";

export function PublicHeader() {
  const pathname = usePathname();
  return <PublicNavigation key={pathname} pathname={pathname} />;
}

function PublicNavigation({ pathname }: { pathname: string }) {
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
          {pathname !== "/" && <BackButton onBack={closeMenu} />}
          <SiteBrand />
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
          <div className={`${styles.group} ${styles.servicesGroup}`}>
            <button type="button" className={styles.navLink} id="public-trigger-services"
              aria-expanded={expanded === "services"} aria-controls="public-links-services"
              onClick={() => setExpanded(expanded === "services" ? null : "services")}>
              Services<span className={styles.chevron} aria-hidden="true" />
            </button>
            <div className={`${styles.dropdown} ${styles.servicesDropdown}`} id="public-links-services" hidden={expanded !== "services"}>
              <Link href="/services" className={styles.allServices} onClick={closeMenu}>All services</Link>
              <div className={styles.serviceColumns}>
                {publicServiceGroups.map(({ label, links }) => (
                  <div key={label}>
                    <p className={styles.serviceLabel}>{label}</p>
                    <ul aria-label={label}>
                      {links.map(([name, href]) => <li key={href}><Link href={href} onClick={closeMenu}>{name}</Link></li>)}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <Link href="/student-registration" className={styles.navLink} onClick={closeMenu}>Student Registration</Link>
          <Link href="/#membership" className={styles.navLink} onClick={closeMenu}>Membership</Link>
          <Link href="/about-us" className={styles.navLink} aria-current={pathname === "/about-us" ? "page" : undefined} onClick={closeMenu}>About us</Link>
          <Link href="/inspiration" className={styles.navLink} aria-current={pathname === "/inspiration" ? "page" : undefined} onClick={closeMenu}>Inspiration</Link>
          <Link href="/contact-us" className={styles.navLink} aria-current={pathname === "/contact-us" ? "page" : undefined} onClick={closeMenu}>Contact us</Link>
        </nav>
        <div className={styles.actions}>
          <Link href="/login" className={styles.signIn} onClick={closeMenu}>Sign in</Link>
          <Link href="/register" className={styles.register} onClick={closeMenu}>Create an account</Link>
        </div>
      </div>
    </header>
  );
}
