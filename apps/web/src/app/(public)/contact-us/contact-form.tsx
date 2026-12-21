"use client";

import { FormEvent, useState } from "react";
import styles from "./contact-us.module.css";

export function ContactForm() {
  const [sent, setSent] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name") ?? "");
    const email = String(fields.get("email") ?? "");
    const phone = String(fields.get("phone") ?? "");
    const topic = String(fields.get("topic") ?? "General inquiry");
    const message = String(fields.get("message") ?? "");
    const subject = encodeURIComponent(`${topic} from ${name}`);
    const body = encodeURIComponent(
      `Name: ${name}\nEmail: ${email}${phone ? `\nPhone: ${phone}` : ""}\n\n${message}`,
    );

    setSent(true);
    window.location.href = `mailto:info@theidealguru.com?subject=${subject}&body=${body}`;
  }

  return (
    <form className={styles.contactForm} onSubmit={submit}>
      <div className={styles.formRow}>
        <label>
          <span>Full name <b aria-hidden="true">*</b></span>
          <input name="name" type="text" autoComplete="name" required minLength={2} maxLength={100} placeholder="Your name" />
        </label>
        <label>
          <span>Email address <b aria-hidden="true">*</b></span>
          <input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" />
        </label>
      </div>
      <div className={styles.formRow}>
        <label>
          <span>Phone number</span>
          <input name="phone" type="tel" autoComplete="tel" maxLength={30} placeholder="+91 98765 43210" />
        </label>
        <label>
          <span>What can we help with? <b aria-hidden="true">*</b></span>
          <select name="topic" required defaultValue="">
            <option value="" disabled>Select a topic</option>
            <option>Learning and courses</option>
            <option>Career counselling</option>
            <option>Study abroad</option>
            <option>Internships and jobs</option>
            <option>Partnerships</option>
            <option>General inquiry</option>
          </select>
        </label>
      </div>
      <label>
        <span>Your message <b aria-hidden="true">*</b></span>
        <textarea name="message" rows={6} required minLength={10} maxLength={3000} placeholder="Tell us a little about what you need..." />
      </label>
      <div className={styles.formFooter}>
        <p>By sending this form, you agree that our team may contact you about your inquiry.</p>
        <button type="submit">Send message <span aria-hidden="true">↗</span></button>
      </div>
      {sent && <p className={styles.formStatus} role="status">Your email application should open with your message ready to send.</p>}
    </form>
  );
}
