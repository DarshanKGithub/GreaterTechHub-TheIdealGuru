import { ManageStudyAbroadCase } from "@/features/study-abroad/staff";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ManageStudyAbroadCase service="study-in-india" id={(await params).id} admin />;
}
