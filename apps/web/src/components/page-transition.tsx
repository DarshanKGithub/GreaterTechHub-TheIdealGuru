"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";

export function PageTransition() {
  const pathname = usePathname();
  const previousPath = useRef(pathname);

  useLayoutEffect(() => {
    if (pathname === previousPath.current) return;
    previousPath.current = pathname;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // App Router may retain hidden pages for history restoration.
    const content = [...document.querySelectorAll("main")].find((main) => main.getClientRects().length > 0);
    if (!content?.animate) return;

    const easing = getComputedStyle(document.documentElement).getPropertyValue("--motion-ease").trim();
    const animation = content.animate(
      [{ opacity: .94 }, { opacity: 1 }],
      { id: "page-arrival", duration: 240, easing: easing || "ease-out" },
    );

    return () => animation.cancel();
  }, [pathname]);

  return null;
}
