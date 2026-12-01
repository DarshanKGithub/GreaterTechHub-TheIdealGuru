import Image from "next/image";
import Link from "@/components/site-link";
import { educationPhotography } from "@/components/education-photography";
import styles from "./home.module.css";

const quickLinks = [
  { label: "Courses", href: "/learning", icon: "book" },
  { label: "Internships", href: "/internships", icon: "briefcase" },
  { label: "Find jobs", href: "/job-information", icon: "search" },
  { label: "Study abroad", href: "/study-abroad", icon: "globe" },
] as const;

const pathways = [
  {
    id: "careers",
    label: "Careers",
    icon: "briefcase",
    title: "Careers & internships",
    description: "Get practical advice, build work experience, and find your next role.",
    links: [
      ["Career counselling", "/career-counselling"],
      ["Internships", "/internships"],
      ["Job information", "/job-information"],
      ["Job application packages", "/job-applications"],
    ],
  },
  {
    id: "admissions",
    label: "Admissions",
    icon: "globe",
    title: "College & admissions",
    description: "Compare where to study and find support with the application process.",
    links: [
      ["Study in India", "/study-in-india"],
      ["Study abroad", "/study-abroad"],
      ["Education visa", "/education-visa"],
    ],
  },
] as const;

function Arrow({ diagonal = false }: { diagonal?: boolean }) {
  return <span className={diagonal ? styles.diagonalArrow : styles.arrow} aria-hidden="true" />;
}

function Icon({ name }: { name: "book" | "briefcase" | "search" | "globe" | "compass" }) {
  return <span className={styles.icon} data-icon={name} aria-hidden="true"><span /></span>;
}

export default function HomePage() {
  return (
    <div className={styles.home}>
      <main id="main-content" tabIndex={-1}>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={`${styles.shell} ${styles.heroInner}`}>
            <div className={styles.heroCopy}>
              <p className={styles.eyebrow}>Education & career guidance</p>
              <h1 id="hero-title">Your future<br /><span>starts here.</span></h1>
              <p className={styles.intro}>
                Find courses, internships, and guidance for your next step in education or work.
              </p>
              <div className={styles.heroActions}>
                <Link href="#pathways" className={styles.primaryButton}>Explore pathways <Arrow /></Link>
                <Link href="/register" className={styles.textButton}>Create an account <Arrow diagonal /></Link>
              </div>
            </div>

            <div className={styles.heroVisual}>
              <div className={styles.heroPhoto}>
                <Image
                  src={educationPhotography.campus.src}
                  alt={educationPhotography.campus.alt}
                  fill
                  sizes="(max-width: 760px) 92vw, (max-width: 1280px) 42vw, 530px"
                  className={styles.heroImage}
                  preload
                />
              </div>
              <Link href="/career-counselling" className={styles.photoLink}>
                <Icon name="compass" />
                <span><strong>Career counselling</strong><small>Find a direction that fits you</small></span>
                <Arrow diagonal />
              </Link>
            </div>
          </div>
        </section>

        <nav className={`${styles.shell} ${styles.quickLinks}`} aria-label="Popular destinations">
          {quickLinks.map(({ label, href, icon }) => (
            <Link key={href} href={href}><Icon name={icon} /><span>{label}</span><Arrow diagonal /></Link>
          ))}
        </nav>

        <section className={`${styles.shell} ${styles.pathways}`} id="pathways" aria-labelledby="pathways-title">
          <div className={styles.sectionHeading}>
            <h2 id="pathways-title">Find your next step<span>.</span></h2>
            <p>Browse courses, explore career options, or get help choosing where to study.</p>
          </div>

          <div className={styles.pathwayGrid}>
            <section className={styles.learning} id="learning" tabIndex={-1} aria-labelledby="learning-title">
              <div className={styles.learningPhoto}>
                <Image
                  src={educationPhotography.libraryShelves.src}
                  alt={educationPhotography.libraryShelves.alt}
                  fill
                  sizes="(max-width: 760px) 92vw, (max-width: 1000px) 44vw, 570px"
                  className={styles.learningImage}
                />
              </div>
              <div className={styles.learningContent}>
                <Icon name="book" />
                <h3 id="learning-title">Learning & courses</h3>
                <p>Build skills, prepare for exams, and put what you learn into practice with assessments.</p>
                <Link href="/learning" className={styles.courseButton}>Course catalog <Arrow diagonal /></Link>
              </div>
            </section>

            <div className={styles.pathwayStack}>
              {pathways.map(({ id, icon, title, description, links }) => (
                <section className={styles.pathway} id={id} key={id} tabIndex={-1} aria-labelledby={`${id}-title`}>
                  <div className={styles.pathwayHeading}>
                    <Icon name={icon} />
                    <div>
                      <h3 id={`${id}-title`}>{title}</h3>
                      <p>{description}</p>
                    </div>
                  </div>
                  <ul className={styles.pathwayLinks}>
                    {links.map(([label, href]) => (
                      <li key={href}><Link href={href}>{label} <Arrow diagonal /></Link></li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </section>

        <section className={`${styles.shell} ${styles.counselling}`} aria-labelledby="counselling-title">
          <Icon name="compass" />
          <div>
            <h2 id="counselling-title">Unsure where to start?</h2>
            <p>Talk through your interests and options with a career counsellor.</p>
          </div>
          <Link href="/career-counselling" className={styles.counsellingButton}>Explore counselling <Arrow /></Link>
        </section>
</main>
    </div>
  );
}
