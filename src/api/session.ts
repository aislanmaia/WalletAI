// api/session.ts
// Short-lived access token (15 min) + refresh key in an HttpOnly cookie (ADR 0023).
// This module owns the token in localStorage, the single-flight refresh and the
// "refresh before it expires" timer. It never imports `client.ts` (the client
// imports this), so refresh and logout go through their own axios instance.
import axios from 'axios';
import { API_CONFIG } from './config';

const TOKEN_KEY = 'auth_token';
const EXPIRES_AT_KEY = 'auth_expires_at';
const LOCK_NAME = 'fincla-session-refresh';
/** Renew this long before the token expires. */
const REFRESH_LEEWAY_MS = 60_000;
const MAX_TIMER_MS = 2_147_483_647;

/** Only the session routes (refresh, logout) carry the refresh cookie. */
export const sessionHttp = axios.create({
  baseURL: API_CONFIG.BASE_URL,
  timeout: API_CONFIG.REQUEST_CONFIG.TIMEOUT,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<string> | null = null;
/** Bumped whenever the stored session changes hands (login, logout, expiry): answers from an older one are discarded. */
let generation = 0;

/** Same criterion `src/main.jsx` uses to mount the admin app. App and admin keep separate refresh cookies. */
export const isAdminClient = (): boolean =>
  (typeof window !== 'undefined' && window.location.hostname === 'admin.fincla.com') || import.meta.env.VITE_ADMIN_MODE === 'true';

/** Header that makes the server use the admin refresh cookie; the normal app sends nothing. */
export const sessionClientHeaders = (): Record<string, string> => (isAdminClient() ? { 'X-Session-Client': 'admin' } : {});

const SESSION_ROUTE = /\/auth\/(login|logout|session\/|passkeys\/login\/)/;
export const isSessionRoute = (url?: string): boolean => SESSION_ROUTE.test(url ?? '');

function subjectOf(token: string | null): string | null {
  try {
    const payload = token?.split('.')[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const sub = (JSON.parse(json) as { sub?: unknown }).sub;
    return typeof sub === 'string' ? sub : null;
  } catch {
    return null;
  }
}

export const getStoredToken = (): string | null => localStorage.getItem(TOKEN_KEY);

function cancelTimer() {
  if (timer != null) clearTimeout(timer);
  timer = null;
}

function scheduleFromStorage() {
  cancelTimer();
  const scheduledFor = getStoredToken();
  const expiresAt = Number(localStorage.getItem(EXPIRES_AT_KEY));
  if (!getStoredToken() || !Number.isFinite(expiresAt) || expiresAt <= 0) return;
  const delay = Math.min(Math.max(0, expiresAt - REFRESH_LEEWAY_MS - Date.now()), MAX_TIMER_MS);
  timer = setTimeout(() => {
    timer = null;
    // Carries the token this timer was set for: a tab that finds a newer one skips the call.
    refreshSession(scheduledFor).catch(() => {});
  }, delay);
}

/** Keeps the token and, when the server said how long it lives, schedules the next renewal. */
export function storeSession(token: string, expiresIn?: number | null): void {
  generation += 1;
  writeSession(token, expiresIn);
}

function writeSession(token: string, expiresIn?: number | null): void {
  localStorage.setItem(TOKEN_KEY, token);
  if (typeof expiresIn === 'number' && Number.isFinite(expiresIn)) {
    localStorage.setItem(EXPIRES_AT_KEY, String(Date.now() + expiresIn * 1000));
  } else {
    localStorage.removeItem(EXPIRES_AT_KEY);
  }
  scheduleFromStorage();
}

export function clearSession(): void {
  generation += 1;
  cancelTimer();
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EXPIRES_AT_KEY);
}

export function announceExpired(): void {
  clearSession();
  window.dispatchEvent(new CustomEvent('fincla:auth-expired'));
}

const isTerminal = (error: unknown): boolean => {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  return status === 401 || status === 403;
};

async function callRefresh(staleToken: string | null): Promise<string> {
  // Another tab (or an earlier refresh in this one) already replaced the token that failed.
  const current = getStoredToken();
  if (current && staleToken && current !== staleToken) {
    scheduleFromStorage();
    return current;
  }
  const startedAt = generation;
  try {
    const response = await sessionHttp.post<{ token: string; expires_in?: number }>('/auth/session/refresh', {}, { headers: sessionClientHeaders() });
    // Left (or switched account) while this was in flight: the answer belongs to a session that no longer exists.
    if (generation !== startedAt) throw new Error('session changed during refresh');
    const previousSub = subjectOf(staleToken ?? current);
    const nextSub = subjectOf(response.data.token);
    if (previousSub && nextSub && previousSub !== nextSub) {
      announceExpired();
      throw new Error('refreshed token belongs to another user');
    }
    writeSession(response.data.token, response.data.expires_in);
    return response.data.token;
  } catch (error) {
    // Refused (expired, revoked, reused key or blocked account): the session is over.
    // Network and 5xx failures say nothing about the session, so the token stays.
    if (generation === startedAt && isTerminal(error)) announceExpired();
    throw error;
  }
}

/**
 * Renews the access token. Callers that need it at the same time share one
 * promise; tabs share a Web Lock. `staleToken` is the token that just failed:
 * if storage already holds a different one, that one is returned unchanged.
 */
export function refreshSession(staleToken: string | null = getStoredToken()): Promise<string> {
  if (inflight) return inflight;
  const run = () => callRefresh(staleToken);
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  const promise: Promise<string> = (locks ? locks.request(LOCK_NAME, run) : run()) as Promise<string>;
  inflight = promise;
  const release = () => { if (inflight === promise) inflight = null; };
  promise.then(release, release);
  return promise;
}

/** Logs out on the server (drops the session, clears the cookie) and locally. A network failure never blocks leaving. */
export async function endSession(): Promise<void> {
  const request = sessionHttp.post('/auth/logout', undefined, { withCredentials: true, headers: sessionClientHeaders() }).catch(() => undefined);
  clearSession();
  inflight = null;
  await request;
}

/** Used by the checkout after a payment/plan change so the token carries the new entitlement. */
export async function refreshAfterEntitlementChange(): Promise<void> {
  if (!getStoredToken()) return;
  // A refresh already in flight may have started before the change: let it finish, then ask again.
  if (inflight) await inflight.catch(() => undefined);
  try {
    await refreshSession(null);
  } catch {
    // The next 401 retries; nothing to show here.
  }
}

/**
 * Request interceptor hook: waits for a refresh in flight and, when the stored token already
 * expired (back from the background), renews before the request leaves.
 */
export async function awaitUsableToken(): Promise<string | null> {
  if (inflight) await inflight.catch(() => undefined);
  const token = getStoredToken();
  const expiresAt = Number(localStorage.getItem(EXPIRES_AT_KEY));
  if (token && Number.isFinite(expiresAt) && expiresAt > 0 && Date.now() >= expiresAt) {
    try {
      return await refreshSession(token);
    } catch {
      return getStoredToken();
    }
  }
  return token;
}

/**
 * For the `fetch` calls that live outside axios (SSE stream, checkout). Renews first when the
 * token is about to expire, repeats once after a 401 (a 401 means the request was not processed,
 * so repeating a POST is safe) and ends the session only if the renewal is refused or the
 * repeat is still 401. Without a stored token nothing is renewed (pre-login steps).
 */
export async function fetchWithSession(send: (token: string | null) => Promise<Response>): Promise<Response> {
  let token = getStoredToken();
  if (!token) return send(null);
  const expiresAt = Number(localStorage.getItem(EXPIRES_AT_KEY));
  if (Number.isFinite(expiresAt) && expiresAt > 0 && Date.now() >= expiresAt - REFRESH_LEEWAY_MS) {
    try {
      token = await refreshSession(token);
    } catch {
      // Refused: already announced. Network failure: try with what we have.
      token = getStoredToken();
    }
  }
  const response = await send(token);
  if (response.status !== 401) return response;
  let renewed: string;
  try {
    renewed = await refreshSession(token);
  } catch {
    return response;
  }
  const repeated = await send(renewed);
  if (repeated.status === 401) announceExpired();
  return repeated;
}

/** Returning from the background with a token that is expired or about to be: renew before the first request. */
function onVisibilityChange() {
  if (document.visibilityState === 'hidden') return;
  const expiresAt = Number(localStorage.getItem(EXPIRES_AT_KEY));
  if (!getStoredToken() || !Number.isFinite(expiresAt) || expiresAt <= 0) return;
  if (Date.now() >= expiresAt - REFRESH_LEEWAY_MS) refreshSession().catch(() => {});
  else scheduleFromStorage();
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', onVisibilityChange);
  // Another tab renewed (or left): follow its token and expiry instead of renewing again.
  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key === TOKEN_KEY || event.key === EXPIRES_AT_KEY) scheduleFromStorage();
  });
  scheduleFromStorage();
}
