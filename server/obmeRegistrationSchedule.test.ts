import { describe, expect, it } from "vitest";
import { BRAZIL_STATES } from "../shared/brazilStates";
import { isRegistrationWindowOpen, REGISTRATION_CLOSES_AT, REGISTRATION_OPENS_AT, registrationWindowState } from "../shared/obmeRegistrationSchedule";

describe("janela de inscrições OBME", () => {
  it("abre em 20/12/2026 às 12h no horário de Brasília", () => {
    expect(REGISTRATION_OPENS_AT).toBe(new Date("2026-12-20T12:00:00-03:00").getTime());
    expect(registrationWindowState(REGISTRATION_OPENS_AT - 1, REGISTRATION_CLOSES_AT)).toBe("scheduled");
    expect(isRegistrationWindowOpen(REGISTRATION_OPENS_AT, REGISTRATION_CLOSES_AT)).toBe(true);
  });

  it("fecha exclusivamente à meia-noite de 02/02/2027", () => {
    expect(REGISTRATION_CLOSES_AT).toBe(new Date("2027-02-02T00:00:00-03:00").getTime());
    expect(registrationWindowState(REGISTRATION_CLOSES_AT - 1, REGISTRATION_CLOSES_AT)).toBe("open");
    expect(registrationWindowState(REGISTRATION_CLOSES_AT, REGISTRATION_CLOSES_AT)).toBe("closed");
  });
});

describe("estados brasileiros", () => {
  it("contém todas as 27 UFs uma única vez, inclusive o Distrito Federal", () => {
    const codes = BRAZIL_STATES.map(({ code }) => code);
    expect(codes).toHaveLength(27);
    expect(new Set(codes).size).toBe(27);
    expect(codes).toContain("DF");
    expect(codes).toContain("TO");
  });
});
