import type { ExamAnswer, ExamAttemptSummary, ExamResult, ExamSummary } from "@tig/contracts";
import { db } from "../../db/database.js";
import { digest } from "../auth/credentials.js";
import type { ExamDefinition } from "./bank.js";
import type { PricingSnapshot } from "./pricing.js";

export type AttemptRecord = {
  _id: string; userId: string; examId: string; exam: ExamSummary;
  status: ExamAttemptSummary["status"]; startedAt: Date; expiresAt: Date;
  revision: number; answers: ExamAnswer[]; pricing: PricingSnapshot; result: ExamResult | null;
};

export async function publishExamVersions(definitions: ExamDefinition[]) {
  const sql = db();
  for (const definition of definitions) {
    const fingerprint = digest(JSON.stringify(definition));
    await sql`INSERT INTO exam_versions (_id, fingerprint, definition)
      VALUES (${definition.id}, ${fingerprint}, ${sql.json(definition)}) ON CONFLICT (_id) DO NOTHING`;
    const [stored] = await sql<{ fingerprint: string }[]>`SELECT fingerprint FROM exam_versions WHERE _id = ${definition.id}`;
    if (stored?.fingerprint !== fingerprint) {
      throw new Error(`Exam ${definition.id} has changed. Increment the exam version to publish the new content.`);
    }
  }
}
