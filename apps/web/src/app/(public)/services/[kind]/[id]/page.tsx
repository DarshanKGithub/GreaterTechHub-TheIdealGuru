import { serviceKinds, type ServiceKind } from "@tig/contracts";
import { notFound } from "next/navigation";
import { ServiceDetail } from "@/features/services/customer";

export default async function ServiceDetailPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (!serviceKinds.includes(kind as ServiceKind) || !/^[a-f0-9]{24}$/.test(id)) notFound();
  return <ServiceDetail key={id} kind={kind as ServiceKind} id={id} />;
}
