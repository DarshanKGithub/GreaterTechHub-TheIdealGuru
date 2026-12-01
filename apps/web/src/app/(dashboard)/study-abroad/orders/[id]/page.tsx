import { StudyAbroadPayment } from "@/features/study-abroad/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <StudyAbroadPayment id={(await params).id} />;
}
