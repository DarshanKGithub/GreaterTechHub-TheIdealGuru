import express, { type Request, type Response } from "express";
import { zipSync, strToU8 } from "fflate";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { limit } from "../auth/rate-limit.js";
import { createBrowserAuth } from "../auth/browser-auth.js";
import { requireRoles } from "../auth/roles.js";
import type { AuthOptions } from "../auth/router.js";
import { validate } from "../auth/validation.js";

const text = (maximum: number) => z.string().trim().min(1).max(maximum).refine((value) => !value.includes("\u0000"));
const phone = z.string().trim().min(7).max(24).regex(/^[+0-9() .-]+$/);
const registrationForm = z.strictObject({
  programName: text(160).refine((value) => value.length >= 2),
  studentName: text(160).refine((value) => value.length >= 2),
  classCourse: text(120),
  institution: text(200).refine((value) => value.length >= 2),
  phone,
  email: z.union([z.email().max(254), z.literal("")]).transform((value) => value || null),
  guardianName: z.string().trim().max(160).optional().transform((value) => value || null),
  guardianPhone: z.union([phone, z.literal("")]).optional().transform((value) => value || null),
  city: z.string().trim().max(120).optional().transform((value) => value || null),
  consent: z.literal(true),
});

type RegistrationRow = {
  registrationNo: number; programName: string; studentName: string; classCourse: string; institution: string;
  phone: string; email: string | null; guardianName: string | null; guardianPhone: string | null;
  city: string | null; consent: boolean; createdAt: Date;
};

const xml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&apos;",
})[character]!);

function columnName(column: number) {
  let name = "";
  for (let current = column; current > 0; current = Math.floor((current - 1) / 26)) {
    name = String.fromCharCode(65 + ((current - 1) % 26)) + name;
  }
  return name;
}

function isAllowedOrigin(requestOrigin: string | undefined, configuredOrigin: string) {
  if (!requestOrigin) return false;
  try {
    const request = new URL(requestOrigin);
    const configured = new URL(configuredOrigin);
    const host = (hostname: string) => hostname.replace(/^www\./i, "");
    return request.protocol === configured.protocol && request.port === configured.port &&
      host(request.hostname) === host(configured.hostname);
  } catch {
    return false;
  }
}

