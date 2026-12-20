import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual, randomUUID } from "node:crypto";
import type { Express, Request, Response, NextFunction } from "express";
import express from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "../db";
import { obmeActivity, obmeAnswers, obmeCategories, obmeExamAttempts, obmeExamCalculationFiles, obmePrivacyRequests, obmeRegistrations, obmeSessions, obmeSettings, obmeUsers, type ObmeUser } from "../../drizzle/schema";
import { DEFAULT_OBME_PRIVACY_NOTICE, OBME_PRIVACY_CHANNEL, OBME_TERMS_VERSION } from "../../shared/obmePrivacy";
import { BRAZIL_STATES, brazilStateName } from "../../shared/brazilStates";
import { questionNumberFromCalculationFileName } from "../../shared/obmeExamFiles";
import { storageGetSignedUrl } from "../storage";
import { gradeExam } from "./obmeExamScoring";
import { effectiveRegistrationEdition, FIRST_REGISTRATION_EDITION, SECOND_REGISTRATION_EDITION } from "../../shared/obmeRegistrationEditions";
import { isRegistrationWindowOpen, registrationWindowState, REGISTRATION_CLOSES_AT, REGISTRATION_OPENS_AT } from "../../shared/obmeRegistrationSchedule";

const scrypt = (password: string, salt: Buffer, length: number, options: { N: number; r: number; p: number; maxmem: number }) =>
  new Promise<Buffer>((resolve, reject) => scryptCallback(password, salt, length, options, (error, key) => error ? reject(error) : resolve(key as Buffer)));
const COOKIE = "obme_session";
const SESSION_DAYS = 12;
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const attempts = new Map<string, { count: number; reset: number }>();
const registrationAttempts = new Map<string, { count: number; reset: number }>();
const privacyRequestAttempts = new Map<string, { count: number; reset: number }>();
const DEFAULT_SCHOOL_LEVELS = ["1º ano do Ensino Fundamental", "2º ano do Ensino Fundamental", "3º ano do Ensino Fundamental", "4º ano do Ensino Fundamental", "5º ano do Ensino Fundamental", "6º ano do Ensino Fundamental", "7º ano do Ensino Fundamental", "8º ano do Ensino Fundamental", "9º ano do Ensino Fundamental", "1º ano do Ensino Médio", "2º ano do Ensino Médio", "3º ano do Ensino Médio", "Outra modalidade"];
const publicUser = (user: ObmeUser) => ({
  id: user.id,
  name: user.fullName,
  username: user.username,
  email: user.email,
  role: user.role,
  status: user.status,
  mustChangePassword: user.mustChangePassword,
  permissions: user.permissions ? safeJson(user.permissions) : {},
  createdAt: user.createdAt,
  lastSignedIn: user.lastSignedIn,
});

