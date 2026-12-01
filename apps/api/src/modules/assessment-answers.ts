import type { ExamAnswer, ExamQuestion } from "@tig/contracts";
import { HttpError } from "../http-error.js";

export function normalizeAnswers(answers: ExamAnswer[], questions: ExamQuestion[], label = "assessment") {
  const byId = new Map(answers.map((answer) => [answer.questionId, answer.optionId]));
  if (byId.size !== answers.length) {
    throw new HttpError(400, "INVALID_ANSWERS", "Select at most one option per question.");
  }
  const ordered = questions.flatMap(({ id, options }) => {
    const selected = byId.get(id);
    return selected && options.some((option) => option.id === selected)
      ? [{ questionId: id, optionId: selected }] : [];
  });
  if (ordered.length !== answers.length) {
    throw new HttpError(400, "INVALID_ANSWERS", `An answer does not belong to this ${label}.`);
  }
  return ordered;
}

export function sameAnswers(left: ExamAnswer[], right: ExamAnswer[]) {
  return left.length === right.length && left.every((answer, index) =>
    answer.questionId === right[index].questionId && answer.optionId === right[index].optionId,
  );
}
