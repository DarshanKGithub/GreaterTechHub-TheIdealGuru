import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/components/site-link";
import { educationPhotography } from "@/components/education-photography";
import { HomepageAnnouncements } from "@/features/content/homepage-announcements";
import { HomepageEvents } from "@/features/content/homepage-events";
import { publicServiceGroups } from "@/lib/public-destinations";
import { FeaturedPrograms } from "./featured-programs";
import styles from "./home.module.css";

export const metadata: Metadata = {
  title: "The Ideal Guru | Learning, careers and student services",
  description: "Find courses, career counselling, internships, and admissions guidance for your next step in education or work.",
};

const membershipSteps = [
  ["Create your account", "Register and verify your email address."],
  ["Take the eligibility exam", "Complete the exam for your school or college membership track."],
  ["Review your membership", "See your plan, price, and any performance-based discount before payment."],
  ["Build your resume", "Save your first resume to finish onboarding and open your student dashboard."],
] as const;

const questions = [
  ["Can I browse before signing up?", "Yes. You can browse public courses, internships, and student services before creating an account."],
  ["How is my membership discount calculated?", "Any discount is based on your eligibility exam result. You can review your result and final membership price before paying."],
  ["Where can I get help choosing a course or career?", "Explore career counselling to see published sessions for students and parents."],
] as const;

export default function HomePage() {
  return (
    <main className={styles.home} id="main-content" tabIndex={-1}>
      <section className={`${styles.shell} ${styles.hero}`} aria-labelledby="home-title">
        <div className={styles.heroCopy}>
          <h1 id="home-title">Learn new skills.<br /><em>Plan what’s next.</em></h1>
          <p>Explore courses, career guidance, and student services for your next step in education or work.</p>
          <div className={styles.actions}>
            <Link className={styles.primary} href="#pathways">Explore programs <span aria-hidden="true">↓</span></Link>
            <Link className={styles.secondary} href="/register">Create an account</Link>
          </div>
        </div>
        <div className={styles.heroImage}>
          <Image src={educationPhotography.readingRoom.src} alt={educationPhotography.readingRoom.alt}
            fill preload sizes="(max-width: 700px) 94vw, (max-width: 1320px) 48vw, 650px" />
        </div>
      </section>

      <section className={`${styles.shell} ${styles.section}`} id="pathways" tabIndex={-1} aria-labelledby="pathways-title">
        <div className={styles.serviceHeading}>
          <h2 id="pathways-title">Explore our services</h2>
          <Link href="/services" className={styles.inline}>View all services <span aria-hidden="true">↗</span></Link>
        </div>
        <div className={styles.pathways}>
          {publicServiceGroups.map(({ id, label, links }, index) => (
            <article className={styles.pathway} id={id} key={id}>
              <div className={styles.pathwayHeading}><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><h3>{label}</h3></div>
              <ul>
                {links.map(([label, href]) => (
                  <li key={href}><Link href={href}>{label}<span aria-hidden="true">↗</span></Link></li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <FeaturedPrograms />
      <HomepageEvents className={`${styles.shell} ${styles.section}`} />
      <HomepageAnnouncements className={`${styles.shell} ${styles.section}`} />

      <section className={styles.membershipBand} id="membership" tabIndex={-1} aria-labelledby="membership-title">
        <div className={`${styles.shell} ${styles.membership}`}>
          <div>
            <h2 id="membership-title">How student membership works</h2>
            <p>Start with an eligibility exam. Your result determines whether you receive a discount on membership.</p>
            <Link href="/register" className={styles.inline}>Start registration <span aria-hidden="true">↗</span></Link>
          </div>
          <ol>
            {membershipSteps.map(([title, description]) => <li key={title}><h3>{title}</h3><p>{description}</p></li>)}
          </ol>
        </div>
      </section>

      <section className={`${styles.shell} ${styles.section} ${styles.talent}`} aria-labelledby="talent-title">
        <div className={styles.talentPhoto}>
          <Image src={educationPhotography.workspace.src} alt={educationPhotography.workspace.alt}
            fill sizes="(max-width: 700px) 94vw, 600px" />
          <span className={styles.photoLabel}>Student competitions</span>
        </div>
        <div className={styles.talentContent}>
          <p className={styles.talentEyebrow}>Discover what students can achieve</p>
          <h2 id="talent-title">Talent Hunt</h2>
          <p>Explore student competitions and review eligibility, entry fees, and exam dates in each published listing.</p>
          <Link href="/learning?subject=talent-hunt" className={styles.talentLink}>Explore competitions <span aria-hidden="true">↗</span></Link>
        </div>
      </section>

      <section className={`${styles.shell} ${styles.section} ${styles.faq}`} aria-labelledby="faq-title">
        <div>
          <h2 id="faq-title">Frequently asked questions</h2>
          <Link href="/policies/support" className={styles.inline}>Find support <span aria-hidden="true">↗</span></Link>
        </div>
        <div>
          {questions.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
        </div>
      </section>

      <section className={`${styles.shell} ${styles.final}`} aria-labelledby="register-title">
        <div>
          <h2 id="register-title">Start with a student account</h2>
          <p>Register to take the eligibility exam and begin membership onboarding.</p>
        </div>
        <Link className={styles.primary} href="/register">Create an account <span aria-hidden="true">↗</span></Link>
      </section>
    </main>
  );
}
