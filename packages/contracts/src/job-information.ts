export const jobSectors = ["government", "private"] as const;
export const jobEmploymentTypes = ["full-time", "part-time", "contract", "temporary"] as const;
export type JobSector = (typeof jobSectors)[number];
export type JobEmploymentType = (typeof jobEmploymentTypes)[number];
export type JobListingStatus = "draft" | "published" | "archived";

export const jobEmploymentLabels: Record<JobEmploymentType, string> = {
  "full-time": "Full-time", "part-time": "Part-time", contract: "Contract", temporary: "Temporary",
};
export const jobSectorLabels: Record<JobSector, string> = { government: "Government", private: "Private" };

export type JobVacancyDraft = {
  title: string; organization: string; sector: JobSector; employmentType: JobEmploymentType;
  location: string; description: string; eligibility: string; deadline: string; sourceUrl: string;
};
export type JobVacancy = JobVacancyDraft & {
  id: string; status: JobListingStatus; revision: number; availability: "open" | "closed";
};
export type JobVacancyPage = { listings: JobVacancy[]; nextCursor?: string };
export type SavedJobVacancy = {
  id: string; title: string; organization: string; deadline: string; savedAt: string;
  availability: "open" | "closed" | "unavailable";
};
export type SavedJobVacancyPage = { listings: SavedJobVacancy[]; nextCursor?: string };
