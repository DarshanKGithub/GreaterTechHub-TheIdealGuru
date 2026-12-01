import type { MembershipCategory } from "@tig/contracts";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2,
});

export const rupees = (paise: number) => money.format(paise / 100);
export const categoryLabels: Record<MembershipCategory, string> = { school: "School", college: "College" };
