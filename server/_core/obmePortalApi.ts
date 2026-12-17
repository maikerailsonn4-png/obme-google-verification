import { createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import type { Express, NextFunction, Request, Response } from "express";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { obmeExamAttempts, obmePortalProfiles, obmeSessions, obmeUsers } from "../../drizzle/schema";
import { findUniqueSubmittedAttempt, hashPortalPassword, decryptPortalPayload, encryptPortalPayload, createTemporaryPortalPassword, normalizePortalName, portalNameFingerprint, verifyPortalPassword, type PortalPayload } from "../../shared/obmePortal";
import { getDb } from "../db";
import { audit, currentUser, fail, isRoot, rateLimit, requireUser, sameOriginRequest } from "./obmeApi";
import { gradeExam } from "./obmeExamScoring";
import { isPortalPasswordSetupAllowed } from "../../shared/obmePortalEarlyAccess";

const SESSION_DAYS = 12;
const COOKIE = "obme_session";
type PortalPermissions = { portalAccess: boolean; viewResults: boolean; viewLessons: boolean };
function permissionMap(raw: string | null | undefined): PortalPermissions {
  try {
    const value = JSON.parse(raw ?? "{}") as Record<string, unknown>;
    return { portalAccess: value.portalAccess === true, viewResults: value.viewResults === true, viewLessons: value.viewLessons === true };
  } catch { return { portalAccess: false, viewResults: false, viewLessons: false }; }
}
function safeAnswerMap(raw: string): Record<string, number> {
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([key, answer]) => /^(?:[1-9]|1\d|20)$/.test(key) && Number.isInteger(answer) && Number(answer) >= 0 && Number(answer) <= 4).map(([key, answer]) => [key, Number(answer)]));
  } catch { return {}; }
}
function piiKey() {
  const hex = (process.env.OBME_PII_ENCRYPTION_KEY ?? "").trim();
  return /^[a-fA-F0-9]{64}$/.test(hex) ? Buffer.from(hex, "hex") : null;
}
function encryptCredentialProfile(profile: PortalPayload): ReturnType<typeof encryptPortalPayload> {
  return encryptPortalPayload(profile);
}
function clearCookie(res: Response) { res.cookie(COOKIE, "", { httpOnly: true, secure: true, sameSite: "none", path: "/", maxAge: 0 }); }
function wrap(fn: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => { void fn(req, res).catch(next); };
}
function levelLabel(level: string) { return level === "1" ? "Nível 1 · 6º e 7º anos" : level === "2" ? "Nível 2 · 8º e 9º anos" : "Nível 3 · Ensino Médio"; }

