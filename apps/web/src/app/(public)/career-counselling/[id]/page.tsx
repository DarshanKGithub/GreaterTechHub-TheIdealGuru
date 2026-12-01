import { CounsellingOfferingPage } from "@/features/counselling/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CounsellingOfferingPage id={(await params).id} />;
}
