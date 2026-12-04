import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import express from "express";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { obmeExamAttempts, obmeExamCalculationFiles } from "../../drizzle/schema";
import { storagePutPrivate } from "../storage";

const COOKIE = "obme_exam_session";
const DURATION_MS = 7 * 60 * 60 * 1000;
const LEVELS = new Set(["1", "2", "3"]);
const MAX_CALCULATION_BYTES = 5 * 1024 * 1024;
const MAX_CALCULATION_FILES = 10;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AnswerMap = Record<string, number>;

function encryptionKey() {
  const value = (process.env.OBME_PII_ENCRYPTION_KEY ?? "").trim();
  return /^[a-f\d]{64}$/i.test(value) ? Buffer.from(value, "hex") : null;
}
function hashToken(value: string) { return createHash("sha256").update(value).digest("hex"); }
function isExamWindow(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const day = `${values.year}-${values.month}-${values.day}`;
  return (day === "2026-12-05" || day === "2026-12-06") && Number(values.hour) >= 8;
}
function sameOrigin(req: Request) {
  const origin = req.get("origin");
  const host = req.get("x-forwarded-host")?.split(",")[0]?.trim() || req.get("host");
  if (!origin || !host) return false;
  try { const url = new URL(origin); return url.protocol === "https:" && url.host.toLowerCase() === host.toLowerCase(); }
  catch { return false; }
}
function cookieToken(req: Request) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const value = part.trim();
    if (value.startsWith(`${COOKIE}=`)) {
      try { return decodeURIComponent(value.slice(COOKIE.length + 1)); } catch { return ""; }
    }
  }
  return "";
}
function fail(res: Response, status: number, error: string) { return res.status(status).set("Cache-Control", "no-store").json({ error }); }
function encryptParticipant(fullName: string, email: string) {
  const key = encryptionKey();
  if (!key) throw new Error("A chave de proteção dos dados ainda não está configurada.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({ fullName, email }), "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex") };
}
function parseAnswers(value: unknown): AnswerMap | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 20) return null;
  const result: AnswerMap = {};
  for (const [key, choice] of entries) {
    if (!/^(?:[1-9]|1\d|20)$/.test(key) || !Number.isInteger(choice) || Number(choice) < 0 || Number(choice) > 4) return null;
    result[key] = Number(choice);
  }
  return result;
}
async function attemptByToken(req: Request) {
  const token = cookieToken(req);
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(obmeExamAttempts).where(eq(obmeExamAttempts.tokenHash, hashToken(token))).limit(1);
  return rows[0] ?? null;
}
function setSessionCookie(res: Response, token: string) {
  res.cookie(COOKIE, token, { httpOnly: true, secure: true, sameSite: "none", path: "/api/obme/exam", maxAge: DURATION_MS });
}
function publicSession(row: typeof obmeExamAttempts.$inferSelect) {
  const now = Date.now();
  const remainingMs = Math.max(0, row.deadlineAt.getTime() - now);
  return {
    attemptId: row.id,
    level: row.level,
    startedAt: row.startedAt.toISOString(),
    deadlineAt: row.deadlineAt.toISOString(),
    remainingMs,
    answers: safeAnswers(row.answers),
    submitted: Boolean(row.submittedAt) || remainingMs <= 0,
  };
}
function safeAnswers(value: string): AnswerMap {
  try { return parseAnswers(JSON.parse(value)) ?? {}; } catch { return {}; }
}
function calculationEncryptionKey() {
  const value = (process.env.OBME_FILE_ENCRYPTION_KEY ?? "").trim();
  return /^[a-f\d]{64}$/i.test(value) ? Buffer.from(value, "hex") : null;
}
function validCalculationFile(type: string, bytes: Buffer) {
  if (type === "application/pdf") return bytes.length >= 8 && bytes.subarray(0, 5).equals(Buffer.from("%PDF-"));
  if (type === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/png") return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return false;
}

export function registerObmeExamRoutes(app: Express) {
  app.get("/api/obme/exam/calculations", async (req, res) => {
    const attempt = await attemptByToken(req);
    if (!attempt) return fail(res, 401, "Sessão de prova não encontrada.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const rows = await db.select().from(obmeExamCalculationFiles).where(eq(obmeExamCalculationFiles.attemptId, attempt.id)).orderBy(obmeExamCalculationFiles.createdAt);
    return res.set("Cache-Control", "private, no-store").json({ files: rows.map(({ id, fileName, mediaType, byteSize, createdAt }) => ({ id, fileName, mediaType, byteSize, createdAt })) });
  });

  app.post("/api/obme/exam/calculations", express.raw({ type: "application/octet-stream", limit: MAX_CALCULATION_BYTES }), async (req, res) => {
    if (!sameOrigin(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const attempt = await attemptByToken(req);
    if (!attempt) return fail(res, 401, "Sessão de prova não encontrada.");
    if (attempt.submittedAt || attempt.deadlineAt.getTime() <= Date.now()) return fail(res, 410, "O prazo para enviar cálculos terminou.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const existing = await db.select({ id: obmeExamCalculationFiles.id }).from(obmeExamCalculationFiles).where(eq(obmeExamCalculationFiles.attemptId, attempt.id)).limit(MAX_CALCULATION_FILES);
    if (existing.length >= MAX_CALCULATION_FILES) return fail(res, 413, "Limite de 10 arquivos de cálculo por prova atingido.");
    if (!Buffer.isBuffer(req.body) || req.body.length === 0 || req.body.length > MAX_CALCULATION_BYTES) return fail(res, 413, "Cada arquivo deve ter até 5 MB.");
    const mediaType = String(req.header("x-file-type") ?? "").toLowerCase();
    if (!validCalculationFile(mediaType, req.body)) return fail(res, 400, "Envie um PDF, JPG ou PNG válido.");
    const fileEncryption = calculationEncryptionKey();
    if (!fileEncryption) return fail(res, 503, "O armazenamento cifrado de cálculos não está configurado.");
    const id = randomUUID();
    const extension = mediaType === "application/pdf" ? "pdf" : mediaType === "image/png" ? "png" : "jpg";
    const fileName = `Calculo-${existing.length + 1}.${extension}`;
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", fileEncryption, iv);
    const encrypted = Buffer.concat([cipher.update(req.body), cipher.final()]);
    const authTag = cipher.getAuthTag();
    try {
      const stored = await storagePutPrivate(`obme/exam-calculations/${attempt.id}/${id}.bin`, encrypted, "application/octet-stream");
      await db.insert(obmeExamCalculationFiles).values({ id, attemptId: attempt.id, storageKey: stored.key, fileName, mediaType, byteSize: req.body.length, iv: iv.toString("hex"), authTag: authTag.toString("hex") });
    } catch (error) {
      console.error("[OBME] Calculation upload failed", error);
      return fail(res, 503, "Não foi possível guardar o arquivo. Tente novamente.");
    }
    return res.status(201).set("Cache-Control", "no-store").json({ file: { id, fileName, mediaType, byteSize: req.body.length, createdAt: new Date().toISOString() } });
  });

  app.post("/api/obme/exam/start", async (req, res) => {
    if (!sameOrigin(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const level = String(req.body?.level ?? "");
    const fullName = typeof req.body?.fullName === "string" ? req.body.fullName.trim().replace(/\s+/g, " ") : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!LEVELS.has(level)) return fail(res, 400, "Nível de prova inválido.");
    if (fullName.length < 3 || fullName.length > 180 || !emailPattern.test(email) || email.length > 320) return fail(res, 400, "Informe nome completo e um e-mail válido.");
    if (!isExamWindow(new Date())) return fail(res, 403, "A prova estará disponível somente nos dias 5 e 6 de dezembro de 2026, das 08h00 às 23h59, horário de Brasília.");
    const key = encryptionKey();
    if (!key) return fail(res, 503, "A prova está temporariamente indisponível: proteção de dados não configurada.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const now = new Date();
    const token = randomBytes(32).toString("hex");
    const participant = encryptParticipant(fullName, email);
    const id = randomUUID();
    const row = {
      id,
      level: level as "1" | "2" | "3",
      tokenHash: hashToken(token),
      participantCiphertext: participant.ciphertext,
      participantIv: participant.iv,
      participantAuthTag: participant.tag,
      answers: "{}",
      startedAt: now,
      deadlineAt: new Date(now.getTime() + DURATION_MS),
      submittedAt: null,
    };
    await db.insert(obmeExamAttempts).values(row);
    setSessionCookie(res, token);
    return res.status(201).set("Cache-Control", "no-store").json({ session: publicSession({ ...row, createdAt: now, updatedAt: now }) });
  });

  app.get("/api/obme/exam/session", async (req, res) => {
    const row = await attemptByToken(req);
    if (!row) return fail(res, 401, "Sessão de prova não encontrada. Informe seus dados para começar.");
    if (!row.submittedAt && row.deadlineAt.getTime() <= Date.now()) {
      await (await getDb())?.update(obmeExamAttempts).set({ submittedAt: row.deadlineAt }).where(and(eq(obmeExamAttempts.id, row.id), isNull(obmeExamAttempts.submittedAt)));
      row.submittedAt = row.deadlineAt;
    }
    return res.set("Cache-Control", "no-store").json({ session: publicSession(row) });
  });

  app.put("/api/obme/exam/answers", async (req, res) => {
    if (!sameOrigin(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const row = await attemptByToken(req);
    if (!row) return fail(res, 401, "Sessão de prova não encontrada.");
    if (row.submittedAt || row.deadlineAt.getTime() <= Date.now()) return fail(res, 410, "O tempo da prova terminou. As respostas já não podem ser alteradas.");
    const answers = parseAnswers(req.body?.answers);
    if (!answers) return fail(res, 400, "Respostas inválidas.");
    const serializedAnswers = JSON.stringify(answers);
    if (serializedAnswers === row.answers) return res.set("Cache-Control", "no-store").json({ ok: true, savedAt: new Date().toISOString() });
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const [updated] = await db.update(obmeExamAttempts).set({ answers: serializedAnswers }).where(and(eq(obmeExamAttempts.id, row.id), isNull(obmeExamAttempts.submittedAt), gt(obmeExamAttempts.deadlineAt, new Date())));
    if (!updated.affectedRows) return fail(res, 410, "O tempo da prova terminou. As respostas já não podem ser alteradas.");
    return res.set("Cache-Control", "no-store").json({ ok: true, savedAt: new Date().toISOString() });
  });

  app.post("/api/obme/exam/submit", async (req, res) => {
    if (!sameOrigin(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const row = await attemptByToken(req);
    if (!row) return fail(res, 401, "Sessão de prova não encontrada.");
    const answers = parseAnswers(req.body?.answers ?? safeAnswers(row.answers));
    if (!answers) return fail(res, 400, "Respostas inválidas.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const submittedAt = row.deadlineAt.getTime() <= Date.now() ? row.deadlineAt : new Date();
    await db.update(obmeExamAttempts).set({ answers: JSON.stringify(answers), submittedAt }).where(and(eq(obmeExamAttempts.id, row.id), isNull(obmeExamAttempts.submittedAt)));
    return res.set("Cache-Control", "no-store").json({ ok: true, submittedAt: submittedAt.toISOString() });
  });
}
