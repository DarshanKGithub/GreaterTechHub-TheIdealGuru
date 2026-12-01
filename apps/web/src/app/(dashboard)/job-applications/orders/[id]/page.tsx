import { JobPackagePayment } from "@/features/job-applications/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <JobPackagePayment id={(await params).id} />;
}
