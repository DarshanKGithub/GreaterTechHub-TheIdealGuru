import { notFound } from "next/navigation";
import { ServiceCheckout } from "@/features/services/customer";

export default async function ServiceOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/.test(id)) notFound();
  return <ServiceCheckout id={id} />;
}