function safeJson(value: string): unknown {
  try { return JSON.parse(value); } catch { return {}; }
}
function permissionMap(value: string | null | undefined): Record<string, unknown> {
  const parsed = safeJson(value ?? "");
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
}
function hashToken(value: string) { return createHash("sha256").update(value).digest("hex"); }
function matchesStoredToken(candidate: string, storedHash: unknown) {
  if (typeof storedHash !== "string" || !/^[a-f0-9]{64}$/i.test(storedHash)) return false;
  const actual = Buffer.from(hashToken(candidate), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
function normalizeUsername(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}
function validEmail(value: unknown): value is string {
  return typeof value === "string" && value.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function validPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 14 && value.length <= 256;
}
async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }) as Buffer;
  return `scrypt$16384$8$1$${salt.toString("hex")}$${derived.toString("hex")}`;
}
async function checkPassword(password: string, encoded: string) {
  const [kind, n, r, p, saltHex, hashHex] = encoded.split("$");
  if (kind !== "scrypt" || !saltHex || !hashHex) return false;
  try {
    const expected = Buffer.from(hashHex, "hex");
    const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length, {
      N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024,
    }) as Buffer;
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch { return false; }
}
function encryptionKey() {
  const hex = (process.env.OBME_FILE_ENCRYPTION_KEY ?? "").trim();
  if (!/^[a-fA-F0-9]{64}$/.test(hex)) return null;
  return Buffer.from(hex, "hex");
}
function encryptPdf(bytes: Buffer) {
  const key = encryptionKey();
  if (!key) throw Object.assign(new Error("O armazenamento de PDFs cifrados ainda não foi configurado."), { status: 503 });
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return { ciphertext: encrypted.toString("base64"), iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex") };
}
function decryptPdf(ciphertext: string, iv: string, tag: string) {
  const key = encryptionKey();
  if (!key) throw Object.assign(new Error("A chave de cifragem de PDFs não está configurada."), { status: 503 });
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "hex"));
  decipher.setAuthTag(Buffer.from(tag, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64")), decipher.final()]);
}
function piiEncryptionKey() {
  const hex = (process.env.OBME_PII_ENCRYPTION_KEY ?? "").trim();
  if (!/^[a-fA-F0-9]{64}$/.test(hex)) return null;
  return Buffer.from(hex, "hex");
}
function encryptRegistration(payload: Record<string, string | boolean>) {
  const key = piiEncryptionKey();
  if (!key) throw Object.assign(new Error("A chave de proteção dos dados de inscrição não está configurada."), { status: 503 });
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex") };
}
function decryptRegistration(row: { payloadCiphertext: string; payloadIv: string; payloadAuthTag: string }) {
  const key = piiEncryptionKey();
  if (!key) throw Object.assign(new Error("A chave de proteção dos dados de inscrição não está configurada."), { status: 503 });
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(row.payloadIv, "hex"));
  decipher.setAuthTag(Buffer.from(row.payloadAuthTag, "hex"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(row.payloadCiphertext, "base64")), decipher.final()]).toString("utf8")) as Record<string, string | boolean>;
}
function decryptExamParticipant(row: { participantCiphertext: string; participantIv: string; participantAuthTag: string }) {
  const key = piiEncryptionKey();
  if (!key) throw Object.assign(new Error("A chave de proteção dos dados de prova não está configurada."), { status: 503 });
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(row.participantIv, "hex"));
  decipher.setAuthTag(Buffer.from(row.participantAuthTag, "hex"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(row.participantCiphertext, "base64")), decipher.final()]).toString("utf8")) as Record<string, string>;
}
function examAnswerMap(value: string): Record<string, number> {
  const parsed = safeJson(value);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).filter(([key, choice]) => /^(?:[1-9]|1\d|20)$/.test(key) && Number.isInteger(choice) && Number(choice) >= 0 && Number(choice) <= 4).map(([key, choice]) => [key, Number(choice)]));
}
function validBirthDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || date.getTime() > Date.now()) return null;
  return date;
}
function allowRegistrationAttempt(req: Request, attemptsForRoute = registrationAttempts) {
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const entry = attemptsForRoute.get(key);
  if (!entry || entry.reset < now) { attemptsForRoute.set(key, { count: 1, reset: now + 60 * 60_000 }); return true; }
  entry.count += 1;
  if (attemptsForRoute.size > 5000) for (const [address, record] of attemptsForRoute) if (record.reset < now) attemptsForRoute.delete(address);
  return entry.count <= 5;
}
type RegistrationConfig = { enabled: boolean; presentation: string; privacyNotice: string; privacyContact: string; privacyReviewed: boolean; participantNotice: string; schoolLevels: string[] };
async function loadRegistrationConfig(db: NonNullable<Awaited<ReturnType<typeof getDb>>>): Promise<RegistrationConfig> {
  const row = (await db.select().from(obmeSettings).where(eq(obmeSettings.key, "registration_config")).limit(1))[0];
  const stored = row ? safeJson(row.value) as Partial<RegistrationConfig> : {};
  const validLevels = Array.isArray(stored.schoolLevels) ? stored.schoolLevels.filter((level): level is string => typeof level === "string" && level.trim().length > 0 && level.length <= 100).slice(0, 20) : DEFAULT_SCHOOL_LEVELS;
  return {
    enabled: stored.enabled === true,
    presentation: typeof stored.presentation === "string" ? stored.presentation : "",
    privacyNotice: typeof stored.privacyNotice === "string" && stored.privacyNotice.trim() ? stored.privacyNotice : DEFAULT_OBME_PRIVACY_NOTICE,
    privacyContact: typeof stored.privacyContact === "string" && stored.privacyContact.trim() ? stored.privacyContact : OBME_PRIVACY_CHANNEL,
    privacyReviewed: stored.privacyReviewed === true,
    participantNotice: typeof stored.participantNotice === "string" ? stored.participantNotice : "",
    schoolLevels: validLevels.length ? validLevels : DEFAULT_SCHOOL_LEVELS,
  };
}
function registrationNotice(config: RegistrationConfig) {
  const policy = config.privacyNotice
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((sentence) => !/\bcpf\b/i.test(sentence))
    .join(" ")
    .trim();
  return [
    policy || DEFAULT_OBME_PRIVACY_NOTICE,
    "O formulário público de inscrição não solicita CPF.",
    config.privacyContact.trim() ? `Canal de privacidade indicado pela organização: ${config.privacyContact.trim()}` : "",
  ].filter(Boolean).join("\n\n");
}
function registrationNoticeVersion(config: RegistrationConfig) {
  return createHash("sha256").update(registrationNotice(config)).digest("hex").slice(0, 24);
}
function csvCell(value: unknown) {
  const text = String(value ?? "");
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}
function cookieValue(req: Request) {
  const raw = req.headers.cookie ?? "";
  const pair = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`));
  if (!pair) return "";
  try { return decodeURIComponent(pair.slice(COOKIE.length + 1)); } catch { return ""; }
}
export async function currentUser(req: Request): Promise<ObmeUser | null> {
  const token = cookieValue(req);
  if (!token) return null;
  const db = await getDb();
  if (!db) return null;
  const found = await db.select({ user: obmeUsers, session: obmeSessions })
    .from(obmeSessions)
    .innerJoin(obmeUsers, eq(obmeSessions.userId, obmeUsers.id))
    .where(and(eq(obmeSessions.tokenHash, hashToken(token)), sql`${obmeSessions.revokedAt} IS NULL`))
    .limit(1);
  const row = found[0];
  if (!row || row.session.expiresAt.getTime() <= Date.now() || row.user.status !== "active") return null;
  return row.user;
}
export function requireUser(user: ObmeUser | null, res: Response): user is ObmeUser {
  if (!user) { res.status(401).json({ error: "Entre para continuar." }); return false; }
  if (user.mustChangePassword) { res.status(428).json({ error: "Altere sua senha temporária para continuar.", forcePasswordChange: true }); return false; }
  return true;
}
export function isRoot(user: ObmeUser) { return user.role === "rm_vision"; }
function isOperator(user: ObmeUser) { return user.role === "rm_vision" || user.role === "admin"; }
function canEdit(user: ObmeUser, answer: { authorId: string }) { return isOperator(user) || (user.role === "banca" && user.id === answer.authorId); }
export function rateLimit(req: Request) {
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.reset < now) { attempts.set(key, { count: 1, reset: now + 15 * 60_000 }); return true; }
  entry.count += 1;
  if (attempts.size > 5000) for (const [k, v] of attempts) if (v.reset < now) attempts.delete(k);
  return entry.count <= 10;
}
function passwordPolicy(password: unknown) {
  if (!validPassword(password)) return "A senha deve ter entre 14 e 256 caracteres.";
  const classes = [/[a-z]/.test(password), /[A-Z]/.test(password), /[0-9]/.test(password), /[^a-zA-Z0-9]/.test(password)].filter(Boolean).length;
  if (classes < 3) return "Use pelo menos três tipos de caracteres: maiúsculas, minúsculas, números ou símbolos.";
  return "";
}
function accountPasswordPolicy(password: unknown) {
  if (typeof password !== "string" || password.length < 8 || password.length > 256) return "A senha deve ter entre 8 e 256 caracteres.";
  const classes = [/[a-z]/.test(password), /[A-Z]/.test(password), /[0-9]/.test(password), /[^a-zA-Z0-9]/.test(password)].filter(Boolean).length;
  if (classes < 2) return "Use pelo menos dois tipos de caracteres.";
  return "";
}
export async function audit(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, actorId: string | null, action: string, entityType: string, entityId?: string | null, details?: Record<string, unknown>) {
  await db.insert(obmeActivity).values({ id: randomUUID(), actorId, action, entityType, entityId: entityId ?? null, details: details ? JSON.stringify(details) : null });
}
function validateExternalUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  if (value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch { return null; }
}
function validYear(value: unknown): value is number { return Number.isInteger(value) && Number(value) >= 2000 && Number(value) <= 2100; }
export function fail(res: Response, status: number, message: string) { res.status(status).json({ error: message }); }
export function sameOriginRequest(req: Request) {
  const origin = req.get("origin");
  const requestHost = req.get("x-forwarded-host")?.split(",")[0]?.trim() || req.get("host");
  if (!origin || !requestHost) return false;
  try { const parsed = new URL(origin); return parsed.protocol === "https:" && parsed.host.toLowerCase() === requestHost.toLowerCase(); }
  catch { return false; }
}
function wrap(fn: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => { void fn(req, res).catch(next); };
}

export function registerObmeRoutes(app: Express) {
  app.get("/api/obme/health", (_req, res) => res.json({ ok: true }));
  app.get("/api/obme/bootstrap", wrap(async (_req, res) => {
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const root = await db.select({ id: obmeUsers.id }).from(obmeUsers).where(eq(obmeUsers.role, "rm_vision")).limit(1);
    res.set("Cache-Control", "no-store").json({ needed: root.length === 0, enabled: true });
  }));

  app.post("/api/obme/bootstrap", wrap(async (req, res) => {
    if (!rateLimit(req)) return fail(res, 429, "Muitas tentativas. Tente novamente mais tarde.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const exists = await db.select({ id: obmeUsers.id }).from(obmeUsers).where(eq(obmeUsers.role, "rm_vision")).limit(1);
    if (exists.length) return fail(res, 409, "A conta suprema já foi configurada.");
    const name = typeof req.body?.fullName === "string" ? req.body.fullName.trim().slice(0, 180) : "";
    const username = normalizeUsername(req.body?.username);
    const password = req.body?.password;
    const policy = passwordPolicy(password);
    if (!name || !/^[a-z0-9._-]{3,48}$/.test(username) || policy) return fail(res, 400, policy || "Informe nome e usuário válido (3–48 caracteres)." );
    const id = randomUUID();
    await db.insert(obmeUsers).values({ id, fullName: name, username, email: null, passwordHash: await hashPassword(password), role: "rm_vision", status: "active", mustChangePassword: false });
    await audit(db, id, "bootstrap.owner.created", "user", id, { username });
    const token = randomBytes(32).toString("hex");
    await db.insert(obmeSessions).values({ id: randomUUID(), userId: id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + SESSION_DAYS * 86400_000) });
    res.cookie(COOKIE, token, { httpOnly: true, secure: true, sameSite: "none", path: "/", maxAge: SESSION_DAYS * 86400_000 });
    res.status(201).json({ user: publicUser((await db.select().from(obmeUsers).where(eq(obmeUsers.id, id)).limit(1))[0]) });
  }));

  app.post("/api/obme/login", wrap(async (req, res) => {
    if (!rateLimit(req)) return fail(res, 429, "Muitas tentativas. Tente novamente mais tarde.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const username = normalizeUsername(req.body?.username);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const matches = username ? await db.select().from(obmeUsers).where(eq(obmeUsers.username, username)).limit(1) : [];
    const user = matches[0];
    if (!user || user.status !== "active" || !(await checkPassword(password, user.passwordHash))) {
      await audit(db, user?.id ?? null, "auth.login.failed", "session", null, { username });
      return fail(res, 401, "Usuário ou senha inválidos.");
    }
    const token = randomBytes(32).toString("hex");
    await db.insert(obmeSessions).values({ id: randomUUID(), userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + SESSION_DAYS * 86400_000) });
    await db.update(obmeUsers).set({ lastSignedIn: new Date() }).where(eq(obmeUsers.id, user.id));
    await audit(db, user.id, "auth.login.success", "session");
    res.cookie(COOKIE, token, { httpOnly: true, secure: true, sameSite: "none", path: "/", maxAge: SESSION_DAYS * 86400_000 });
    res.set("Cache-Control", "no-store").json({ user: publicUser({ ...user, lastSignedIn: new Date() }) });
  }));

  app.get("/api/obme/me", wrap(async (req, res) => {
    const user = await currentUser(req);
    res.set("Cache-Control", "no-store").json({ user: user ? publicUser(user) : null });
  }));
  app.post("/api/obme/logout", wrap(async (req, res) => {
    const token = cookieValue(req);
    const db = await getDb();
    if (db && token) await db.update(obmeSessions).set({ revokedAt: new Date() }).where(eq(obmeSessions.tokenHash, hashToken(token)));
    res.clearCookie(COOKIE, { httpOnly: true, secure: true, sameSite: "none", path: "/" }).json({ ok: true });
  }));
  app.post("/api/obme/password", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const user = await currentUser(req);
    if (!user) return fail(res, 401, "Entre para continuar.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const nextPassword = req.body?.newPassword;
    const policy = passwordPolicy(nextPassword);
    if (policy) return fail(res, 400, policy);
    if (!user.mustChangePassword && !(await checkPassword(String(req.body?.currentPassword ?? ""), user.passwordHash))) return fail(res, 400, "Senha atual incorreta.");
    await db.update(obmeUsers).set({ passwordHash: await hashPassword(nextPassword), mustChangePassword: false }).where(eq(obmeUsers.id, user.id));
    await audit(db, user.id, "user.password.changed", "user", user.id);
    res.json({ ok: true });
  }));

  app.get("/api/obme/public", wrap(async (_req, res) => {
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const setting = await db.select().from(obmeSettings).where(eq(obmeSettings.key, "site_mode")).limit(1);
    res.set("Cache-Control", "no-store").json({ mode: setting[0]?.value ?? "building" });
  }));
  app.get("/api/obme/enrollment/options", wrap(async (_req, res) => {
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const config = await loadRegistrationConfig(db);
    const privacyNotice = registrationNotice(config) || "A OBME usa os dados informados exclusivamente para administrar as inscrições e a participação. Consulte o Aviso de Privacidade e envie solicitações pelo formulário público em /privacidade.";
    const configured = config.enabled && config.privacyReviewed && config.privacyNotice.trim().length >= 100 && config.privacyContact.trim().length >= 3 && Boolean(piiEncryptionKey());
    const windowState = registrationWindowState(Date.now(), REGISTRATION_CLOSES_AT);
    const enabled = configured && isRegistrationWindowOpen(Date.now(), REGISTRATION_CLOSES_AT);
    res.set("Cache-Control", "no-store").json({ enabled, configured, editionSlug: SECOND_REGISTRATION_EDITION, windowState, opensAt: REGISTRATION_OPENS_AT, closesAt: REGISTRATION_CLOSES_AT, privacyNotice, schoolLevels: config.schoolLevels, presentation: config.presentation, participantNotice: config.participantNotice });
  }));
  app.post("/api/obme/registrations", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    if (!allowRegistrationAttempt(req)) return fail(res, 429, "Muitas tentativas de inscrição. Aguarde e tente mais tarde.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const config = await loadRegistrationConfig(db);
    const configured = config.enabled && config.privacyReviewed && config.privacyNotice.trim().length >= 100 && config.privacyContact.trim().length >= 3 && Boolean(piiEncryptionKey());
    if (!configured || !isRegistrationWindowOpen(Date.now(), REGISTRATION_CLOSES_AT)) return fail(res, 423, "As inscrições da 2ª edição estão fechadas ou a configuração de privacidade está incompleta.");
    if (typeof req.body?.website === "string" && req.body.website.trim()) return fail(res, 400, "Não foi possível concluir a inscrição.");
    const fullName = typeof req.body?.fullName === "string" ? req.body.fullName.trim().replace(/\s+/g, " ") : "";
    const birthDate = validBirthDate(req.body?.birthDate);
    const schoolName = typeof req.body?.schoolName === "string" ? req.body.schoolName.trim().replace(/\s+/g, " ") : "";
    const schoolLevel = typeof req.body?.schoolLevel === "string" ? req.body.schoolLevel.trim() : "";
    const state = typeof req.body?.state === "string" ? req.body.state.trim().toUpperCase() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const phone = typeof req.body?.phone === "string" ? req.body.phone.replace(/\D/g, "") : "";
    const privacyAccepted = req.body?.privacyAccepted === true;
    const termsAccepted = req.body?.termsAccepted === true;
    if (fullName.length < 3 || fullName.length > 180 || !birthDate || schoolName.length < 2 || schoolName.length > 180 || !config.schoolLevels.includes(schoolLevel) || !BRAZIL_STATES.some((item) => item.code === state) || !validEmail(email) || !/^\d{10,11}$/.test(phone) || !privacyAccepted || !termsAccepted) return fail(res, 400, "Confira os dados obrigatórios e aceite os Termos de Uso e o Aviso de Privacidade.");
    const id = randomUUID();
    const protocol = `OBME-${randomBytes(12).toString("hex").toUpperCase()}`;
    const createdAt = new Date();
    const payload = { fullName, birthDate: birthDate.toISOString().slice(0, 10), schoolName, schoolLevel, state, email, phone };
    const encrypted = encryptRegistration(payload);
    try {
      await db.insert(obmeRegistrations).values({ id, protocol, editionSlug: SECOND_REGISTRATION_EDITION, payloadCiphertext: encrypted.ciphertext, payloadIv: encrypted.iv, payloadAuthTag: encrypted.tag, status: "received", privacyNoticeVersion: registrationNoticeVersion(config), privacyAcceptedAt: createdAt, termsVersion: OBME_TERMS_VERSION, termsAcceptedAt: createdAt, guardianConsentAt: null, guardianConsentVersion: null });
    } catch {
      return fail(res, 409, "Não foi possível concluir a inscrição. Revise os dados ou procure o canal informado pela organização.");
    }
    await audit(db, null, "registration.created", "registration", id);
    res.status(201).set("Cache-Control", "no-store").json({ protocol, receivedAt: createdAt.toISOString(), status: "received" });
  }));
  app.post("/api/obme/privacy-requests", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    if (!allowRegistrationAttempt(req, privacyRequestAttempts)) return fail(res, 429, "Muitas solicitações. Aguarde e tente novamente mais tarde.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const requestType = typeof req.body?.requestType === "string" ? req.body.requestType : "";
    const fullName = typeof req.body?.fullName === "string" ? req.body.fullName.trim().replace(/\s+/g, " ") : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const protocol = typeof req.body?.protocol === "string" ? req.body.protocol.trim().slice(0, 40) : "";
    const message = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 1200) : "";
    const website = typeof req.body?.website === "string" ? req.body.website.trim() : "";
    if (website) return fail(res, 400, "Não foi possível concluir a solicitação.");
    if (!["access", "correction", "deletion", "other"].includes(requestType) || fullName.length < 3 || fullName.length > 180 || !validEmail(email) || protocol && !/^OBME-[A-F0-9]{12,40}$/i.test(protocol)) return fail(res, 400, "Confira nome, e-mail e tipo de solicitação.");
    const id = randomUUID();
    const requestNumber = `OBME-PRV-${randomBytes(8).toString("hex").toUpperCase()}`;
    const createdAt = new Date();
    const encrypted = encryptRegistration({ requestType, fullName, email, protocol, message });
    await db.insert(obmePrivacyRequests).values({ id, requestNumber, payloadCiphertext: encrypted.ciphertext, payloadIv: encrypted.iv, payloadAuthTag: encrypted.tag, status: "received", createdAt });
    await audit(db, null, "privacy.request.created", "privacy_request", id);
    res.status(201).set("Cache-Control", "no-store").json({ requestNumber, receivedAt: createdAt.toISOString() });
  }));
  app.get("/api/obme/admin/registration-settings", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const config = await loadRegistrationConfig(db);
    res.set("Cache-Control", "no-store").json({ ...config, piiEncryptionConfigured: Boolean(piiEncryptionKey()), active: config.enabled && config.privacyReviewed && config.privacyNotice.length >= 100 && config.privacyContact.length >= 3 && Boolean(piiEncryptionKey()) && isRegistrationWindowOpen(Date.now(), REGISTRATION_CLOSES_AT), windowState: registrationWindowState(Date.now(), REGISTRATION_CLOSES_AT), opensAt: REGISTRATION_OPENS_AT, closesAt: REGISTRATION_CLOSES_AT, editionSlug: SECOND_REGISTRATION_EDITION });
  }));
  app.patch("/api/obme/admin/registration-settings", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const config = await loadRegistrationConfig(db);
    const next = { ...config };
    if (typeof req.body?.enabled === "boolean") next.enabled = req.body.enabled;
    if (typeof req.body?.privacyReviewed === "boolean") next.privacyReviewed = req.body.privacyReviewed;
    for (const field of ["presentation", "privacyNotice", "privacyContact", "participantNotice"] as const) {
      if (req.body?.[field] !== undefined) {
        if (typeof req.body[field] !== "string") return fail(res, 400, `Campo ${field} inválido.`);
        const max = field === "privacyNotice" ? 8000 : field === "presentation" ? 3000 : 1000;
        next[field] = req.body[field].trim().slice(0, max);
      }
    }
    if (req.body?.schoolLevels !== undefined) {
      if (!Array.isArray(req.body.schoolLevels) || req.body.schoolLevels.length < 1 || req.body.schoolLevels.length > 20 || req.body.schoolLevels.some((level: unknown) => typeof level !== "string" || !level.trim() || level.length > 100)) return fail(res, 400, "Informe de 1 a 20 séries escolares válidas.");
      next.schoolLevels = [...new Set((req.body.schoolLevels as string[]).map((level) => level.trim()))];
    }
    if (next.enabled && (!next.privacyReviewed || next.privacyNotice.length < 100 || next.privacyContact.length < 3 || !piiEncryptionKey())) return fail(res, 400, "Antes de abrir inscrições, configure e revise o aviso de privacidade, informe o canal oficial e confirme a chave de cifragem.");
    await db.insert(obmeSettings).values({ key: "registration_config", value: JSON.stringify(next), updatedBy: user.id }).onDuplicateKeyUpdate({ set: { value: JSON.stringify(next), updatedBy: user.id, updatedAt: new Date() } });
    await audit(db, user.id, "registration.settings.updated", "setting", null, { fields: Object.keys(req.body ?? {}).filter((field) => ["enabled", "privacyReviewed", "presentation", "privacyNotice", "privacyContact", "participantNotice", "schoolLevels"].includes(field)) });
    res.set("Cache-Control", "no-store").json({ ...next, active: next.enabled && next.privacyReviewed && next.privacyNotice.length >= 100 && next.privacyContact.length >= 3 && Boolean(piiEncryptionKey()) });
  }));
  app.get("/api/obme/admin/apps-script-token", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const row = await db.select({ key: obmeSettings.key }).from(obmeSettings).where(eq(obmeSettings.key, "apps_script_proof_export_token")).limit(1);
    res.set("Cache-Control", "no-store").json({ configured: row.length > 0 });
  }));
  app.post("/api/obme/admin/apps-script-token", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const key = "apps_script_proof_export_token";
    const previous = await db.select({ key: obmeSettings.key }).from(obmeSettings).where(eq(obmeSettings.key, key)).limit(1);
    const token = randomBytes(32).toString("base64url");
    const value = JSON.stringify({ hash: hashToken(token), createdAt: new Date().toISOString() });
    await db.insert(obmeSettings).values({ key, value, updatedBy: user.id }).onDuplicateKeyUpdate({ set: { value, updatedBy: user.id, updatedAt: new Date() } });
    await audit(db, user.id, previous.length ? "apps_script.token.rotated" : "apps_script.token.created", "apps_script_integration");
    res.set("Cache-Control", "no-store").json({ token });
  }));
  app.delete("/api/obme/admin/apps-script-token", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    await db.delete(obmeSettings).where(eq(obmeSettings.key, "apps_script_proof_export_token"));
    await audit(db, user.id, "apps_script.token.revoked", "apps_script_integration");
    res.set("Cache-Control", "no-store").json({ ok: true });
  }));
  app.get("/api/obme/apps-script/registrations", wrap(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const bearer = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.get("authorization") ?? "")?.[1] ?? "";
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const tokenRows = await db.select({ value: obmeSettings.value }).from(obmeSettings).where(eq(obmeSettings.key, "apps_script_proof_export_token")).limit(1);
    const tokenRecord = tokenRows[0] ? safeJson(tokenRows[0].value) as { hash?: unknown } : {};
    if (!bearer || !matchesStoredToken(bearer, tokenRecord.hash)) return fail(res, 401, "Token de integração inválido.");
    if (!piiEncryptionKey()) return fail(res, 503, "A chave de proteção dos dados de inscrição não está configurada.");
    const page = Number(req.query.page ?? 1);
    const pageSize = Number(req.query.pageSize ?? 200);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10_000 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 200) return fail(res, 400, "Página ou tamanho de página inválido.");
    const rows = await db.select().from(obmeRegistrations).orderBy(desc(obmeRegistrations.createdAt)).limit(pageSize + 1).offset((page - 1) * pageSize);
    const hasMore = rows.length > pageSize;
    const items = rows.slice(0, pageSize).flatMap((row) => {
      if (row.status === "cancelled") return [];
      try {
        const data = decryptRegistration(row);
        const fullName = typeof data.fullName === "string" ? data.fullName : "";
        const email = typeof data.email === "string" ? data.email : "";
        const schoolLevel = typeof data.schoolLevel === "string" ? data.schoolLevel : "";
        if (!fullName || !validEmail(email) || !schoolLevel) return [];
        return [{ protocol: row.protocol, fullName, email, schoolLevel, status: row.status, editionSlug: effectiveRegistrationEdition(row.editionSlug) }];
      } catch { return []; }
    });
    await audit(db, null, "apps_script.registrations.read", "apps_script_integration", null, { page, count: items.length });
    res.json({ items, page, pageSize, hasMore });
  }));
  app.get("/api/obme/admin/privacy-requests", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const rows = await db.select().from(obmePrivacyRequests).orderBy(desc(obmePrivacyRequests.createdAt)).limit(500);
    const items = rows.flatMap((row) => {
      try { const data = decryptRegistration(row); return [{ id: row.id, requestNumber: row.requestNumber, requestType: data.requestType, fullName: data.fullName, createdAt: row.createdAt, status: row.status }]; }
      catch { return []; }
    });
    res.set("Cache-Control", "private, no-store").json({ items });
  }));
  app.get("/api/obme/admin/privacy-requests/:id", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const row = (await db.select().from(obmePrivacyRequests).where(eq(obmePrivacyRequests.id, req.params.id)).limit(1))[0];
    if (!row) return fail(res, 404, "Solicitação não encontrada.");
    res.set("Cache-Control", "private, no-store").json({ request: { id: row.id, requestNumber: row.requestNumber, ...decryptRegistration(row), createdAt: row.createdAt, status: row.status } });
  }));
  app.patch("/api/obme/admin/privacy-requests/:id", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    if (!["received", "in_progress", "completed"].includes(req.body?.status)) return fail(res, 400, "Status de solicitação inválido.");
    const row = (await db.select({ id: obmePrivacyRequests.id }).from(obmePrivacyRequests).where(eq(obmePrivacyRequests.id, req.params.id)).limit(1))[0];
    if (!row) return fail(res, 404, "Solicitação não encontrada.");
    await db.update(obmePrivacyRequests).set({ status: req.body.status }).where(eq(obmePrivacyRequests.id, row.id));
    await audit(db, user.id, "privacy.request.updated", "privacy_request", row.id, { status: req.body.status });
    res.set("Cache-Control", "no-store").json({ ok: true });
  }));
  app.get("/api/obme/admin/registrations", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const page = Math.max(1, Math.min(100000, Number(req.query.page) || 1));
    const pageSize = Math.max(1, Math.min(50, Number(req.query.pageSize) || 25));
    const edition = typeof req.query.edition === "string" ? req.query.edition : FIRST_REGISTRATION_EDITION;
    if (![FIRST_REGISTRATION_EDITION, SECOND_REGISTRATION_EDITION].includes(edition as typeof FIRST_REGISTRATION_EDITION)) return fail(res, 400, "Edição inválida.");
    const status = typeof req.query.status === "string" ? req.query.status : "";
    if (status && !["received", "pending", "confirmed", "cancelled"].includes(status)) return fail(res, 400, "Filtro de status inválido.");
    const from = typeof req.query.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from) ? new Date(`${req.query.from}T00:00:00Z`) : null;
    const to = typeof req.query.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to) ? new Date(`${req.query.to}T23:59:59.999Z`) : null;
    const all = await db.select().from(obmeRegistrations).orderBy(desc(obmeRegistrations.createdAt)).limit(5001);
    if (all.length > 5000) return fail(res, 413, "Há mais de 5.000 inscrições; use primeiro um período mais curto.");
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120).toLocaleLowerCase("pt-BR") : "";
    const school = typeof req.query.school === "string" ? req.query.school.trim().slice(0, 120).toLocaleLowerCase("pt-BR") : "";
    const schoolLevel = typeof req.query.schoolLevel === "string" ? req.query.schoolLevel.trim() : "";
    const filtered = all.flatMap((row) => {
      if (effectiveRegistrationEdition(row.editionSlug) !== edition) return [];
      try {
        const data = decryptRegistration(row);
        const created = row.createdAt.getTime();
        const combined = [data.fullName, data.schoolName, data.schoolLevel, data.state, row.protocol].map((value) => String(value ?? "").toLocaleLowerCase("pt-BR"));
        if (status && row.status !== status || from && created < from.getTime() || to && created > to.getTime()) return [];
        if (q && !combined.some((value) => value.includes(q))) return [];
        if (school && !String(data.schoolName ?? "").toLocaleLowerCase("pt-BR").includes(school)) return [];
        if (schoolLevel && data.schoolLevel !== schoolLevel) return [];
        return [{ id: row.id, protocol: row.protocol, editionSlug: effectiveRegistrationEdition(row.editionSlug), fullName: data.fullName, schoolName: data.schoolName, schoolLevel: data.schoolLevel, state: data.state, createdAt: row.createdAt, status: row.status }];
      } catch { return []; }
    });
    res.set("Cache-Control", "private, no-store").json({ items: filtered.slice((page - 1) * pageSize, page * pageSize), total: filtered.length, page, pageSize });
  }));
  app.get("/api/obme/admin/registrations/export.csv", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const edition = typeof req.query.edition === "string" ? req.query.edition : FIRST_REGISTRATION_EDITION;
    if (![FIRST_REGISTRATION_EDITION, SECOND_REGISTRATION_EDITION].includes(edition as typeof FIRST_REGISTRATION_EDITION)) return fail(res, 400, "Edição inválida.");
    const status = typeof req.query.status === "string" ? req.query.status : "";
    if (status && !["received", "pending", "confirmed", "cancelled"].includes(status)) return fail(res, 400, "Filtro de status inválido.");
    const from = typeof req.query.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from) ? new Date(`${req.query.from}T00:00:00Z`) : null;
    const to = typeof req.query.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to) ? new Date(`${req.query.to}T23:59:59.999Z`) : null;
    const all = await db.select().from(obmeRegistrations).orderBy(desc(obmeRegistrations.createdAt)).limit(5001);
    if (all.length > 5000) return fail(res, 413, "Há mais de 5.000 inscrições; use primeiro um período mais curto.");
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120).toLocaleLowerCase("pt-BR") : "";
    const school = typeof req.query.school === "string" ? req.query.school.trim().slice(0, 120).toLocaleLowerCase("pt-BR") : "";
    const schoolLevel = typeof req.query.schoolLevel === "string" ? req.query.schoolLevel.trim() : "";
    const rows = all.flatMap((row) => {
      if (effectiveRegistrationEdition(row.editionSlug) !== edition) return [];
      try {
        const data = decryptRegistration(row);
        const created = row.createdAt.getTime();
        const combined = [data.fullName, data.schoolName, data.schoolLevel, data.state, row.protocol].map((value) => String(value ?? "").toLocaleLowerCase("pt-BR"));
        if (status && row.status !== status || from && created < from.getTime() || to && created > to.getTime()) return [];
        if (q && !combined.some((value) => value.includes(q))) return [];
        if (school && !String(data.schoolName ?? "").toLocaleLowerCase("pt-BR").includes(school)) return [];
        if (schoolLevel && data.schoolLevel !== schoolLevel) return [];
        return [{ protocol: row.protocol, fullName: data.fullName, birthDate: data.birthDate, schoolName: data.schoolName, schoolLevel: data.schoolLevel, state: data.state, email: data.email, phone: data.phone, createdAt: row.createdAt.toISOString(), status: row.status }];
      } catch { return []; }
    });
    const columns = ["Protocolo", "Nome completo", "Data de nascimento", "Escola", "Nível escolar", "UF", "Estado", "E-mail", "Telefone", "Recebida em (UTC)", "Status"];
    const csv = `\uFEFF${[columns, ...rows.map((row) => [row.protocol, row.fullName, row.birthDate, row.schoolName, row.schoolLevel, row.state, brazilStateName(String(row.state ?? "")), row.email, row.phone, row.createdAt, row.status])].map((record) => record.map(csvCell).join(",")).join("\r\n")}`;
    await audit(db, user.id, "registration.report.exported", "registration_report", null, { edition, count: rows.length });
    res.status(200).set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="obme-inscricoes-${edition}.csv"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }).send(csv);
  }));
  app.get("/api/obme/admin/registrations/:id", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const row = (await db.select().from(obmeRegistrations).where(eq(obmeRegistrations.id, req.params.id)).limit(1))[0];
    if (!row) return fail(res, 404, "Inscrição não encontrada.");
    const data = decryptRegistration(row);
    const registrationData = { ...data };
    delete registrationData.cpf;
    res.set("Cache-Control", "private, no-store").json({ registration: { id: row.id, protocol: row.protocol, editionSlug: effectiveRegistrationEdition(row.editionSlug), ...registrationData, privacyAccepted: Boolean(row.privacyAcceptedAt), privacyNoticeVersion: row.privacyNoticeVersion, privacyAcceptedAt: row.privacyAcceptedAt, termsVersion: row.termsVersion, termsAcceptedAt: row.termsAcceptedAt, guardianConsentAt: row.guardianConsentAt, createdAt: row.createdAt, status: row.status } });
  }));
  app.patch("/api/obme/admin/registrations/:id", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const row = (await db.select().from(obmeRegistrations).where(eq(obmeRegistrations.id, req.params.id)).limit(1))[0];
    if (!row) return fail(res, 404, "Inscrição não encontrada.");
    const update: Partial<typeof obmeRegistrations.$inferInsert> = {};
    const changedFields: string[] = [];
    if (req.body?.status !== undefined) {
      if (!["received", "pending", "confirmed", "cancelled"].includes(req.body.status)) return fail(res, 400, "Status inválido.");
      update.status = req.body.status;
      changedFields.push("status");
    }
    if (req.body?.data && typeof req.body.data === "object") {
      const existing = decryptRegistration(row);
      const merged = { ...existing } as Record<string, string | boolean>;
      const allowed = ["fullName", "birthDate", "schoolName", "schoolLevel", "email", "phone", "guardianName", "guardianRelationship", "guardianEmail", "guardianConsent"];
      for (const field of allowed) if (Object.prototype.hasOwnProperty.call(req.body.data, field)) { merged[field] = req.body.data[field]; changedFields.push(field); }
      const birth = validBirthDate(merged.birthDate);
      if (String(merged.fullName).trim().length < 3 || !birth || String(merged.schoolName).trim().length < 2 || !validEmail(merged.email) || !/^\d{10,11}$/.test(String(merged.phone).replace(/\D/g, ""))) return fail(res, 400, "Dados atualizados inválidos.");
      const encrypted = encryptRegistration(merged);
      update.payloadCiphertext = encrypted.ciphertext; update.payloadIv = encrypted.iv; update.payloadAuthTag = encrypted.tag;
    }
    if (!Object.keys(update).length) return fail(res, 400, "Nenhuma alteração informada.");
    try { await db.update(obmeRegistrations).set(update).where(eq(obmeRegistrations.id, row.id)); }
    catch { return fail(res, 409, "A alteração não foi aplicada; revise os dados informados."); }
    await audit(db, user.id, "registration.updated", "registration", row.id, { changedFields });
    res.set("Cache-Control", "no-store").json({ ok: true });
  }));
  app.delete("/api/obme/admin/registrations/:id", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const row = (await db.select({ id: obmeRegistrations.id }).from(obmeRegistrations).where(eq(obmeRegistrations.id, req.params.id)).limit(1))[0];
    if (!row) return fail(res, 404, "Inscrição não encontrada.");
    await db.delete(obmeRegistrations).where(eq(obmeRegistrations.id, row.id));
    await audit(db, user.id, "registration.deleted", "registration", row.id);
    res.set("Cache-Control", "no-store").json({ ok: true });
  }));
  app.get("/api/obme/categories", wrap(async (_req, res) => {
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const rows = await db.select().from(obmeCategories).where(eq(obmeCategories.active, true)).orderBy(obmeCategories.sortOrder, obmeCategories.name);
    res.json(rows);
  }));
  app.get("/api/obme/answers", wrap(async (req, res) => {
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const mode = await db.select().from(obmeSettings).where(eq(obmeSettings.key, "site_mode")).limit(1);
    const user = await currentUser(req);
    const isAdmin = Boolean(user && isOperator(user));
    const isBanca = user?.role === "banca";
    const canPreview = isAdmin || isBanca;
    if ((mode[0]?.value ?? "building") !== "published" && !canPreview) return res.json({ items: [], page: 1, total: 0 });
    const conditions = [];
    if (isBanca) conditions.push(eq(obmeAnswers.authorId, user!.id));
    else if (!isAdmin) conditions.push(eq(obmeAnswers.status, "published" as const));
    const year = req.query.year ? Number(req.query.year) : undefined;
    if (year && validYear(year)) conditions.push(eq(obmeAnswers.year, year));
    const categoryId = typeof req.query.category === "string" ? req.query.category : "";
    if (categoryId) conditions.push(eq(obmeAnswers.categoryId, categoryId));
    const type = typeof req.query.type === "string" ? req.query.type : "";
    if (["pdf", "link", "both"].includes(type)) conditions.push(eq(obmeAnswers.publicationType, type as "pdf" | "link" | "both"));
    const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
    if (search) conditions.push(sql`(${obmeAnswers.title} LIKE ${`%${search}%`} OR CAST(${obmeAnswers.year} AS CHAR) LIKE ${`%${search}%`} OR ${obmeCategories.name} LIKE ${`%${search}%`})`);
    const page = Math.max(1, Math.min(10000, Number(req.query.page) || 1));
    const pageSize = Math.min(30, Math.max(1, Number(req.query.pageSize) || 15));
    const rows = await db.select({ answer: obmeAnswers, categoryName: obmeCategories.name })
      .from(obmeAnswers).leftJoin(obmeCategories, eq(obmeAnswers.categoryId, obmeCategories.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(obmeAnswers.year), desc(obmeAnswers.publishedAt), desc(obmeAnswers.createdAt))
      .limit(pageSize).offset((page - 1) * pageSize);
    const countRows = await db.select({ total: sql<number>`count(*)` }).from(obmeAnswers)
      .leftJoin(obmeCategories, eq(obmeAnswers.categoryId, obmeCategories.id))
      .where(conditions.length ? and(...conditions) : undefined);
    res.json({ items: rows.map(({ answer, categoryName }) => ({ ...answer, pdfCiphertext: undefined, pdfIv: undefined, pdfAuthTag: undefined, categoryName, hasPdf: Boolean(answer.pdfCiphertext) })), page, pageSize, total: Number(countRows[0]?.total ?? 0) });
  }));
  app.get("/api/obme/years", wrap(async (req, res) => {
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const user = await currentUser(req);
    const settings = await db.select().from(obmeSettings).where(eq(obmeSettings.key, "site_mode")).limit(1);
    const root = Boolean(user && isOperator(user));
    const allowed = root || user?.role === "banca";
    if ((settings[0]?.value ?? "building") !== "published" && !allowed) return res.json([]);
    const yearConditions = [];
    if (user?.role === "banca") yearConditions.push(eq(obmeAnswers.authorId, user.id));
    else if (!root) yearConditions.push(eq(obmeAnswers.status, "published" as const));
    const rows = await db.selectDistinct({ year: obmeAnswers.year }).from(obmeAnswers).where(yearConditions.length ? and(...yearConditions) : undefined).orderBy(desc(obmeAnswers.year));
    res.json(rows.map(row => row.year));
  }));

  app.post("/api/obme/categories", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isOperator(user) && user.role !== "banca") return fail(res, 403, "Permissão insuficiente.");
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 100) : "";
    if (!name) return fail(res, 400, "Informe o nome da categoria.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const id = randomUUID();
    await db.insert(obmeCategories).values({ id, name, sortOrder: Number(req.body.sortOrder) || 0, active: true });
    await audit(db, user.id, "category.created", "category", id, { name });
    res.status(201).json({ id, name });
  }));
  app.patch("/api/obme/categories/:id", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!isOperator(user)) return fail(res, 403, "Permissão insuficiente.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const update: { name?: string; sortOrder?: number; active?: boolean } = {};
    if (typeof req.body?.name === "string" && req.body.name.trim()) update.name = req.body.name.trim().slice(0, 100);
    if (Number.isInteger(req.body?.sortOrder)) update.sortOrder = req.body.sortOrder;
    if (typeof req.body?.active === "boolean") update.active = req.body.active;
    if (!Object.keys(update).length) return fail(res, 400, "Nenhuma alteração válida.");
    await db.update(obmeCategories).set(update).where(eq(obmeCategories.id, req.params.id));
    await audit(db, user.id, "category.updated", "category", req.params.id, update);
    res.json({ ok: true });
  }));

  app.post("/api/obme/answers", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || user.status !== "active") return fail(res, 403, "Conta inativa.");
    const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 200) : "";
    const year = Number(req.body?.year);
    const categoryId = typeof req.body?.categoryId === "string" ? req.body.categoryId : "";
    const categoryName = await (await getDb())?.select({ id: obmeCategories.id }).from(obmeCategories).where(and(eq(obmeCategories.id, categoryId), eq(obmeCategories.active, true))).limit(1);
    if (!title || !validYear(year) || !categoryName?.length) return fail(res, 400, "Título, ano válido e categoria ativa são obrigatórios.");
    const kind = req.body?.publicationType;
    if (!["pdf", "link", "both"].includes(kind)) return fail(res, 400, "Tipo de publicação inválido.");
    const link = req.body?.externalUrl ? validateExternalUrl(req.body.externalUrl) : null;
    if (["link", "both"].includes(kind) && !link) return fail(res, 400, "Informe um link HTTPS válido.");
    const description = typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 5000) : "";
    const status = req.body?.status === "published" ? "published" : "draft";
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const id = randomUUID();
    await db.insert(obmeAnswers).values({ id, title, year, categoryId, description, publicationType: kind, externalUrl: link, authorId: user.id, status, publishedAt: status === "published" ? new Date() : null });
    await audit(db, user.id, status === "published" ? "answer.published" : "answer.created", "answer", id, { title, year, categoryId });
    res.status(201).json({ id });
  }));
  app.patch("/api/obme/answers/:id", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const found = await db.select().from(obmeAnswers).where(eq(obmeAnswers.id, req.params.id)).limit(1);
    const answer = found[0]; if (!answer) return fail(res, 404, "Gabarito não encontrado.");
    if (!canEdit(user!, answer)) return fail(res, 403, "Você não pode alterar esta publicação.");
    const update: Partial<typeof obmeAnswers.$inferInsert> = {};
    if (typeof req.body?.title === "string") update.title = req.body.title.trim().slice(0, 200);
    if (req.body?.year !== undefined) { if (!validYear(Number(req.body.year))) return fail(res, 400, "Ano inválido."); update.year = Number(req.body.year); }
    if (typeof req.body?.categoryId === "string") update.categoryId = req.body.categoryId;
    if (typeof req.body?.description === "string") update.description = req.body.description.trim().slice(0, 5000);
    if (req.body?.externalUrl !== undefined) {
      const link = req.body.externalUrl ? validateExternalUrl(req.body.externalUrl) : null;
      if (req.body.externalUrl && !link) return fail(res, 400, "Informe um link HTTPS válido.");
      update.externalUrl = link;
    }
    if (req.body?.publicationType !== undefined) {
      if (!["pdf", "link", "both"].includes(req.body.publicationType)) return fail(res, 400, "Tipo de publicação inválido.");
      update.publicationType = req.body.publicationType;
    }
    if (req.body?.status !== undefined) {
      if (!["draft", "published", "unpublished"].includes(req.body.status)) return fail(res, 400, "Status inválido.");
      update.status = req.body.status;
      update.publishedAt = req.body.status === "published" ? answer.publishedAt ?? new Date() : null;
    }
    const nextType = update.publicationType ?? answer.publicationType;
    const nextLink = update.externalUrl !== undefined ? update.externalUrl : answer.externalUrl;
    if (update.status === "published" || (update.status === undefined && answer.status !== "published" && (update.title || update.description))) {
      if (["pdf", "both"].includes(nextType) && !answer.pdfCiphertext) return fail(res, 400, "Envie um PDF válido antes de publicar.");
      if (["link", "both"].includes(nextType) && !nextLink) return fail(res, 400, "Informe um link HTTPS válido antes de publicar.");
    }
    if (Object.keys(update).length) {
      await db.update(obmeAnswers).set(update).where(eq(obmeAnswers.id, answer.id));
      await audit(db, user!.id, update.status === "published" ? "answer.published" : update.status === "unpublished" ? "answer.unpublished" : "answer.updated", "answer", answer.id, { changedFields: Object.keys(update) });
    }
    res.json({ ok: true });
  }));
  app.delete("/api/obme/answers/:id", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const found = await db.select().from(obmeAnswers).where(eq(obmeAnswers.id, req.params.id)).limit(1);
    if (!found[0]) return fail(res, 404, "Gabarito não encontrado.");
    if (!canEdit(user!, found[0])) return fail(res, 403, "Você não pode excluir esta publicação.");
    await db.delete(obmeAnswers).where(eq(obmeAnswers.id, req.params.id));
    await audit(db, user!.id, "answer.deleted", "answer", req.params.id, { title: found[0].title });
    res.json({ ok: true });
  }));

  app.post("/api/obme/answers/:id/pdf", express.raw({ type: "application/pdf", limit: MAX_PDF_BYTES }), wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const row = (await db.select().from(obmeAnswers).where(eq(obmeAnswers.id, req.params.id)).limit(1))[0];
    if (!row) return fail(res, 404, "Gabarito não encontrado.");
    if (!canEdit(user!, row)) return fail(res, 403, "Você não pode alterar esta publicação.");
    if (!Buffer.isBuffer(req.body) || req.body.length < 8 || !req.body.subarray(0, 5).equals(Buffer.from("%PDF-"))) return fail(res, 400, "O conteúdo enviado não é um PDF válido.");
    if (req.body.length > MAX_PDF_BYTES) return fail(res, 413, "O PDF excede o limite de 10 MB.");
    const encrypted = encryptPdf(req.body);
    const fileNameHeader = req.header("x-file-name") || "gabarito.pdf";
    const fileName = fileNameHeader.normalize("NFKC").replace(/[^\p{L}\p{N}._ -]/gu, "").replace(/\s+/g, " ").slice(0, 255);
    await db.update(obmeAnswers).set({ pdfCiphertext: encrypted.ciphertext, pdfIv: encrypted.iv, pdfAuthTag: encrypted.tag, fileName: fileName.toLowerCase().endsWith(".pdf") ? fileName : `${fileName}.pdf`, publicationType: row.externalUrl ? "both" : "pdf" }).where(eq(obmeAnswers.id, row.id));
    await audit(db, user!.id, "answer.pdf.uploaded", "answer", row.id, { bytes: req.body.length });
    res.json({ ok: true });
  }));
  app.get("/api/obme/answers/:id/pdf", wrap(async (req, res) => {
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const answer = (await db.select().from(obmeAnswers).where(eq(obmeAnswers.id, req.params.id)).limit(1))[0];
    if (!answer?.pdfCiphertext || !answer.pdfIv || !answer.pdfAuthTag) return fail(res, 404, "PDF não encontrado.");
    if (answer.status !== "published") {
      const user = await currentUser(req);
      if (!user || !canEdit(user, answer)) return fail(res, 404, "PDF não encontrado.");
    }
    const pdf = decryptPdf(answer.pdfCiphertext, answer.pdfIv, answer.pdfAuthTag);
    const filename = (answer.fileName || "gabarito.pdf").replace(/["\\\r\n]/g, "_");
    res.set({ "Content-Type": "application/pdf", "Content-Length": String(pdf.length), "Content-Disposition": `${req.query.download === "1" ? "attachment" : "inline"}; filename="${filename}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox" });
    res.end(pdf);
  }));

  app.get("/api/obme/admin/exam-results", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const level = typeof req.query.level === "string" ? req.query.level : "";
    if (level && !["1", "2", "3"].includes(level)) return fail(res, 400, "Nível inválido.");
    const page = Number(req.query.page ?? 1);
    const pageSize = Number(req.query.pageSize ?? 25);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 50) return fail(res, 400, "Página ou tamanho de página inválido.");
    const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120).toLocaleLowerCase("pt-BR") : "";
    const rows = await db.select().from(obmeExamAttempts).orderBy(desc(obmeExamAttempts.startedAt)).limit(5001);
    if (rows.length > 5000) return fail(res, 413, "Há mais de 5.000 tentativas; refine a consulta por nível.");
    const items = rows.flatMap((row) => {
      if (level && row.level !== level) return [];
      try {
        const participant = decryptExamParticipant(row);
        const fullName = typeof participant.fullName === "string" ? participant.fullName : "";
        const email = typeof participant.email === "string" ? participant.email : "";
        if (!fullName || !validEmail(email) || query && ![fullName, email].some((value) => value.toLocaleLowerCase("pt-BR").includes(query))) return [];
        const answers = examAnswerMap(row.answers);
        const grade = gradeExam(row.level, answers);
        return [{ id: row.id, fullName, email, level: row.level, startedAt: row.startedAt, deadlineAt: row.deadlineAt, submittedAt: row.submittedAt, answeredCount: Object.keys(answers).length, correctCount: grade.correctCount, incorrectCount: grade.incorrectCount, unansweredCount: grade.unansweredCount, totalQuestions: grade.totalQuestions, points: grade.points, maxPoints: grade.maxPoints, percentage: grade.percentage }];
      } catch { return []; }
    });
    await audit(db, user.id, "exam.results.list.read", "exam_attempt", null, { level: level || null, count: items.length, page });
    res.set("Cache-Control", "private, no-store").json({ items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize });
  }));
  app.get("/api/obme/admin/exam-results/export", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const rows = await db.select().from(obmeExamAttempts).orderBy(desc(obmeExamAttempts.startedAt)).limit(5001);
    if (rows.length > 5000) return fail(res, 413, "Há mais de 5.000 tentativas; refine a consulta antes de exportar.");
    const items = rows.flatMap((row) => {
      try {
        const participant = decryptExamParticipant(row);
        const fullName = typeof participant.fullName === "string" ? participant.fullName : "";
        const email = typeof participant.email === "string" ? participant.email : "";
        if (!fullName || !validEmail(email)) return [];
        const grading = gradeExam(row.level, examAnswerMap(row.answers));
        return [{
          id: row.id, fullName, email, level: row.level, startedAt: row.startedAt,
          submittedAt: row.submittedAt, correctCount: grading.correctCount,
          incorrectCount: grading.incorrectCount, unansweredCount: grading.unansweredCount,
          points: grading.points, maxPoints: grading.maxPoints, percentage: grading.percentage,
          questions: grading.questions.map((question) => [question.questionNumber, question.selectedIndex, question.correctIndex, question.status] as const),
        }];
      } catch { return []; }
    });
    await audit(db, user.id, "exam.results.export.read", "exam_attempt", null, { count: items.length });
    res.set("Cache-Control", "private, no-store").json({ items, total: items.length, generatedAt: new Date().toISOString() });
  }));
  app.get("/api/obme/admin/exam-results/:id", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const row = (await db.select().from(obmeExamAttempts).where(eq(obmeExamAttempts.id, req.params.id)).limit(1))[0];
    if (!row) return fail(res, 404, "Resultado não encontrado.");
    const participant = decryptExamParticipant(row);
    const answers = examAnswerMap(row.answers);
    const grading = gradeExam(row.level, answers);
    const calculations = await db.select().from(obmeExamCalculationFiles).where(eq(obmeExamCalculationFiles.attemptId, row.id)).orderBy(desc(obmeExamCalculationFiles.createdAt));
    await audit(db, user.id, "exam.results.detail.read", "exam_attempt", row.id, { level: row.level });
    res.set("Cache-Control", "private, no-store").json({ item: { id: row.id, fullName: participant.fullName, email: participant.email, level: row.level, startedAt: row.startedAt, deadlineAt: row.deadlineAt, submittedAt: row.submittedAt, answers, grading, calculations: calculations.map(({ id, fileName, mediaType, byteSize, createdAt }) => ({ id, questionNumber: questionNumberFromCalculationFileName(fileName), fileName, mediaType, byteSize, createdAt })) } });
  }));
  app.get("/api/obme/admin/exam-results/:id/calculations/:fileId", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isOperator(user)) return fail(res, 403, "Acesso restrito a RM VISION e administradores autorizados.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const file = (await db.select().from(obmeExamCalculationFiles).where(and(eq(obmeExamCalculationFiles.id, req.params.fileId), eq(obmeExamCalculationFiles.attemptId, req.params.id))).limit(1))[0];
    if (!file) return fail(res, 404, "Arquivo de cálculo não encontrado.");
    try {
      const signedUrl = await storageGetSignedUrl(file.storageKey, 300);
      const storedResponse = await fetch(signedUrl, { cache: "no-store" });
      if (!storedResponse.ok) return fail(res, 502, "O arquivo privado não está disponível agora.");
      const encrypted = Buffer.from(await storedResponse.arrayBuffer());
      const key = encryptionKey();
      if (!key) return fail(res, 503, "A chave de cifragem de arquivos não está configurada.");
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(file.iv, "hex"));
      decipher.setAuthTag(Buffer.from(file.authTag, "hex"));
      const clear = Buffer.concat([decipher.update(encrypted), decipher.final()]);
      await audit(db, user.id, "exam.results.calculation.read", "exam_attempt", file.attemptId, { fileId: file.id });
      res.set({ "Content-Type": file.mediaType, "Content-Length": String(clear.length), "Content-Disposition": `inline; filename="${file.fileName.replace(/["\\\r\n]/g, "_")}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox" });
      res.end(clear);
    } catch (error) {
      console.error("[OBME] Calculation download failed", error);
      return fail(res, 502, "Não foi possível abrir o arquivo privado.");
    }
  }));

  app.get("/api/obme/admin/summary", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isOperator(user)) return fail(res, 403, "Apenas administradores podem consultar este painel.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const accountRows = await db.select({ role: obmeUsers.role, status: obmeUsers.status, total: sql<number>`count(*)` }).from(obmeUsers).groupBy(obmeUsers.role, obmeUsers.status);
    const answerRows = await db.select({ status: obmeAnswers.status, total: sql<number>`count(*)`, pdfs: sql<number>`sum(case when ${obmeAnswers.pdfCiphertext} is not null then 1 else 0 end)`, links: sql<number>`sum(case when ${obmeAnswers.externalUrl} is not null then 1 else 0 end)` }).from(obmeAnswers).groupBy(obmeAnswers.status);
    const cats = await db.select({ total: sql<number>`count(*)` }).from(obmeCategories);
    const years = await db.selectDistinct({ year: obmeAnswers.year }).from(obmeAnswers).where(eq(obmeAnswers.status, "published"));
    const recent = await db.select({ answer: obmeAnswers, categoryName: obmeCategories.name }).from(obmeAnswers).leftJoin(obmeCategories, eq(obmeAnswers.categoryId, obmeCategories.id)).orderBy(desc(obmeAnswers.createdAt)).limit(6);
    const recentActivity = isRoot(user) ? await db.select().from(obmeActivity).orderBy(desc(obmeActivity.createdAt)).limit(8) : [];
    res.json({ accounts: accountRows, answers: answerRows, categories: Number(cats[0]?.total ?? 0), years: years.length, recent: recent.map(({ answer, categoryName }) => ({ ...answer, pdfCiphertext: undefined, pdfIv: undefined, pdfAuthTag: undefined, categoryName, hasPdf: Boolean(answer.pdfCiphertext) })), activity: recentActivity });
  }));
  app.get("/api/obme/admin/activity", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const rows = await db.select({ activity: obmeActivity, username: obmeUsers.username, fullName: obmeUsers.fullName }).from(obmeActivity).leftJoin(obmeUsers, eq(obmeActivity.actorId, obmeUsers.id)).orderBy(desc(obmeActivity.createdAt)).limit(100);
    res.json(rows);
  }));
  app.get("/api/obme/admin/settings", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const mode = await db.select().from(obmeSettings).where(eq(obmeSettings.key, "site_mode")).limit(1);
    res.json({ siteMode: mode[0]?.value ?? "building", maxPdfBytes: MAX_PDF_BYTES, pdfEncryptionConfigured: Boolean(encryptionKey()) });
  }));
  app.patch("/api/obme/admin/settings", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    if (!["building", "maintenance", "published"].includes(req.body?.siteMode)) return fail(res, 400, "Estado do site inválido.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const value = req.body.siteMode;
    await db.insert(obmeSettings).values({ key: "site_mode", value, updatedBy: user.id }).onDuplicateKeyUpdate({ set: { value, updatedBy: user.id, updatedAt: new Date() } });
    await audit(db, user.id, "site.mode.changed", "setting", null, { value });
    res.json({ ok: true, siteMode: value });
  }));

  app.get("/api/obme/admin/users", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const rows = await db.select().from(obmeUsers).where(sql`${obmeUsers.role} <> 'participant'`).orderBy(desc(obmeUsers.createdAt));
    res.json(rows.map(publicUser));
  }));
  app.post("/api/obme/admin/users", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const fullName = typeof req.body?.fullName === "string" ? req.body.fullName.trim().slice(0, 180) : "";
    const email = typeof req.body?.email === "string" ? normalizeUsername(req.body.email) : "";
    const username = email;
    const role = req.body?.role;
    const password = req.body?.password;
    const policy = accountPasswordPolicy(password);
    if (!fullName || !validEmail(email) || !["admin", "banca"].includes(role) || policy) return fail(res, 400, policy || "Informe nome, e-mail válido e escolha a função Banca ou Administrador.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const duplicate = await db.select({ id: obmeUsers.id }).from(obmeUsers).where(eq(obmeUsers.username, username)).limit(1);
    if (duplicate.length) return fail(res, 409, "Já existe uma conta usando este e-mail.");
    const id = randomUUID();
    await db.insert(obmeUsers).values({ id, fullName, username, email, passwordHash: await hashPassword(password), role, status: "active", mustChangePassword: false });
    await audit(db, user.id, "user.created", "user", id, { username, role });
    res.status(201).json({ user: { id, fullName, username, email, role, status: "active", mustChangePassword: false }, delivery: "Conta criada com senha definida pelo administrador; nenhum e-mail foi enviado." });
  }));
  app.patch("/api/obme/admin/users/:id", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const target = (await db.select().from(obmeUsers).where(eq(obmeUsers.id, req.params.id)).limit(1))[0];
    if (!target || target.role === "rm_vision") return fail(res, 404, "Conta não encontrada.");
    const update: Partial<typeof obmeUsers.$inferInsert> = {};
    if (["active", "blocked", "disabled", "banned"].includes(req.body?.status)) update.status = req.body.status;
    if (["admin", "banca"].includes(req.body?.role)) update.role = req.body.role;
    if (req.body?.documentPermissions !== undefined) {
      if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
      if ((update.role ?? target.role) !== "banca") return fail(res, 400, "As permissões da Central só podem ser atribuídas a contas Banca.");
      const submitted = req.body.documentPermissions;
      if (!submitted || typeof submitted !== "object" || Array.isArray(submitted)) return fail(res, 400, "Permissões documentais inválidas.");
      const fields = submitted as Record<string, unknown>;
      if ((fields.documentsAccess !== undefined && typeof fields.documentsAccess !== "boolean") || (fields.documentsPublish !== undefined && typeof fields.documentsPublish !== "boolean")) return fail(res, 400, "As permissões devem ser valores booleanos.");
      const currentPermissions = permissionMap(target.permissions);
      const access = fields.documentsAccess === undefined ? currentPermissions.documentsAccess === true : fields.documentsAccess;
      const publish = fields.documentsPublish === undefined ? currentPermissions.documentsPublish === true : fields.documentsPublish;
      if (publish && !access) return fail(res, 400, "Conceda acesso à Central antes de autorizar publicação.");
      update.permissions = JSON.stringify({ ...currentPermissions, documentsAccess: access, documentsPublish: publish });
    }
    if (update.role && update.role !== "banca") {
      const existingPermissions = permissionMap(update.permissions ?? target.permissions);
      delete existingPermissions.documentsAccess;
      delete existingPermissions.documentsPublish;
      update.permissions = JSON.stringify(existingPermissions);
    }
    if (typeof req.body?.fullName === "string" && req.body.fullName.trim()) update.fullName = req.body.fullName.trim().slice(0, 180);
    if (typeof req.body?.email === "string") {
      const email = normalizeUsername(req.body.email);
      if (!validEmail(email)) return fail(res, 400, "Informe um e-mail válido para login.");
      if (email !== target.username) {
        const duplicate = await db.select({ id: obmeUsers.id }).from(obmeUsers).where(eq(obmeUsers.username, email)).limit(1);
        if (duplicate.length) return fail(res, 409, "Já existe uma conta usando este e-mail.");
      }
      update.email = email;
      update.username = email;
    }
    if (typeof req.body?.temporaryPassword === "string" && req.body.temporaryPassword) {
      const policy = passwordPolicy(req.body.temporaryPassword); if (policy) return fail(res, 400, policy);
      update.passwordHash = await hashPassword(req.body.temporaryPassword); update.mustChangePassword = true;
      await db.update(obmeSessions).set({ revokedAt: new Date() }).where(and(eq(obmeSessions.userId, target.id), sql`${obmeSessions.revokedAt} IS NULL`));
    }
    if (Object.keys(update).length) await db.update(obmeUsers).set(update).where(eq(obmeUsers.id, target.id));
    const auditDetails: Record<string, unknown> = { fields: Object.keys(update) };
    if (req.body?.documentPermissions !== undefined) auditDetails.documentPermissions = {
      documentsAccess: permissionMap(update.permissions ?? target.permissions).documentsAccess === true,
      documentsPublish: permissionMap(update.permissions ?? target.permissions).documentsPublish === true,
    };
    await audit(db, user.id, update.status ? `user.${update.status}` : "user.updated", "user", target.id, auditDetails);
    res.json({ ok: true });
  }));

  app.get("/api/obme/admin/security", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const rows = await db.select().from(obmeSessions).where(and(eq(obmeSessions.userId, user.id), sql`${obmeSessions.revokedAt} IS NULL`)).orderBy(desc(obmeSessions.createdAt));
    res.json({ sessions: rows.map(row => ({ id: row.id, createdAt: row.createdAt, lastSeenAt: row.lastSeenAt, expiresAt: row.expiresAt })), encryptionConfigured: Boolean(encryptionKey()), loginThrottle: "10 tentativas por origem a cada 15 minutos; contador em memória do processo" });
  }));
  app.post("/api/obme/admin/sessions/:id/revoke", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    await db.update(obmeSessions).set({ revokedAt: new Date() }).where(eq(obmeSessions.id, req.params.id));
    await audit(db, user.id, "session.revoked", "session", req.params.id);
    res.json({ ok: true });
  }));

  app.get("/api/obme/answers/:id", wrap(async (req, res) => {
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const user = await currentUser(req);
    const answer = (await db.select({ answer: obmeAnswers, categoryName: obmeCategories.name }).from(obmeAnswers).leftJoin(obmeCategories, eq(obmeAnswers.categoryId, obmeCategories.id)).where(eq(obmeAnswers.id, req.params.id)).limit(1))[0];
    const mode = await db.select().from(obmeSettings).where(eq(obmeSettings.key, "site_mode")).limit(1);
    const publicMode = (mode[0]?.value ?? "building") === "published";
    if (!answer || ((answer.answer.status !== "published" || !publicMode) && !(user && canEdit(user, answer.answer)))) return fail(res, 404, "Gabarito não encontrado.");
    const { pdfCiphertext: _, pdfIv: __, pdfAuthTag: ___, ...safe } = answer.answer;
    res.json({ ...safe, categoryName: answer.categoryName, hasPdf: Boolean(answer.answer.pdfCiphertext) });
  }));

  app.use("/api/obme", (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    const status = Number((error as { status?: unknown })?.status) || 500;
    if (status === 413) return fail(res, 413, "O PDF excede o limite permitido de 10 MB.");
    console.error("[OBME API] Request failed", error instanceof Error ? error.message : "unknown error");
    fail(res, status >= 400 && status < 600 ? status : 500, status === 500 ? "Não foi possível concluir a operação." : (error as Error).message);
  });
}
