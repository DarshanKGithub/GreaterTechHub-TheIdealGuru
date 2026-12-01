import { SubmitJobApplication } from "@/features/job-applications/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <SubmitJobApplication orderId={(await params).id} />;
}
