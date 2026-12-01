import { TeacherClassPage } from "@/features/teaching/teacher-classes";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <TeacherClassPage id={(await params).id} />;
}
