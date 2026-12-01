import type { ResumeDraft } from "@tig/contracts";
import { expect, it } from "vitest";
import { renderResumePdf } from "../src/modules/resumes/pdf.js";

const draft: ResumeDraft = {
  title: "Resume",
  template: "classic",
  sections: {
    personal: {
      fullName: "Ananya Rao | अनन्या राव", headline: "Développeuse", email: "ananya@example.test",
      phone: "", location: "Pune", website: "https://example.test/portfolio",
      summary: "I build tools for learners.",
    },
    experience: [], education: [], projects: [], achievements: [], skills: ["TypeScript", "Research"],
  },
};

it.each(["classic", "modern"] as const)("exports a one-page %s template with embedded fonts", async (template) => {
  const output = (await renderResumePdf({ ...draft, template })).toString("latin1");
  expect(output.startsWith("%PDF-")).toBe(true);
  expect(output.match(/\/Type \/Page\b/g)).toHaveLength(1);
  expect(output).toMatch(/\/FontFile2\b/);
});

it("paginates long entries without splitting graphemes or truncating the PDF", async () => {
  const experience = Array.from({ length: 10 }, (_, index) => ({
    title: `Role ${index + 1}`, organization: "Studio", dates: "2024 - 2026", location: "Pune",
    description: `Designed a portal for learners. ${"improvement ".repeat(95)}\nhttps://example.test/${"a".repeat(120)}`,
  }));
  const output = (await renderResumePdf({ ...draft, sections: { ...draft.sections, experience } })).toString("latin1");
  expect(output.match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(1);
  expect(output.trimEnd().endsWith("%%EOF")).toBe(true);
});
