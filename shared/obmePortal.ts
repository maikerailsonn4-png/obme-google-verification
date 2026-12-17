import { createCipheriv, createDecipheriv, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

export type PortalAward = {
  year: number;
  level: "1" | "2" | "3";
  rank: number;
  fullName: string;
  score: number;
  medal: string;
};

export type PortalPayload = PortalAward & { temporaryPassword: string | null };
export type EncryptedPortalPayload = { payloadCiphertext: string; payloadIv: string; payloadAuthTag: string };

export function normalizePortalName(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

function masterKey(): Buffer {
  const hex = (process.env.OBME_PII_ENCRYPTION_KEY ?? "").trim();
  if (!/^[a-fA-F0-9]{64}$/.test(hex)) throw new Error("PORTAL_PII_KEY_UNAVAILABLE");
  return Buffer.from(hex, "hex");
}

function derivedKey(context: string): Buffer {
  return createHmac("sha256", masterKey()).update(`obme-participant-portal:${context}`).digest();
}

export function portalNameFingerprint(fullName: string): string {
  return createHmac("sha256", derivedKey("lookup-v1")).update(normalizePortalName(fullName)).digest("hex");
}

export function encryptPortalPayload(payload: PortalPayload): EncryptedPortalPayload {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derivedKey("profile-v1"), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return { payloadCiphertext: ciphertext.toString("base64"), payloadIv: iv.toString("hex"), payloadAuthTag: cipher.getAuthTag().toString("hex") };
}

export function decryptPortalPayload(row: EncryptedPortalPayload): PortalPayload {
  const decipher = createDecipheriv("aes-256-gcm", derivedKey("profile-v1"), Buffer.from(row.payloadIv, "hex"));
  decipher.setAuthTag(Buffer.from(row.payloadAuthTag, "hex"));
  const value = JSON.parse(Buffer.concat([decipher.update(Buffer.from(row.payloadCiphertext, "base64")), decipher.final()]).toString("utf8")) as Partial<PortalPayload>;
  if (typeof value.fullName !== "string" || !["1", "2", "3"].includes(String(value.level)) || !Number.isInteger(value.year) || !Number.isInteger(value.rank) || !Number.isInteger(value.score) || typeof value.medal !== "string") throw new Error("PORTAL_PROFILE_INVALID");
  return { year: Number(value.year), level: value.level as PortalAward["level"], rank: Number(value.rank), fullName: value.fullName, score: Number(value.score), medal: value.medal, temporaryPassword: typeof value.temporaryPassword === "string" ? value.temporaryPassword : null };
}

const scrypt = (password: string, salt: Buffer, length: number) => new Promise<Buffer>((resolve, reject) => scryptCallback(password, salt, length, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key as Buffer)));

export async function hashPortalPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$16384$8$1$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPortalPassword(password: string, encoded: string): Promise<boolean> {
  const [kind, n, r, p, saltHex, hashHex] = encoded.split("$");
  if (kind !== "scrypt" || n !== "16384" || r !== "8" || p !== "1" || !saltHex || !hashHex || !/^[a-f0-9]{32}$/i.test(saltHex) || !/^[a-f0-9]{128}$/i.test(hashHex)) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}

export function createTemporaryPortalPassword(): string {
  let value: string;
  do { value = `OBME-${randomBytes(18).toString("base64url")}`; }
  while (!/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/[0-9]/.test(value));
  return value;
}

export type SubmittedAttemptIdentity = { id: string; level: string; fullName: string; submittedAt: string | Date | null };
export function findUniqueSubmittedAttempt<T extends SubmittedAttemptIdentity>(attempts: T[], fullName: string, level: string): { match: T | null; ambiguous: boolean } {
  const target = normalizePortalName(fullName);
  const matching = attempts.filter((attempt) => attempt.level === level && attempt.submittedAt !== null && normalizePortalName(attempt.fullName) === target);
  return matching.length === 1 ? { match: matching[0], ambiguous: false } : { match: null, ambiguous: matching.length > 1 };
}
