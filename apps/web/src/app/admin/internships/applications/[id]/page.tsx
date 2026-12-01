import { AdminInternshipApplication } from "@/features/internships/admin";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <AdminInternshipApplication id={(await params).id} />;
}
