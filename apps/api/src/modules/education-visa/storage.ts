import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createConnection } from "node:net";
import { resolve } from "node:path";
import { visaMaxDocumentBytes, type VisaDocumentType } from "@tig/contracts";
import { HttpError } from "../../http-error.js";

const ttlMs = 5 * 60_000;
const scanUnavailable = () => new HttpError(503, "VISA_SCAN_UNAVAILABLE", "Document scanning is unavailable. Try again later.");
const invalidPermit = () => new HttpError(403, "VISA_DOCUMENT_PERMIT_INVALID", "Request a new document link and try again.");
const signatures: Record<VisaDocumentType, Buffer> = {
  "application/pdf": Buffer.from("%PDF-"),
  "image/png": Buffer.from("89504e470d0a1a0a", "hex"),
  "image/jpeg": Buffer.from("ffd8ff", "hex"),
};

export function verifyVisaMedia(type: VisaDocumentType, bytes: Buffer) {
  const signature = signatures[type];
  if (!bytes.length || bytes.length > visaMaxDocumentBytes || !bytes.subarray(0, signature.length).equals(signature)) {
    throw new HttpError(415, "VISA_DOCUMENT_TYPE", "Upload a matching PDF, PNG, or JPEG file of up to 5 MB.");
  }
}

export async function scanVisaDocument(bytes: Buffer, host: string, port: number) {
  return new Promise<void>((done, reject) => {
    const socket = createConnection({ host, port });
    const deadline = setTimeout(() => socket.destroy(scanUnavailable()), 15_000);
    let reply = "";
    let finished = false;
    function complete(error?: HttpError) {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      socket.destroy();
      if (error) reject(error);
      else done();
    }
    socket.once("connect", () => {
      const size = Buffer.alloc(4);
      size.writeUInt32BE(bytes.length);
      socket.write(Buffer.concat([Buffer.from("zINSTREAM\0"), size, bytes, Buffer.alloc(4)]));
    });
    socket.on("data", (chunk: Buffer) => {
      reply += chunk.toString("utf8");
      if (reply.length > 4096) return complete(scanUnavailable());
      const end = reply.indexOf("\0");
      if (end === -1) return;
      const verdict = reply.slice(0, end);
      if (verdict === "stream: OK") complete();
      else if (verdict.endsWith(" FOUND")) complete(new HttpError(422, "VISA_DOCUMENT_REJECTED", "The security scanner rejected this document."));
      else complete(scanUnavailable());
    });
    socket.once("error", () => complete(scanUnavailable()));
    socket.once("close", () => complete(scanUnavailable()));
  });
}

type DocumentOperation = "upload" | "download";

export function createVisaDocumentStore(options: { directory: string; key: Buffer; scan: (bytes: Buffer) => Promise<void> }) {
  const directory = resolve(options.directory);
  const signingKey = createHmac("sha256", options.key).update("education-visa/permit/v1").digest();
  const encryptionKey = createHmac("sha256", options.key).update("education-visa/storage/v1").digest();
  const location = (key: string) => {
    if (!/^[0-9a-f]{48}$/.test(key)) throw new Error("Invalid private document key.");
    return resolve(directory, key);
  };
  const signature = (payload: string) => createHmac("sha256", signingKey).update(payload).digest();

  return {
    async put(type: VisaDocumentType, data: Buffer) {
      verifyVisaMedia(type, data);
      await options.scan(data);
      const key = randomBytes(24).toString("hex");
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", encryptionKey, nonce).setAAD(Buffer.from(key));
      const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(location(key), Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]), { flag: "wx", mode: 0o600 });
      return key;
    },
    async read(key: string) {
      const encrypted = await readFile(location(key)).catch((cause: unknown) => {
        if (cause && typeof cause === "object" && "code" in cause && cause.code === "ENOENT") {
          throw new HttpError(404, "VISA_DOCUMENT_NOT_FOUND", "The document was removed or replaced. Refresh the case.");
        }
        throw cause;
      });
      const decipher = createDecipheriv("aes-256-gcm", encryptionKey, encrypted.subarray(0, 12))
        .setAAD(Buffer.from(key)).setAuthTag(encrypted.subarray(12, 28));
      return Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]);
    },
    async remove(key: string) {
      try { await rm(location(key), { force: true }); }
      catch { console.error("Could not remove an encrypted visa document object."); }
    },
    permit(operation: DocumentOperation, actor: string, itemId: string, version: string) {
      const expiry = Date.now() + ttlMs;
      const value = signature(JSON.stringify([operation, actor, itemId, version, expiry])).toString("base64url");
      const path = `/documents/${itemId}/${operation}?permit=${expiry}.${value}`;
      return { path, expiresAt: new Date(expiry).toISOString() };
    },
    verify(token: unknown, operation: DocumentOperation, actor: string, itemId: string, version: string) {
      if (typeof token !== "string" || !/^\d{13}\.[a-zA-Z0-9_-]{43}$/.test(token)) throw invalidPermit();
      const [expiresAt, encoded] = token.split(".");
      const expiry = Number(expiresAt);
      const supplied = Buffer.from(encoded, "base64url");
      if (expiry <= Date.now() || !timingSafeEqual(signature(JSON.stringify([operation, actor, itemId, version, expiry])), supplied)) {
        throw invalidPermit();
      }
    },
  };
}

export type VisaDocumentStore = ReturnType<typeof createVisaDocumentStore>;
