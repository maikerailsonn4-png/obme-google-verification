import { describe, expect, it } from "vitest";
import {
  canAccessDocumentCentral,
  canEditDocumentRecord,
  canPublishDocument,
  createDocumentSlug,
  documentPublicationSlot,
  documentPublicPath,
  DOCX_MIME,
  MAX_DOCUMENT_BYTES,
  PDF_MIME,
  PROOF_HTML_MIME,
  sanitizeProofHtml,
  validateDocumentBytes,
} from "./_core/obmeDocumentsApi";

const noPermissions = {};
const accessOnly = { documentsAccess: true };
const publisher = { documentsAccess: true, documentsPublish: true };

function pdfFile() {
  return Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n", "latin1");
}

function docxFile() {
  return Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from("[Content_Types].xmlword/document.xml", "utf8"),
  ]);
}

describe("document central access", () => {
  it("grants central access only to RM VISION or a Banca with the access flag", () => {
    expect(canAccessDocumentCentral("rm_vision", noPermissions)).toBe(true);
    expect(canAccessDocumentCentral("banca", noPermissions)).toBe(false);
    expect(canAccessDocumentCentral("banca", accessOnly)).toBe(true);
    expect(canAccessDocumentCentral("admin", { documentsAccess: true })).toBe(false);
  });

  it("requires a separate publication permission for Banca", () => {
    expect(canPublishDocument("rm_vision", noPermissions)).toBe(true);
    expect(canPublishDocument("banca", accessOnly)).toBe(false);
    expect(canPublishDocument("banca", publisher)).toBe(true);
    expect(canPublishDocument("admin", { documentsAccess: true, documentsPublish: true })).toBe(false);
  });

  it("lets Banca edit only its own drafts and published records only when publishing is granted", () => {
    expect(canEditDocumentRecord("banca", accessOnly, "owner", "owner", "draft")).toBe(true);
    expect(canEditDocumentRecord("banca", accessOnly, "other", "owner", "draft")).toBe(false);
    expect(canEditDocumentRecord("banca", accessOnly, "owner", "owner", "published")).toBe(false);
    expect(canEditDocumentRecord("banca", publisher, "owner", "owner", "published")).toBe(true);
    expect(canEditDocumentRecord("rm_vision", noPermissions, "other", "root", "published")).toBe(true);
  });
});

describe("document routes and files", () => {
  it("creates predictable, normalized slugs and route paths", () => {
    expect(createDocumentSlug("1ª Edição – OBME 2026")).toBe("1a-edicao-obme-2026");
    expect(createDocumentSlug("Nível 1")).toBe("nivel-1");
    expect(documentPublicPath("proof", "1-edicao-2026", "nivel-1")).toBe("/obme/1-edicao-2026/nivel-1");
    expect(documentPublicPath("answer_key", "1-edicao-2026", "nivel-1")).toBe("/obme/1-edicao-2026/gabaritos/nivel-1");
    expect(documentPublicationSlot("proof", "edition-id", "level-id")).not.toBe(documentPublicationSlot("answer_key", "edition-id", "level-id"));
  });

  it("accepts structurally identified PDF and DOCX files only", () => {
    expect(validateDocumentBytes(pdfFile(), PDF_MIME, "prova.pdf")).toEqual({ mediaType: PDF_MIME, extension: "pdf" });
    expect(validateDocumentBytes(docxFile(), DOCX_MIME, "gabarito.docx")).toEqual({ mediaType: DOCX_MIME, extension: "docx" });
    expect(validateDocumentBytes(pdfFile(), DOCX_MIME, "prova.docx")).toBeNull();
    expect(validateDocumentBytes(Buffer.from("not a PDF document"), PDF_MIME, "prova.pdf")).toBeNull();
    expect(validateDocumentBytes(docxFile(), DOCX_MIME, "documento.doc")).toBeNull();
    expect(validateDocumentBytes(Buffer.alloc(MAX_DOCUMENT_BYTES + 1, 1), PDF_MIME, "grande.pdf")).toBeNull();
  });

  it("accepts only the dedicated proof HTML MIME type and removes active markup", () => {
    const source = Buffer.from('<h1 onclick="alert(1)">Questão</h1><script>alert(2)</script><p><strong>Texto</strong><img src=x onerror=alert(3)></p>');
    expect(validateDocumentBytes(source, PROOF_HTML_MIME, "prova.html")).toEqual({ mediaType: PROOF_HTML_MIME, extension: "html" });
    expect(validateDocumentBytes(source, "text/html", "prova.html")).toBeNull();
    const safe = sanitizeProofHtml(source.toString("utf8"));
    expect(safe).toContain("<h1>Questão</h1>");
    expect(safe).toContain("<strong>Texto</strong>");
    expect(safe).not.toMatch(/script|onclick|onerror|<img/i);
  });
});
