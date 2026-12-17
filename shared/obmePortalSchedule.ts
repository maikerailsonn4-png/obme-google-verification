export const PORTAL_PASSWORD_SETUP_OPENS_AT = Date.parse("2026-12-15T00:00:00-03:00");
export const PORTAL_PASSWORD_SETUP_DATE_LABEL = "15 de dezembro de 2026";

export function isPortalPasswordSetupOpen(now = Date.now()): boolean {
  return now >= PORTAL_PASSWORD_SETUP_OPENS_AT;
}
