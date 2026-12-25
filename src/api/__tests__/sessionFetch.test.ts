// @vitest-environment jsdom
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { payCheckout, currentCheckout } from '../checkout';
import { streamConsultantPortfolioExpenseAnalysis } from '../consultant';
import { clearSession, sessionHttp, storeSession } from '../session';

const ok = (config: InternalAxiosRequestConfig, data: unknown, status = 200): AxiosResponse => ({ data, status, statusText: '', headers: {}, config });
let refreshCalls = 0;
let refreshAdapter: (config: InternalAxiosRequestConfig) => Promise<AxiosResponse>;
const originalSessionAdapter = sessionHttp.defaults.adapter;

const sse = () => new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('event: completed\ndata: {}\n\n')); c.close(); } });
const bearer = (call: unknown[]) => ((call[1] as RequestInit).headers as Record<string, string>).Authorization;
const json = (status: number, body: unknown = {}) => ({ ok: status < 400, status, json: async () => body });
const streamArgs = [{ date_start: '2026-01-01', date_end: '2026-01-31' }, vi.fn()] as const;

beforeEach(() => {
  refreshCalls = 0;
  refreshAdapter = async (config) => ok(config, { token: 'new', expires_in: 900 });
  sessionHttp.defaults.adapter = async (config) => { refreshCalls += 1; return refreshAdapter(config); };
  localStorage.setItem('auth_token', 'old');
});
afterEach(() => {
  clearSession();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionHttp.defaults.adapter = originalSessionAdapter;
});

describe('consultant SSE stream renews the session', () => {
  it('on a 401 renews once and repeats the stream with the new token, without expiry event', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 401, body: null }).mockResolvedValueOnce({ ok: true, status: 200, body: sse() });
    vi.stubGlobal('fetch', fetchMock);
    const onExpired = vi.fn();
    window.addEventListener('fincla:auth-expired', onExpired);
    await streamConsultantPortfolioExpenseAnalysis(...streamArgs);
    window.removeEventListener('fincla:auth-expired', onExpired);
    expect(refreshCalls).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bearer(fetchMock.mock.calls[1])).toBe('Bearer new');
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('a refused renewal ends the session', async () => {
    refreshAdapter = (config) => Promise.reject(new AxiosError('x', 'ERR_BAD_REQUEST', config, null, ok(config, {}, 401)));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, body: null, json: async () => ({}) }));
    const onExpired = vi.fn();
    window.addEventListener('fincla:auth-expired', onExpired);
    await expect(streamConsultantPortfolioExpenseAnalysis(...streamArgs)).rejects.toBeTruthy();
    window.removeEventListener('fincla:auth-expired', onExpired);
    expect(onExpired).toHaveBeenCalledOnce();
    expect(localStorage.getItem('auth_token')).toBeNull();
  });

  it('renews before the request when the token is about to expire', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    storeSession('old', 30);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, body: sse() });
    vi.stubGlobal('fetch', fetchMock);
    await streamConsultantPortfolioExpenseAnalysis(...streamArgs);
    expect(refreshCalls).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bearer(fetchMock.mock.calls[0])).toBe('Bearer new');
  });
});

describe('consultant SSE without a stored token', () => {
  it('a 401 still announces the expired session, as before', async () => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, body: null, json: async () => ({}) }));
    const onExpired = vi.fn();
    window.addEventListener('fincla:auth-expired', onExpired);
    await expect(streamConsultantPortfolioExpenseAnalysis(...streamArgs)).rejects.toBeTruthy();
    window.removeEventListener('fincla:auth-expired', onExpired);
    expect(onExpired).toHaveBeenCalledOnce();
    expect(refreshCalls).toBe(0);
  });
});

describe('checkout fetch renews the session', () => {
  it('on a 401 renews once and repeats with the new token', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(401)).mockResolvedValueOnce(json(200, { id: 'a', status: 'processing' }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(currentCheckout()).resolves.toMatchObject({ id: 'a' });
    expect(refreshCalls).toBe(1);
    expect(bearer(fetchMock.mock.calls[1])).toBe('Bearer new');
  });

  it('a POST that took 401 is repeated once after the renewal', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(401)).mockResolvedValueOnce(json(200, { id: 'b', status: 'processing' }));
    vi.stubGlobal('fetch', fetchMock);
    await payCheckout({});
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('without a stored token a 401 does not try to renew (register/login steps)', async () => {
    localStorage.clear();
    const fetchMock = vi.fn().mockResolvedValue(json(401, { detail: { message: 'no' } }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(currentCheckout()).rejects.toBeTruthy();
    expect(refreshCalls).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('checkout refresh only on a transition seen in this tab', () => {
  it('an attempt already active when first read does not renew (panel mount)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { id: 'mounted', status: 'active' })));
    await currentCheckout();
    await currentCheckout();
    expect(refreshCalls).toBe(0);
  });

  it('an attempt seen pending and then active renews once', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(200, { id: 'tr', status: 'pending_payment' }))
      .mockResolvedValue(json(200, { id: 'tr', status: 'active' }));
    vi.stubGlobal('fetch', fetchMock);
    await currentCheckout();
    await currentCheckout();
    await currentCheckout();
    expect(refreshCalls).toBe(1);
  });
});
