import { InternshipPayment } from "@/features/internships/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <InternshipPayment id={(await params).id} />;
}
