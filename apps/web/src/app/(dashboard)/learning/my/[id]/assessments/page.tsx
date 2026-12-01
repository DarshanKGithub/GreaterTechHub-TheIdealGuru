import { notFound } from "next/navigation";
import { CourseAssessmentList } from "@/features/learning/course-assessments";

export default async function EnrollmentAssessmentsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/.test(id)) notFound();
  return <CourseAssessmentList key={id} enrollmentId={id} />;
}
