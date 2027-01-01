import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import express from "express";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { getDb } from "../db";
import { obmeActivity, obmeExamAttempts, obmeExamCalculationFiles, obmeSettings, obmeSessions, obmeUsers } from "../../drizzle/schema";
import examCatalog from "../../shared/obmeExams.json";
import { DEFAULT_EXAM_DURATION_MINUTES, EXAM_CONFIG_KEY, examDeadline, isExamWindow, parseExamSchedule, type ExamSchedule } from "../../shared/obmeExamSchedule";
import { parseQuestionNumber, questionNumberFromCalculationFileName } from "../../shared/obmeExamFiles";
import { parsePrintScreenState, printScreenBanSettingKey, printScreenSignalSettingKey, recordPrintScreenSignal } from "./examCapturePolicy";
import { storagePutPrivate } from "../storage";

const COOKIE = "obme_exam_session";
const LEVELS = new Set(["1", "2", "3"]);
const MAX_CALCULATION_BYTES = 4 * 1024 * 1024;
const MAX_CALCULATION_TOTAL_BYTES = 1024 * 1024 * 1024;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AnswerMap = Record<string, number>;

function encryptionKey() {
  const value = (process.env.OBME_PII_ENCRYPTION_KEY ?? "").trim();
  return /^[a-f\d]{64}$/i.test(value) ? Buffer.from(value, "hex") : null;
}
function hashToken(value: string) { return createHash("sha256").update(value).digest("hex"); }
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
function adminCookieToken(req: Request) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const value = part.trim();
    if (value.startsWith("obme_session=")) {
      try { return decodeURIComponent(value.slice("obme_session=".length)); } catch { return ""; }
    }
  }
  return "";
}
async function adminIdentity(req: Request) {
  const token = adminCookieToken(req);
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select({ id: obmeUsers.id, role: obmeUsers.role, status: obmeUsers.status, mustChangePassword: obmeUsers.mustChangePassword, expiresAt: obmeSessions.expiresAt, revokedAt: obmeSessions.revokedAt })
    .from(obmeSessions).innerJoin(obmeUsers, eq(obmeSessions.userId, obmeUsers.id))
    .where(eq(obmeSessions.tokenHash, hashToken(token))).limit(1);
  const row = rows[0];
  return row && row.status === "active" && (row.role === "rm_vision" || row.role === "admin") && !row.mustChangePassword && !row.revokedAt && row.expiresAt.getTime() > Date.now() ? row : null;
}
async function loadExamConfig(): Promise<ExamSchedule | null> {
  try {
    const db = await getDb(); if (!db) return null;
    const rows = await db.select({ value: obmeSettings.value }).from(obmeSettings).where(eq(obmeSettings.key, EXAM_CONFIG_KEY)).limit(1);
    if (!rows[0]) return null;
    return parseExamSchedule(JSON.parse(rows[0].value));
  } catch { return null; }
}

