import { StudentClassPage } from "@/features/teaching/student-classes";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <StudentClassPage id={(await params).id} />;
}
