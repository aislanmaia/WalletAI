// @vitest-environment jsdom
import { AxiosError, type InternalAxiosRequestConfig, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import apiClient from '../client';
import { login, logout } from '../auth';
import { clearSession, endSession, sessionHttp, storeSession } from '../session';

const ok = (config: InternalAxiosRequestConfig, data: unknown, status = 200): AxiosResponse => ({ data, status, statusText: '', headers: {}, config });
const fail = (config: InternalAxiosRequestConfig, status: number, data: unknown = {}) =>
  Promise.reject(new AxiosError('x', 'ERR_BAD_REQUEST', config, null, ok(config, data, status)));

let refreshCalls: InternalAxiosRequestConfig[] = [];
let refreshAdapter: (config: InternalAxiosRequestConfig) => Promise<AxiosResponse>;
const defaultRefresh = async (config: InternalAxiosRequestConfig) => ok(config, { token: 'new', expires_in: 900 });
const originalApiAdapter = apiClient.defaults.adapter;
const originalSessionAdapter = sessionHttp.defaults.adapter;

beforeEach(() => {
  refreshCalls = [];
  refreshAdapter = defaultRefresh;
  sessionHttp.defaults.adapter = async (config) => {
    if (config.url?.endsWith('/auth/session/refresh')) refreshCalls.push(config);
    return refreshAdapter(config);
  };
  localStorage.setItem('auth_token', 'old');
});
afterEach(() => {
  clearSession();
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  apiClient.defaults.adapter = originalApiAdapter;
  sessionHttp.defaults.adapter = originalSessionAdapter;
  Reflect.deleteProperty(navigator, 'locks');
});

const needsNewToken = async (config: InternalAxiosRequestConfig) =>
  config.headers.Authorization === 'Bearer new' ? ok(config, { ok: true }) : fail(config, 401);

describe('refresh behind a 401', () => {
  it('refreshes, repeats the original request with the new token and never announces expiry', async () => {
    const onExpired = vi.fn();
    window.addEventListener('fincla:auth-expired', onExpired);
    const response = await apiClient.get('/x', { adapter: needsNewToken });
    window.removeEventListener('fincla:auth-expired', onExpired);
    expect(response.data).toEqual({ ok: true });
    expect(refreshCalls).toHaveLength(1);
    expect(refreshCalls[0].withCredentials).toBe(true);
    expect(refreshCalls[0].headers.Authorization).toBeUndefined();
    expect(localStorage.getItem('auth_token')).toBe('new');
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('a refresh refused with 401 clears the token and announces expiry', async () => {
    refreshAdapter = (config) => fail(config, 401, { detail: { code: 'session_expired' } });
    const onExpired = vi.fn();
    window.addEventListener('fincla:auth-expired', onExpired);
    await expect(apiClient.get('/x', { adapter: needsNewToken })).rejects.toBeTruthy();
    window.removeEventListener('fincla:auth-expired', onExpired);
    expect(onExpired).toHaveBeenCalledOnce();
    expect(localStorage.getItem('auth_token')).toBeNull();
  });

  it('a refresh refused with 403 (blocked account) also ends the session', async () => {
    refreshAdapter = (config) => fail(config, 403);
    const onExpired = vi.fn();
    window.addEventListener('fincla:auth-expired', onExpired);
    await expect(apiClient.get('/x', { adapter: needsNewToken })).rejects.toBeTruthy();
    window.removeEventListener('fincla:auth-expired', onExpired);
    expect(onExpired).toHaveBeenCalledOnce();
    expect(localStorage.getItem('auth_token')).toBeNull();
  });

  it('a refresh that fails on the network keeps the token (the session may still be valid)', async () => {
    refreshAdapter = (config) => Promise.reject(new AxiosError('down', 'ERR_NETWORK', config));
    const onExpired = vi.fn();
    window.addEventListener('fincla:auth-expired', onExpired);
    await expect(apiClient.get('/x', { adapter: needsNewToken })).rejects.toBeTruthy();
    window.removeEventListener('fincla:auth-expired', onExpired);
    expect(onExpired).not.toHaveBeenCalled();
    expect(localStorage.getItem('auth_token')).toBe('old');
  });

  it('repeats the original request only once', async () => {
    let calls = 0;
    await expect(apiClient.get('/x', { adapter: (config) => { calls += 1; return fail(config, 401); } })).rejects.toBeTruthy();
    expect(calls).toBe(2);
    expect(refreshCalls).toHaveLength(1);
  });

  it('three requests that take a 401 together share one refresh', async () => {
    await Promise.all([apiClient.get('/a', { adapter: needsNewToken }), apiClient.get('/b', { adapter: needsNewToken }), apiClient.get('/c', { adapter: needsNewToken })]);
    expect(refreshCalls).toHaveLength(1);
  });

  it('a tab that finds a newer token written by another tab uses it instead of refreshing again', async () => {
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: async (_name: string, callback: () => Promise<unknown>) => { localStorage.setItem('auth_token', 'new'); return callback(); } },
    });
    const response = await apiClient.get('/x', { adapter: needsNewToken });
    expect(response.data).toEqual({ ok: true });
    expect(refreshCalls).toHaveLength(0);
  });

  it('serializes tabs behind a lock with a fixed name when the browser has navigator.locks', async () => {
    const request = vi.fn(async (_name: string, callback: () => Promise<unknown>) => callback());
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
    await apiClient.get('/x', { adapter: needsNewToken });
    expect(request).toHaveBeenCalledWith('fincla-session-refresh', expect.any(Function));
  });
});

