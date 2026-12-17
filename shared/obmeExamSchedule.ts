export const EXAM_OPENS_AT = Date.parse("2026-12-05T11:00:00.000Z"); // 08:00 em America/Sao_Paulo
export const EXAM_CLOSES_AT = Date.parse("2026-12-07T02:59:59.000Z"); // 23:59:59 em America/Sao_Paulo

export function isExamWindow(date: Date): boolean {
  const time = date.getTime();
  return time >= EXAM_OPENS_AT && time < EXAM_CLOSES_AT;
}

export function examDeadline(attemptDeadline: Date): Date {
  return new Date(Math.min(attemptDeadline.getTime(), EXAM_CLOSES_AT));
}
