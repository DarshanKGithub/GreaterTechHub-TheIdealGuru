import { learningModuleLabels, type LearningModule } from "@tig/contracts";
import { CourseCatalog } from "@/features/learning/catalog";

export default async function LearningPage({ searchParams }: { searchParams: Promise<{ subject?: string | string[] }> }) {
  const { subject } = await searchParams;
  const initialModule = typeof subject === "string" && Object.hasOwn(learningModuleLabels, subject) ? subject as LearningModule : "";
  return <CourseCatalog key={initialModule} initialModule={initialModule} />;
}
