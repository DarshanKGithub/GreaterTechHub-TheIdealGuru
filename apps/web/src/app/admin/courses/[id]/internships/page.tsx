import { notFound } from "next/navigation";
import { AdminInternships } from "@/features/learning/admin-internships";

export default async function ProgramInternshipsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/.test(id)) notFound();
  return <AdminInternships courseId={id} />;
}
