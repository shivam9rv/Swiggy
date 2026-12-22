function apiBase(): string {
  // Browser calls stay on the website origin. Next.js proxies them to the API,
  // so the preview only needs port 3000.
  if (typeof window !== "undefined") return "";
  if (process.env.API_INTERNAL_URL) return process.env.API_INTERNAL_URL;
  if (process.env.BACKEND_HOST) {
    const host = process.env.BACKEND_HOST.replace(/^https?:\/\//, "").replace(/\/$/, "");
    return `https://${host}`;
  }
  return process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export type ApiError = { detail?: unknown };

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("pr_token");
}

export function setSession(token: string, user: unknown) {
  localStorage.setItem("pr_token", token);
  localStorage.setItem("pr_user", JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem("pr_token");
  localStorage.removeItem("pr_user");
}

export function getStoredUser<T = { id: string; full_name: string; roles: string[]; email?: string }>(): T | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("pr_user");
  return raw ? (JSON.parse(raw) as T) : null;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`${apiBase()}/api/v1${path}`, { ...options, headers });
  } catch {
    throw new Error("Could not reach the PlateRoute API");
  }
  if (!res.ok) {
    let detail: unknown = res.statusText;
    try {
      const data = await res.json();
      detail = data.detail ?? data;
    } catch {
      /* ignore */
    }
    const message = typeof detail === "string" ? detail : JSON.stringify(detail);
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) return res.json();
  return undefined as T;
}

export async function downloadFile(path: string, filename: string) {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`${apiBase()}/api/v1${path}`, { headers });
  } catch {
    throw new Error("Could not reach the PlateRoute API");
  }
  if (!res.ok) throw new Error("Download failed");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export { API_URL };
