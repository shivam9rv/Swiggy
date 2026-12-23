import { getStoredItem, setStoredItem } from './storage';
import type { User } from './types';

const TOKEN_KEY = 'pr_token';
const USER_KEY = 'pr_user';

export function apiBase(): string {
  return (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');
}

export function wsBase(): string {
  const explicit = process.env.EXPO_PUBLIC_WS_URL;
  if (explicit) return explicit.replace(/\/$/, '');
  return apiBase().replace(/^http/, 'ws');
}

let memoryToken: string | null = null;
let memoryUser: User | null = null;

export function getToken(): string | null {
  return memoryToken;
}

export function getStoredUser(): User | null {
  return memoryUser;
}

export async function hydrateSession(): Promise<User | null> {
  memoryToken = await getStoredItem(TOKEN_KEY);
  const raw = await getStoredItem(USER_KEY);
  memoryUser = raw ? (JSON.parse(raw) as User) : null;
  return memoryUser;
}

export async function setSession(token: string, user: User): Promise<void> {
  memoryToken = token;
  memoryUser = user;
  await setStoredItem(TOKEN_KEY, token);
  await setStoredItem(USER_KEY, JSON.stringify(user));
}

export async function clearSession(): Promise<void> {
  memoryToken = null;
  memoryUser = null;
  await setStoredItem(TOKEN_KEY, null);
  await setStoredItem(USER_KEY, null);
}

function errorMessage(detail: unknown, fallback: string): string {
  if (typeof detail === 'string') return detail;
  if (detail && typeof detail === 'object') {
    const obj = detail as { message?: string; code?: string };
    if (obj.message) return obj.code ? `${obj.code}: ${obj.message}` : obj.message;
    return JSON.stringify(detail);
  }
  return fallback;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`${apiBase()}/api/v1${path}`, { ...options, headers });
  } catch {
    throw new Error('Could not reach the PlateRoute API');
  }
  if (!res.ok) {
    let detail: unknown = res.statusText;
    try {
      const data = await res.json();
      detail = data.detail ?? data;
    } catch {
      /* ignore */
    }
    throw new Error(errorMessage(detail, res.statusText));
  }
  if (res.status === 204) return undefined as T;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) return res.json();
  return undefined as T;
}

export const API_URL = apiBase();
