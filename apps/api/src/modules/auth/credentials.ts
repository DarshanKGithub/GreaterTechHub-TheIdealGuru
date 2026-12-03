import {
  argon2 as deriveArgon2, createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { Secret, TOTP } from "otpauth";

const argon2 = promisify(deriveArgon2);

function derivePassword(password: string, salt: Buffer) {
  return argon2("argon2id", {
    message: Buffer.from(password),
    nonce: salt,
    parallelism: 1,
    memory: 19456,
    passes: 2,
    tagLength: 32,
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await derivePassword(password, salt);
  return `argon2id-v1:${salt.toString("hex")}:${hash.toString("hex")}`;
}

// The dummy hash still performs an Argon2id derivation for unknown accounts.
const dummy = `argon2id-v1:${"00".repeat(16)}:${"00".repeat(32)}`;

export async function matchesPassword(password: string, storedHash = dummy) {
  const valid = /^argon2id-v1:[0-9a-f]{32}:[0-9a-f]{64}$/.test(storedHash);
  const [, salt, hash] = (valid ? storedHash : dummy).split(":");
  const matches = timingSafeEqual(await derivePassword(password, Buffer.from(salt, "hex")), Buffer.from(hash, "hex"));
  return valid && matches;
}

export const newToken = () => randomBytes(32).toString("base64url");
export const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export function matchesToken(left: string, right: string) {
  return timingSafeEqual(Buffer.from(digest(left), "hex"), Buffer.from(digest(right), "hex"));
}

export function encryptSecret(secret: string, key: Buffer, userId: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(userId));
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

export function decryptSecret(stored: string, key: Buffer, userId: string) {
  const [iv, tag, body] = stored.split(".").map((part) => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(userId));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}

const totp = (secret: Secret) => new TOTP({ issuer: "The Ideal Guru", secret });

export function newAuthenticator() {
  return totp(new Secret({ size: 20 })).secret.base32;
}

export function authenticatorUri(secret: string, email: string) {
  return new TOTP({ issuer: "The Ideal Guru", label: email, secret: Secret.fromBase32(secret) }).toString();
}

export function authenticatorCounter(secret: string, code: string) {
  const timestamp = Date.now();
  const authenticator = totp(Secret.fromBase32(secret));
  const delta = authenticator.validate({ token: code, timestamp, window: 1 });
  return delta === null ? null : Math.floor(timestamp / (authenticator.period * 1000)) + delta;
}
