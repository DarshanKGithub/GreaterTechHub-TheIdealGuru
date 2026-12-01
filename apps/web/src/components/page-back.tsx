"use client";

import { useRouter } from "next/navigation";
import { startNavigationProgress } from "./navigation-progress";
import { SiteBrand } from "./site-brand";
import styles from "./page-back.module.css";

export function BackButton({ onBack }: { onBack?: () => void }) {
  const router = useRouter();

  function goBack() {
    onBack?.();
    const { navigation } = window as Window & { navigation?: {
      canGoBack: boolean;
      currentEntry: { index: number } | null;
      entries(): { url: string | null }[];
    } };

    // Navigation API history only includes contiguous same-origin pages.
    if (navigation?.canGoBack) {
      const previous = navigation.entries()[(navigation.currentEntry?.index ?? 0) - 1]?.url;
      if (previous) startNavigationProgress(previous);
      router.back();
      return;
    }

    if (!navigation && document.referrer) {
      const referrer = new URL(document.referrer);
      if (referrer.origin === window.location.origin && referrer.href !== window.location.href) {
        startNavigationProgress(referrer.href);
        router.replace(referrer.href);
        return;
      }
    }

    startNavigationProgress("/");
    router.replace("/");
  }

  return (
    <button className={styles.button} onClick={goBack} type="button" aria-label="Back">
      <span className={styles.arrow} aria-hidden="true" />
    </button>
  );
}

export function PageBack({ branded = false }: { branded?: boolean }) {
  return (
    <nav className={styles.bar} data-branded={branded} aria-label="Page navigation">
      <div className={styles.inner}>
        <BackButton />
        <SiteBrand />
      </div>
    </nav>
  );
}