export async function createPortalCredentialPdf(rows: Array<{ fullName: string; level: string; username: string; temporaryPassword: string | null }>) {
  const pdf = await PDFDocument.create();
  pdf.setTitle("OBME 2026 — Credenciais temporárias confidenciais");
  pdf.setSubject("Credenciais do portal do participante; uso restrito ao RM VISION");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const width = 595.28, height = 841.89, margin = 36;
  const columns = [26, 220, 105, 172];
  const titles = ["Nº", "Participante / usuário", "Nível", "Senha temporária"];
  const rowsPerPage = 26;
  const sorted = [...rows].sort((a, b) => a.level.localeCompare(b.level) || a.fullName.localeCompare(b.fullName, "pt-BR"));
  const pages = Math.max(1, Math.ceil(sorted.length / rowsPerPage));
  for (let pageIndex = 0; pageIndex < pages; pageIndex++) {
    const page = pdf.addPage([width, height]);
    page.drawRectangle({ x: 0, y: height - 8, width, height: 8, color: rgb(0.10, 0.25, 0.17) });
    page.drawText("OBME 2026 · CREDENCIAIS DO PORTAL", { x: margin, y: height - 43, size: 15, font: bold, color: rgb(0.10, 0.25, 0.17) });
    page.drawText("CONFIDENCIAL — acesso exclusivo à Administração RM VISION", { x: margin, y: height - 60, size: 8, font: bold, color: rgb(0.58, 0.18, 0.14) });
    page.drawText("As senhas são temporárias. Cada participante deve criar uma senha pessoal no primeiro acesso.", { x: margin, y: height - 75, size: 7.7, font: regular, color: rgb(0.25, 0.29, 0.26) });
    page.drawText("Não compartilhe esta lista publicamente; redefina a senha se o PDF for extraviado.", { x: margin, y: height - 88, size: 7.7, font: regular, color: rgb(0.25, 0.29, 0.26) });
    const tableX = margin, headerY = height - 111, rowHeight = 25;
    let x = tableX;
    for (let i = 0; i < titles.length; i++) {
      page.drawRectangle({ x, y: headerY - 4, width: columns[i], height: 20, color: rgb(0.10, 0.25, 0.17) });
      page.drawText(titles[i], { x: x + 4, y: headerY + 2, size: 7, font: bold, color: rgb(1, 1, 1) });
      x += columns[i];
    }
    const chunk = sorted.slice(pageIndex * rowsPerPage, (pageIndex + 1) * rowsPerPage);
    chunk.forEach((row, index) => {
      const y = headerY - 11 - (index + 1) * rowHeight;
      const absolute = pageIndex * rowsPerPage + index + 1;
      if (index % 2 === 0) page.drawRectangle({ x: tableX, y: y - 6, width: columns.reduce((sum, value) => sum + value, 0), height: rowHeight, color: rgb(0.96, 0.97, 0.96) });
      const cells = [String(absolute), row.fullName, levelLabel(row.level).replace(/ · .*/, ""), row.temporaryPassword ?? "Trocada — redefina no painel"];
      let cellX = tableX;
      for (let cell = 0; cell < cells.length; cell++) {
        let value = cells[cell];
        const font = cell === 3 ? regular : regular;
        const maxWidth = columns[cell] - 8;
        while (value.length > 4 && font.widthOfTextAtSize(value, cell === 3 ? 6.4 : 6.8) > maxWidth) value = `${value.slice(0, -2)}…`;
        page.drawText(value, { x: cellX + 4, y, size: cell === 3 ? 6.4 : 6.8, font, color: cell === 3 && !row.temporaryPassword ? rgb(0.48, 0.48, 0.48) : rgb(0.12, 0.15, 0.13) });
        cellX += columns[cell];
      }
      page.drawLine({ start: { x: tableX, y: y - 7 }, end: { x: tableX + columns.reduce((sum, value) => sum + value, 0), y: y - 7 }, thickness: 0.35, color: rgb(0.84, 0.87, 0.84) });
    });
    page.drawText(`Lista confidencial · ${sorted.length} conta(s) · página ${pageIndex + 1}/${pages} · emitido ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(new Date())}`, { x: margin, y: 22, size: 7, font: regular, color: rgb(0.42, 0.45, 0.43) });
  }
  return Buffer.from(await pdf.save());
}

