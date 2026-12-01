import { ManageJobApplication } from "@/features/job-applications/admin";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ManageJobApplication id={(await params).id} />;
}
