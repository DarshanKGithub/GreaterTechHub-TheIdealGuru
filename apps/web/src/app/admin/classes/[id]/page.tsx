import { AdminClass } from "@/features/teaching/admin-classes";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <AdminClass id={(await params).id} />;
}
