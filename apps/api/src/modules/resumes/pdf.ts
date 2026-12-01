import { resumePresentation, type ResumeDraft } from "@tig/contracts";
import PDFDocument from "pdfkit";
import { HttpError } from "../../http-error.js";
import { createPdfTextLayout, type TextStyle } from "../../pdf/text.js";

const templates = {
  classic: { accent: "#0f172a", rule: "#cbd5e1", nameSize: 27, align: "center" },
  modern: { accent: "#3730a3", rule: "#c7d2fe", nameSize: 31, align: "left" },
} as const;

export async function renderResumePdf(draft: ResumeDraft): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4", margin: 48, bufferPages: true,
    info: { Title: draft.title, Creator: "The Ideal Guru" },
  });
  const template = templates[draft.template];
  const contents = resumePresentation(draft);
  const chunks: Buffer[] = [];
  const complete = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.once("end", () => resolve(Buffer.concat(chunks)));
    doc.once("error", reject);
  });
  const margin = 48;
  const column = doc.page.width - 2 * margin;
  const bottom = doc.page.height - margin;
  let y = margin;

  const textLayout = createPdfTextLayout(doc, column, () =>
    new HttpError(422, "RESUME_PDF_UNSUPPORTED_TEXT", "Some characters cannot be exported with the available PDF fonts. Review the text and try again."));

  function ensureSpace(height: number) {
    if (y + height <= bottom) return;
    doc.addPage();
    y = margin;
  }

  function print(text: string | undefined, style: TextStyle) {
    if (!text?.trim()) return;
    const lineHeight = style.size * 1.4;
    for (const line of textLayout.lines(text, style)) {
      ensureSpace(lineHeight);
      textLayout.draw(line, margin, y, style);
      y += lineHeight;
    }
  }

  try {
    if (draft.template === "modern") doc.rect(margin, y, column, 4).fill(template.accent);
    y += draft.template === "modern" ? 15 : 0;
    print(contents.name, { size: template.nameSize, color: template.accent, weight: "bold", align: template.align });
    print(contents.headline, { size: 12, color: "#334155", align: template.align });
    print(contents.contact, { size: 10, color: "#475569", align: template.align });
    print(contents.website, { size: 10, color: "#4338ca", align: template.align, url: contents.website || undefined });
    y += 13;

    for (const group of contents.groups) {
      ensureSpace(56);
      if (draft.template === "classic") {
        doc.moveTo(margin, y).lineTo(margin + column, y).lineWidth(0.65).stroke(template.rule);
        y += 5;
      }
      print(group.title, { size: 12, color: template.accent, weight: "bold" });
      y += 4;
      for (const entry of group.entries) {
        ensureSpace(32);
        print(entry.heading, { size: 11, color: "#0f172a", weight: "bold" });
        print(entry.details, { size: 10, color: "#475569" });
        print(entry.description, { size: 10.5, color: "#1e293b" });
        print(entry.url, { size: 10, color: "#4338ca", url: entry.url });
        y += 8;
      }
      y += 5;
    }

    const pages = doc.bufferedPageRange();
    if (pages.count > 1) {
      for (let index = 0; index < pages.count; index++) {
        doc.switchToPage(pages.start + index);
        const label = `${index + 1} / ${pages.count}`;
        doc.font("regular-0").fontSize(9).fillColor("#64748b");
        doc.text(label, margin + column - doc.widthOfString(label), bottom + 14, { lineBreak: false });
      }
    }
    doc.end();
    return await complete;
  } catch (error) {
    doc.destroy();
    throw error;
  }
}
