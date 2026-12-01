import { notFound } from "next/navigation";
import { CourseRoom } from "@/features/learning/my-learning";

export default async function CourseRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/.test(id)) notFound();
  return <CourseRoom id={id} key={id} />;
}
