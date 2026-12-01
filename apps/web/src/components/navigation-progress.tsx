"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "./navigation-progress.module.css";

const startEvent = "ideal-guru:navigation-start";
const finishDuration = 220;
const navigationTimeout = 30000;

function routeKey(pathname: string, search: string) {
  return pathname + "?" + search;
}

export function startNavigationProgress(href: string) {
  const current = new URL(window.location.href);
  const target = new URL(href, current);
  if (target.origin !== current.origin
    || routeKey(target.pathname, target.searchParams.toString()) === routeKey(current.pathname, current.searchParams.toString())) return;

  window.dispatchEvent(new Event(startEvent));
}

export function NavigationProgress() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() ?? "";
  const [phase, setPhase] = useState<"idle" | "loading" | "complete">("idle");
  const origin = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    function reset() {
      window.clearTimeout(timer.current);
      origin.current = null;
      setPhase("idle");
    }

    function start() {
      window.clearTimeout(timer.current);
      const current = new URL(window.location.href);
      origin.current = routeKey(current.pathname, current.searchParams.toString());
      setPhase("loading");
      timer.current = window.setTimeout(reset, navigationTimeout);
    }

    function restore(event: PageTransitionEvent) {
      if (event.persisted) reset();
    }

    window.addEventListener(startEvent, start);
    window.addEventListener("pageshow", restore);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener(startEvent, start);
      window.removeEventListener("pageshow", restore);
    };
  }, []);

  useEffect(() => {
    if (origin.current === null || origin.current === routeKey(pathname, search)) return;

    origin.current = null;
    window.clearTimeout(timer.current);
    setPhase("complete");
    timer.current = window.setTimeout(() => setPhase("idle"), finishDuration);
  }, [pathname, search]);

  if (phase === "idle") return null;

  return (
    <div
      aria-hidden={phase === "complete" ? true : undefined}
      aria-label="Loading page"
      role="progressbar"
      className={styles.bar}
      data-phase={phase}
    />
  );
}
