import type { Metadata } from "next";
import Link from "@/components/site-link";
import { ContactForm } from "./contact-form";
import styles from "./contact-us.module.css";

export const metadata: Metadata = {
  title: "Contact Us | The Ideal Guru",
  description: "Get in touch with The Ideal Guru for support, inquiries, and feedback.",
};

export default function ContactUsPage() {
  return (
    <main id="main-content" tabIndex={-1} className={styles.page}>
      <section className={styles.hero} aria-labelledby="contact-title">
        <div className={styles.heroCopy}>
          <p className={styles.kicker}><span /> Contact</p>
          <h1 id="contact-title">Let&apos;s start a <em>conversation.</em></h1>
          <p className={styles.heroLead}>Questions about learning, careers or partnerships? Our team is here to help.</p>
          <div className={styles.heroActions}>
            <a className={styles.heroButton} href="#contact-form">Send a message <span aria-hidden="true">↓</span></a>
            <a className={styles.heroSecondary} href="mailto:info@theidealguru.com">Email us <span aria-hidden="true">↗</span></a>
          </div>
        </div>
        <div className={styles.heroAside} aria-label="Contact options">
          <p>Prefer a direct conversation?</p>
          <a href="mailto:info@theidealguru.com">info@theidealguru.com</a>
        </div>
      </section>

      <section className={styles.contactLayout} aria-label="Contact information and form">
        <aside className={styles.contactDetails} aria-label="Office and email">
          <div className={styles.detailCard}>
            <p className={styles.sectionEyebrow}>Visit us</p>
            <h2>Our office</h2>
            <address className={styles.address}>
              Gobme Media and Events Pvt Ltd<br />
              410 Ganesh Nagar Part II,<br />
              East Delhi 110092
            </address>
          </div>
          <div className={styles.detailCard}>
            <p className={styles.sectionEyebrow}>Write to us</p>
            <h2>Email</h2>
            <a href="mailto:info@theidealguru.com" className={styles.email}>
              info@theidealguru.com
            </a>
          </div>
        </aside>

        <section className={styles.formPanel} id="contact-form" aria-labelledby="form-title">
          <div className={styles.formHeading}>
            <p className={styles.sectionEyebrow}>Message us</p>
            <h2 id="form-title">How can we help?</h2>
          </div>
          <ContactForm />
        </section>
      </section>

      <div className={styles.next}>
        <Link href="/">Back to home <span aria-hidden="true">↗</span></Link>
        <a href="#main-content">Back to top ↑</a>
      </div>
    </main>
  );
}