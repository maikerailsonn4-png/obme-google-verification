export const DEFAULT_EXAM_DURATION_MINUTES = 150;
export const EXAM_CONFIG_KEY = "obme_exam_config_v1";

export type ExamSchedule = { opensAt: number; closesAt: number; durationMinutes: number; authorizedAdminIds: string[] };

export function parseExamSchedule(value: unknown): ExamSchedule | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  const opensAt = typeof item.opensAt === "string" ? Date.parse(item.opensAt) : item.opensAt;
  const closesAt = typeof item.closesAt === "string" ? Date.parse(item.closesAt) : item.closesAt;
  const durationMinutes = item.durationMinutes === undefined ? DEFAULT_EXAM_DURATION_MINUTES : item.durationMinutes;
  if (typeof opensAt !== "number" || !Number.isFinite(opensAt) || typeof closesAt !== "number" || !Number.isFinite(closesAt) || closesAt <= opensAt) return null;
  if (!Number.isInteger(durationMinutes) || Number(durationMinutes) < 30 || Number(durationMinutes) > 480) return null;
  if (!Array.isArray(item.authorizedAdminIds) || item.authorizedAdminIds.some((id) => typeof id !== "string")) return null;
  return { opensAt, closesAt, durationMinutes: Number(durationMinutes), authorizedAdminIds: [...new Set(item.authorizedAdminIds as string[])] };
}

export function isExamWindow(date: Date, schedule: Pick<ExamSchedule, "opensAt" | "closesAt"> | null): boolean {
  if (!schedule) return false;
  const time = date.getTime();
  return Number.isFinite(time) && time >= schedule.opensAt && time < schedule.closesAt;
}

export function examDeadline(attemptDeadline: Date, closesAt: number): Date {
  return new Date(Math.min(attemptDeadline.getTime(), closesAt));
}
