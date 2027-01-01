// 21:00 on 2027-01-01 in America/Sao_Paulo (UTC-03:00).
export const ADMIN_PANEL_LOCK_UNTIL = Date.UTC(2027, 0, 2, 0, 0, 0);

export function isAdminPanelLocked(now = Date.now()): boolean {
  return now < ADMIN_PANEL_LOCK_UNTIL;
}
