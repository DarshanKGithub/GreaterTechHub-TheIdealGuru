import type { ReactNode } from "react";
import { PublicHeader } from "@/components/public-header";
import { PublicFooter } from "@/components/public-footer";
import styles from "@/components/public-layout.module.css";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.layout}>
      <PublicHeader />
      {children}
      <PublicFooter />
    </div>
  );
}
