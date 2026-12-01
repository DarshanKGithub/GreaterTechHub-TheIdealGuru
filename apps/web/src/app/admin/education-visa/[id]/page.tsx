import { EditVisaOffering } from "@/features/education-visa/admin";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EditVisaOffering id={(await params).id} />;
}
