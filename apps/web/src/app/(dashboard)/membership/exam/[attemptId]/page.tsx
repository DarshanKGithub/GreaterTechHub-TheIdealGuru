import { ExamWorkspace } from "@/features/membership/exam-workspace";

export default async function ExamAttemptPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return <ExamWorkspace key={attemptId} id={attemptId} />;
}
