import { notFound } from "next/navigation";
import { CourseOrderPage } from "@/features/learning/course-order";

export default async function LearningOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/.test(id)) notFound();
  return <CourseOrderPage id={id} key={id} />;
}
