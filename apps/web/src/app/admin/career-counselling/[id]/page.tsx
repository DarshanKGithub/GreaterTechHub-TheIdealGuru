import { AdminOffering } from "@/features/counselling/admin";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <AdminOffering id={(await params).id} />;
}
