import { notFound } from "next/navigation";
import { CourseAssessmentAttempt } from "@/features/learning/assessment-attempt";

export default async function AssessmentAttemptPage({ params }: { params: Promise<{ id: string; attemptId: string }> }) {
  const { id, attemptId } = await params;
  if (!/^[a-f0-9]{24}$/.test(id) || !/^[a-f0-9]{24}$/.test(attemptId)) notFound();
  return <CourseAssessmentAttempt key={`${id}/${attemptId}`} enrollmentId={id} attemptId={attemptId} />;
}
