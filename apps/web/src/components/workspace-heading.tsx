import Image from "next/image";
import { educationPhotography } from "./education-photography";
import styles from "./workspace.module.css";

export type WorkspaceIntro = {
  description: string;
  photo: keyof typeof educationPhotography;
};

export function WorkspaceHeading({ title, intro, compact }: { title: string; intro?: WorkspaceIntro; compact?: boolean }) {
  return (
    <header className={styles.heading} data-photo={intro?.photo} data-compact={compact}>
      <div className={styles.headingCopy}>
        <h1>{title}</h1>
        {intro && <p>{intro.description}</p>}
      </div>
      {intro && (
        <div className={styles.headingImage} aria-hidden="true">
          <Image src={educationPhotography[intro.photo].src} alt="" fill sizes="(max-width: 640px) 1px, (max-width: 1200px) 40vw, 470px" />
        </div>
      )}
    </header>
  );
}
