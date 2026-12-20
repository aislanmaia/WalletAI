import { beforeEach, describe, expect, it, vi } from 'vitest';

import apiClient from '../client';
import { getPushBadge, getPushConfig, getPushPreferences, registerPushSubscription, removePushSubscription, updatePushPreferences } from '../push';

vi.mock('../client', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

describe('push API client', () => {
  beforeEach(() => {
    vi.mocked(apiClient.get).mockReset();
    vi.mocked(apiClient.post).mockReset();
    vi.mocked(apiClient.put).mockReset();
    vi.mocked(apiClient.delete).mockReset();
  });

  it('getPushConfig normalizes the response', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { enabled: true, vapid_public_key: 'K' } });
    expect(await getPushConfig()).toEqual({ enabled: true, vapid_public_key: 'K' });
    expect(apiClient.get).toHaveBeenCalledWith('/push/config');
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: {} });
    expect(await getPushConfig()).toEqual({ enabled: false, vapid_public_key: null });
  });

  it('registerPushSubscription posts the body', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { id: 'x' } });
    const body = { endpoint: 'e', keys: { p256dh: 'p', auth: 'a' }, user_agent: 'ua' };
    expect(await registerPushSubscription(body)).toEqual({ id: 'x' });
    expect(apiClient.post).toHaveBeenCalledWith('/push/subscriptions', body);
  });

  it('removePushSubscription sends the endpoint as body and an explicit token when given', async () => {
    vi.mocked(apiClient.delete).mockResolvedValue({ data: undefined });
    await removePushSubscription('e');
    expect(apiClient.delete).toHaveBeenLastCalledWith('/push/subscriptions', { data: { endpoint: 'e' } });
    await removePushSubscription('e', { token: 't' });
    expect(apiClient.delete).toHaveBeenLastCalledWith('/push/subscriptions', { data: { endpoint: 'e' }, headers: { Authorization: 'Bearer t' }, skipAuthExpired: true });
  });

  it('getPushBadge clamps to a non negative integer', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { count: 4 } });
    expect(await getPushBadge()).toEqual({ count: 4 });
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { count: null } });
    expect(await getPushBadge()).toEqual({ count: 0 });
  });

  describe('push preferences', () => {
    const NINE = {
      invoice: true, recurring_due: true, budget: true, goal: true, debt: true, weekly_summary: true, idle: true,
      investment_maturity: true, investment_check: false,
    };

    it('reads the nine keys of the production contract', async () => {
      vi.mocked(apiClient.get).mockResolvedValueOnce({ data: NINE });
      expect(await getPushPreferences()).toEqual(NINE);
      expect(apiClient.get).toHaveBeenCalledWith('/push/preferences');
    });

    it.each(['investment_maturity', 'investment_check'])('rejects a response missing %s (the section stays hidden)', async (key) => {
      const body: Record<string, boolean> = { ...NINE };
      delete body[key];
      vi.mocked(apiClient.get).mockResolvedValueOnce({ data: body });
      await expect(getPushPreferences()).rejects.toThrow(`Invalid push preferences: ${key}`);
    });

    it('reads normally when the server sends extra keys, and drops them', async () => {
      vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { ...NINE, advisor_suggestion: true, has_consultant: false } });
      const prefs = await getPushPreferences();
      expect(prefs).toEqual(NINE);
      expect(prefs).not.toHaveProperty('has_consultant');
      expect(prefs).not.toHaveProperty('advisor_suggestion');
    });

    it('PUT sends exactly the patch it was given and parses the full answer', async () => {
      vi.mocked(apiClient.put).mockResolvedValueOnce({ data: { ...NINE, investment_maturity: false, has_consultant: true } });
      const saved = await updatePushPreferences({ investment_maturity: false });
      expect(apiClient.put).toHaveBeenCalledWith('/push/preferences', { investment_maturity: false });
      expect(saved).toEqual({ ...NINE, investment_maturity: false });
    });
  });
});