describe('refresh before expiry', () => {
  it('refreshes about 60 seconds before the token expires and schedules the next one', async () => {
    vi.useFakeTimers();
    storeSession('first', 900);
    await vi.advanceTimersByTimeAsync(839_000);
    expect(refreshCalls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(refreshCalls).toHaveLength(1);
    expect(localStorage.getItem('auth_token')).toBe('new');
    await vi.advanceTimersByTimeAsync(841_000);
    expect(refreshCalls).toHaveLength(2);
  });

  it('refreshes on return from the background when the token is expired or about to be', async () => {
    vi.useFakeTimers();
    storeSession('first', 900);
    vi.setSystemTime(Date.now() + 880_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(refreshCalls).toHaveLength(1);
  });

  it('does not refresh on return from the background while the token is fresh', async () => {
    vi.useFakeTimers();
    storeSession('first', 900);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(refreshCalls).toHaveLength(0);
  });
});

describe('logout', () => {
  it('calls the logout route with credentials even if the network fails, and clears local state', async () => {
    const calls: InternalAxiosRequestConfig[] = [];
    sessionHttp.defaults.adapter = (config) => { calls.push(config); return Promise.reject(new AxiosError('down', 'ERR_NETWORK', config)); };
    await expect(logout()).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('/auth/logout');
    expect(calls[0].withCredentials).toBe(true);
    expect(localStorage.getItem('auth_token')).toBeNull();
  });

  it('endSession is the same call', async () => {
    await expect(endSession()).resolves.toBeUndefined();
    expect(localStorage.getItem('auth_token')).toBeNull();
  });
});

describe('credentials only on session routes', () => {
  it('login sends credentials and stores expires_in with the token', async () => {
    let seen: InternalAxiosRequestConfig | undefined;
    apiClient.defaults.adapter = async (config) => { seen = config; return ok(config, { token: 'tok', expires_in: 900 }); };
    await login('a@b.c', 'pw');
    expect(seen?.withCredentials).toBe(true);
    expect(localStorage.getItem('auth_token')).toBe('tok');
    expect(Number(localStorage.getItem('auth_expires_at'))).toBeGreaterThan(Date.now());
  });

  it('an ordinary request does not send credentials', async () => {
    let seen: InternalAxiosRequestConfig | undefined;
    await apiClient.get('/x', { adapter: async (config) => { seen = config; return ok(config, {}); } });
    expect(seen?.withCredentials).toBeFalsy();
  });
});

describe('entitlement changes', () => {
  it('a confirmed checkout payment renews the token once per attempt', async () => {
    const { payCheckout } = await import('../checkout');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ id: 'att-1', status: 'active', has_access: true }) })));
    await payCheckout({});
    await payCheckout({});
    expect(refreshCalls).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('a plan change applied without hosted checkout renews the token', async () => {
    const { changePlan } = await import('../subscriptions');
    apiClient.defaults.adapter = async (config) => ok(config, { checkout_url: null });
    await changePlan({ target_plan_id: 'p', billing_cycle: 'monthly' } as never);
    expect(refreshCalls).toHaveLength(1);
  });
});
