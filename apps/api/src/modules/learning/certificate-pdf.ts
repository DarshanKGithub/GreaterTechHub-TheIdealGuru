import type { VerifiedCertificate } from "@tig/contracts";
import PDFDocument from "pdfkit";
import { HttpError } from "../../http-error.js";
import { createPdfTextLayout, type TextStyle } from "../../pdf/text.js";

const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "UTC" });

export async function renderCertificatePdf(certificate: VerifiedCertificate, origin: string): Promise<Buffer> {
  const url = new URL(`/certificates/verify/${certificate.code}`, origin).href;
  const doc = new PDFDocument({
    size: "A4", layout: "landscape", margin: 0,
    info: { Title: "Course completion certificate", Creator: "The Ideal Guru" },
  });
  const chunks: Buffer[] = [];
  const complete = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.once("end", () => resolve(Buffer.concat(chunks)));
    doc.once("error", reject);
  });
  try {
    const { width, height } = doc.page;
    const margin = 96;
    const text = createPdfTextLayout(doc, width - 2 * margin, () =>
      new HttpError(422, "CERTIFICATE_PDF_UNSUPPORTED_TEXT", "The certificate includes characters unavailable in the PDF fonts."));

    function centered(value: string, y: number, style: TextStyle, maximumHeight = Infinity) {
      const settings: TextStyle = { ...style, align: "center" };
      let lines = text.lines(value, settings);
      while (lines.length * settings.size * 1.4 > maximumHeight && settings.size > 15) {
        settings.size -= 1;
        lines = text.lines(value, settings);
      }
      const lineHeight = settings.size * 1.4;
      for (const [index, line] of lines.entries()) text.draw(line, margin, y + index * lineHeight, settings);
      return y + lines.length * lineHeight;
    }

    const ink = "#172554";
    const accent = "#3730a3";
    const muted = "#475569";
    doc.rect(28, 28, width - 56, height - 56).lineWidth(1.5).stroke(ink);
    doc.rect(35, 35, width - 70, height - 70).lineWidth(0.6).stroke("#a5b4fc");
    doc.rect(width / 2 - 32, 57, 64, 4).fill(accent);
    centered("THE IDEAL GURU", 78, { size: 14, color: accent, weight: "bold" });
    centered("Certificate of Completion", 116, { size: 34, color: ink, weight: "bold" });
    if (certificate.test) centered("TEST CERTIFICATE", 170, { size: 12, color: muted, weight: "bold" });
    centered("Presented to", 207, { size: 14, color: muted });
    let y = centered(certificate.recipientName, 235, { size: 42, color: accent, weight: "bold" }, 103);
    y = centered("for completing", y + 12, { size: 14, color: muted });
    centered(certificate.courseTitle, y + 8, { size: 25, color: ink, weight: "bold" }, 92);

    doc.moveTo(margin, 467).lineTo(width - margin, 467).lineWidth(0.7).stroke("#cbd5e1");
    centered(`Issued ${date.format(new Date(certificate.issuedAt))} · Certificate code ${certificate.code}`, 483, { size: 11, color: muted });
    centered("Verify this certificate online", 512, { size: 12, color: accent, weight: "bold", url });
    doc.end();
    return await complete;
  } catch (error) {
    doc.destroy();
    throw error;
  }
}
