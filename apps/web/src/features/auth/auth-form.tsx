"use client";

import type { LoginResult } from "@tig/contracts";
import Link from "@/components/site-link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Notice } from "@/components/account-ui";
import { errorMessage, mutate } from "@/lib/auth-api";
import { AuthEntryShell } from "./auth-entry-shell";
import styles from "./auth-entry.module.css";

const forms = {
  login: { title: "Sign in", description: "Use the email address linked to your account.", action: "Sign in" },
  register: { title: "Create your account", description: "We’ll email you a link to verify your address and set your password.", action: "Send verification link" },
  verify: { title: "Finish creating your account", description: "Set the name and password you want to use for your account.", action: "Verify and create account" },
  forgot: { title: "Forgot your password?", description: "Enter your email address to request a reset link.", action: "Send reset link" },
  reset: { title: "Set a new password", description: "Use at least 12 characters.", action: "Reset password" },
} as const;

type Screen = keyof typeof forms;

export function AuthForm({ screen }: { screen: Screen }) {
  const router = useRouter();
  const [mfa, setMfa] = useState<"authenticator" | "recovery" | null>(null);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState("");
  const { title, description, action } = forms[screen];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email") ?? "");
    const password = String(fields.get("password") ?? "");
    try {
      if (mfa) {
        await mutate(mfa === "recovery" ? "/auth/mfa/recover" : "/auth/mfa/verify", { code: fields.get("code") });
        router.replace("/onboarding");
      } else if (screen === "login") {
        const result = await mutate<LoginResult>("/auth/login", { email, password });
        if (result.status === "mfa_required") {
          setPasswordVisible(false);
          setMfa("authenticator");
        } else if (result.status === "mfa_enrollment_required") {
          router.replace("/mfa/setup");
        } else router.replace("/onboarding");
      } else if (screen === "register" || screen === "forgot") {
        await mutate(screen === "register" ? "/auth/register" : "/auth/forgot-password", { email });
        setCompleted(screen === "register"
          ? "Check your inbox for a verification link. If you already have an account, sign in or request a password reset."
          : "If that email belongs to a verified account, you’ll receive a password reset link.");
      } else {
        const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
        if (!token) {
          setError("Open the link in your email or request a new one.");
          return;
        }
        if (screen === "verify") await mutate("/auth/verify", { token, name: fields.get("name"), password });
        else await mutate("/auth/reset-password", { token, password });
        window.history.replaceState(window.history.state, "", window.location.pathname);
        setCompleted(screen === "verify" ? "Your account is ready. You can sign in now." : "Your password is updated. Sign in with the new password.");
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  const showsEmail = ["login", "register", "forgot"].includes(screen);
  const showsPassword = ["login", "verify", "reset"].includes(screen);
  const heading = mfa ? "Verify your sign-in" : title;
  const artwork = screen === "register" || screen === "verify" ? "study" : "reading";

  return (
    <AuthEntryShell title={heading} artwork={artwork}>
      {completed ? <Notice message={completed} /> : (
        <>
          <p className={styles.description}>{mfa === "recovery" ? "Enter one of your unused recovery codes."
            : mfa ? "Enter the six-digit code from your authenticator app." : description}</p>
          <form key={mfa ?? screen} className={styles.form} onSubmit={submit}>
            {mfa ? (
              <label className={styles.label}>{mfa === "recovery" ? "Recovery code" : "Authenticator code"}
                <input className={styles.field} name="code" inputMode={mfa === "recovery" ? "text" : "numeric"}
                  pattern={mfa === "recovery" ? "[0-9a-fA-F]{32}" : "[0-9]{6}"} maxLength={mfa === "recovery" ? 32 : 6}
                  autoComplete="one-time-code" required />
              </label>
            ) : (
              <>
                {showsEmail && (
                  <label className={styles.label}>Email address
                    <input className={styles.field} name="email" type="email" maxLength={254} autoComplete="email" required />
                  </label>
                )}
                {screen === "verify" && (
                  <label className={styles.label}>Name
                    <input className={styles.field} name="name" maxLength={100} autoComplete="name" required />
                  </label>
                )}
                {showsPassword && (
                  <div>
                    <label className={styles.label} htmlFor="auth-password">Password</label>
                    <div className={styles.passwordField}>
                      <input className={styles.field} id="auth-password" name="password" type={passwordVisible ? "text" : "password"}
                        minLength={screen === "login" ? undefined : 12} maxLength={128}
                        autoComplete={screen === "login" ? "current-password" : "new-password"}
                        aria-describedby={screen === "verify" ? "auth-password-hint" : undefined} required />
                      <button type="button" className={styles.passwordToggle}
                        aria-label={passwordVisible ? "Hide password" : "Show password"} aria-controls="auth-password"
                        onClick={() => setPasswordVisible((visible) => !visible)}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          {passwordVisible ? (
                            <>
                              <path d="M3 3l18 18M10.6 10.7a2 2 0 0 0 2.7 2.7" />
                              <path d="M9.7 5.3A10 10 0 0 1 12 5c5 0 8.5 4.5 10 7a19 19 0 0 1-3 3.8M6.2 6.2A19 19 0 0 0 2 12c1.5 2.5 5 7 10 7a10 10 0 0 0 4-.9" />
                            </>
                          ) : (
                            <>
                              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                              <circle cx="12" cy="12" r="3" />
                            </>
                          )}
                        </svg>
                      </button>
                    </div>
                    {screen === "verify" && <p className={styles.hint} id="auth-password-hint">Use at least 12 characters.</p>}
                  </div>
                )}
              </>
            )}
            {error && <Notice error message={error} />}
            <button className={styles.submit} disabled={pending}>{pending ? "Please wait…" : mfa ? "Verify and sign in" : action}</button>
          </form>
        </>
      )}
      <div className={styles.links}>
        {mfa ? (
          <>
            <button type="button" className={styles.link} disabled={pending} onClick={() => {
              setMfa(mfa === "recovery" ? "authenticator" : "recovery");
              setError("");
            }}>{mfa === "recovery" ? "Use an authenticator code" : "Use a recovery code"}</button>
            <button type="button" className={styles.link} disabled={pending} onClick={() => {
              setMfa(null); setError("");
            }}>Back to sign in</button>
          </>
        ) : (
          <>
            {screen === "login" && (
              <>
                <Link className={styles.link} href="/forgot-password">Forgot password?</Link>
                <p>New to The Ideal Guru? <Link className={styles.link} href="/register">Create an account</Link></p>
              </>
            )}
            {screen === "register" && <p>Already have an account? <Link className={styles.link} href="/login">Sign in</Link></p>}
            {screen !== "login" && screen !== "register" && <Link className={styles.link} href="/login">Sign in</Link>}
            {screen === "verify" && <Link className={styles.link} href="/register">Get a new verification link</Link>}
            {screen === "reset" && <Link className={styles.link} href="/forgot-password">Get a new reset link</Link>}
          </>
        )}
      </div>
    </AuthEntryShell>
  );
}
