import { isPortalPasswordSetupOpen } from "./obmePortalSchedule";

const EARLY_PASSWORD_SETUP_NAMES = new Set(["railsonn maike", "pablo santos"]);

function normalizeEarlyAccessName(fullName: string): string {
  return fullName.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

export function isPortalPasswordSetupAllowed(fullName: string, now = Date.now()): boolean {
  return isPortalPasswordSetupOpen(now) || EARLY_PASSWORD_SETUP_NAMES.has(normalizeEarlyAccessName(fullName));
}
