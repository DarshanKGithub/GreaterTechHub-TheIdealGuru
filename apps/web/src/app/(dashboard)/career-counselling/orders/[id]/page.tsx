import { BookingPayment } from "@/features/counselling/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <BookingPayment id={(await params).id} />;
}
