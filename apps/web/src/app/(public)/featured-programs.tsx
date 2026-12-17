"use client";

import { counsellingOptions, type CounsellingOffering, type CourseSummary, type InternshipListing } from "@tig/contracts";
import { useEffect, useState } from "react";
import Link from "@/components/site-link";
import { rupees } from "@/features/membership/labels";
import { publicGet } from "@/lib/auth-api";
import styles from "./home.module.css";

const categories = [
  ["English Language", "/learning?subject=english-language", "Develop your spoken and written English.", "Browse English courses"],
  ["Certified Courses", "/learning?subject=certified-courses", "Build practical skills and work towards a certificate.", "Browse certified courses"],
  ["Career Counselling", "/career-counselling", "Talk through education and career choices with a counsellor.", "Browse counselling"],
  ["Internships", "/internships", "Explore opportunities to gain practical work experience.", "Browse internships"],
] as const;

type Featured = { title: string; href: string; price: number | null };

export function FeaturedPrograms() {
  const [data, setData] = useState<{ offers: (Featured | undefined)[]; failures: number }>();

  useEffect(() => {
    let current = true;
    Promise.allSettled([
      publicGet<CourseSummary[]>("/learning/catalog"),
      publicGet<CounsellingOffering[]>("/career-counselling"),
      publicGet<InternshipListing[]>("/internships"),
    ]).then(([courses, counselling, internships]) => {
      if (!current) return;
      const courseOffer = (module: CourseSummary["module"]): Featured | undefined => {
        if (courses.status !== "fulfilled") return;
        const entry = courses.value.find((course) => course.module === module);
        if (entry) return { title: entry.title, href: `/learning/${entry.module}/${entry.id}`, price: entry.pricePaise };
      };
      const session = counselling.status === "fulfilled" ? counselling.value[0] : undefined;
      const internship = internships.status === "fulfilled" ? internships.value[0] : undefined;
      setData({
        offers: [
          courseOffer("english-language"),
          courseOffer("certified-courses"),
          session && { title: session.title, href: `/career-counselling/${session.id}`, price: counsellingOptions[session.option].pricePaise },
          internship && { title: internship.title, href: `/internships/${internship.id}`, price: internship.pricePaise },
        ],
        failures: [courses, counselling, internships].filter((result) => result.status === "rejected").length,
      });
    });
    return () => { current = false; };
  }, []);

  const status = !data ? "Checking for published listings…"
    : data.failures ? "Some listings couldn’t load. You can still browse the categories below."
      : data.offers.some(Boolean) ? "A selection from the published catalog." : "New listings will appear here when published. Explore a category below.";

  return (
    <section className={`${styles.shell} ${styles.section}`} aria-labelledby="featured-title">
      <h2 id="featured-title">Featured programs</h2>
      <p className={styles.catalogStatus} role="status">{status}</p>
      <ul className={styles.featured}>
        {categories.map(([label, href, description, action], index) => {
          const offer = data?.offers[index];
          return (
            <li className={styles.featuredCard} key={label}>
              <span className={styles.programNumber}>0{index + 1} / PROGRAM</span>
              <h3>{label}</h3>
              <div className={styles.offer}>
                {offer ? <>
                  <Link href={offer.href} className={styles.offerTitle} title={offer.title}>{offer.title}</Link>
                  {offer.price !== null && <p>{offer.price === 0 ? "Free" : rupees(offer.price)}</p>}
                </> : <p>{description}</p>}
              </div>
              <Link className={styles.inline} href={href}>{action} <span aria-hidden="true">↗</span></Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