function workbook(rows: RegistrationRow[]) {
  const headers = ["No.", "Registration ID", "Program", "Student name", "Class/course", "School/college",
    "Phone", "Email", "Parent/guardian", "Guardian phone", "City", "Consent", "Registered at (UTC)"];
  const values = [headers, ...rows.map((row, index) => [index + 1, `TIG-${String(row.registrationNo).padStart(5, "0")}`,
    row.programName, row.studentName, row.classCourse, row.institution, row.phone, row.email, row.guardianName,
    row.guardianPhone, row.city, row.consent ? "Yes" : "No", new Date(row.createdAt).toISOString()])];
  const sheetRows = values.map((cells, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const rowCells = cells.map((value, index) => {
      const reference = `${columnName(index + 1)}${rowNumber}`;
      const style = rowIndex === 0 ? ' s="1"' : "";
      return `<c r="${reference}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
    }).join("");
    return `<row r="${rowNumber}">${rowCells}</row>`;
  }).join("");
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="18"/><cols><col min="1" max="13" width="22" customWidth="1"/></cols>` +
    `<sheetData>${sheetRows}</sheetData><autoFilter ref="A1:M${values.length}"/></worksheet>`;
  const files = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Student Registrations" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    "xl/styles.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    "xl/worksheets/sheet1.xml": strToU8(sheet),
  };
  return zipSync(files, { level: 6 });
}

async function registrationPdf(rows: RegistrationRow[]) {
  const doc = new PDFDocument({ size: "A3", layout: "landscape", margin: 28,
    info: { Title: "Student registrations", Creator: "The Ideal Guru" } });
  const chunks: Buffer[] = [];
  const complete = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.once("end", () => resolve(Buffer.concat(chunks)));
    doc.once("error", reject);
  });
  const headers = ["No.", "Registration ID", "Program", "Student name", "Class/course", "School/college", "Phone", "Email", "Parent/guardian", "Guardian phone", "City", "Consent", "Registered at (UTC)"];
  const widths = [30, 72, 100, 95, 75, 108, 76, 120, 95, 78, 68, 42, 100];
  const xPositions = widths.map((_, index) => widths.slice(0, index).reduce((sum, width) => sum + width, 28));
  const bottom = () => doc.page.height - 28;
  const drawHeader = () => {
    doc.font("Helvetica-Bold").fontSize(7).fillColor("#24211f");
    headers.forEach((header, index) => doc.text(header, xPositions[index], 43, { width: widths[index], height: 18 }));
    doc.moveTo(28, 63).lineTo(doc.page.width - 28, 63).lineWidth(0.6).stroke("#b7aaa0");
    doc.font("Helvetica").fontSize(6.5).fillColor("#24211f");
  };
  const drawTitle = () => {
    doc.font("Helvetica-Bold").fontSize(16).fillColor("#24211f").text("Student registrations", 28, 12);
    doc.font("Helvetica").fontSize(8).fillColor("#625950").text(`${rows.length} records · Generated ${new Date().toISOString()}`, 28, 30);
    drawHeader();
  };
  drawTitle();
  let y = 67;
  rows.forEach((row, rowIndex) => {
    const values = [rowIndex + 1, `TIG-${String(row.registrationNo).padStart(5, "0")}`, row.programName, row.studentName,
      row.classCourse, row.institution, row.phone, row.email, row.guardianName, row.guardianPhone, row.city,
      row.consent ? "Yes" : "No", new Date(row.createdAt).toISOString()];
    doc.font("Helvetica").fontSize(6.5);
    const lineCounts = values.map((value, index) => doc.heightOfString(String(value ?? ""), { width: widths[index] - 4 }));
    const height = Math.max(20, ...lineCounts.map((value) => value + 5));
    if (y + height > bottom()) {
      doc.addPage();
      drawTitle();
      y = 67;
    }
    if (rowIndex % 2 === 1) doc.rect(28, y - 2, doc.page.width - 56, height).fill("#fbf4ed");
    doc.fillColor("#24211f").font("Helvetica").fontSize(6.5);
    values.forEach((value, index) => doc.text(String(value ?? ""), xPositions[index] + 2, y, { width: widths[index] - 4, height: height - 2 }));
    y += height;
  });
  doc.end();
  return complete;
}

export function studentRegistrationsRouter(isReady: () => boolean, origin: string, auth?: AuthOptions) {
  const router = express.Router();
  const publicPath = "/student-registrations";
  const adminPath = "/admin/student-registrations";
  router.use([publicPath, adminPath], (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (!isReady()) throw new HttpError(503, "REGISTRATION_UNAVAILABLE", "Student registration is temporarily unavailable.");
    next();
  });

  router.post(publicPath, express.json({ limit: "16kb" }), async (request, response) => {
    if (!isAllowedOrigin(request.get("Origin"), origin) || !request.is("application/json")) {
      throw new HttpError(403, "ORIGIN_REJECTED", "Submit the registration form from the website.");
    }
    await limit("student-registration", request.ip ?? "unknown", 1000, 60 * 60 * 1000);
    const input = validate(registrationForm, request.body);
    const saved = await db().begin(async (sql) => {
      const id = newId();
      const [registration] = await sql<Pick<RegistrationRow, "registrationNo" | "createdAt">[]>`
        INSERT INTO student_registrations (_id, program_name, student_name, class_course, institution, phone, email,
          guardian_name, guardian_phone, city, consent)
        VALUES (${id}, ${input.programName}, ${input.studentName}, ${input.classCourse}, ${input.institution},
          ${input.phone}, ${input.email}, ${input.guardianName}, ${input.guardianPhone}, ${input.city}, ${input.consent})
        RETURNING registration_no, created_at`;
      return registration;
    });
    response.status(201).json({ data: { registrationNo: saved.registrationNo, createdAt: saved.createdAt }, meta: {} });
  });

  if (!auth) {
    router.use(adminPath, (_request, _response, next) => next(new HttpError(503, "ADMIN_UNAVAILABLE", "Administrator access is not configured.")));
    return router;
  }
  const browser = createBrowserAuth(auth.origin, auth.accessKey);
  router.use(adminPath, async (request, _response, next) => {
    const user = await browser.signedInUser(request);
    requireRoles(user, "admin", "super_admin");
    next();
  });
  router.get(adminPath, async (_request, response) => {
    const [total] = await Promise.all([
      db()<{ count: number }[]>`SELECT count(*) AS count FROM student_registrations`,
    ]);
    response.json({ data: { count: total[0].count }, meta: {} });
  });
  router.get(`${adminPath}/records`, async (request, response) => {
    const page = Math.max(1, Math.min(100_000, Number(request.query.page) || 1));
    const pageSize = Math.max(1, Math.min(100, Number(request.query.pageSize) || 50));
    const query = typeof request.query.q === "string" ? request.query.q.trim().slice(0, 120) : "";
    const pattern = `%${query}%`;
    const where = query ? db()`WHERE program_name ILIKE ${pattern} OR student_name ILIKE ${pattern}
      OR class_course ILIKE ${pattern} OR institution ILIKE ${pattern} OR phone ILIKE ${pattern}
      OR COALESCE(email, '') ILIKE ${pattern} OR COALESCE(city, '') ILIKE ${pattern}` : db()``;
    const [records, [count]] = await Promise.all([
      db()<RegistrationRow[]>`SELECT registration_no, program_name, student_name, class_course, institution, phone,
        email, guardian_name, guardian_phone, city, consent, created_at FROM student_registrations
        ${where} ORDER BY registration_no DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      db()<{ count: number }[]>`SELECT count(*) AS count FROM student_registrations ${where}`,
    ]);
    response.json({ data: { records: records.map((row) => ({ ...row,
      registrationId: `TIG-${String(row.registrationNo).padStart(5, "0")}` })), total: count.count, page, pageSize }, meta: {} });
  });
  router.get(`${adminPath}/export.xlsx`, async (_request: Request, response: Response) => {
    const rows = await db()<RegistrationRow[]>`SELECT registration_no, program_name, student_name, class_course,
      institution, phone, email, guardian_name, guardian_phone, city, consent, created_at
      FROM student_registrations ORDER BY registration_no ASC`;
    const file = workbook(rows);
    const date = new Date().toISOString().slice(0, 10);
    response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    response.setHeader("Content-Disposition", `attachment; filename="student-registrations-${date}.xlsx"`);
    response.send(Buffer.from(file));
  });
  router.get(`${adminPath}/export.pdf`, async (_request: Request, response: Response) => {
    const rows = await db()<RegistrationRow[]>`SELECT registration_no, program_name, student_name, class_course,
      institution, phone, email, guardian_name, guardian_phone, city, consent, created_at
      FROM student_registrations ORDER BY registration_no ASC`;
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader("Content-Disposition", `attachment; filename="student-registrations-${new Date().toISOString().slice(0, 10)}.pdf"`);
    response.send(await registrationPdf(rows));
  });
  return router;
}
