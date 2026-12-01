import { EditStudyAbroadOffering } from "@/features/study-abroad/admin";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EditStudyAbroadOffering service="study-in-india" id={(await params).id} />;
}
