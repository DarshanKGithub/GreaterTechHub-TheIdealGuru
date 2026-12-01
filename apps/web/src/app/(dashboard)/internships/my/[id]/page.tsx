import { MyInternship } from "@/features/internships/customer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <MyInternship id={(await params).id} />;
}
