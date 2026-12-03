export const supportCategories = ["account", "learning", "payment", "service", "other"] as const;
export const supportStatuses = ["open", "resolved"] as const;
export const supportPriorities = ["normal", "high"] as const;

export type SupportCategory = (typeof supportCategories)[number];
export type SupportStatus = (typeof supportStatuses)[number];
export type SupportPriority = (typeof supportPriorities)[number];

export type SupportTicket = {
  id: string;
  subject: string;
  category: SupportCategory;
  status: SupportStatus;
  priority: SupportPriority;
  createdAt: string;
  updatedAt: string;
  assigneeName?: string | null;
  assigneeEmail?: string | null;
};

export type SupportMessage = {
  number: number;
  authorKind: "customer" | "staff";
  kind: "message" | "note" | "resolved" | "reopened";
  body: string;
  createdAt: string;
};

export type SupportTicketPage = { tickets: SupportTicket[]; next: string | null };
export type SupportConversation = {
  ticket: SupportTicket;
  messages: SupportMessage[];
  before: number | null;
};
export type SupportQueue = SupportTicketPage & { open: number; resolved: number; unassigned: number };

export type NotificationCategory = "support" | "membership" | "learning" | "booking" |
  "payment" | "security" | "announcement" | "career";
export type NotificationPreferences = { support: boolean; membership: boolean };
export type AccountNotification = {
  id: string;
  category: NotificationCategory;
  title: string;
  supportTicketId: string | null;
  createdAt: string;
  readAt: string | null;
};
export type NotificationPage = { notifications: AccountNotification[]; next: string | null; unread: number };
