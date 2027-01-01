import { describe, expect, it } from "vitest";
import { getCountdownParts } from "../shared/registrationCountdown";

describe("contagem regressiva das inscrições", () => {
  it("decompõe o tempo restante em dias, horas, minutos e segundos", () => {
    const totalSeconds = 1 * 86_400 + 2 * 3_600 + 3 * 60 + 4;
    expect(getCountdownParts(0, totalSeconds * 1000)).toEqual({ days: 1, hours: 2, minutes: 3, seconds: 4, complete: false });
  });

  it("para em zero quando a data de abertura chega ou já passou", () => {
    expect(getCountdownParts(10_000, 10_000)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0, complete: true });
    expect(getCountdownParts(11_000, 10_000)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0, complete: true });
  });
});
