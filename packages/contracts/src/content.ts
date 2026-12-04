export type AnnouncementDraft = { title: string; body: string };
export type EventDetails = { date: string; location: string };
export type HomepageDraft = AnnouncementDraft & { event?: EventDetails };
export type PublishedAnnouncement = AnnouncementDraft & { id: string; publishedAt: string };
export type PublishedEvent = PublishedAnnouncement & { event: EventDetails };
export type ManagedAnnouncement<T extends AnnouncementDraft = AnnouncementDraft> = T & {
  id: string;
  revision: number;
  updatedAt: string;
  published: (PublishedAnnouncement & T) | null;
};
