import { StudyAbroadCaseDetail } from "@/features/study-abroad/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <StudyAbroadCaseDetail id={(await params).id} />;
}
