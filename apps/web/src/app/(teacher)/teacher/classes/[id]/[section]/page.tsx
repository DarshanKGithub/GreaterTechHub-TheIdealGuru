import { notFound } from "next/navigation";
import { TeacherClassPage } from "@/features/teaching/teacher-classes";
import { teacherSections } from "@/features/teaching/teacher-sections";

export default async function Page({ params }: { params: Promise<{ id: string; section: string }> }) {
  const { id, section } = await params;
  const selected = teacherSections.find((item) => item.id === section);
  if (!selected) notFound();
  return <TeacherClassPage id={id} section={selected.id} />;
}