export function registerObmePortalRoutes(app: Express) {
  app.post("/api/obme/portal/login", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    if (!rateLimit(req)) return fail(res, 429, "Muitas tentativas. Tente novamente mais tarde.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const fullName = typeof req.body?.fullName === "string" ? req.body.fullName.trim().replace(/\s+/g, " ").slice(0, 180) : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (fullName.length < 3 || !password || password.length > 256) return fail(res, 400, "Informe seu nome completo e a senha.");
    if (!piiKey()) return fail(res, 503, "O portal está temporariamente indisponível.");
    let candidates;
    try { candidates = await db.select({ profile: obmePortalProfiles, user: obmeUsers }).from(obmePortalProfiles).innerJoin(obmeUsers, eq(obmePortalProfiles.userId, obmeUsers.id)).where(eq(obmePortalProfiles.nameFingerprint, portalNameFingerprint(fullName))).limit(50); }
    catch { return fail(res, 503, "O portal está temporariamente indisponível."); }
    let match: (typeof candidates)[number] | undefined;
    let profile: PortalPayload | undefined;
    for (const candidate of candidates) {
      if (candidate.user.role !== "participant" || candidate.user.status !== "active") continue;
      try {
        const decoded = decryptPortalPayload(candidate.profile);
        if (normalizePortalName(decoded.fullName) !== normalizePortalName(fullName)) continue;
        if (await verifyPortalPassword(password, candidate.user.passwordHash)) { match = candidate; profile = decoded; break; }
      } catch { /* Fail closed for corrupt profile rows. */ }
    }
    if (!match || !profile) {
      await audit(db, null, "portal.login.failed", "portal_account");
      return fail(res, 401, "Nome ou senha inválidos.");
    }
    const permissions = permissionMap(match.user.permissions);
    if (!permissions.portalAccess) return fail(res, 403, "O acesso ao portal desta conta está suspenso. Procure a organização.");
    if (match.user.mustChangePassword && !isPortalPasswordSetupAllowed(profile.fullName)) return fail(res, 423, "O primeiro acesso desta conta estará disponível a partir de 15 de dezembro de 2026.");
    const token = randomBytes(32).toString("hex");
    await db.insert(obmeSessions).values({ id: randomUUID(), userId: match.user.id, tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + SESSION_DAYS * 86400_000) });
    await db.update(obmeUsers).set({ lastSignedIn: new Date() }).where(eq(obmeUsers.id, match.user.id));
    await audit(db, match.user.id, "portal.login.success", "portal_account");
    res.cookie(COOKIE, token, { httpOnly: true, secure: true, sameSite: "none", path: "/", maxAge: SESSION_DAYS * 86400_000 });
    res.set("Cache-Control", "private, no-store").json({ user: { id: match.user.id, name: profile.fullName, role: "participant", mustChangePassword: match.user.mustChangePassword, canSetupPasswordNow: isPortalPasswordSetupAllowed(profile.fullName) } });
  }));

  app.get("/api/obme/portal/me", wrap(async (req, res) => {
    const user = await currentUser(req);
    if (!user) return fail(res, 401, "Entre com o nome completo e a senha do portal.");
    if (user.role !== "participant") return fail(res, 403, "Esta sessão não é uma conta de participante.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const profileRow = (await db.select().from(obmePortalProfiles).where(eq(obmePortalProfiles.userId, user.id)).limit(1))[0];
    if (!profileRow) return fail(res, 404, "Perfil do participante não encontrado.");
    const permissions = permissionMap(user.permissions);
    if (!permissions.portalAccess) return fail(res, 403, "O acesso ao portal desta conta está suspenso.");
    const profile = decryptPortalPayload(profileRow);
    res.set("Cache-Control", "private, no-store").json({ user: { id: user.id, name: profile.fullName, role: "participant", mustChangePassword: user.mustChangePassword, canSetupPasswordNow: isPortalPasswordSetupAllowed(profile.fullName) }, permissions });
  }));

  app.get("/api/obme/portal/results", wrap(async (req, res) => {
    const user = await currentUser(req);
    if (!requireUser(user, res)) return;
    if (user.role !== "participant") return fail(res, 403, "Esta sessão não é uma conta de participante.");
    if (user.mustChangePassword) return fail(res, 428, "Troque sua senha temporária antes de consultar os resultados.");
    const permissions = permissionMap(user.permissions);
    if (!permissions.portalAccess) return fail(res, 403, "O acesso ao portal desta conta está suspenso.");
    if (!permissions.viewResults) return res.set("Cache-Control", "private, no-store").json({ resultsVisible: false, lessonAccess: permissions.viewLessons });
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const profileRow = (await db.select().from(obmePortalProfiles).where(eq(obmePortalProfiles.userId, user.id)).limit(1))[0];
    if (!profileRow) return fail(res, 404, "Perfil do participante não encontrado.");
    const profile = decryptPortalPayload(profileRow);
    const rows = await db.select().from(obmeExamAttempts).where(and(eq(obmeExamAttempts.level, profile.level), isNotNull(obmeExamAttempts.submittedAt))).orderBy(desc(obmeExamAttempts.submittedAt)).limit(5001);
    if (rows.length > 5000) return fail(res, 413, "Não foi possível vincular automaticamente uma correção. Procure a organização.");
    const identities = rows.flatMap((row) => {
      try {
        const encrypted = Buffer.from(row.participantCiphertext, "base64");
        const key = piiKey(); if (!key) return [];
        const decryptor = createDecipheriv("aes-256-gcm", key, Buffer.from(row.participantIv, "hex"));
        decryptor.setAuthTag(Buffer.from(row.participantAuthTag, "hex"));
        const participant = JSON.parse(Buffer.concat([decryptor.update(encrypted), decryptor.final()]).toString("utf8")) as { fullName?: string };
        return typeof participant.fullName === "string" ? [{ id: row.id, level: row.level, fullName: participant.fullName, submittedAt: row.submittedAt, row }] : [];
      } catch { return []; }
    });
    const matched = findUniqueSubmittedAttempt(identities, profile.fullName, profile.level);
    let correction: Record<string, unknown> | null = null;
    let correctionState: "available" | "not_found" | "ambiguous" = matched.ambiguous ? "ambiguous" : "not_found";
    if (matched.match) {
      const grade = gradeExam(matched.match.row.level, safeAnswerMap(matched.match.row.answers));
      correctionState = "available";
      correction = { correctCount: grade.correctCount, incorrectCount: grade.incorrectCount, unansweredCount: grade.unansweredCount, points: grade.points, maxPoints: grade.maxPoints, percentage: grade.percentage, questions: grade.questions.map((question) => ({ questionNumber: question.questionNumber, selectedIndex: question.selectedIndex, correctIndex: question.correctIndex, status: question.status })) };
    }
    await audit(db, user.id, "portal.results.read", "portal_account", user.id, { level: profile.level, correctionState });
    res.set("Cache-Control", "private, no-store").json({ resultsVisible: true, lessonAccess: permissions.viewLessons, result: { year: profile.year, fullName: profile.fullName, level: profile.level, levelLabel: levelLabel(profile.level), rank: profile.rank, score: profile.score, maxScore: 20, medal: profile.medal, correctionState, correction } });
  }));

  app.post("/api/obme/portal/password", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const user = await currentUser(req);
    if (!user || user.role !== "participant") return fail(res, 401, "Entre no portal para continuar.");
    if (!rateLimit(req)) return fail(res, 429, "Muitas tentativas. Tente novamente mais tarde.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    const classes = [/[a-z]/.test(newPassword), /[A-Z]/.test(newPassword), /[0-9]/.test(newPassword), /[^a-zA-Z0-9]/.test(newPassword)].filter(Boolean).length;
    if (newPassword.length < 14 || newPassword.length > 256 || classes < 3) return fail(res, 400, "Use no mínimo 14 caracteres e três tipos de caracteres (maiúsculas, minúsculas, números ou símbolos).");
    const profileRow = (await db.select().from(obmePortalProfiles).where(eq(obmePortalProfiles.userId, user.id)).limit(1))[0];
    if (!profileRow) return fail(res, 404, "Perfil do participante não encontrado.");
    const profile = decryptPortalPayload(profileRow);
    if (!user.mustChangePassword) return fail(res, 403, "Esta conta não está aguardando a criação da senha pessoal.");
    if (!isPortalPasswordSetupAllowed(profile.fullName)) return fail(res, 423, "O primeiro acesso desta conta estará disponível a partir de 15 de dezembro de 2026.");
    profile.temporaryPassword = null;
    await db.transaction(async (tx) => {
      await tx.update(obmeUsers).set({ passwordHash: await hashPortalPassword(newPassword), mustChangePassword: false }).where(eq(obmeUsers.id, user.id));
      await tx.update(obmePortalProfiles).set(encryptCredentialProfile(profile)).where(eq(obmePortalProfiles.userId, user.id));
    });
    await audit(db, user.id, "portal.password.changed", "portal_account", user.id);
    res.set("Cache-Control", "no-store").json({ ok: true });
  }));

  app.get("/api/obme/admin/portal-accounts", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const rows = await db.select({ profile: obmePortalProfiles, account: obmeUsers }).from(obmePortalProfiles).innerJoin(obmeUsers, eq(obmePortalProfiles.userId, obmeUsers.id)).limit(1000);
    const items = rows.map(({ profile, account }) => {
      const data = decryptPortalPayload(profile);
      return { id: account.id, name: data.fullName, username: data.fullName, level: data.level, levelLabel: levelLabel(data.level), year: data.year, rank: data.rank, score: data.score, medal: data.medal, status: account.status, mustChangePassword: account.mustChangePassword, permissions: permissionMap(account.permissions), credentialAvailable: Boolean(data.temporaryPassword), createdAt: account.createdAt, lastSignedIn: account.lastSignedIn };
    });
    items.sort((a, b) => a.level.localeCompare(b.level) || a.rank - b.rank);
    res.set("Cache-Control", "private, no-store").json({ items, total: items.length });
  }));

  app.get("/api/obme/admin/portal-accounts/credentials.pdf", wrap(async (req, res) => {
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const rows = await db.select({ profile: obmePortalProfiles }).from(obmePortalProfiles).innerJoin(obmeUsers, eq(obmePortalProfiles.userId, obmeUsers.id)).limit(1000);
    const items = rows.map(({ profile }) => {
      const data = decryptPortalPayload(profile);
      return { fullName: data.fullName, level: data.level, username: data.fullName, temporaryPassword: data.temporaryPassword };
    });
    items.sort((a, b) => a.level.localeCompare(b.level) || a.fullName.localeCompare(b.fullName, "pt-BR"));
    const pdf = await createPortalCredentialPdf(items);
    await audit(db, user.id, "portal.credentials.exported", "portal_account", null, { accountCount: items.length, credentialsIncluded: items.filter((item) => item.temporaryPassword).length });
    res.set({ "Content-Type": "application/pdf", "Content-Length": String(pdf.length), "Content-Disposition": 'attachment; filename="obme-2026-credenciais-confidenciais.pdf"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox" });
    res.end(pdf);
  }));

  app.patch("/api/obme/admin/portal-accounts/:id", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const target = (await db.select().from(obmeUsers).where(and(eq(obmeUsers.id, req.params.id), eq(obmeUsers.role, "participant"))).limit(1))[0];
    if (!target) return fail(res, 404, "Conta do portal não encontrada.");
    const submitted = req.body?.permissions;
    const update: Partial<typeof obmeUsers.$inferInsert> = {};
    if (req.body?.status !== undefined) {
      if (!["active", "blocked", "disabled", "banned"].includes(req.body.status)) return fail(res, 400, "Status inválido.");
      update.status = req.body.status;
    }
    if (submitted !== undefined) {
      if (!submitted || typeof submitted !== "object" || Array.isArray(submitted) || ["portalAccess", "viewResults", "viewLessons"].some((key) => typeof submitted[key] !== "boolean")) return fail(res, 400, "Permissões do portal inválidas.");
      if (!submitted.portalAccess && (submitted.viewResults || submitted.viewLessons)) return fail(res, 400, "Ative o acesso ao portal antes de liberar notas ou aulas.");
      update.permissions = JSON.stringify({ ...permissionMap(target.permissions), portalAccess: submitted.portalAccess, viewResults: submitted.viewResults, viewLessons: submitted.viewLessons });
    }
    if (!Object.keys(update).length) return fail(res, 400, "Nenhuma alteração enviada.");
    await db.update(obmeUsers).set(update).where(eq(obmeUsers.id, target.id));
    const revoke = update.status !== undefined && update.status !== "active" || submitted?.portalAccess === false;
    if (revoke) await db.update(obmeSessions).set({ revokedAt: new Date() }).where(and(eq(obmeSessions.userId, target.id)));
    await audit(db, user.id, update.status && update.status !== "active" ? `portal.account.${update.status}` : "portal.account.permissions.updated", "portal_account", target.id, { status: update.status, permissionFields: submitted ? { portalAccess: submitted.portalAccess, viewResults: submitted.viewResults, viewLessons: submitted.viewLessons } : undefined });
    res.set("Cache-Control", "no-store").json({ ok: true });
  }));

  app.post("/api/obme/admin/portal-accounts/:id/reset-password", wrap(async (req, res) => {
    if (!sameOriginRequest(req)) return fail(res, 403, "Origem da solicitação não autorizada.");
    const user = await currentUser(req); if (!requireUser(user, res)) return;
    if (!user || !isRoot(user)) return fail(res, 403, "Acesso exclusivo RM VISION.");
    const db = await getDb(); if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const target = (await db.select().from(obmeUsers).where(and(eq(obmeUsers.id, req.params.id), eq(obmeUsers.role, "participant"))).limit(1))[0];
    const profileRow = (await db.select().from(obmePortalProfiles).where(eq(obmePortalProfiles.userId, req.params.id)).limit(1))[0];
    if (!target || !profileRow) return fail(res, 404, "Conta do portal não encontrada.");
    const tempPassword = createTemporaryPortalPassword();
    const profile = decryptPortalPayload(profileRow);
    profile.temporaryPassword = tempPassword;
    await db.transaction(async (tx) => {
      await tx.update(obmeUsers).set({ passwordHash: await hashPortalPassword(tempPassword), mustChangePassword: true }).where(eq(obmeUsers.id, target.id));
      await tx.update(obmePortalProfiles).set(encryptCredentialProfile(profile)).where(eq(obmePortalProfiles.userId, target.id));
      await tx.update(obmeSessions).set({ revokedAt: new Date() }).where(and(eq(obmeSessions.userId, target.id)));
    });
    await audit(db, user.id, "portal.account.password.reset", "portal_account", target.id);
    res.set("Cache-Control", "private, no-store").json({ temporaryPassword: tempPassword, mustChangePassword: true });
  }));
}
