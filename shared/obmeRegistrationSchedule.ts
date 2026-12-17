export const REGISTRATION_OPENS_AT = new Date("2026-12-19T23:59:59-03:00").getTime();
export const REGISTRATION_CLOSES_AT = new Date("2027-02-02T00:00:00-03:00").getTime();

export type RegistrationWindowState = "scheduled" | "open" | "closed";

/** closeAt is exclusive. It is intentionally supplied by configuration so no unspecified final hour is guessed. */
export function registrationWindowState(now: number | Date, closeAt: number | Date | null): RegistrationWindowState {
  const instant = now instanceof Date ? now.getTime() : now;
  const close = closeAt instanceof Date ? closeAt.getTime() : closeAt ?? REGISTRATION_CLOSES_AT;
  if (instant < REGISTRATION_OPENS_AT) return "scheduled";
  if (close !== null && instant >= close) return "closed";
  return "open";
}

export function isRegistrationWindowOpen(now: number | Date, closeAt: number | Date | null): boolean {
  return registrationWindowState(now, closeAt) === "open";
}
