export type Role = "rm_vision" | "banca" | "admin" | "participant";
export type AccountStatus = "active" | "blocked" | "disabled" | "banned";
export type SiteMode = "building" | "maintenance" | "published";

export type ObmeUser = {
  id: string;
  name: string;
  username: string;
  email: string | null;
  role: Role;
  status: AccountStatus;
  mustChangePassword: boolean;
  permissions: Record<string, boolean>;
  createdAt: string;
  lastSignedIn: string | null;
};

export type Category = { id: string; name: string; sortOrder: number; active: boolean };
export type Answer = {
  id: string;
  title: string;
  year: number;
  categoryId: string;
  categoryName: string | null;
  description: string | null;
  publicationType: "pdf" | "link" | "both";
  externalUrl: string | null;
  fileName: string | null;
  hasPdf: boolean;
  status: "draft" | "published" | "unpublished";
  publishedAt: string | null;
  authorId: string;
  createdAt: string;
};

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof Blob) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(path, { ...init, headers, credentials: "include", cache: "no-store" });
  const contentType = response.headers.get("content-type") ?? "";
  const result = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    const error = new Error(result?.error || `Falha na requisição (${response.status}).`);
    Object.assign(error, { status: response.status, forcePasswordChange: result?.forcePasswordChange });
    throw error;
  }
  return result as T;
}

export function postJson(path: string, body: unknown) {
  return api(path, { method: "POST", body: JSON.stringify(body) });
}
export function patchJson(path: string, body: unknown) {
  return api(path, { method: "PATCH", body: JSON.stringify(body) });
}
export function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "—" : new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(date);
}
export function roleLabel(role: Role) {
  return role === "rm_vision" ? "RM VISION" : role === "banca" ? "Banca" : role === "participant" ? "Participante" : "Administrador";
}
