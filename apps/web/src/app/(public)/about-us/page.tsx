import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/components/site-link";
import { leaders, type Leader } from "@/features/about/leadership";
import { ideals, introduction } from "@/features/about/featured-profiles";
import styles from "./about.module.css";

export const metadata: Metadata = {
  title: "About Us | The Ideal Guru",
  description: "Discover the vision and leadership behind The Ideal Guru.",
};

export default function AboutUsPage() {
  return (
    <main id="main-content" tabIndex={-1} className={styles.page}>
      <section className={styles.hero} aria-labelledby="about-title">
        <div className={styles.heroCopy}>
          <p className={styles.kicker}><span /> About us</p>
          <h1 id="about-title">Building paths to <em>possibility.</em></h1>
          <p className={styles.heroLead}>Education, skills and career guidance for every next step.</p>
          <p className={styles.heroDescription}>The Ideal Guru brings learning, technology and professional guidance together to help students and professionals shape their futures.</p>
          <div className={styles.heroActions}>
            <a className={styles.heroButton} href="#leadership">Meet the leadership <span aria-hidden="true">↓</span></a>
            <a className={styles.heroSecondary} href="#our-ideals">Our ideals <span aria-hidden="true">↓</span></a>
          </div>
        </div>
        <div className={styles.heroVisual}>
          <div className={styles.founderFrame}>
            <Image src="/images/leadership/ankit-jain-nayak.png" alt="Er. Ankit Jain Nayak, Founder and CEO"
              fill sizes="(max-width: 760px) 220px, 300px" preload />
          </div>
          <div className={styles.founderCaption}>
            <span>Founder &amp; CEO</span>
            <strong>Er. Ankit Jain Nayak</strong>
          </div>
        </div>
      </section>

      <section className={styles.direction} aria-labelledby="direction-title">
        <div className={styles.directionIntro}>
          <p className={styles.eyebrow}>Our purpose</p>
          <h2 id="direction-title">What guides us</h2>
        </div>
        <div className={styles.directionCards}>
          <article className={styles.directionCard}>
            <span className={styles.cardNumber} aria-hidden="true">01</span>
            <h3>Our vision</h3>
            <p>Build an integrated platform that empowers students and professionals through knowledge, skills, innovation and career opportunities.</p>
          </article>
          <article className={styles.directionCard}>
            <span className={styles.cardNumber} aria-hidden="true">02</span>
            <h3>Our focus</h3>
            <p>Connect education and practical experience with career counselling, professional development, internships and employment opportunities.</p>
          </article>
        </div>
      </section>

      <section className={styles.team} id="leadership" aria-labelledby="leadership-title">
        <div className={styles.teamHeading}>
          <div>
            <p className={styles.eyebrow}>Our people</p>
            <h2 id="leadership-title">Meet the leadership</h2>
          </div>
          <p>Explore the experience, work and vision of the people behind The Ideal Guru.</p>
        </div>
        <div className={styles.profiles}>
          {leaders.map((leader) => <ProfileCard key={leader.id} person={leader} imageSrc={`/images/leadership/${leader.id}.png`} />)}
        </div>
      </section>

      <section className={styles.team} id="our-ideals" aria-labelledby="ideals-title">
        <div className={styles.teamHeading}>
          <div>
            <p className={styles.eyebrow}>Profiles in service and achievement</p>
            <h2 id="ideals-title">Our ideals</h2>
          </div>
          <p>Explore the professional journeys and contributions featured in Our ideals.</p>
        </div>
        <div className={styles.profiles}>
          {ideals.map((person) => <ProfileCard key={person.id} person={person} imageSrc={`/images/ideals/${person.id}.png`} />)}
        </div>
      </section>

      <section className={styles.team} aria-labelledby="introduction-title">
        <div className={styles.teamHeading}>
          <div>
            <p className={styles.eyebrow}>Featured introduction</p>
            <h2 id="introduction-title">Professional profile</h2>
          </div>
        </div>
        <div className={styles.featured}>
          <ProfileCard person={introduction} imageSrc="/images/ideals/riya-jain-office.jpeg" />
        </div>
      </section>
      <div className={styles.next}>
        <Link href="/services">Explore our services <span aria-hidden="true">↗</span></Link>
        <a href="#about-title">Back to top ↑</a>
      </div>
    </main>
  );
}

function ProfileCard({ person, imageSrc }: { person: Leader; imageSrc: string }) {
  return (
    <article className={styles.profile} id={person.id} aria-labelledby={`name-${person.id}`}>
      <div className={styles.portrait} data-leader={person.id}>
        <Image src={imageSrc} alt={`Portrait of ${person.name}`} fill
          sizes="(max-width: 600px) 90vw, (max-width: 1000px) 45vw, 32vw" />
      </div>
      <div className={styles.profileBody}>
        <p className={styles.role}>{person.role}{person.location ? `, ${person.location}` : ""}</p>
        <h3 id={`name-${person.id}`}>{person.name}</h3>
        <p className={person.sections.length ? styles.preview : styles.fullIntro}>{person.introduction}</p>
        {person.sections.length > 0 && (
          <details className={styles.biography}>
            <summary>Read full biography <span aria-hidden="true" /></summary>
            <div className={styles.bioContent}>
              <p>{person.introduction}</p>
              {person.sections.map(({ heading, paragraphs, items }) => (
                <section key={heading}>
                  <h4>{heading}</h4>
                  {paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  {items && <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>}
                </section>
              ))}
            </div>
          </details>
        )}
      </div>
    </article>
  );
}
