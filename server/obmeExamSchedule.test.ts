import { describe, expect, it } from "vitest";
import { DEFAULT_EXAM_DURATION_MINUTES, examDeadline, isExamWindow, parseExamSchedule } from "../shared/obmeExamSchedule";

const schedule = { opensAt: Date.parse("2026-12-05T11:00:00.000Z"), closesAt: Date.parse("2026-12-07T02:59:59.000Z"), durationMinutes: 150, authorizedAdminIds: [] };

describe("agenda configurável das provas OBME", () => {
  it("valida datas finitas, close posterior e duração permitida", () => {
    expect(parseExamSchedule({ opensAt: new Date(schedule.opensAt).toISOString(), closesAt: new Date(schedule.closesAt).toISOString(), authorizedAdminIds: [] })?.durationMinutes).toBe(DEFAULT_EXAM_DURATION_MINUTES);
    expect(parseExamSchedule({ ...schedule, closesAt: schedule.opensAt })).toBeNull();
    expect(parseExamSchedule({ ...schedule, opensAt: Infinity })).toBeNull();
    expect(parseExamSchedule({ ...schedule, durationMinutes: 29 })).toBeNull();
    expect(parseExamSchedule({ ...schedule, durationMinutes: 481 })).toBeNull();
  });
  it("abre em opensAt e encerra exatamente em closesAt", () => {
    expect(isExamWindow(new Date(schedule.opensAt - 1), schedule)).toBe(false);
    expect(isExamWindow(new Date(schedule.opensAt), schedule)).toBe(true);
    expect(isExamWindow(new Date(schedule.closesAt - 1), schedule)).toBe(true);
    expect(isExamWindow(new Date(schedule.closesAt), schedule)).toBe(false);
    expect(isExamWindow(new Date(), null)).toBe(false);
  });
  it("limita prazo individual pelo encerramento", () => {
    expect(examDeadline(new Date(schedule.opensAt + 90_000), schedule.closesAt).getTime()).toBe(schedule.opensAt + 90_000);
    expect(examDeadline(new Date(schedule.closesAt + 7 * 60 * 60 * 1000), schedule.closesAt).getTime()).toBe(schedule.closesAt);
  });
});
