import { readFileSync } from "node:fs";
import { membershipCategories } from "@tig/contracts";
import { z } from "zod";
import { demoMembershipBank } from "./demo-questions.js";

export const questionCount = 50;
export const itemId = z.string().regex(/^[a-zA-Z0-9_-]{1,32}$/);
const option = z.object({ id: itemId, text: z.string().trim().min(1).max(300) }).strict();
const question = z.object({
  id: itemId, prompt: z.string().trim().min(1).max(1200),
  options: z.array(option).min(2).max(6), correctOptionId: itemId,
}).strict().refine(({ options, correctOptionId }) =>
  new Set(options.map(({ id }) => id)).size === options.length &&
  new Set(options.map(({ text }) => text.toLowerCase())).size === options.length &&
  options.some(({ id }) => id === correctOptionId),
  "Options must be distinct and contain the correct option.",
);

const bank = z.array(z.object({
  category: z.enum(membershipCategories),
  version: z.number().int().min(1).max(999_999),
  durationMinutes: z.number().int().min(1).max(180),
  questions: z.array(question).length(questionCount)
    .refine((questions) => new Set(questions.map(({ id }) => id)).size === questionCount, "Question IDs must be distinct."),
}).strict()).length(membershipCategories.length)
  .refine((exams) => new Set(exams.map(({ category }) => category)).size === membershipCategories.length,
    "Provide one exam for each membership category.");

export type ExamDefinition = z.infer<typeof bank>[number] & { id: string; practice: boolean };

export function parseExamBank(input: unknown, practice: boolean): ExamDefinition[] {
  const result = bank.safeParse(input);
  if (!result.success) {
    const fields = result.error.issues.map(({ path }) => path.join(".") || "bank");
    throw new Error(`Invalid membership exam bank at ${[...new Set(fields)].join(", ")}.`);
  }
  return result.data.map((exam) => ({
    ...exam, id: `${exam.category}-${practice ? "practice-" : ""}v${exam.version}`, practice,
  }));
}

export function loadExamBank(file: string | undefined, production: boolean): ExamDefinition[] {
  if (!file) return production ? [] : parseExamBank(demoMembershipBank, true);
  let input: unknown;
  try {
    input = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error("Could not read the membership exam bank as JSON.");
  }
  return parseExamBank(input, false);
}
