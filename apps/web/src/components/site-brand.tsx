import Image from "next/image";
import Link from "@/components/site-link";
import styles from "./site-brand.module.css";

export function SiteBrand() {
  return (
    <Link href="/" className={styles.brand}>
      <Image
        src="/images/The ideal guru logo.png"
        alt="The Ideal Guru"
        className={styles.logo}
        width={6399}
        height={2131}
        unoptimized
        priority
      />
    </Link>
  );
}
