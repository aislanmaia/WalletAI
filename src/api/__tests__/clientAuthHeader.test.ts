// @vitest-environment jsdom
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import apiClient from '../client';
import { clearSession, sessionHttp } from '../session';

const failWith401 = (config: InternalAxiosRequestConfig) =>
  Promise.reject(new AxiosError('unauthorized', 'ERR_BAD_REQUEST', config, null, { status: 401, statusText: '', headers: {}, config, data: {} }));

const originalSessionAdapter = sessionHttp.defaults.adapter;

describe('apiClient auth interceptors', () => {
  beforeEach(() => localStorage.setItem('auth_token', 'current'));
  afterEach(() => { sessionHttp.defaults.adapter = originalSessionAdapter; clearSession(); localStorage.clear(); vi.restoreAllMocks(); });

  it('adds the stored token when the request has no Authorization', async () => {
    let seen: unknown;
    await apiClient.get('/x', { adapter: async (config) => { seen = config.headers.Authorization; return { data: {}, status: 200, statusText: '', headers: {}, config }; } });
    expect(seen).toBe('Bearer current');
  });

  it('keeps an Authorization already on the request (logout DELETE carries the token of who left)', async () => {
    let seen: unknown;
    await apiClient.get('/x', { headers: { Authorization: 'Bearer previous' }, adapter: async (config) => { seen = config.headers.Authorization; return { data: {}, status: 200, statusText: '', headers: {}, config }; } });
    expect(seen).toBe('Bearer previous');
  });

  it('a 401 normally ends the session (legacy token: the refresh finds no cookie and is refused)', async () => {
    sessionHttp.defaults.adapter = failWith401;
    const onExpired = vi.fn();
    window.addEventListener('fincla:auth-expired', onExpired);
    await expect(apiClient.get('/x', { adapter: failWith401 })).rejects.toBeTruthy();
    window.removeEventListener('fincla:auth-expired', onExpired);
    expect(onExpired).toHaveBeenCalledOnce();
    expect(localStorage.getItem('auth_token')).toBeNull();
  });

  it('a 401 on a skipAuthExpired request does not announce an expired session nor touch the token', async () => {
    const onExpired = vi.fn();
    window.addEventListener('fincla:auth-expired', onExpired);
    await expect(apiClient.get('/x', { adapter: failWith401, skipAuthExpired: true })).rejects.toBeTruthy();
    window.removeEventListener('fincla:auth-expired', onExpired);
    expect(onExpired).not.toHaveBeenCalled();
    expect(localStorage.getItem('auth_token')).toBe('current');
  });
});
