import { notFound } from "next/navigation";
import { AdminAssessments } from "@/features/learning/admin-assessments";

export default async function CourseAssessmentsAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/.test(id)) notFound();
  return <AdminAssessments courseId={id} />;
}
