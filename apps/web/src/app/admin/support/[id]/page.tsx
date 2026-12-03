import { TicketConversation } from "@/features/support/conversation";

export default async function StaffTicketPage({ params }: { params: Promise<{ id: string }> }) {
  return <TicketConversation id={(await params).id} staff />;
}
