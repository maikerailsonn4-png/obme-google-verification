import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import type { Express, NextFunction, Request, Response } from "express";
import express from "express";
import sanitizeHtml from "sanitize-html";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import {
  obmeDocumentEditions,
  obmeDocumentLevels,
  obmeDocuments,
  type ObmeUser,
} from "../../drizzle/schema";
import { audit, currentUser, fail, isRoot, requireUser, sameOriginRequest } from "./obmeApi";

export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
export const PDF_MIME = "application/pdf";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const PROOF_HTML_MIME = "application/vnd.obme.proof-html";
export type DocumentKind = "proof" | "answer_key";
export type DocumentState = "draft" | "published" | "unpublished";

type DocumentPermissions = { documentsAccess?: boolean; documentsPublish?: boolean };
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type AuthContext = { db: Database; user: ObmeUser };
type AuthOptions = { mutation?: boolean; rootOnly?: boolean; publish?: boolean };

function parsePermissions(value: string | null | undefined): DocumentPermissions {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const record = parsed as Record<string, unknown>;
    return {
      documentsAccess: record.documentsAccess === true,
      documentsPublish: record.documentsPublish === true,
    };
  } catch {
    return {};
  }
}

export function canAccessDocumentCentral(role: string, permissions: DocumentPermissions): boolean {
  return role === "rm_vision" || (role === "banca" && permissions.documentsAccess === true);
}

export function canPublishDocument(role: string, permissions: DocumentPermissions): boolean {
  return role === "rm_vision" || (
    role === "banca" && permissions.documentsAccess === true && permissions.documentsPublish === true
  );
}

export function canEditDocumentRecord(
  role: string,
  permissions: DocumentPermissions,
  ownerId: string,
  actorId: string,
  state: string,
): boolean {
  if (role === "rm_vision") return true;
  if (role !== "banca" || permissions.documentsAccess !== true || ownerId !== actorId) return false;
  return state !== "published" || canPublishDocument(role, permissions);
}

export function createDocumentSlug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
}

function validSlug(value: string) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 120;
}

export function documentPublicPath(kind: DocumentKind, editionSlug: string, levelSlug: string): string {
  if (!validSlug(editionSlug) || !validSlug(levelSlug)) throw new Error("Slug público inválido.");
  return kind === "proof"
    ? `/obme/${editionSlug}/${levelSlug}`
    : `/obme/${editionSlug}/gabaritos/${levelSlug}`;
}

export function documentPublicationSlot(kind: DocumentKind, editionId: string, levelId: string): string {
  return `${kind}:${editionId}:${levelId}`;
}

export function validateDocumentBytes(
  bytes: Buffer,
  mediaType: string,
  fileName: string,
): { mediaType: typeof PDF_MIME | typeof DOCX_MIME | typeof PROOF_HTML_MIME; extension: "pdf" | "docx" | "html" } | null {
  if (bytes.length < 8 || bytes.length > MAX_DOCUMENT_BYTES) return null;
  const normalizedType = mediaType.split(";")[0].trim().toLowerCase();
  const normalizedName = fileName.trim().toLowerCase();
  if (normalizedType === PDF_MIME && normalizedName.endsWith(".pdf")) {
    const headerValid = bytes.subarray(0, 5).equals(Buffer.from("%PDF-"));
    const tail = bytes.subarray(Math.max(0, bytes.length - 4096)).toString("latin1");
    return headerValid && tail.includes("%%EOF") ? { mediaType: PDF_MIME, extension: "pdf" } : null;
  }
  if (normalizedType === DOCX_MIME && normalizedName.endsWith(".docx")) {
    const zipHeaderValid = bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    const archiveNames = bytes.toString("latin1");
    const documentStructureValid = archiveNames.includes("[Content_Types].xml") && archiveNames.includes("word/document.xml");
    return zipHeaderValid && documentStructureValid ? { mediaType: DOCX_MIME, extension: "docx" } : null;
  }
  if (normalizedType === PROOF_HTML_MIME && normalizedName.endsWith(".html")) {
    const source = bytes.toString("utf8");
    if (Buffer.from(source, "utf8").equals(bytes) && source.trim().length > 0) return { mediaType: PROOF_HTML_MIME, extension: "html" };
  }
  return null;
}

