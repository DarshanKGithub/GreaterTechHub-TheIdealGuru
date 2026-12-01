import { JobPackageDetail } from "@/features/job-applications/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <JobPackageDetail id={(await params).id} />;
}
