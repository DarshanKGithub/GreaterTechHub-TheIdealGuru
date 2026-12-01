import { JobInformationDetail } from "@/features/job-information/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <JobInformationDetail id={(await params).id} />;
}
