import type { DiscountTier, ExamResult, MembershipCategory, MembershipPlan } from "@tig/contracts";

const plans: Record<MembershipCategory, MembershipPlan> = {
  school: { category: "school", billingPeriod: "year", version: 1, currency: "INR", basePricePaise: 250_000 },
  college: { category: "college", billingPeriod: "semester", version: 1, currency: "INR", basePricePaise: 300_000 },
};

const discountTiers: DiscountTier[] = [
  { minimumScorePercent: 0, discountPercent: 0 },
  { minimumScorePercent: 70, discountPercent: 10 },
  { minimumScorePercent: 80, discountPercent: 20 },
  { minimumScorePercent: 90, discountPercent: 40 },
  { minimumScorePercent: 95, discountPercent: 50 },
  { minimumScorePercent: 98, discountPercent: 80 },
];

export const membershipPlans = () => ({ plans: Object.values(plans), discountTiers });

export function pricingSnapshot(category: MembershipCategory) {
  return { plan: plans[category], rulesVersion: 1, discountTiers };
}

export type PricingSnapshot = ReturnType<typeof pricingSnapshot>;

export function gradePrice(correctCount: number, questionCount: number, snapshot: PricingSnapshot): Omit<ExamResult, "practice" | "finalizedAt"> {
  const scorePercent = correctCount * 100 / questionCount;
  const tier = snapshot.discountTiers.findLast(({ minimumScorePercent }) =>
    correctCount * 100 >= minimumScorePercent * questionCount,
  );
  if (!tier) throw new Error("Missing base discount tier.");
  const discountAmountPaise = Math.round(snapshot.plan.basePricePaise * tier.discountPercent / 100);
  return {
    correctCount, questionCount, scorePercent, ...tier,
    pricing: {
      ...snapshot.plan, rulesVersion: snapshot.rulesVersion, discountAmountPaise,
      totalPaise: snapshot.plan.basePricePaise - discountAmountPaise,
    },
  };
}
