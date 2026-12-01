import { JobApplicationDetail } from "@/features/job-applications/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <JobApplicationDetail id={(await params).id} />;
}
