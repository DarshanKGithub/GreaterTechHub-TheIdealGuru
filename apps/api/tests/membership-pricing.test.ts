import { describe, expect, it } from "vitest";
import { loadExamBank, parseExamBank } from "../src/modules/membership-exams/bank.js";
import { gradePrice, pricingSnapshot } from "../src/modules/membership-exams/pricing.js";

describe("membership exam pricing", () => {
  it.each([
    [0, 0, 0, 250_000, 300_000],
    [34, 68, 0, 250_000, 300_000],
    [35, 70, 10, 225_000, 270_000],
    [39, 78, 10, 225_000, 270_000],
    [40, 80, 20, 200_000, 240_000],
    [44, 88, 20, 200_000, 240_000],
    [45, 90, 40, 150_000, 180_000],
    [47, 94, 40, 150_000, 180_000],
    [48, 96, 50, 125_000, 150_000],
    [49, 98, 80, 50_000, 60_000],
    [50, 100, 80, 50_000, 60_000],
  ])("prices both plans for %i correct", (correct, score, discount, school, college) => {
    expect(gradePrice(correct, 50, pricingSnapshot("school"))).toMatchObject({
      scorePercent: score, discountPercent: discount, pricing: { totalPaise: school, billingPeriod: "year" },
    });
    expect(gradePrice(correct, 50, pricingSnapshot("college"))).toMatchObject({
      scorePercent: score, discountPercent: discount, pricing: { totalPaise: college, billingPeriod: "semester" },
    });
  });

  it("rounds the discount in paise using the supplied versioned snapshot", () => {
    const original = pricingSnapshot("school");
    const snapshot = { ...original, plan: { ...original.plan, version: 2, basePricePaise: 10_005 }, rulesVersion: 3 };
    expect(gradePrice(35, 50, snapshot).pricing).toMatchObject({
      version: 2, rulesVersion: 3, basePricePaise: 10_005, discountAmountPaise: 1001, totalPaise: 9004,
    });
  });
});

describe("the membership exam bank", () => {
  it("publishes two 50-question practice exams locally and requires a file for production publication", () => {
    const bank = loadExamBank(undefined, false);
    expect(bank.map(({ id }) => id)).toEqual(["school-practice-v1", "college-practice-v1"]);
    expect(bank.every(({ questions }) => questions.length === 50)).toBe(true);
    expect(loadExamBank(undefined, true)).toEqual([]);
  });

  it("rejects an incomplete question set or an answer key outside its options", () => {
    const [school, college] = loadExamBank(undefined, false)
      .map(({ category, durationMinutes, questions, version }) => ({ category, durationMinutes, questions, version }));
    expect(() => parseExamBank([{ ...school, questions: school.questions.slice(1) }, college], false))
      .toThrow("Invalid membership exam bank");
    const [first, ...remaining] = school.questions;
    expect(() => parseExamBank([{ ...school, questions: [{ ...first, correctOptionId: "invalid" }, ...remaining] }, college], false))
      .toThrow("Invalid membership exam bank");
  });
});
