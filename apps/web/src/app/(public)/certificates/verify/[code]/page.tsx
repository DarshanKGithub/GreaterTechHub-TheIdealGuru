import { VerifyCertificate } from "@/features/learning/verify-certificate";

export default async function VerifyCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const normalized = code.toLowerCase();
  return <VerifyCertificate key={normalized} initialCode={normalized} />;
}
