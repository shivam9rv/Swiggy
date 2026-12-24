export function backendBaseUrl(): string {
  if (process.env.API_INTERNAL_URL) return process.env.API_INTERNAL_URL.replace(/\/$/, "");
  if (process.env.BACKEND_HOST) {
    const host = process.env.BACKEND_HOST.replace(/^https?:\/\//, "").replace(/\/$/, "");
    return `https://${host}`;
  }
  return (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
}
