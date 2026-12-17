import { createHmac } from "node:crypto";

export const PRINTSCREEN_SIGNAL_LIMIT = 3;
export const PRINTSCREEN_SIGNAL_DEBOUNCE_MS = 1_500;

export type PrintScreenState = {
  count: number;
  lastSignalAt: number;
  blocked: boolean;
};

export function parsePrintScreenState(value: string | null | undefined): PrintScreenState {
  if (!value) return { count: 0, lastSignalAt: 0, blocked: false };
  try {
    const parsed = JSON.parse(value) as Partial<PrintScreenState>;
    const count = Number.isInteger(parsed.count) ? Math.max(0, Math.min(PRINTSCREEN_SIGNAL_LIMIT, Number(parsed.count))) : 0;
    const lastSignalAt = typeof parsed.lastSignalAt === "number" && Number.isFinite(parsed.lastSignalAt) ? Math.max(0, parsed.lastSignalAt) : 0;
    return { count, lastSignalAt, blocked: Boolean(parsed.blocked) || count >= PRINTSCREEN_SIGNAL_LIMIT };
  } catch {
    return { count: 0, lastSignalAt: 0, blocked: false };
  }
}

export function recordPrintScreenSignal(state: PrintScreenState, now: number): { state: PrintScreenState; accepted: boolean } {
  if (state.blocked || !Number.isFinite(now) || (state.lastSignalAt > 0 && now - state.lastSignalAt < PRINTSCREEN_SIGNAL_DEBOUNCE_MS)) {
    return { state, accepted: false };
  }
  const count = Math.min(PRINTSCREEN_SIGNAL_LIMIT, state.count + 1);
  return {
    state: { count, lastSignalAt: now, blocked: count >= PRINTSCREEN_SIGNAL_LIMIT },
    accepted: true,
  };
}

export function printScreenSignalSettingKey(attemptId: string): string {
  return `obme_exam_sig_${attemptId}`;
}

export function printScreenBanSettingKey(email: string, encryptionKey: Buffer): string {
  const normalizedEmail = email.trim().toLowerCase();
  const digest = createHmac("sha256", encryptionKey).update(normalizedEmail, "utf8").digest("hex");
  return `obme_exam_ban_${digest}`;
}
