import { AdminInternshipListing } from "@/features/internships/admin";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <AdminInternshipListing id={(await params).id} />;
}
