import Link from "@/components/site-link";
import styles from "./site-brand.module.css";

export function SiteBrand() {
  return (
    <Link href="/" className={styles.brand}>
      <span className={styles.mark} aria-hidden="true"><span /></span>
      The Ideal Guru
    </Link>
  );
}
