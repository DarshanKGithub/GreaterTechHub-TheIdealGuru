import { serviceKinds, type ServiceKind } from "@tig/contracts";
import { notFound } from "next/navigation";
import { ServiceCatalog } from "@/features/services/customer";

export default async function ServicePage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!serviceKinds.includes(kind as ServiceKind)) notFound();
  return <ServiceCatalog key={kind} kind={kind as ServiceKind} />;
}
