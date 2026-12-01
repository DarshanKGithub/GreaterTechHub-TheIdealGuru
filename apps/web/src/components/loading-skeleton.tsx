import type { ReactNode } from "react";
import styles from "./loading-skeleton.module.css";

export function LoadingSkeleton({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="sr-only" role="status">{label}</p>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

export function Skeleton({ className }: { className: string }) {
  return <div className={styles.shape + " " + className} />;
}
