import { StudyOfferingDetail } from "@/features/study-abroad/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <StudyOfferingDetail id={(await params).id} />;
}
