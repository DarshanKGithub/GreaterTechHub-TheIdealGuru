import { MembershipOrderPage } from "@/features/membership/membership-order";

export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <MembershipOrderPage key={orderId} orderId={orderId} />;
}
