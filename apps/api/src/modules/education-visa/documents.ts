import type { PaymentMode, VisaDocumentType, VisaItem } from "@tig/contracts";
import { db } from "../../db/database.js";
import { HttpError } from "../../http-error.js";
import { lockVisaCase, visaCase } from "./cases.js";
import type { VisaDocumentStore } from "./storage.js";

const missingDocument = () => new HttpError(404, "VISA_DOCUMENT_NOT_FOUND", "Visa document not found.");
const lockedDocument = () => new HttpError(409, "VISA_DOCUMENT_LOCKED", "This checklist item is no longer open for uploads.");
type DocumentAccess = {
  caseId: string; status: VisaItem["status"]; caseStatus: string; mode: PaymentMode;
  storageKey: string | null; mediaType: VisaDocumentType | null;
};

export async function visaDocument(itemId: string, userId: string | null, mode: PaymentMode) {
  const [item] = await db()<DocumentAccess[]>`SELECT i.case_id, i.status, i.storage_key, i.media_type, c.status AS case_status, c.mode
    FROM education_visa_items i JOIN education_visa_cases c ON c._id = i.case_id WHERE i._id = ${itemId}
      AND ((${userId}::text IS NOT NULL AND c.user_id = ${userId})
        OR (${userId}::text IS NULL AND c.mode = ${mode} AND c.status IN ('active', 'submitted', 'decided')))`;
  if (!item) throw missingDocument();
  return item;
}

export function requireVisaUpload(item: DocumentAccess, mode: PaymentMode) {
  if (item.mode !== mode || item.caseStatus !== "active" || item.status === "accepted") throw lockedDocument();
}

export async function uploadVisaDocument(itemId: string, userId: string, mode: PaymentMode, permit: unknown,
  type: VisaDocumentType, bytes: Buffer, store: VisaDocumentStore) {
  const item = await visaDocument(itemId, userId, mode);
  requireVisaUpload(item, mode);
  store.verify(permit, "upload", userId, itemId, item.storageKey ?? "");
  const key = await store.put(type, bytes);
  try {
    await db().begin(async (sql) => {
      const record = await lockVisaCase(sql, item.caseId, mode, userId);
      if (record.status !== "active") throw lockedDocument();
      const [saved] = await sql`UPDATE education_visa_items SET status = 'uploaded', storage_key = ${key}, media_type = ${type},
        size = ${bytes.length}, uploaded_at = now(), review_note = NULL
        WHERE _id = ${itemId} AND case_id = ${item.caseId} AND status <> 'accepted'
          AND storage_key IS NOT DISTINCT FROM ${item.storageKey} RETURNING _id`;
      if (!saved) throw lockedDocument();
      await sql`UPDATE education_visa_cases SET updated_at = now() WHERE _id = ${item.caseId}`;
    });
  } catch (cause) {
    await store.remove(key);
    throw cause;
  }
  if (item.storageKey) await store.remove(item.storageKey);
  return visaCase(userId, mode, item.caseId);
}

export async function reviewVisaDocument(caseId: string, itemId: string, mode: PaymentMode,
  input: { status: "accepted" | "changes_requested"; version: string; note?: string }) {
  await db().begin(async (sql) => {
    const record = await lockVisaCase(sql, caseId, mode);
    if (record.status !== "active") throw lockedDocument();
    const [reviewed] = await sql`UPDATE education_visa_items SET status = ${input.status}, review_note = ${input.note ?? null}
      WHERE _id = ${itemId} AND case_id = ${caseId} AND status = 'uploaded'
        AND encode(sha256(convert_to(storage_key, 'UTF8')), 'hex') = ${input.version} RETURNING _id`;
    if (!reviewed) throw new HttpError(409, "VISA_DOCUMENT_NOT_REVIEWABLE", "The document changed or has already been reviewed. Reload the case before reviewing it.");
    await sql`UPDATE education_visa_cases SET updated_at = now() WHERE _id = ${caseId}`;
  });
  return visaCase(null, mode, caseId);
}

export function requireVisaDownload(item: DocumentAccess) {
  if (!item.storageKey || !item.mediaType) throw missingDocument();
  return { key: item.storageKey, type: item.mediaType };
}
