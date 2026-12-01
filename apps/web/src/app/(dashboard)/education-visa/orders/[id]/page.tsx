import { VisaPayment } from "@/features/education-visa/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <VisaPayment id={(await params).id} />;
}