export function sanitizeProofHtml(value: string): string {
  return sanitizeHtml(value, {
    allowedTags: ["p", "br", "h1", "h2", "h3", "strong", "b", "em", "i", "u", "s", "ul", "ol", "li", "blockquote", "table", "thead", "tbody", "tr", "th", "td", "hr", "sub", "sup"],
    allowedAttributes: {},
    disallowedTagsMode: "discard",
    enforceHtmlBoundary: true,
    parser: { decodeEntities: true },
  }).trim();
}

function encryptionKey() {
  const hex = (process.env.OBME_FILE_ENCRYPTION_KEY ?? "").trim();
  return /^[a-fA-F0-9]{64}$/.test(hex) ? Buffer.from(hex, "hex") : null;
}

function encryptDocument(bytes: Buffer) {
  const key = encryptionKey();
  if (!key) throw Object.assign(new Error("O armazenamento cifrado de documentos não está configurado."), { status: 503 });
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex") };
}

function decryptDocument(ciphertext: string, iv: string, tag: string) {
  const key = encryptionKey();
  if (!key) throw Object.assign(new Error("A chave de cifragem dos documentos não está configurada."), { status: 503 });
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "hex"));
  decipher.setAuthTag(Buffer.from(tag, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64")), decipher.final()]);
}

function wrap(fn: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => { void fn(req, res).catch(next); };
}

async function authorize(req: Request, res: Response, options: AuthOptions = {}): Promise<AuthContext | null> {
  if (options.mutation && !sameOriginRequest(req)) {
    fail(res, 403, "Origem da solicitação não autorizada.");
    return null;
  }
  const user = await currentUser(req);
  if (!requireUser(user, res)) return null;
  const permissions = parsePermissions(user.permissions);
  if (!canAccessDocumentCentral(user.role, permissions)) {
    fail(res, 403, "Você não tem acesso à Central de Provas e Gabaritos.");
    return null;
  }
  if (options.rootOnly && !isRoot(user)) {
    fail(res, 403, "Somente RM VISION pode gerenciar as edições, os níveis e as permissões.");
    return null;
  }
  if (options.publish && !canPublishDocument(user.role, permissions)) {
    fail(res, 403, "A publicação depende de uma permissão concedida por RM VISION.");
    return null;
  }
  const db = await getDb();
  if (!db) {
    fail(res, 503, "Banco de dados indisponível.");
    return null;
  }
  return { db, user };
}

function canEditRecord(user: ObmeUser, record: { createdBy: string; status: string }) {
  return canEditDocumentRecord(user.role, parsePermissions(user.permissions), record.createdBy, user.id, record.status);
}

function toFileName(value: string | undefined, extension: "pdf" | "docx" | "html") {
  let candidate = value || `documento.${extension}`;
  try { candidate = decodeURIComponent(candidate); } catch { /* Keep the sanitized header. */ }
  candidate = candidate.split(/[\\/]/).pop() || `documento.${extension}`;
  candidate = candidate.normalize("NFKC").replace(/[^\p{L}\p{N}._ -]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 255);
  if (!candidate) candidate = `documento.${extension}`;
  return candidate.toLowerCase().endsWith(`.${extension}`) ? candidate : "";
}

function isDuplicateError(error: unknown) {
  return (error as { code?: unknown } | null)?.code === "ER_DUP_ENTRY";
}

function normalizeName(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, maxLength) : "";
}

function kindFrom(value: unknown): DocumentKind | null {
  return value === "proof" || value === "answer_key" ? value : null;
}

