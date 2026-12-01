import { MembershipCheckout } from "@/features/membership/membership-checkout";

export default async function CheckoutPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return <MembershipCheckout key={attemptId} attemptId={attemptId} />;
}
