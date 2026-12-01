import { assessmentKindLabels, type AssessmentKind } from "@tig/contracts";
import { z } from "zod";

const key = z.string().regex(/^[\w-]{1,64}$/);
const question = z.strictObject({
  id: key,
  prompt: z.string().trim().min(1).max(1000),
  options: z.array(z.strictObject({ id: key, text: z.string().trim().min(1).max(500) })).min(2).max(6),
  correctOptionId: key,
}).refine(({ options, correctOptionId }) =>
  new Set(options.map(({ id }) => id)).size === options.length && options.some(({ id }) => id === correctOptionId),
"Each question needs unique options and one correct answer.");

export const assessmentDraft = z.strictObject({
  title: z.string().trim().min(1).max(140),
  kind: z.enum(Object.keys(assessmentKindLabels) as AssessmentKind[]),
  durationMinutes: z.number().int().min(1).max(180).nullable(),
  passPercent: z.number().int().min(1).max(100),
  maxAttempts: z.number().int().min(1).max(10),
  required: z.boolean(),
  questions: z.array(question).min(1).max(60)
    .refine((questions) => new Set(questions.map(({ id }) => id)).size === questions.length, "Question IDs must be unique."),
});

const version = z.number().int().positive().max(2_147_483_647);
const revision = z.number().int().nonnegative().max(2_147_483_647);
export const publishAssessment = z.strictObject({ version, revision });
export const editAssessment = z.strictObject({ draft: assessmentDraft, version, revision });
export const assessmentAnswers = z.strictObject({
  revision,
  answers: z.array(z.strictObject({ questionId: key, optionId: key })).max(60),
});
