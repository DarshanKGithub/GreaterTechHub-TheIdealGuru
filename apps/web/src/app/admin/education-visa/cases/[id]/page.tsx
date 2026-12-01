import { ManageVisaCase } from "@/features/education-visa/admin";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ManageVisaCase id={(await params).id} />;
}
