export type AnnouncementDraft = { title: string; body: string };
export type PublishedAnnouncement = AnnouncementDraft & { id: string; publishedAt: string };
export type ManagedAnnouncement = AnnouncementDraft & {
  id: string;
  revision: number;
  updatedAt: string;
  published: PublishedAnnouncement | null;
};
