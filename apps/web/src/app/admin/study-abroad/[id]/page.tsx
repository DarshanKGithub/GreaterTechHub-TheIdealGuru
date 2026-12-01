import { EditStudyAbroadOffering } from "@/features/study-abroad/admin";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EditStudyAbroadOffering id={(await params).id} />;
}
