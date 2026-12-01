import { VisaOfferingDetail } from "@/features/education-visa/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <VisaOfferingDetail id={(await params).id} />;
}
