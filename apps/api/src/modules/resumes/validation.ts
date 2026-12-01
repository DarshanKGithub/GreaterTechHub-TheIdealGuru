import { resumeEntryLimit, resumeSkillLimit, resumeTemplates } from "@tig/contracts";
import { z } from "zod";

const singleLine = (length: number) => z.string().trim().max(length)
  .refine((text) => !/[\u0000-\u001f\u007f-\u009f]/u.test(text), "Use one line of text.");
const paragraph = z.string().transform((text) => text.replace(/\r\n?/g, "\n").replace(/\t/g, " ").trim())
  .pipe(z.string().max(1400).refine((text) => !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u.test(text), "Use plain text."));
const title = singleLine(100).refine((text) => text.length > 0, "Enter a resume title.");
const url = singleLine(280).refine((value) => {
  if (!value) return true;
  const parsed = URL.parse(value);
  return parsed && /^https?:\/\//i.test(value) && !parsed.username && !parsed.password;
}, "Enter an HTTP or HTTPS URL.");
const short = singleLine(140);
const date = singleLine(55);

const education = z.object({ qualification: short, institution: short, dates: date, description: paragraph }).strict();
const project = z.object({ name: short, role: short, url, description: paragraph }).strict();
const experience = z.object({ title: short, organization: short, location: short, dates: date, description: paragraph }).strict();
const achievement = z.object({ title: short, issuer: short, date, description: paragraph }).strict();

export const resumeId = z.string().regex(/^[a-f0-9]{24}$/);
const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1);
export const exportRevision = z.string().regex(/^\d{1,16}$/).transform(Number).pipe(revision).optional();
export const newResume = z.object({ title }).strict();
export const resumeUpdate = z.object({
  title,
  template: z.enum(resumeTemplates),
  revision,
  sections: z.object({
    personal: z.object({
      fullName: short, headline: short,
      email: singleLine(254).refine((value) => !value || z.email().safeParse(value).success, "Enter a valid email address."),
      phone: singleLine(40), location: short, website: url, summary: paragraph,
    }).strict(),
    education: z.array(education).max(resumeEntryLimit),
    skills: z.array(singleLine(90)).transform((values) => values.filter(Boolean))
      .refine((values) => values.length <= resumeSkillLimit, `Enter up to ${resumeSkillLimit} skills.`),
    projects: z.array(project).max(resumeEntryLimit),
    experience: z.array(experience).max(resumeEntryLimit),
    achievements: z.array(achievement).max(resumeEntryLimit),
  }).strict(),
}).strict();

export type ResumeUpdate = z.infer<typeof resumeUpdate>;
