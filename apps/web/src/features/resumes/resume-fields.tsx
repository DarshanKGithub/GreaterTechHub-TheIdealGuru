import { resumeEntryLimit, resumeSkillLimit, type ResumeSections } from "@tig/contracts";
import { buttonClass, fieldClass, linkClass } from "@/components/account-ui";

export const sections = [
  ["personal", "Personal details"], ["experience", "Experience"], ["education", "Education"],
  ["skills", "Skills"], ["projects", "Projects"], ["achievements", "Achievements"],
] as const;
export type Section = (typeof sections)[number][0];

type Field<T> = {
  key: Extract<keyof T, string>;
  label: string;
  long?: boolean;
  max?: number;
  type?: "email" | "tel" | "url";
};
type Education = ResumeSections["education"][number];
type Experience = ResumeSections["experience"][number];
type Project = ResumeSections["projects"][number];
type Achievement = ResumeSections["achievements"][number];

const personalFields: Field<ResumeSections["personal"]>[] = [
  { key: "fullName", label: "Full name" }, { key: "headline", label: "Professional headline" },
  { key: "email", label: "Email", type: "email", max: 254 }, { key: "phone", label: "Phone", type: "tel", max: 40 },
  { key: "location", label: "Location" }, { key: "website", label: "Portfolio URL", type: "url", max: 280 },
  { key: "summary", label: "Professional summary", long: true },
];

const educationFields: Field<Education>[] = [
  { key: "qualification", label: "Qualification" }, { key: "institution", label: "Institution" },
  { key: "dates", label: "Dates", max: 55 }, { key: "description", label: "Details", long: true },
];
const experienceFields: Field<Experience>[] = [
  { key: "title", label: "Role" }, { key: "organization", label: "Organization" },
  { key: "dates", label: "Dates", max: 55 }, { key: "location", label: "Location" },
  { key: "description", label: "Responsibilities and results", long: true },
];
const projectFields: Field<Project>[] = [
  { key: "name", label: "Project name" }, { key: "role", label: "Your role" },
  { key: "url", label: "Project URL", type: "url", max: 280 }, { key: "description", label: "Details", long: true },
];
const achievementFields: Field<Achievement>[] = [
  { key: "title", label: "Achievement" }, { key: "issuer", label: "Issuer" },
  { key: "date", label: "Date", max: 55 }, { key: "description", label: "Details", long: true },
];

function TextFields<T extends Record<string, string>>({ values, fields, onChange }: {
  values: T; fields: Field<T>[]; onChange: (value: T) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(({ key, label, long, max, type }) => (
        <label key={key} className={`block text-sm font-medium ${long ? "sm:col-span-2" : ""}`}>
          {label}
          {long ? (
            <textarea className={fieldClass} rows={4} maxLength={1400} value={values[key]}
              onChange={(event) => onChange({ ...values, [key]: event.target.value })} />
          ) : (
            <input className={fieldClass} type={type ?? "text"} maxLength={max ?? 140} value={values[key]}
              onChange={(event) => onChange({ ...values, [key]: event.target.value })} />
          )}
        </label>
      ))}
    </div>
  );
}

function Entries<T extends Record<string, string>>({ label, items, empty, fields, onChange }: {
  label: string; items: T[]; empty: T; fields: Field<T>[]; onChange: (items: T[]) => void;
}) {
  return (
    <div className="space-y-4">
      {items.map((item, index) => (
        <fieldset key={index} className="space-y-3 rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold">{label} {index + 1}</legend>
          <TextFields values={item} fields={fields}
            onChange={(entry) => onChange(items.map((previous, position) => position === index ? entry : previous))} />
          <button type="button" className={`${linkClass} text-sm`}
            aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}
            onClick={() => onChange(items.filter((_, position) => position !== index))}>Remove</button>
        </fieldset>
      ))}
      <button type="button" className={buttonClass} disabled={items.length >= resumeEntryLimit}
        onClick={() => onChange([...items, empty])}>Add {label.toLowerCase()}</button>
      {items.length >= resumeEntryLimit && <p className="text-sm text-slate-600">Maximum {resumeEntryLimit} entries.</p>}
    </div>
  );
}

export function ResumeFields({ section, values, onChange }: {
  section: Section; values: ResumeSections;
  onChange: <K extends Section>(section: K, sectionValue: ResumeSections[K]) => void;
}) {
  switch (section) {
    case "personal":
      return <TextFields values={values.personal} fields={personalFields} onChange={(value) => onChange("personal", value)} />;
    case "experience":
      return <Entries label="Experience" items={values.experience} fields={experienceFields}
        empty={{ title: "", organization: "", dates: "", location: "", description: "" }}
        onChange={(value) => onChange("experience", value)} />;
    case "education":
      return <Entries label="Education" items={values.education} fields={educationFields}
        empty={{ qualification: "", institution: "", dates: "", description: "" }}
        onChange={(value) => onChange("education", value)} />;
    case "projects":
      return <Entries label="Project" items={values.projects} fields={projectFields}
        empty={{ name: "", role: "", url: "", description: "" }}
        onChange={(value) => onChange("projects", value)} />;
    case "achievements":
      return <Entries label="Achievement" items={values.achievements} fields={achievementFields}
        empty={{ title: "", issuer: "", date: "", description: "" }}
        onChange={(value) => onChange("achievements", value)} />;
    case "skills":
      return (
        <label className="block text-sm font-medium">Skills
          <textarea className={fieldClass} rows={6} maxLength={3000} value={values.skills.join("\n")}
            onChange={(event) => onChange("skills", event.target.value.split("\n"))} />
          <span className="mt-1 block font-normal text-slate-600">Enter one skill per line, up to {resumeSkillLimit} skills.</span>
        </label>
      );
  }
}
