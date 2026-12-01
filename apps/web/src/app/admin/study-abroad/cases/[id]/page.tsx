import { ManageStudyAbroadCase } from "@/features/study-abroad/staff";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ManageStudyAbroadCase admin id={(await params).id} />;
}
