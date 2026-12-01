import { VisaCaseDetail } from "@/features/education-visa/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <VisaCaseDetail id={(await params).id} />;
}
