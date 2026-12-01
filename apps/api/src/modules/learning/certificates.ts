import type { CertificateVerification, PaymentMode, VerifiedCertificate } from "@tig/contracts";
import { db } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

type CertificateRow = {
  verificationCode: string;
  recipientName: string;
  courseTitle: string;
  paymentMode: PaymentMode | null;
  issuedAt: Date;
  status: "completed" | "refunded";
};

const missing = () => new HttpError(404, "CERTIFICATE_NOT_FOUND", "Certificate not found.");

function validCertificate(row: CertificateRow): VerifiedCertificate {
  return {
    code: row.verificationCode, status: "valid", recipientName: row.recipientName, courseTitle: row.courseTitle,
    issuedAt: row.issuedAt.toISOString(), test: row.paymentMode === "test",
  };
}

export async function ownedCertificate(userId: string, enrollmentId: string, mode: PaymentMode) {
  const [row] = await db()<CertificateRow[]>`
    SELECT c.*, e.status FROM learning_certificates c JOIN learning_enrollments e ON e._id = c.enrollment_id
    WHERE c.enrollment_id = ${enrollmentId} AND e.user_id = ${userId} AND e.status = 'completed'
      AND (c.payment_mode IS NULL OR c.payment_mode = ${mode})
  `;
  if (!row) throw missing();
  return validCertificate(row);
}

export async function verifyCertificate(code: string, mode: PaymentMode): Promise<CertificateVerification> {
  const [row] = await db()<CertificateRow[]>`
    SELECT c.*, e.status FROM learning_certificates c JOIN learning_enrollments e ON e._id = c.enrollment_id
    WHERE c.verification_code = ${code} AND e.status IN ('completed', 'refunded')
      AND (c.payment_mode IS NULL OR c.payment_mode = ${mode})
  `;
  if (!row) throw missing();
  if (row.status === "refunded") return { code, status: "revoked", test: row.paymentMode === "test" };
  return validCertificate(row);
}
