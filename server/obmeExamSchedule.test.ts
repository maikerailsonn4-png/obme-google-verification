import { describe, expect, it } from "vitest";
import { EXAM_CLOSES_AT, EXAM_OPENS_AT, examDeadline, isExamWindow } from "../shared/obmeExamSchedule";

describe("janela oficial das provas OBME", () => {
  it("abre em 5/12/2026 às 08:00 e rejeita o instante anterior", () => {
    expect(isExamWindow(new Date(EXAM_OPENS_AT - 1))).toBe(false);
    expect(isExamWindow(new Date(EXAM_OPENS_AT))).toBe(true);
  });

  it("encerra em 6/12/2026 às 23:59:59 no horário de Brasília", () => {
    expect(isExamWindow(new Date(EXAM_CLOSES_AT - 1))).toBe(true);
    expect(isExamWindow(new Date(EXAM_CLOSES_AT))).toBe(false);
    expect(isExamWindow(new Date(EXAM_CLOSES_AT + 1))).toBe(false);
  });

  it("nunca permite que uma tentativa passe do encerramento oficial", () => {
    expect(examDeadline(new Date(EXAM_OPENS_AT + 60_000)).getTime()).toBe(EXAM_OPENS_AT + 60_000);
    expect(examDeadline(new Date(EXAM_CLOSES_AT + 7 * 60 * 60 * 1000)).getTime()).toBe(EXAM_CLOSES_AT);
  });
});
