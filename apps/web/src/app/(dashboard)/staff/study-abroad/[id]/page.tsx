import { ManageStudyAbroadCase } from "@/features/study-abroad/staff";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ManageStudyAbroadCase id={(await params).id} />;
}
