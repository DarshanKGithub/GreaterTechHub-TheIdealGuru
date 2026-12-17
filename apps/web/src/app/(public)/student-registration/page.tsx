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
      <section className={styles.rewards} aria-labelledby="rewards-title">
        <div className={styles.rewardsHeading}>
          <p>Recognition and incentives</p>
          <h2 id="rewards-title">Student rewards</h2>
          <span>Assessment score rewards and special 100% awards.</span>
        </div>
        <div className={styles.rewardGrid}>
          <div className={styles.scoreRewards}>
            <h3>Score-based rewards</h3>
            <table>
              <thead><tr><th scope="col">Score</th><th scope="col">Reward</th></tr></thead>
              <tbody>
                {[["70%", "10%"], ["75%", "15%"], ["80%", "20%"], ["85%", "25%"], ["90%", "40%"], ["95%", "50%"]].map(([score, reward]) =>
                  <tr key={score}><td>{score}</td><td>{reward}</td></tr>)}
              </tbody>
            </table>
          </div>
          <div className={styles.specialRewards}>
            <h3>Special 100% rewards</h3>
            <ul>
              <li>GuruGyansagar</li>
              <li>Guruvidyaसागर</li>
              <li>theidealguru</li>
              <li>Bhagwan Shri Mahaveer Swami</li>
              <li>Bhagwan Shri Addinath Ji</li>
              <li>Acharya Shri Shanti Sagar Chani</li>
            </ul>
            <p>Each listed special reward is 100%.</p>
          </div>
        </div>
      </section>
      <StudentRegistrationForm />
    </div>
  </main>;
}
