import type { Metadata } from "next";
import Image from "next/image";
import { biographyIntro, biographySections } from "@/features/inspiration/biography";
import styles from "./inspiration.module.css";

export const metadata: Metadata = {
  title: "Inspiration | The Ideal Guru",
  description: "The life and spiritual journey of Acharya Shri Gyan Sagar Ji Maharaj.",
};

const milestones = [
  ["1957", "जन्म", "मुरैना, मध्य प्रदेश"],
  ["1974", "ब्रह्मचर्य व्रत", "आचार्य श्री विद्यासागर जी से"],
  ["1976", "क्षुल्लक दीक्षा", "सोनागिर जी"],
  ["1988", "मुनि दीक्षा", "सोनागिर जी"],
  ["1989", "उपाध्याय पद", "सरधना, मेरठ"],
  ["2013", "आचार्य पद", "बड़ागाँव, बागपत"],
];

export default function InspirationPage() {
  return (
    <main id="main-content" tabIndex={-1} className={styles.page}>
      <section className={styles.hero} aria-labelledby="inspiration-title">
        <div className={styles.heroCopy}>
          <p className={styles.kicker}><span /> Our Inspiration</p>
          <h1 id="inspiration-title">Acharya Shri Gyan Sagar Ji Maharaj</h1>
          <p className={styles.hindiTitle} lang="hi">सराकोद्धारक श्री १०८ ज्ञान सागर जी महाराज</p>
          <a href="#life-story" className={styles.button}>Explore his life <span aria-hidden="true">↓</span></a>
        </div>
        <div className={styles.heroImage}>
          <Image src="/images/inspiration/gyan-sagar-maharaj.jpeg"
            alt="Collage of Acharya Shri Gyan Sagar Ji Maharaj in spiritual practice"
            fill sizes="(max-width: 760px) 100vw, 48vw" preload />
        </div>
      </section>

      <section className={styles.milestones} lang="hi" aria-labelledby="milestones-title">
        <p className={styles.eyebrow}>जीवन यात्रा</p>
        <h2 id="milestones-title">प्रमुख पड़ाव</h2>
        <div className={styles.timeline}>
          {milestones.map(([year, title, description]) => (
            <article className={styles.milestone} key={year}>
              <p className={styles.year}>{year}</p>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <div className={styles.story} id="life-story" lang="hi">
        <aside className={styles.contents}>
          <nav aria-label="जीवन परिचय की विषय सूची">
            <h2>विषय सूची</h2>
            <ol>
              {biographySections.map(({ heading }, index) => (
                <li key={heading}><a href={`#chapter-${index + 1}`}>{heading}</a></li>
              ))}
            </ol>
          </nav>
        </aside>
        <article className={styles.biography} aria-labelledby="story-title">
          <p className={styles.eyebrow}>Our Inspiration</p>
          <h2 id="story-title">जीवन परिचय</h2>
          <p className={styles.intro}>{biographyIntro}</p>
          <dl className={styles.facts}>
            <div><dt>जन्म नाम</dt><dd>श्री उमेश कुमार जैन</dd></div>
            <div><dt>जन्म</dt><dd>1 मई 1957, मुरैना</dd></div>
            <div><dt>पिता</dt><dd>श्री शांतिलाल जी जैन</dd></div>
            <div><dt>माता</dt><dd>श्रीमती अशर्फी देवी जैन</dd></div>
            <div><dt>दीक्षा गुरु</dt><dd>आचार्य श्री सुमतिसागर जी महाराज</dd></div>
            <div><dt>मुनि दीक्षा का नाम</dt><dd>मुनि श्री ज्ञानसागर जी</dd></div>
          </dl>
          <p className={styles.note}>उपाध्याय पद की तिथि मूल परिचय में 30 जनवरी और 30 नवम्बर 1989, दोनों रूपों में दी गई है।</p>
          {biographySections.map(({ heading, paragraphs }, index) => (
            <section className={styles.chapter} id={`chapter-${index + 1}`} key={heading}>
              <h3>{heading}</h3>
              {paragraphs.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}
            </section>
          ))}
          <p className={styles.credit}>डॉ. अंकित जैन, संस्थापक एवं सीईओ, The Ideal Guru</p>
          <a href="#inspiration-title" className={styles.topLink}>Back to top ↑</a>
        </article>
      </div>
    </main>
  );
}
