import Link from "@/components/site-link";
import { policyLinks } from "@/features/policies/policy-drafts";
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
    label: "Student Services",
    links: [
      ["Study in India", "/study-in-india"],
      ["Study abroad", "/study-abroad"],
      ["Education visa", "/education-visa"],
    ],
  },
  {
    label: "Policies and support",
    links: policyLinks.map(({ policy, label }) => [label, `/policies/${policy}`] as const),
  },
] as const;

export function PublicFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.shell + " " + styles.footerGrid}>
        <div className={styles.footerBrand}>
          <SiteBrand />
          <p className={styles.credit}>Education, career guidance, and student support for every next step.</p>
          <address className={styles.companyAddress}>
            <strong>Gobme Media and Events Pvt Ltd</strong>
            <span>410 Ganesh Nagar Part II, East Delhi 110092</span>
          </address>
          <Link href="/about-us" className={styles.footerLink}>
            About us <span className={styles.diagonalArrow} aria-hidden="true" />
          </Link>
          <Link href="/inspiration" className={styles.footerLink}>
            Inspiration <span className={styles.diagonalArrow} aria-hidden="true" />
          </Link>
          <Link href="/certificates/verify" className={styles.footerLink}>
            Verify a certificate <span className={styles.diagonalArrow} aria-hidden="true" />
          </Link>
        </div>

        <nav className={styles.footerNavigation} aria-label="Footer links">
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
      <div className={styles.footerBottom}>
        <div className={styles.shell + " " + styles.footerBottomInner}>
          <p>© The Ideal Guru</p>
          <p>By GreaterTechHub</p>
        </div>
      </div>
    </footer>
  );
}
