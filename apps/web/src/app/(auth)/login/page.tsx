import { AuthForm } from "@/features/auth/auth-form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ existing?: string }> }) {
  const { existing } = await searchParams;
  const legacyLogin = existing === "1";
  return <AuthForm key={legacyLogin ? "existing" : "full"} screen="login" legacyLogin={legacyLogin} />;
}
