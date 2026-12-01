import { EditVacancy } from "@/features/job-information/admin";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EditVacancy id={(await params).id} />;
}