function sendFile(res: Response, bytes: Buffer, fileName: string, mediaType: string, download: boolean) {
  const safeName = fileName.replace(/[\r\n"\\]/g, "_");
  res.set({
    "Content-Type": mediaType,
    "Content-Length": String(bytes.length),
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(safeName)}`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "sandbox",
  });
  res.end(bytes);
}

export function registerObmeDocumentRoutes(app: Express) {
  app.get("/api/obme/document-central", wrap(async (req, res) => {
    const context = await authorize(req, res);
    if (!context) return;
    const { db, user } = context;
    const [editions, levels] = await Promise.all([
      db.select().from(obmeDocumentEditions).orderBy(obmeDocumentEditions.name),
      db.select().from(obmeDocumentLevels).orderBy(obmeDocumentLevels.sortOrder, obmeDocumentLevels.name),
    ]);
    const conditions = user.role === "banca" ? [eq(obmeDocuments.createdBy, user.id)] : [];
    const documents = await db.select({
      id: obmeDocuments.id,
      type: obmeDocuments.type,
      editionId: obmeDocuments.editionId,
      levelId: obmeDocuments.levelId,
      title: obmeDocuments.title,
      description: obmeDocuments.description,
      fileName: obmeDocuments.fileName,
      mediaType: obmeDocuments.mediaType,
      byteSize: obmeDocuments.byteSize,
      status: obmeDocuments.status,
      publishedAt: obmeDocuments.publishedAt,
      publishedBy: obmeDocuments.publishedBy,
      createdBy: obmeDocuments.createdBy,
      updatedBy: obmeDocuments.updatedBy,
      createdAt: obmeDocuments.createdAt,
      updatedAt: obmeDocuments.updatedAt,
      editionName: obmeDocumentEditions.name,
      editionSlug: obmeDocumentEditions.slug,
      levelName: obmeDocumentLevels.name,
      levelSlug: obmeDocumentLevels.slug,
    }).from(obmeDocuments)
      .innerJoin(obmeDocumentEditions, eq(obmeDocuments.editionId, obmeDocumentEditions.id))
      .innerJoin(obmeDocumentLevels, eq(obmeDocuments.levelId, obmeDocumentLevels.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(obmeDocuments.updatedAt));
    const permissions = parsePermissions(user.permissions);
    res.set("Cache-Control", "no-store").json({
      editions,
      levels,
      documents: documents.map((item) => ({
        ...item,
        hasFile: Boolean(item.fileName && item.mediaType && item.byteSize),
        publicPath: item.status === "published" ? documentPublicPath(item.type, item.editionSlug, item.levelSlug) : null,
      })),
      canManageConfiguration: isRoot(user),
      canPublish: canPublishDocument(user.role, permissions),
      encryptionConfigured: Boolean(encryptionKey()),
      maxFileBytes: MAX_DOCUMENT_BYTES,
    });
  }));

  app.post("/api/obme/document-central/editions", wrap(async (req, res) => {
    const context = await authorize(req, res, { mutation: true, rootOnly: true });
    if (!context) return;
    const name = normalizeName(req.body?.name, 120);
    const slug = createDocumentSlug(name);
    if (!name || !slug) return fail(res, 400, "Informe um nome de edição que possa gerar um endereço válido.");
    const id = randomUUID();
    try {
      await context.db.insert(obmeDocumentEditions).values({ id, name, slug, active: true, createdBy: context.user.id });
    } catch (error) {
      if (isDuplicateError(error)) return fail(res, 409, "Já existe uma edição com esse endereço. Escolha outro nome.");
      throw error;
    }
    await audit(context.db, context.user.id, "document.edition.created", "document_edition", id, { slug });
    res.status(201).json({ id, name, slug, active: true });
  }));

  app.patch("/api/obme/document-central/editions/:id", wrap(async (req, res) => {
    const context = await authorize(req, res, { mutation: true, rootOnly: true });
    if (!context) return;
    const existing = (await context.db.select().from(obmeDocumentEditions).where(eq(obmeDocumentEditions.id, req.params.id)).limit(1))[0];
    if (!existing) return fail(res, 404, "Edição não encontrada.");
    const update: { name?: string; active?: boolean } = {};
    if (req.body?.name !== undefined) {
      const name = normalizeName(req.body.name, 120);
      if (!name) return fail(res, 400, "O nome da edição não pode ficar vazio.");
      if (name !== existing.name) update.name = name;
    }
    if (typeof req.body?.active === "boolean" && req.body.active !== existing.active) update.active = req.body.active;
    if (!Object.keys(update).length) return fail(res, 400, "Nenhuma alteração válida.");
    await context.db.update(obmeDocumentEditions).set(update).where(eq(obmeDocumentEditions.id, existing.id));
    await audit(context.db, context.user.id, "document.edition.updated", "document_edition", existing.id, { changedFields: Object.keys(update) });
    res.json({ ok: true });
  }));

  app.post("/api/obme/document-central/levels", wrap(async (req, res) => {
    const context = await authorize(req, res, { mutation: true, rootOnly: true });
    if (!context) return;
    const name = normalizeName(req.body?.name, 100);
    const slug = createDocumentSlug(name);
    if (!name || !slug) return fail(res, 400, "Informe um nome de nível que possa gerar um endereço válido.");
    const sortOrder = Number.isInteger(req.body?.sortOrder) ? Number(req.body.sortOrder) : 0;
    const id = randomUUID();
    try {
      await context.db.insert(obmeDocumentLevels).values({ id, name, slug, sortOrder, active: true, createdBy: context.user.id });
    } catch (error) {
      if (isDuplicateError(error)) return fail(res, 409, "Já existe um nível com esse endereço. Escolha outro nome.");
      throw error;
    }
    await audit(context.db, context.user.id, "document.level.created", "document_level", id, { slug, sortOrder });
    res.status(201).json({ id, name, slug, sortOrder, active: true });
  }));

  app.patch("/api/obme/document-central/levels/:id", wrap(async (req, res) => {
    const context = await authorize(req, res, { mutation: true, rootOnly: true });
    if (!context) return;
    const existing = (await context.db.select().from(obmeDocumentLevels).where(eq(obmeDocumentLevels.id, req.params.id)).limit(1))[0];
    if (!existing) return fail(res, 404, "Nível não encontrado.");
    const update: { name?: string; sortOrder?: number; active?: boolean } = {};
    if (req.body?.name !== undefined) {
      const name = normalizeName(req.body.name, 100);
      if (!name) return fail(res, 400, "O nome do nível não pode ficar vazio.");
      if (name !== existing.name) update.name = name;
    }
    if (Number.isInteger(req.body?.sortOrder) && Number(req.body.sortOrder) !== existing.sortOrder) update.sortOrder = Number(req.body.sortOrder);
    if (typeof req.body?.active === "boolean" && req.body.active !== existing.active) update.active = req.body.active;
    if (!Object.keys(update).length) return fail(res, 400, "Nenhuma alteração válida.");
    await context.db.update(obmeDocumentLevels).set(update).where(eq(obmeDocumentLevels.id, existing.id));
    await audit(context.db, context.user.id, "document.level.updated", "document_level", existing.id, { changedFields: Object.keys(update) });
    res.json({ ok: true });
  }));

  app.post("/api/obme/document-central/documents", wrap(async (req, res) => {
    const context = await authorize(req, res, { mutation: true });
    if (!context) return;
    const kind = kindFrom(req.body?.type);
    const title = normalizeName(req.body?.title, 240);
    const description = typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 5000) : "";
    const editionId = typeof req.body?.editionId === "string" ? req.body.editionId : "";
    const levelId = typeof req.body?.levelId === "string" ? req.body.levelId : "";
    if (!kind || !title || !editionId || !levelId) return fail(res, 400, "Tipo, título, edição e nível são obrigatórios.");
    const edition = (await context.db.select({ id: obmeDocumentEditions.id }).from(obmeDocumentEditions).where(and(eq(obmeDocumentEditions.id, editionId), eq(obmeDocumentEditions.active, true))).limit(1))[0];
    const level = (await context.db.select({ id: obmeDocumentLevels.id }).from(obmeDocumentLevels).where(and(eq(obmeDocumentLevels.id, levelId), eq(obmeDocumentLevels.active, true))).limit(1))[0];
    if (!edition || !level) return fail(res, 400, "Selecione uma edição e um nível ativos.");
    const id = randomUUID();
    await context.db.insert(obmeDocuments).values({
      id,
      type: kind,
      editionId,
      levelId,
      title,
      description,
      status: "draft",
      createdBy: context.user.id,
      updatedBy: context.user.id,
    });
    await audit(context.db, context.user.id, "document.created", "document", id, { type: kind, editionId, levelId });
    res.status(201).json({ id, status: "draft" });
  }));

  app.patch("/api/obme/document-central/documents/:id", wrap(async (req, res) => {
    const context = await authorize(req, res, { mutation: true });
    if (!context) return;
    const document = (await context.db.select().from(obmeDocuments).where(eq(obmeDocuments.id, req.params.id)).limit(1))[0];
    if (!document) return fail(res, 404, "Arquivo não encontrado.");
    if (!canEditRecord(context.user, document)) return fail(res, 403, "Você não pode editar este arquivo ou a publicação atual.");
    const update: Partial<typeof obmeDocuments.$inferInsert> = {};
    const changedFields: string[] = [];
    if (req.body?.title !== undefined) {
      const title = normalizeName(req.body.title, 240);
      if (!title) return fail(res, 400, "O título não pode ficar vazio.");
      if (title !== document.title) { update.title = title; changedFields.push("title"); }
    }
    if (req.body?.description !== undefined) {
      if (typeof req.body.description !== "string") return fail(res, 400, "A descrição informada é inválida.");
      const description = req.body.description.trim().slice(0, 5000);
      if (description !== (document.description ?? "")) { update.description = description; changedFields.push("description"); }
    }
    const nextEditionId = req.body?.editionId === undefined ? document.editionId : String(req.body.editionId);
    const nextLevelId = req.body?.levelId === undefined ? document.levelId : String(req.body.levelId);
    if (nextEditionId !== document.editionId) {
      const edition = (await context.db.select({ id: obmeDocumentEditions.id }).from(obmeDocumentEditions).where(and(eq(obmeDocumentEditions.id, nextEditionId), eq(obmeDocumentEditions.active, true))).limit(1))[0];
      if (!edition) return fail(res, 400, "A edição selecionada não está ativa.");
      update.editionId = nextEditionId;
      changedFields.push("editionId");
    }
    if (nextLevelId !== document.levelId) {
      const level = (await context.db.select({ id: obmeDocumentLevels.id }).from(obmeDocumentLevels).where(and(eq(obmeDocumentLevels.id, nextLevelId), eq(obmeDocumentLevels.active, true))).limit(1))[0];
      if (!level) return fail(res, 400, "O nível selecionado não está ativo.");
      update.levelId = nextLevelId;
      changedFields.push("levelId");
    }
    if (!changedFields.length) return fail(res, 400, "Nenhuma alteração válida.");
    if (document.status === "published" && (update.editionId || update.levelId)) {
      update.publishedSlot = documentPublicationSlot(document.type, nextEditionId, nextLevelId);
    }
    update.updatedBy = context.user.id;
    try {
      await context.db.update(obmeDocuments).set(update).where(eq(obmeDocuments.id, document.id));
    } catch (error) {
      if (isDuplicateError(error)) return fail(res, 409, "Já existe outro arquivo publicado nesse endereço. Despublique-o antes de mover este material.");
      throw error;
    }
    await audit(context.db, context.user.id, "document.updated", "document", document.id, { changedFields });
    res.json({ ok: true });
  }));

  app.post("/api/obme/document-central/documents/:id/file", express.raw({ type: [PDF_MIME, DOCX_MIME, PROOF_HTML_MIME], limit: MAX_DOCUMENT_BYTES }), wrap(async (req, res) => {
    const context = await authorize(req, res, { mutation: true });
    if (!context) return;
    const document = (await context.db.select().from(obmeDocuments).where(eq(obmeDocuments.id, req.params.id)).limit(1))[0];
    if (!document) return fail(res, 404, "Arquivo não encontrado.");
    if (!canEditRecord(context.user, document)) return fail(res, 403, "Você não pode substituir este arquivo ou atualizar sua publicação.");
    if (!Buffer.isBuffer(req.body)) return fail(res, 400, "Envie um arquivo PDF ou DOCX.");
    if (req.body.length > MAX_DOCUMENT_BYTES) return fail(res, 413, "O arquivo excede o limite de 4 MB.");
    const contentType = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    if (contentType === PROOF_HTML_MIME && document.type !== "proof") return fail(res, 400, "O conteúdo HTML seguro só pode ser usado em provas.");
    const guessedExtension = contentType === PDF_MIME ? "pdf" : contentType === DOCX_MIME ? "docx" : contentType === PROOF_HTML_MIME ? "html" : "pdf";
    const fileName = toFileName(req.header("x-file-name"), guessedExtension);
    if (!fileName) return fail(res, 400, "A extensão do nome do arquivo não corresponde ao tipo enviado.");
    const sanitizedBytes = contentType === PROOF_HTML_MIME ? Buffer.from(sanitizeProofHtml(req.body.toString("utf8")), "utf8") : req.body;
    const validated = validateDocumentBytes(sanitizedBytes, contentType, fileName);
    if (!validated) return fail(res, 400, "Arquivo inválido. Envie um PDF ou DOCX íntegro, com extensão e conteúdo correspondentes.");
    if (contentType === PROOF_HTML_MIME && !sanitizedBytes.length) return fail(res, 400, "O conteúdo da prova está vazio após a higienização.");
    const encrypted = encryptDocument(sanitizedBytes);
    await context.db.update(obmeDocuments).set({
      fileName,
      mediaType: validated.mediaType,
      byteSize: sanitizedBytes.length,
      fileCiphertext: encrypted.ciphertext,
      fileIv: encrypted.iv,
      fileAuthTag: encrypted.tag,
      updatedBy: context.user.id,
    }).where(eq(obmeDocuments.id, document.id));
    await audit(context.db, context.user.id, "document.file.uploaded", "document", document.id, { mediaType: validated.mediaType, bytes: sanitizedBytes.length });
    res.set("Cache-Control", "no-store").json({ ok: true, fileName, byteSize: sanitizedBytes.length });
  }));

  app.get("/api/obme/document-central/documents/:id/file", wrap(async (req, res) => {
    const context = await authorize(req, res);
    if (!context) return;
    const document = (await context.db.select({
      id: obmeDocuments.id,
      createdBy: obmeDocuments.createdBy,
      status: obmeDocuments.status,
      fileName: obmeDocuments.fileName,
      mediaType: obmeDocuments.mediaType,
      fileCiphertext: obmeDocuments.fileCiphertext,
      fileIv: obmeDocuments.fileIv,
      fileAuthTag: obmeDocuments.fileAuthTag,
    }).from(obmeDocuments).where(eq(obmeDocuments.id, req.params.id)).limit(1))[0];
    if (!document || !canEditRecord(context.user, document) || !document.fileCiphertext || !document.fileIv || !document.fileAuthTag || !document.fileName || !document.mediaType) {
      return fail(res, 404, "Arquivo não encontrado.");
    }
    const bytes = decryptDocument(document.fileCiphertext, document.fileIv, document.fileAuthTag);
    sendFile(res, bytes, document.fileName, document.mediaType, req.query.download === "1" || document.mediaType === DOCX_MIME);
  }));

  app.post("/api/obme/document-central/documents/:id/publish", wrap(async (req, res) => {
    const context = await authorize(req, res, { mutation: true, publish: true });
    if (!context) return;
    const document = (await context.db.select().from(obmeDocuments).where(eq(obmeDocuments.id, req.params.id)).limit(1))[0];
    if (!document) return fail(res, 404, "Arquivo não encontrado.");
    if (!canEditRecord(context.user, document)) return fail(res, 403, "Você não pode publicar este arquivo.");
    if (!document.fileCiphertext || !document.fileIv || !document.fileAuthTag || !document.fileName || !document.mediaType) return fail(res, 400, "Envie um arquivo válido antes de publicar.");
    if (!encryptionKey()) return fail(res, 503, "Configure a chave de cifragem antes de publicar documentos.");
    const edition = (await context.db.select({ slug: obmeDocumentEditions.slug }).from(obmeDocumentEditions).where(eq(obmeDocumentEditions.id, document.editionId)).limit(1))[0];
    const level = (await context.db.select({ slug: obmeDocumentLevels.slug }).from(obmeDocumentLevels).where(eq(obmeDocumentLevels.id, document.levelId)).limit(1))[0];
    if (!edition || !level) return fail(res, 409, "A edição ou o nível desta publicação não existe mais.");
    const publishedAt = new Date();
    try {
      await context.db.update(obmeDocuments).set({
        status: "published",
        publishedSlot: documentPublicationSlot(document.type, document.editionId, document.levelId),
        publishedAt,
        publishedBy: context.user.id,
        updatedBy: context.user.id,
      }).where(eq(obmeDocuments.id, document.id));
    } catch (error) {
      if (isDuplicateError(error)) return fail(res, 409, "Já há um arquivo publicado para esta edição, nível e categoria. Despublique-o ou edite o arquivo já publicado.");
      throw error;
    }
    await audit(context.db, context.user.id, "document.published", "document", document.id, { type: document.type, editionId: document.editionId, levelId: document.levelId });
    res.set("Cache-Control", "no-store").json({ ok: true, publicPath: documentPublicPath(document.type, edition.slug, level.slug) });
  }));

  app.post("/api/obme/document-central/documents/:id/unpublish", wrap(async (req, res) => {
    const context = await authorize(req, res, { mutation: true, publish: true });
    if (!context) return;
    const document = (await context.db.select().from(obmeDocuments).where(eq(obmeDocuments.id, req.params.id)).limit(1))[0];
    if (!document) return fail(res, 404, "Arquivo não encontrado.");
    if (!canEditRecord(context.user, document)) return fail(res, 403, "Você não pode despublicar este arquivo.");
    if (document.status !== "published") return fail(res, 409, "Este arquivo não está publicado.");
    await context.db.update(obmeDocuments).set({ status: "unpublished", publishedSlot: null, updatedBy: context.user.id }).where(eq(obmeDocuments.id, document.id));
    await audit(context.db, context.user.id, "document.unpublished", "document", document.id, { type: document.type });
    res.json({ ok: true });
  }));

  app.delete("/api/obme/document-central/documents/:id", wrap(async (req, res) => {
    const context = await authorize(req, res, { mutation: true });
    if (!context) return;
    const document = (await context.db.select().from(obmeDocuments).where(eq(obmeDocuments.id, req.params.id)).limit(1))[0];
    if (!document) return fail(res, 404, "Arquivo não encontrado.");
    if (!isRoot(context.user) && (context.user.role !== "banca" || document.createdBy !== context.user.id || document.status === "published")) {
      return fail(res, 403, "A Banca pode excluir apenas os próprios rascunhos e arquivos despublicados.");
    }
    await context.db.delete(obmeDocuments).where(eq(obmeDocuments.id, document.id));
    await audit(context.db, context.user.id, "document.deleted", "document", document.id, { type: document.type, priorStatus: document.status });
    res.json({ ok: true });
  }));

  app.get("/api/obme/public-documents/:kind/:editionSlug/:levelSlug", wrap(async (req, res) => {
    const kind = kindFrom(req.params.kind);
    if (!kind || !validSlug(req.params.editionSlug) || !validSlug(req.params.levelSlug)) return fail(res, 404, "Material não encontrado.");
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const row = (await db.select({
      id: obmeDocuments.id,
      type: obmeDocuments.type,
      title: obmeDocuments.title,
      description: obmeDocuments.description,
      fileName: obmeDocuments.fileName,
      mediaType: obmeDocuments.mediaType,
      byteSize: obmeDocuments.byteSize,
      createdAt: obmeDocuments.createdAt,
      publishedAt: obmeDocuments.publishedAt,
      editionName: obmeDocumentEditions.name,
      editionSlug: obmeDocumentEditions.slug,
      levelName: obmeDocumentLevels.name,
      levelSlug: obmeDocumentLevels.slug,
    }).from(obmeDocuments)
      .innerJoin(obmeDocumentEditions, eq(obmeDocuments.editionId, obmeDocumentEditions.id))
      .innerJoin(obmeDocumentLevels, eq(obmeDocuments.levelId, obmeDocumentLevels.id))
      .where(and(
        eq(obmeDocuments.type, kind),
        eq(obmeDocuments.status, "published"),
        eq(obmeDocumentEditions.slug, req.params.editionSlug),
        eq(obmeDocumentLevels.slug, req.params.levelSlug),
      )).limit(1))[0];
    if (!row || !row.fileName || !row.mediaType || !row.byteSize) return fail(res, 404, "Material não encontrado ou ainda não publicado.");
    res.set("Cache-Control", "no-store").json({ ...row, fileUrl: `/api/obme/public-documents/${row.id}/file` });
  }));

  app.get("/api/obme/public-documents/:id/file", wrap(async (req, res) => {
    const db = await getDb();
    if (!db) return fail(res, 503, "Banco de dados indisponível.");
    const document = (await db.select({
      fileName: obmeDocuments.fileName,
      mediaType: obmeDocuments.mediaType,
      fileCiphertext: obmeDocuments.fileCiphertext,
      fileIv: obmeDocuments.fileIv,
      fileAuthTag: obmeDocuments.fileAuthTag,
      byteSize: obmeDocuments.byteSize,
    }).from(obmeDocuments).where(and(eq(obmeDocuments.id, req.params.id), eq(obmeDocuments.status, "published"))).limit(1))[0];
    if (!document || !document.fileCiphertext || !document.fileIv || !document.fileAuthTag || !document.fileName || !document.mediaType) return fail(res, 404, "Arquivo não encontrado ou ainda não publicado.");
    const bytes = decryptDocument(document.fileCiphertext, document.fileIv, document.fileAuthTag);
    res.set("Cache-Control", "public, max-age=0, must-revalidate");
    sendFile(res, bytes, document.fileName, document.mediaType, document.mediaType === DOCX_MIME);
  }));

  app.use("/api/obme/document-central", (error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    const status = Number((error as { status?: unknown } | null)?.status) || 500;
    if (status === 413) return fail(res, 413, "O arquivo excede o limite de 4 MB.");
    if (status >= 400 && status < 500) return fail(res, status, (error as Error).message || "Solicitação inválida.");
    console.error("[OBME document central] Request failed");
    return fail(res, 500, "Não foi possível concluir a operação.");
  });
}
