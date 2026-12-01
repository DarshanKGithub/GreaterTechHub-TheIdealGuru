import { learningModuleLabels, type LearningModule } from "@tig/contracts";
import { notFound } from "next/navigation";
import { CourseDetails } from "@/features/learning/catalog";

export default async function CoursePage({ params }: { params: Promise<{ module: string; id: string }> }) {
  const { module, id } = await params;
  if (!Object.hasOwn(learningModuleLabels, module) || !/^[a-f0-9]{24}$/.test(id)) notFound();
  return <CourseDetails module={module as LearningModule} id={id} key={id} />;
}