function encryptParticipant(fullName: string, email: string) {
  const key = encryptionKey();
  if (!key) throw new Error("A chave de proteção dos dados ainda não está configurada.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({ fullName, email }), "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex") };
}
function decryptParticipant(row: Pick<typeof obmeExamAttempts.$inferSelect, "participantCiphertext" | "participantIv" | "participantAuthTag">) {
  const key = encryptionKey();
  if (!key) throw new Error("A chave de proteção dos dados ainda não está configurada.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(row.participantIv, "hex"));
  decipher.setAuthTag(Buffer.from(row.participantAuthTag, "hex"));
  const value = JSON.parse(Buffer.concat([decipher.update(Buffer.from(row.participantCiphertext, "base64")), decipher.final()]).toString("utf8")) as { fullName?: unknown; email?: unknown };
  if (typeof value.email !== "string" || !emailPattern.test(value.email)) throw new Error("Identidade de tentativa inválida.");
  return { fullName: typeof value.fullName === "string" ? value.fullName : "", email: value.email };
}
function lockedAnswersSettingKey(attemptId: string) { return `obme_exam_lock_${attemptId}`; }
function parseLockedAnswers(value: string | null | undefined): AnswerMap {
  if (!value) return {};
  try { return parseAnswers(JSON.parse(value)) ?? {}; } catch { return {}; }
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
function setSessionCookie(res: Response, token: string, durationMinutes: number) {
  res.cookie(COOKIE, token, { httpOnly: true, secure: true, sameSite: "none", path: "/api/obme/exam", maxAge: durationMinutes * 60 * 1000 });
}
function publicSession(row: typeof obmeExamAttempts.$inferSelect, closesAt = 0) {
  const now = Date.now();
  const deadlineAt = examDeadline(row.deadlineAt, closesAt);
  const remainingMs = Math.max(0, deadlineAt.getTime() - now);
  return {
    attemptId: row.id,
    level: row.level,
    startedAt: row.startedAt.toISOString(),
    deadlineAt: deadlineAt.toISOString(),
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
  app.get("/api/obme/admin/exam-settings", async (req, res) => {
    const identity = await adminIdentity(req);
    if (!identity) return fail(res, 401, "Sessão administrativa inválida.");
    const config = await loadExamConfig();
    if (identity.role !== "rm_vision") return fail(res, 403, "Acesso à configuração não autorizado.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const admins = await db.select({ id: obmeUsers.id, name: obmeUsers.fullName, email: obmeUsers.email }).from(obmeUsers).where(and(eq(obmeUsers.role, "admin"), eq(obmeUsers.status, "active")));
    const opensAt = config?.opensAt ?? Date.now() + 86_400_000;
    const closesAt = config?.closesAt ?? opensAt + 7 * 86_400_000;
    const durationMinutes = config?.durationMinutes ?? DEFAULT_EXAM_DURATION_MINUTES;
    const authorized = new Set(config?.authorizedAdminIds ?? []);
    return res.set("Cache-Control", "no-store").json({ opensAt: new Date(opensAt).toISOString(), closesAt: new Date(closesAt).toISOString(), durationMinutes, authorizedAdmins: admins.map((admin) => ({ ...admin, email: admin.email ?? "", enabled: authorized.has(admin.id) })) });
  });
  app.patch("/api/obme/admin/exam-settings", async (req, res) => {
    if (!sameOrigin(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const identity = await adminIdentity(req);
    if (!identity || identity.role !== "rm_vision") return fail(res, 403, "Somente RM Vision pode configurar a prova.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const body = req.body ?? {};
    const parsed = parseExamSchedule({ opensAt: body.opensAt, closesAt: body.closesAt, durationMinutes: body.durationMinutes ?? DEFAULT_EXAM_DURATION_MINUTES, authorizedAdminIds: body.authorizedAdminIds });
    if (!parsed) return fail(res, 400, "Datas, duração ou administradores inválidos.");
    const ids = parsed.authorizedAdminIds;
    if (ids.length) {
      const activeAdmins = await db.select({ id: obmeUsers.id }).from(obmeUsers).where(and(eq(obmeUsers.role, "admin"), eq(obmeUsers.status, "active")));
      const eligible = new Set(activeAdmins.map((row) => row.id));
      if (ids.some((id) => !eligible.has(id))) return fail(res, 400, "A prévia só pode ser concedida a administradores ativos.");
    }
    const value = JSON.stringify({ opensAt: new Date(parsed.opensAt).toISOString(), closesAt: new Date(parsed.closesAt).toISOString(), durationMinutes: parsed.durationMinutes, authorizedAdminIds: ids });
    await db.insert(obmeSettings).values({ key: EXAM_CONFIG_KEY, value, updatedBy: identity.id }).onDuplicateKeyUpdate({ set: { value, updatedBy: identity.id, updatedAt: new Date() } });
    return res.set("Cache-Control", "no-store").json({ opensAt: new Date(parsed.opensAt).toISOString(), closesAt: new Date(parsed.closesAt).toISOString(), durationMinutes: parsed.durationMinutes, authorizedAdmins: (await db.select({ id: obmeUsers.id, name: obmeUsers.fullName, email: obmeUsers.email }).from(obmeUsers).where(and(eq(obmeUsers.role, "admin"), eq(obmeUsers.status, "active")))).map((admin) => ({ ...admin, email: admin.email ?? "", enabled: ids.includes(admin.id) })) });
  });
  app.get("/api/obme/exam/catalog/:level", async (req, res) => {
    const level = String(req.params.level);
    if (!LEVELS.has(level)) return fail(res, 404, "Nível de prova não encontrado.");
    const now = new Date();
    const config = await loadExamConfig();
    const identity = await adminIdentity(req);
    const administrator = Boolean(identity && (identity.role === "rm_vision" || (identity.role === "admin" && config?.authorizedAdminIds.includes(identity.id))));
    const examOpen = isExamWindow(now, config);
    if (identity?.role === "admin" && !administrator) return fail(res, 403, "Acesso de prévia não autorizado.");
    if (!examOpen && !administrator) return fail(res, 403, "A prova está disponível somente durante o período oficial. Após o encerramento, apenas administradores autenticados poderão consultá-la.");
    const exam = examCatalog.levels.find((item) => item.level === Number(level));
    if (!exam) return fail(res, 404, "Nível de prova não encontrado.");
    return res.set("Cache-Control", "private, no-store").json({ exam, administrator, examOpen, durationMinutes: config?.durationMinutes ?? DEFAULT_EXAM_DURATION_MINUTES, closesAt: config ? new Date(config.closesAt).toISOString() : null });
  });

  app.get("/api/obme/exam/calculations", async (req, res) => {
    const attempt = await attemptByToken(req);
    if (!attempt) return fail(res, 401, "Sessão de prova não encontrada.");
    const config = await loadExamConfig(); if (!config) return fail(res, 503, "Configuração da prova indisponível.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    if (Date.now() >= config.closesAt || attempt.submittedAt || examDeadline(attempt.deadlineAt, config.closesAt).getTime() <= Date.now()) return fail(res, 410, "O prazo para consultar os anexos terminou.");
    const rows = await db.select().from(obmeExamCalculationFiles).where(eq(obmeExamCalculationFiles.attemptId, attempt.id)).orderBy(obmeExamCalculationFiles.createdAt);
    return res.set("Cache-Control", "private, no-store").json({ files: rows.map(({ id, fileName, mediaType, byteSize, createdAt }) => ({ id, questionNumber: questionNumberFromCalculationFileName(fileName), fileName, mediaType, byteSize, createdAt })) });
  });

  app.post("/api/obme/exam/calculations", express.raw({ type: "application/octet-stream", limit: MAX_CALCULATION_BYTES }), async (req, res) => {
    if (!sameOrigin(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const attempt = await attemptByToken(req);
    if (!attempt) return fail(res, 401, "Sessão de prova não encontrada.");
    const config = await loadExamConfig(); if (!config) return fail(res, 503, "Configuração da prova indisponível.");
    if (attempt.submittedAt || examDeadline(attempt.deadlineAt, config.closesAt).getTime() <= Date.now() || Date.now() >= config.closesAt) return fail(res, 410, "O prazo para enviar cálculos terminou.");
    const questions = examCatalog.levels.find((item) => item.level === Number(attempt.level))?.questions ?? [];
    const questionNumber = parseQuestionNumber(req.get("x-question-number"), questions.map((question) => question.number));
    if (questionNumber === null) return fail(res, 400, "Selecione uma questão válida para associar os cálculos.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    if (!Buffer.isBuffer(req.body) || req.body.length === 0 || req.body.length > MAX_CALCULATION_BYTES) return fail(res, 413, "Cada arquivo deve ter até 4 MB.");
    const mediaType = String(req.header("x-file-type") ?? "").toLowerCase();
    if (!validCalculationFile(mediaType, req.body)) return fail(res, 400, "Envie um PDF, JPG ou PNG válido.");
    const fileEncryption = calculationEncryptionKey();
    if (!fileEncryption) return fail(res, 503, "O armazenamento cifrado de cálculos não está configurado.");
    const id = randomUUID();
    const extension = mediaType === "application/pdf" ? "pdf" : mediaType === "image/png" ? "png" : "jpg";
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", fileEncryption, iv);
    const encrypted = Buffer.concat([cipher.update(req.body), cipher.final()]);
    const authTag = cipher.getAuthTag();
    let fileName = "";
    try {
      await db.transaction(async (tx) => {
        const [lockedAttempt] = await tx.select({ submittedAt: obmeExamAttempts.submittedAt, deadlineAt: obmeExamAttempts.deadlineAt }).from(obmeExamAttempts).where(eq(obmeExamAttempts.id, attempt.id)).for("update");
        if (!lockedAttempt || lockedAttempt.submittedAt || examDeadline(lockedAttempt.deadlineAt, config.closesAt).getTime() <= Date.now() || Date.now() >= config.closesAt) throw new Error("EXAM_UPLOAD_CLOSED");
        const [existing] = await tx.select({ count: sql<number>`count(*)`, totalBytes: sql<number>`coalesce(sum(${obmeExamCalculationFiles.byteSize}), 0)` }).from(obmeExamCalculationFiles).where(eq(obmeExamCalculationFiles.attemptId, attempt.id));
        if (Number(existing?.totalBytes ?? 0) + req.body.length > MAX_CALCULATION_TOTAL_BYTES) throw new Error("EXAM_UPLOAD_STORAGE_LIMIT");
        fileName = `Questao-${questionNumber}-Calculo-${Number(existing?.count ?? 0) + 1}.${extension}`;
        const stored = await storagePutPrivate(`obme/exam-calculations/${attempt.id}/question-${questionNumber}/${id}.bin`, encrypted, "application/octet-stream");
        if (examDeadline(lockedAttempt.deadlineAt, config.closesAt).getTime() <= Date.now() || Date.now() >= config.closesAt) throw new Error("EXAM_UPLOAD_CLOSED");
        await tx.insert(obmeExamCalculationFiles).values({ id, attemptId: attempt.id, storageKey: stored.key, fileName, mediaType, byteSize: req.body.length, iv: iv.toString("hex"), authTag: authTag.toString("hex") });
      });
    } catch (error) {
      if (error instanceof Error && error.message === "EXAM_UPLOAD_CLOSED") return fail(res, 410, "O prazo para enviar cálculos terminou.");
      if (error instanceof Error && error.message === "EXAM_UPLOAD_STORAGE_LIMIT") return fail(res, 413, "O limite total de anexos por tentativa é 1 GB.");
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
    const config = await loadExamConfig();
    if (!config) return fail(res, 503, "Configuração da prova indisponível.");
    if (!isExamWindow(new Date(), config)) return fail(res, 403, "A prova não está dentro do período de participação.");
    const key = encryptionKey();
    if (!key) return fail(res, 503, "A prova está temporariamente indisponível: proteção de dados não configurada.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const banKey = printScreenBanSettingKey(email, key);
    const bans = await db.select({ value: obmeSettings.value }).from(obmeSettings).where(eq(obmeSettings.key, banKey)).limit(1);
    if (bans[0]) {
      let expiresAt = 0;
      try { expiresAt = new Date((JSON.parse(bans[0].value) as { expiresAt?: string }).expiresAt ?? "").getTime(); } catch {}
      if (Number.isFinite(expiresAt) && expiresAt > Date.now()) return fail(res, 403, "O acesso deste e-mail está suspenso até o encerramento da prova por três sinais da tecla PrintScreen detectados durante uma tentativa.");
      await db.delete(obmeSettings).where(eq(obmeSettings.key, banKey));
    }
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
      deadlineAt: examDeadline(new Date(now.getTime() + config.durationMinutes * 60 * 1000), config.closesAt),
      submittedAt: null,
    };
    await db.insert(obmeExamAttempts).values(row);
    if (Date.now() >= config.closesAt) {
      await db.delete(obmeExamAttempts).where(eq(obmeExamAttempts.id, id));
      return fail(res, 403, "A janela de participação foi encerrada.");
    }
    setSessionCookie(res, token, config.durationMinutes);
    return res.status(201).set("Cache-Control", "no-store").json({ session: publicSession({ ...row, createdAt: now, updatedAt: now }, config.closesAt) });
  });

  app.get("/api/obme/exam/session", async (req, res) => {
    const row = await attemptByToken(req);
    if (!row) return fail(res, 401, "Sessão de prova não encontrada. Informe seus dados para começar.");
    const config = await loadExamConfig(); if (!config) return fail(res, 503, "Configuração da prova indisponível.");
    const deadline = examDeadline(row.deadlineAt, config.closesAt);
    if (Date.now() >= config.closesAt) {
      if (!row.submittedAt) await (await getDb())?.update(obmeExamAttempts).set({ submittedAt: deadline }).where(and(eq(obmeExamAttempts.id, row.id), isNull(obmeExamAttempts.submittedAt)));
      return fail(res, 410, "O acesso dos participantes foi encerrado. Somente administradores autenticados podem consultar a prova.");
    }
    if (!row.submittedAt && deadline.getTime() <= Date.now()) {
      await (await getDb())?.update(obmeExamAttempts).set({ submittedAt: deadline }).where(and(eq(obmeExamAttempts.id, row.id), isNull(obmeExamAttempts.submittedAt)));
      row.submittedAt = deadline;
    }
    const db = await getDb();
    const signalRows = db ? await db.select({ value: obmeSettings.value }).from(obmeSettings).where(eq(obmeSettings.key, printScreenSignalSettingKey(row.id))).limit(1) : [];
    const lockRows = db ? await db.select({ value: obmeSettings.value }).from(obmeSettings).where(eq(obmeSettings.key, lockedAnswersSettingKey(row.id))).limit(1) : [];
    const signalState = parsePrintScreenState(signalRows[0]?.value);
    return res.set("Cache-Control", "no-store").json({ session: { ...publicSession(row, config.closesAt), lockedAnswers: parseLockedAnswers(lockRows[0]?.value), printScreenSignalCount: signalState.count, captureBlocked: signalState.blocked } });
  });

  app.post("/api/obme/exam/capture-signal", async (req, res) => {
    if (!sameOrigin(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const attempt = await attemptByToken(req);
    if (!attempt) return fail(res, 401, "Sessão de prova não encontrada.");
    const config = await loadExamConfig(); if (!config) return fail(res, 503, "Configuração da prova indisponível.");
    if (attempt.submittedAt || examDeadline(attempt.deadlineAt, config.closesAt).getTime() <= Date.now() || Date.now() >= config.closesAt) return fail(res, 410, "A tentativa já foi encerrada.");
    const key = encryptionKey();
    const db = await getDb();
    if (!key || !db) return fail(res, 503, "Não foi possível registrar o sinal de segurança.");
    const signalKey = printScreenSignalSettingKey(attempt.id);
    let state = parsePrintScreenState(null);
    try {
      await db.transaction(async (tx) => {
        const [locked] = await tx.select().from(obmeExamAttempts).where(eq(obmeExamAttempts.id, attempt.id)).for("update");
        if (!locked || locked.submittedAt || examDeadline(locked.deadlineAt, config.closesAt).getTime() <= Date.now() || Date.now() >= config.closesAt) throw new Error("EXAM_CAPTURE_CLOSED");
        const [stored] = await tx.select({ value: obmeSettings.value }).from(obmeSettings).where(eq(obmeSettings.key, signalKey)).limit(1).for("update");
        const result = recordPrintScreenSignal(parsePrintScreenState(stored?.value), Date.now());
        state = result.state;
        if (!result.accepted) return;
        const signalValue = JSON.stringify(state);
        await tx.insert(obmeSettings).values({ key: signalKey, value: signalValue, updatedBy: null }).onDuplicateKeyUpdate({ set: { value: signalValue, updatedBy: null, updatedAt: new Date() } });
        if (!state.blocked) return;
        const participant = decryptParticipant(locked);
        const banKey = printScreenBanSettingKey(participant.email, key);
        const banValue = JSON.stringify({ createdAt: new Date().toISOString(), expiresAt: new Date(config.closesAt).toISOString(), method: "printscreen_key_signals" });
        await tx.insert(obmeSettings).values({ key: banKey, value: banValue, updatedBy: null }).onDuplicateKeyUpdate({ set: { value: banValue, updatedBy: null, updatedAt: new Date() } });
        await tx.update(obmeExamAttempts).set({ submittedAt: new Date() }).where(and(eq(obmeExamAttempts.id, locked.id), isNull(obmeExamAttempts.submittedAt)));
        await tx.insert(obmeActivity).values({ id: randomUUID(), actorId: null, action: "exam.printscreen_signals.blocked", entityType: "exam_attempt", entityId: locked.id, details: JSON.stringify({ signalCount: state.count, method: "printscreen_key_signals" }) });
      });
    } catch (error) {
      if (error instanceof Error && error.message === "EXAM_CAPTURE_CLOSED") return fail(res, 410, "A tentativa já foi encerrada.");
      console.error("[OBME] Could not record a print-screen signal", error);
      return fail(res, 503, "Não foi possível registrar o sinal de segurança.");
    }
    return res.set("Cache-Control", "no-store").json({ printScreenSignalCount: state.count, blocked: state.blocked, notice: "O navegador pode não detectar capturas feitas pelo sistema operacional; este sinal não confirma que uma captura ocorreu." });
  });

  app.put("/api/obme/exam/answers", async (req, res) => {
    if (!sameOrigin(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const row = await attemptByToken(req);
    if (!row) return fail(res, 401, "Sessão de prova não encontrada.");
    const config = await loadExamConfig(); if (!config) return fail(res, 503, "Configuração da prova indisponível.");
    if (row.submittedAt || examDeadline(row.deadlineAt, config.closesAt).getTime() <= Date.now()) return fail(res, 410, "O tempo da prova terminou. As respostas já não podem ser alteradas.");
    const answers = parseAnswers(req.body?.answers);
    if (!answers) return fail(res, 400, "Respostas inválidas.");
    const lockQuestion = req.body?.lockQuestion === undefined ? null : Number(req.body.lockQuestion);
    const validQuestions = new Set((examCatalog.levels.find((item) => item.level === Number(row.level))?.questions ?? []).map((question) => question.number));
    if (lockQuestion !== null && (!Number.isInteger(lockQuestion) || !validQuestions.has(lockQuestion))) return fail(res, 400, "Questão inválida para travar a resposta.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    let immutableAnswers: AnswerMap = {};
    try {
      await db.transaction(async (tx) => {
        const [lockedAttempt] = await tx.select().from(obmeExamAttempts).where(eq(obmeExamAttempts.id, row.id)).for("update");
        if (!lockedAttempt || lockedAttempt.submittedAt || examDeadline(lockedAttempt.deadlineAt, config.closesAt).getTime() <= Date.now() || Date.now() >= config.closesAt) throw new Error("EXAM_ANSWERS_CLOSED");
        const lockKey = lockedAnswersSettingKey(row.id);
        const [storedLocks] = await tx.select({ value: obmeSettings.value }).from(obmeSettings).where(eq(obmeSettings.key, lockKey)).limit(1).for("update");
        const existingLocks = parseLockedAnswers(storedLocks?.value);
        for (const [question, choice] of Object.entries(existingLocks)) {
          if (answers[question] !== choice) throw new Error("EXAM_ANSWER_LOCKED");
        }
        const nextLocks = { ...existingLocks };
        if (lockQuestion !== null && answers[String(lockQuestion)] !== undefined) nextLocks[String(lockQuestion)] = answers[String(lockQuestion)];
        const serializedAnswers = JSON.stringify(answers);
        const [updated] = await tx.update(obmeExamAttempts).set({ answers: serializedAnswers }).where(and(eq(obmeExamAttempts.id, row.id), isNull(obmeExamAttempts.submittedAt), gt(obmeExamAttempts.deadlineAt, new Date()), lt(sql`UTC_TIMESTAMP(3)`, new Date(config.closesAt))));
        if (!updated.affectedRows) throw new Error("EXAM_ANSWERS_CLOSED");
        if (Object.keys(nextLocks).length > 0) {
          const lockValue = JSON.stringify(nextLocks);
          await tx.insert(obmeSettings).values({ key: lockKey, value: lockValue, updatedBy: null }).onDuplicateKeyUpdate({ set: { value: lockValue, updatedBy: null, updatedAt: new Date() } });
        }
        immutableAnswers = nextLocks;
      });
    } catch (error) {
      if (error instanceof Error && error.message === "EXAM_ANSWER_LOCKED") return fail(res, 409, "Essa resposta já foi travada ao avançar e não pode ser alterada.");
      if (error instanceof Error && error.message === "EXAM_ANSWERS_CLOSED") return fail(res, 410, "O tempo da prova terminou. As respostas já não podem ser alteradas.");
      console.error("[OBME] Could not save exam answers", error);
      return fail(res, 503, "Não foi possível salvar as respostas. Tente novamente.");
    }
    return res.set("Cache-Control", "no-store").json({ ok: true, lockedAnswers: immutableAnswers, savedAt: new Date().toISOString() });
  });

  app.post("/api/obme/exam/submit", async (req, res) => {
    if (!sameOrigin(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const row = await attemptByToken(req);
    if (!row) return fail(res, 401, "Sessão de prova não encontrada.");
    const config = await loadExamConfig(); if (!config) return fail(res, 503, "Configuração da prova indisponível.");
    const deadline = examDeadline(row.deadlineAt, config.closesAt);
    const closed = deadline.getTime() <= Date.now();
    const answers = closed ? safeAnswers(row.answers) : parseAnswers(req.body?.answers ?? safeAnswers(row.answers));
    if (!answers) return fail(res, 400, "Respostas inválidas.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const lockRows = await db.select({ value: obmeSettings.value }).from(obmeSettings).where(eq(obmeSettings.key, lockedAnswersSettingKey(row.id))).limit(1);
    const immutableAnswers = parseLockedAnswers(lockRows[0]?.value);
    for (const [question, choice] of Object.entries(immutableAnswers)) {
      if (answers[question] !== choice) return fail(res, 409, "Uma resposta travada ao avançar não pode ser alterada na entrega.");
    }
    const submittedAt = closed ? deadline : new Date();
    await db.update(obmeExamAttempts).set({ answers: JSON.stringify(answers), submittedAt }).where(and(eq(obmeExamAttempts.id, row.id), isNull(obmeExamAttempts.submittedAt)));
    return res.set("Cache-Control", "no-store").json({ ok: true, submittedAt: submittedAt.toISOString() });
  });
}
