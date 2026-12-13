import { describe, expect, it, vi } from "vitest";

import { PUSH_META_CACHE, forgetDevice, handleSubscriptionChange, rememberDevice } from "../pushRotation.js";

function fakeCaches() {
  const stores = new Map();
  return {
    stores,
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        put: async (url, res) => { store.set(url, await res.text()); },
        match: async (url) => (store.has(url) ? new Response(store.get(url)) : undefined),
      };
    },
    delete: async (name) => stores.delete(name),
  };
}

const sub = (endpoint, auth, p256dh = "P") => ({ endpoint, toJSON: () => ({ endpoint, keys: { p256dh, auth } }) });

function deps({ caches = fakeCaches(), current = null, created = sub("https://fcm.googleapis.com/new", "auth-new"), ok = true } = {}) {
  return {
    caches,
    pushManager: { getSubscription: vi.fn().mockResolvedValue(current), subscribe: vi.fn().mockResolvedValue(created) },
    fetch: vi.fn().mockResolvedValue({ ok }),
    apiBase: "https://api.test/v1",
    toKey: vi.fn(() => new Uint8Array([1, 2, 3])),
  };
}

const bodyOf = (d) => JSON.parse(d.fetch.mock.calls[0][1].body);

describe("handleSubscriptionChange", () => {
  it("without oldSubscription (Chrome), proves the device with the remembered secret and resubscribes with the remembered key", async () => {
    const d = deps();
    await rememberDevice(sub("https://fcm.googleapis.com/old", "auth-old"), "VAPID", d.caches);
    expect(await handleSubscriptionChange({}, d)).toBe(true);
    expect(d.toKey).toHaveBeenCalledWith("VAPID");
    expect(d.pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: new Uint8Array([1, 2, 3]) });
    expect(d.fetch.mock.calls[0][0]).toBe("https://api.test/v1/push/subscriptions/rotate");
    expect(bodyOf(d)).toEqual({
      old_endpoint: "https://fcm.googleapis.com/old",
      old_auth: "auth-old",
      endpoint: "https://fcm.googleapis.com/new",
      keys: { p256dh: "P", auth: "auth-new" },
    });
  });

  it("then remembers the new one, so the next swap works too", async () => {
    const d = deps();
    await rememberDevice(sub("https://fcm.googleapis.com/old", "auth-old"), "VAPID", d.caches);
    await handleSubscriptionChange({}, d);
    const next = deps({ caches: d.caches, created: sub("https://fcm.googleapis.com/newer", "auth-newer") });
    expect(await handleSubscriptionChange({}, next)).toBe(true);
    expect(bodyOf(next)).toMatchObject({ old_endpoint: "https://fcm.googleapis.com/new", old_auth: "auth-new" });
  });

  it("uses the subscriptions the event brings when it has them", async () => {
    const d = deps();
    const event = { oldSubscription: sub("https://fcm.googleapis.com/o", "a-o"), newSubscription: sub("https://fcm.googleapis.com/n", "a-n") };
    expect(await handleSubscriptionChange(event, d)).toBe(true);
    expect(d.pushManager.subscribe).not.toHaveBeenCalled();
    expect(bodyOf(d)).toMatchObject({ old_endpoint: "https://fcm.googleapis.com/o", old_auth: "a-o", endpoint: "https://fcm.googleapis.com/n" });
  });

  it("with nothing remembered, keeps the key the old subscription carried, so the next swap can resubscribe", async () => {
    const d = deps();
    const old = { ...sub("https://fcm.googleapis.com/o", "a-o"), options: { applicationServerKey: new Uint8Array([1, 0, 1]).buffer } };
    expect(await handleSubscriptionChange({ oldSubscription: old, newSubscription: sub("https://fcm.googleapis.com/n", "a-n") }, d)).toBe(true);
    const next = deps({ caches: d.caches });
    expect(await handleSubscriptionChange({}, next)).toBe(true);
    expect(next.toKey).toHaveBeenCalledWith("AQAB");
  });

  it("reuses a subscription the browser already holds instead of creating another", async () => {
    const d = deps({ current: sub("https://fcm.googleapis.com/held", "a-h") });
    await rememberDevice(sub("https://fcm.googleapis.com/old", "auth-old"), "VAPID", d.caches);
    expect(await handleSubscriptionChange({}, d)).toBe(true);
    expect(d.pushManager.subscribe).not.toHaveBeenCalled();
    expect(bodyOf(d).endpoint).toBe("https://fcm.googleapis.com/held");
  });

  it("does nothing when notices were never turned on here (nothing remembered)", async () => {
    const d = deps();
    expect(await handleSubscriptionChange({}, d)).toBe(false);
    expect(d.fetch).not.toHaveBeenCalled();
    expect(d.pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("does nothing after the person turned notices off", async () => {
    const d = deps();
    await rememberDevice(sub("https://fcm.googleapis.com/old", "auth-old"), "VAPID", d.caches);
    await forgetDevice(d.caches);
    expect(d.caches.stores.has(PUSH_META_CACHE)).toBe(false);
    expect(await handleSubscriptionChange({}, d)).toBe(false);
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it("keeps the old record when the backend refuses, and never throws", async () => {
    const d = deps({ ok: false });
    await rememberDevice(sub("https://fcm.googleapis.com/old", "auth-old"), "VAPID", d.caches);
    expect(await handleSubscriptionChange({}, d)).toBe(false);
    const retry = deps({ caches: d.caches });
    await handleSubscriptionChange({}, retry);
    expect(bodyOf(retry).old_endpoint).toBe("https://fcm.googleapis.com/old");
    const broken = deps({ caches: d.caches });
    broken.fetch.mockRejectedValue(new Error("offline"));
    expect(await handleSubscriptionChange({}, broken)).toBe(false);
  });
});
