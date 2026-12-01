import { StudyAbroadPayment } from "@/features/study-abroad/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <StudyAbroadPayment service="study-in-india" id={(await params).id} />;
}
