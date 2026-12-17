import { describe, expect, it } from "vitest";
import { createTemporaryPortalPassword, findUniqueSubmittedAttempt, normalizePortalName } from "../shared/obmePortal";
import { isPortalPasswordSetupOpen, PORTAL_PASSWORD_SETUP_OPENS_AT } from "../shared/obmePortalSchedule";
import { isPortalPasswordSetupAllowed } from "../shared/obmePortalEarlyAccess";

describe("OBME participant portal credential rules", () => {
  it("keeps first-time password setup closed until midnight on December 15 in Brasília", () => {
    expect(PORTAL_PASSWORD_SETUP_OPENS_AT).toBe(Date.parse("2026-12-15T03:00:00Z"));
    expect(isPortalPasswordSetupOpen(PORTAL_PASSWORD_SETUP_OPENS_AT - 1)).toBe(false);
    expect(isPortalPasswordSetupOpen(PORTAL_PASSWORD_SETUP_OPENS_AT)).toBe(true);
  });

  it("allows only the two specified accounts to set a personal password early", () => {
    const beforeOpening = PORTAL_PASSWORD_SETUP_OPENS_AT - 1;
    expect(isPortalPasswordSetupAllowed("Railsonn Maike", beforeOpening)).toBe(true);
    expect(isPortalPasswordSetupAllowed("Pablo Santos", beforeOpening)).toBe(true);
    expect(isPortalPasswordSetupAllowed("Pablo Santos Silva", beforeOpening)).toBe(false);
    expect(isPortalPasswordSetupAllowed("Outra Pessoa", beforeOpening)).toBe(false);
    expect(isPortalPasswordSetupAllowed("Outra Pessoa", PORTAL_PASSWORD_SETUP_OPENS_AT)).toBe(true);
  });

  it("generates random temporary credentials with OBME prefix and the required character classes", () => {
    const a = createTemporaryPortalPassword();
    const b = createTemporaryPortalPassword();
    expect(a).toMatch(/^OBME-[A-Za-z0-9_-]{20,30}$/);
    expect(a).not.toBe(b);
    expect(/[a-z]/.test(a) && /[A-Z]/.test(a) && /[0-9]/.test(a)).toBe(true);
  });

  it("normalizes names with Portuguese diacritics and punctuation", () => {
    expect(normalizePortalName("  Antônio   Eduardo Nunes-Menezes ")).toBe("antonio eduardo nunes menezes");
    expect(normalizePortalName("KÉSIA Alves Aragão")).toBe("kesia alves aragao");
  });

  it("matches exactly one delivered attempt by normalized full name and level", () => {
    const rows = [
      { id: "one", level: "1", fullName: "Ana da Silva", submittedAt: "2026-12-06T12:00:00Z" },
      { id: "other-level", level: "2", fullName: "Ana da Silva", submittedAt: "2026-12-06T12:00:00Z" },
      { id: "incomplete", level: "1", fullName: "Ana da Silva", submittedAt: null },
      { id: "other-person", level: "1", fullName: "Joana da Silva", submittedAt: "2026-12-06T12:00:00Z" },
    ];
    expect(findUniqueSubmittedAttempt(rows, "ANA DA SILVA", "1")).toEqual({ match: rows[0], ambiguous: false });
    expect(findUniqueSubmittedAttempt(rows, "Ana da Silva", "3")).toEqual({ match: null, ambiguous: false });
  });

  it("refuses to link personal answer details when multiple attempts have the same identity", () => {
    const rows = [
      { id: "one", level: "1", fullName: "Ana da Silva", submittedAt: "2026-12-06T12:00:00Z" },
      { id: "two", level: "1", fullName: "Ana da Silva", submittedAt: "2026-12-06T12:30:00Z" },
    ];
    expect(findUniqueSubmittedAttempt(rows, "Ana da Silva", "1")).toEqual({ match: null, ambiguous: true });
  });
});
