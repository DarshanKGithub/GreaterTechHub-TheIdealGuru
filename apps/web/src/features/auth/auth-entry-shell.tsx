import Image from "next/image";
import type { ReactNode } from "react";
import { educationPhotography } from "@/components/education-photography";
import styles from "./auth-entry.module.css";

const images = {
  reading: educationPhotography.readingRoom,
  study: educationPhotography.libraryShelves,
};

export function AuthEntryShell({ title, artwork, screen, children }: {
  title: string;
  artwork: keyof typeof images;
  screen?: string;
  children: ReactNode;
}) {
  return (
    <main className={styles.entry} data-screen={screen}>
      <section className={styles.panel} aria-labelledby="auth-title">
        <div className={styles.content}>
          {(screen === "login" || screen === "register") && <p className={styles.eyebrow}>{screen === "register" ? "Join The Ideal Guru" : "The Ideal Guru account"}</p>}
          <h1 id="auth-title">{title}</h1>
          {children}
        </div>
      </section>
      <div className={styles.visual} data-artwork={artwork} aria-hidden="true">
        <Image
          src={images[artwork].src}
          alt=""
          fill
          sizes="(max-width: 760px) 1px, 53vw"
        />
      </div>
    </main>
  );
}
