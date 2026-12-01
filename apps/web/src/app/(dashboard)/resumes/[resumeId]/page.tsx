import { ResumeEditor } from "@/features/resumes/resume-editor";

export default async function EditResumePage({ params }: { params: Promise<{ resumeId: string }> }) {
  const { resumeId } = await params;
  return <ResumeEditor key={resumeId} id={resumeId} />;
}
