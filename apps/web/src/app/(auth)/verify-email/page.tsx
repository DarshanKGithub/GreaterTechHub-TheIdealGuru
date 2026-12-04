import { AuthForm } from "@/features/auth/auth-form";

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ signup?: string; teacher?: string }> }) {
  const { signup, teacher } = await searchParams;
  if (teacher === "1") return <AuthForm screen="teacher" />;
  return <AuthForm screen="verify" legacyVerification={signup !== "1"} />;
}
