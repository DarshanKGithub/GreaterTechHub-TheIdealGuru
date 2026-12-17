import type { Metadata } from "next";
import { StudentRegistrationForm } from "@/features/student-registration/student-registration-form";
import styles from "./student-registration.module.css";

export const metadata: Metadata = {
  title: "Student registration",
  description: "Register for an upcoming Ideal Guru program.",
};

export default function StudentRegistrationPage() {
  return <main id="main-content" tabIndex={-1} className={styles.page}>
    <div className={styles.shell}>
      <header className={styles.heading}>
        <p>Program registration</p>
        <h1>Register as a student</h1>
        <span>Fill in your details below. Your registration will be recorded for the program team.</span>
      </header>
      <StudentRegistrationForm />
    </div>
  </main>;
}
