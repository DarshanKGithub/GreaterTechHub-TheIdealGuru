import { InternshipDetail } from "@/features/internships/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <InternshipDetail id={(await params).id} />;
}
