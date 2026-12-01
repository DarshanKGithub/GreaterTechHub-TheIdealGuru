import { StudyOfferingDetail } from "@/features/study-abroad/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <StudyOfferingDetail service="study-in-india" id={(await params).id} />;
}
