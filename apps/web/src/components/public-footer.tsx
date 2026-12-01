import Link from "@/components/site-link";
import { SiteBrand } from "./site-brand";
import styles from "./public-footer.module.css";

const footerGroups = [
  {
    label: "Learning",
    links: [
      ["Course catalog", "/learning"],
      ["My learning", "/learning/my"],
    ],
  },
  {
    label: "Careers",
    links: [
      ["Career counselling", "/career-counselling"],
      ["Internships", "/internships"],
      ["Job information", "/job-information"],
      ["Job application packages", "/job-applications"],
    ],
  },
  {
    label: "Admissions",
    links: [
      ["Study in India", "/study-in-india"],
      ["Study abroad", "/study-abroad"],
      ["Education visa", "/education-visa"],
    ],
  },
] as const;

export function PublicFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.shell + " " + styles.footerGrid}>
        <div className={styles.footerBrand}>
          <SiteBrand />
          <Link href="/certificates/verify" className={styles.footerLink}>
            Verify a certificate <span className={styles.diagonalArrow} aria-hidden="true" />
          </Link>
        </div>

        <nav className={styles.footerNavigation} aria-label="Footer service links">
          {footerGroups.map(({ label, links }) => (
            <div key={label} className={styles.footerGroup}>
              <h2>{label}</h2>
              <ul>
                {links.map(([name, href]) => (
                  <li key={href}><Link href={href}>{name}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </footer>
  );
}
