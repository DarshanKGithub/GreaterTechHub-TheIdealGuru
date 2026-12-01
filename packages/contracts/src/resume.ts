export const resumeTemplates = ["classic", "modern"] as const;
export type ResumeTemplate = (typeof resumeTemplates)[number];
export const resumeTemplateNames: Record<ResumeTemplate, string> = { classic: "Classic", modern: "Modern" };

export type ResumeSections = {
  personal: {
    fullName: string; headline: string; email: string; phone: string; location: string; website: string; summary: string;
  };
  education: { qualification: string; institution: string; dates: string; description: string }[];
  skills: string[];
  projects: { name: string; role: string; url: string; description: string }[];
  experience: { title: string; organization: string; dates: string; location: string; description: string }[];
  achievements: { title: string; issuer: string; date: string; description: string }[];
};

export const resumeEntryLimit = 10;
export const resumeSkillLimit = 30;

export type ResumeDraft = { title: string; template: ResumeTemplate; sections: ResumeSections };
export type ResumeSummary = {
  id: string; title: string; template: ResumeTemplate; updatedAt: string;
};
export type Resume = ResumeSummary & ResumeDraft & { revision: number };

type DisplayEntry = { heading?: string; details?: string; description?: string; url?: string };

function group(title: string, entries: DisplayEntry[]) {
  return { title, entries: entries.filter((entry) => Object.values(entry).some((value) => value?.trim())) };
}

const joinDetails = (...values: string[]) => values.map((value) => value.trim()).filter(Boolean).join(" | ");

export function resumePresentation({ title, sections }: ResumeDraft) {
  const { personal, education, experience, projects, skills, achievements } = sections;
  const groups = [
    group("Summary", [{ description: personal.summary }]),
    group("Experience", experience.map((entry) => ({
      heading: entry.title, details: joinDetails(entry.organization, entry.location, entry.dates), description: entry.description,
    }))),
    group("Education", education.map((entry) => ({
      heading: entry.qualification, details: joinDetails(entry.institution, entry.dates), description: entry.description,
    }))),
    group("Skills", [{ description: skills.map((value) => value.trim()).filter(Boolean).join(", ") }]),
    group("Projects", projects.map((entry) => ({
      heading: entry.name, details: entry.role, description: entry.description, url: entry.url,
    }))),
    group("Achievements", achievements.map((entry) => ({
      heading: entry.title, details: joinDetails(entry.issuer, entry.date), description: entry.description,
    }))),
  ];
  return {
    name: personal.fullName.trim() || title.trim() || "Untitled resume",
    headline: personal.headline,
    contact: joinDetails(personal.email, personal.phone, personal.location),
    website: personal.website,
    groups: groups.filter(({ entries }) => entries.length > 0),
  };
}
