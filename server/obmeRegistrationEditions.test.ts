import { describe, expect, it } from "vitest";
import { effectiveRegistrationEdition, FIRST_REGISTRATION_EDITION, registrationMatchesEdition, SECOND_REGISTRATION_EDITION } from "../shared/obmeRegistrationEditions";
import { isRegistrationWindowOpen, REGISTRATION_OPENS_AT, registrationWindowState } from "../shared/obmeRegistrationSchedule";

describe("classificação de inscrições por edição", () => {
  it("mantém registros legados sem edição no arquivo da primeira edição", () => {
    expect(effectiveRegistrationEdition(null)).toBe(FIRST_REGISTRATION_EDITION);
    expect(registrationMatchesEdition(undefined, FIRST_REGISTRATION_EDITION)).toBe(true);
    expect(registrationMatchesEdition(null, SECOND_REGISTRATION_EDITION)).toBe(false);
  });

  it("separa novos registros identificados da segunda edição", () => {
    expect(effectiveRegistrationEdition(SECOND_REGISTRATION_EDITION)).toBe(SECOND_REGISTRATION_EDITION);
    expect(registrationMatchesEdition(SECOND_REGISTRATION_EDITION, SECOND_REGISTRATION_EDITION)).toBe(true);
    expect(registrationMatchesEdition(SECOND_REGISTRATION_EDITION, FIRST_REGISTRATION_EDITION)).toBe(false);
  });
});

describe("janela temporal de inscrições", () => {
  it("mantém a janela fechada até 19/12/2026 às 23:59:59 de Brasília e abre à meia-noite do dia 20", () => {
    expect(registrationWindowState(REGISTRATION_OPENS_AT - 1, null)).toBe("scheduled");
    expect(isRegistrationWindowOpen(REGISTRATION_OPENS_AT - 1, null)).toBe(false);
    expect(registrationWindowState(REGISTRATION_OPENS_AT, null)).toBe("open");
  });

  it("trata o instante de encerramento como exclusivo, quando fornecido", () => {
    const closesAt = REGISTRATION_OPENS_AT + 1000;
    expect(isRegistrationWindowOpen(closesAt - 1, closesAt)).toBe(true);
    expect(isRegistrationWindowOpen(closesAt, closesAt)).toBe(false);
    expect(registrationWindowState(closesAt, closesAt)).toBe("closed");
  });
});
