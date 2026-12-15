import { describe, expect, it, vi } from "vitest";

import { createSyncThrottle, getPushSupport, subscribe, subscriptionMatchesKey, syncOnStart, teardownPushOnLogout, unsubscribe, urlBase64ToUint8Array } from "../push.js";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
const full = { userAgent: ANDROID, hasServiceWorker: true, hasPushManager: true, hasNotification: true, permission: "default" };

function makeDeps({ owner = { value: "user-1" }, env = full, config = { enabled: true, vapid_public_key: "AQAB" }, existing = null, permission = "granted" } = {}) {
  const created = { options: { applicationServerKey: new Uint8Array([1, 0, 1]).buffer }, endpoint: "https://push.example/1", toJSON: () => ({ keys: { p256dh: "P", auth: "A" } }), unsubscribe: vi.fn().mockResolvedValue(true) };
  const pushManager = { getSubscription: vi.fn().mockResolvedValue(existing), subscribe: vi.fn().mockResolvedValue(created) };
  const api = {
    getPushConfig: vi.fn().mockResolvedValue(config),
    registerPushSubscription: vi.fn().mockResolvedValue({ id: "1" }),
    removePushSubscription: vi.fn().mockResolvedValue(undefined),
    getPushBadge: vi.fn().mockResolvedValue({ count: 2 }),
  };
  return { env, api, pushManager, created, requestPermission: vi.fn().mockResolvedValue(permission), getRegistration: async () => ({ pushManager }), setBadge: vi.fn().mockResolvedValue(undefined), getToken: () => "tok", getUserId: () => "user-1", owner, getOwner: () => owner.value, setOwner: vi.fn((id) => { owner.value = id; }), rememberDevice: vi.fn().mockResolvedValue(undefined), forgetDevice: vi.fn().mockResolvedValue(undefined) };
}

describe("device memory for the service worker", () => {
  it("subscribe remembers the registered subscription and its VAPID key", async () => {
    const d = makeDeps({ owner: { value: null }, env: { ...full, permission: "default" } });
    await subscribe(null, d);
    expect(d.rememberDevice).toHaveBeenCalledWith(d.created, "AQAB");
  });
  it("syncOnStart remembers what it re-registered", async () => {
    const d = makeDeps({ env: { ...full, permission: "granted" } });
    expect(await syncOnStart(d)).toBe(true);
    expect(d.rememberDevice).toHaveBeenCalledWith(d.created, "AQAB");
  });
  it("unsubscribe forgets it", async () => {
    const existing = { endpoint: "https://push.example/1", unsubscribe: vi.fn().mockResolvedValue(true) };
    const d = makeDeps({ existing });
    await unsubscribe(d);
    expect(d.forgetDevice).toHaveBeenCalled();
  });
});

describe("getPushSupport", () => {
  it("is available with everything present", () => expect(getPushSupport(full)).toBe("available"));
  it("is unsupported without PushManager, service worker or Notification", () => {
    expect(getPushSupport({ ...full, hasPushManager: false })).toBe("unsupported");
    expect(getPushSupport({ ...full, hasServiceWorker: false })).toBe("unsupported");
    expect(getPushSupport({ ...full, hasNotification: false })).toBe("unsupported");
    expect(getPushSupport({})).toBe("unsupported");
  });
  it("is denied when the permission was denied", () => expect(getPushSupport({ ...full, permission: "denied" })).toBe("denied"));
  it("needs install on iPhone outside the home screen app, even without PushManager", () => {
    expect(getPushSupport({ ...full, userAgent: IPHONE, hasPushManager: false })).toBe("ios-needs-install");
  });
  it("is available on iPhone once installed", () => {
    expect(getPushSupport({ ...full, userAgent: IPHONE, navStandalone: true })).toBe("available");
    expect(getPushSupport({ ...full, userAgent: IPHONE, displayModeStandalone: true, permission: "denied" })).toBe("denied");
  });
});

describe("urlBase64ToUint8Array", () => {
  it("converts base64url without padding", () => {
    expect(Array.from(urlBase64ToUint8Array("-_8"))).toEqual([251, 255]);
    expect(Array.from(urlBase64ToUint8Array("AQAB"))).toEqual([1, 0, 1]);
  });
});

describe("subscribe", () => {
  it("asks permission, subscribes with the converted key and posts to the backend", async () => {
    const d = makeDeps();
    expect(await subscribe(null, d)).toEqual({ status: "subscribed" });
    expect(d.requestPermission).toHaveBeenCalledOnce();
    const arg = d.pushManager.subscribe.mock.calls[0][0];
    expect(arg.userVisibleOnly).toBe(true);
    expect(Array.from(arg.applicationServerKey)).toEqual([1, 0, 1]);
    expect(d.api.registerPushSubscription).toHaveBeenCalledWith({ endpoint: "https://push.example/1", keys: { p256dh: "P", auth: "A" }, user_agent: ANDROID });
  });
  it("records the logged user as owner of the subscription", async () => {
    const d = makeDeps({ owner: { value: null } });
    await subscribe(null, d);
    expect(d.owner.value).toBe("user-1");
  });
  it("returns denied and does not subscribe when the person refuses", async () => {
    const d = makeDeps({ permission: "denied" });
    expect(await subscribe(null, d)).toEqual({ status: "denied" });
    expect(d.pushManager.subscribe).not.toHaveBeenCalled();
    expect(d.api.registerPushSubscription).not.toHaveBeenCalled();
  });
  it("does not register when the prompt is dismissed", async () => {
    const d = makeDeps({ permission: "default" });
    expect(await subscribe(null, d)).toEqual({ status: "dismissed" });
    expect(d.api.registerPushSubscription).not.toHaveBeenCalled();
  });
  it("reports disabled (after the prompt) when the fetched config says the backend is off", async () => {
    const d = makeDeps({ config: { enabled: false, vapid_public_key: null } });
    expect(await subscribe(null, d)).toEqual({ status: "disabled" });
    expect(d.pushManager.subscribe).not.toHaveBeenCalled();
  });
  it("reports error instead of throwing when the backend fails", async () => {
    const d = makeDeps();
    d.api.registerPushSubscription.mockRejectedValue(new Error("boom"));
    expect(await subscribe(null, d)).toEqual({ status: "error" });
  });
});

describe("subscribe — ordering and config", () => {
  it("asks for permission BEFORE any network call when no config is passed", async () => {
    const d = makeDeps();
    await subscribe(null, d);
    expect(d.requestPermission.mock.invocationCallOrder[0]).toBeLessThan(d.api.getPushConfig.mock.invocationCallOrder[0]);
  });
  it("uses the config passed in and never fetches /config", async () => {
    const d = makeDeps();
    expect(await subscribe({ enabled: true, vapid_public_key: "AQAB" }, d)).toEqual({ status: "subscribed" });
    expect(d.api.getPushConfig).not.toHaveBeenCalled();
  });
  it("does not prompt when the passed config says disabled", async () => {
    const d = makeDeps();
    expect(await subscribe({ enabled: false, vapid_public_key: null }, d)).toEqual({ status: "disabled" });
    expect(d.requestPermission).not.toHaveBeenCalled();
  });
  it("reuses an existing subscription made with the current key", async () => {
    const d = makeDeps();
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    await subscribe(null, d);
    expect(d.pushManager.subscribe).not.toHaveBeenCalled();
    expect(d.created.unsubscribe).not.toHaveBeenCalled();
  });
  it("drops an existing subscription made with another VAPID key and subscribes again", async () => {
    const d = makeDeps({ config: { enabled: true, vapid_public_key: "-_8" } });
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    expect(await subscribe(null, d)).toEqual({ status: "subscribed" });
    expect(d.created.unsubscribe).toHaveBeenCalled();
    expect(d.pushManager.subscribe).toHaveBeenCalled();
  });
});

describe("subscriptionMatchesKey", () => {
  it("compares the bytes; unknown key counts as a match", () => {
    expect(subscriptionMatchesKey({ options: { applicationServerKey: new Uint8Array([1, 0, 1]).buffer } }, "AQAB")).toBe(true);
    expect(subscriptionMatchesKey({ options: { applicationServerKey: new Uint8Array([1, 0, 2]).buffer } }, "AQAB")).toBe(false);
    expect(subscriptionMatchesKey({ options: { applicationServerKey: new Uint8Array([1]).buffer } }, "AQAB")).toBe(false);
    expect(subscriptionMatchesKey({ options: {} }, "AQAB")).toBe(true);
  });
});

describe("unsubscribe", () => {
  it("deletes on the backend and unsubscribes the browser", async () => {
    const d = makeDeps();
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    expect(await unsubscribe(d, { token: "t" })).toEqual({ browser: true, backend: true, ok: true });
    expect(d.api.removePushSubscription).toHaveBeenCalledWith("https://push.example/1", { token: "t" });
    expect(d.created.unsubscribe).toHaveBeenCalled();
  });
  it("still unsubscribes the browser when the backend call fails", async () => {
    const d = makeDeps();
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    d.api.removePushSubscription.mockRejectedValue(new Error("offline"));
    expect(await unsubscribe(d)).toEqual({ browser: true, backend: false, ok: false });
    expect(d.created.unsubscribe).toHaveBeenCalled();
  });
  it("reports browser and backend failures separately", async () => {
    const d = makeDeps();
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    d.created.unsubscribe.mockRejectedValue(new Error("x"));
    expect(await unsubscribe(d)).toEqual({ browser: false, backend: true, ok: false });
    expect(d.setBadge).not.toHaveBeenCalled();
  });
  it("clears the badge and the owner after a successful unsubscribe", async () => {
    const d = makeDeps();
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    await unsubscribe(d);
    expect(d.setBadge).toHaveBeenCalledWith(0);
    expect(d.owner.value).toBeNull();
  });
  it("skipBackend never calls the backend", async () => {
    const d = makeDeps();
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    expect(await unsubscribe(d, { skipBackend: true })).toEqual({ browser: true, backend: true, ok: true });
    expect(d.api.removePushSubscription).not.toHaveBeenCalled();
  });
  it("is a no-op without subscription", async () => {
    const d = makeDeps();
    expect((await unsubscribe(d)).ok).toBe(true);
    expect(d.api.removePushSubscription).not.toHaveBeenCalled();
  });
});

describe("teardownPushOnLogout", () => {
  it("unsubscribes with the token read up front and clears the badge", async () => {
    const d = makeDeps();
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    await teardownPushOnLogout(d);
    expect(d.api.removePushSubscription).toHaveBeenCalledWith("https://push.example/1", { token: "tok" });
    expect(d.setBadge).toHaveBeenCalledWith(0);
  });
  it("without a token (expired session) unsubscribes the browser but does not call the backend", async () => {
    const d = makeDeps();
    d.getToken = () => null;
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    await teardownPushOnLogout(d);
    expect(d.api.removePushSubscription).not.toHaveBeenCalled();
    expect(d.created.unsubscribe).toHaveBeenCalled();
    expect(d.setBadge).toHaveBeenCalledWith(0);
  });
  it("never rejects, even if everything fails", async () => {
    const d = makeDeps();
    d.getRegistration = async () => { throw new Error("x"); };
    d.setBadge.mockRejectedValue(new Error("y"));
    await expect(teardownPushOnLogout(d)).resolves.toBeUndefined();
  });
  it("does nothing on an unsupported browser", async () => {
    const d = makeDeps({ env: {} });
    await teardownPushOnLogout(d);
    expect(d.setBadge).not.toHaveBeenCalled();
  });
});

describe("syncOnStart", () => {
  const granted = { ...full, permission: "granted" };
  it("clears the badge and does not call the backend when notices were never turned on here", async () => {
    const d = makeDeps({ env: granted, owner: { value: null } });
    expect(await syncOnStart(d)).toBe(false);
    expect(d.setBadge).toHaveBeenCalledWith(0);
    expect(d.api.getPushConfig).not.toHaveBeenCalled();
    expect(d.pushManager.subscribe).not.toHaveBeenCalled();
    expect(d.api.registerPushSubscription).not.toHaveBeenCalled();
  });
  it("resubscribes and re-posts when the browser lost the subscription this user turned on", async () => {
    const d = makeDeps({ env: granted });
    expect(await syncOnStart(d)).toBe(true);
    const arg = d.pushManager.subscribe.mock.calls[0][0];
    expect(arg.userVisibleOnly).toBe(true);
    expect(Array.from(arg.applicationServerKey)).toEqual([1, 0, 1]);
    expect(d.requestPermission).not.toHaveBeenCalled();
    expect(d.api.registerPushSubscription).toHaveBeenCalledOnce();
    expect(d.setBadge).toHaveBeenCalledWith(2);
  });
  it("does not resubscribe a lost subscription that belonged to another user", async () => {
    const d = makeDeps({ env: granted, owner: { value: "user-2" } });
    expect(await syncOnStart(d)).toBe(false);
    expect(d.pushManager.subscribe).not.toHaveBeenCalled();
    expect(d.api.registerPushSubscription).not.toHaveBeenCalled();
  });
  it.each([
    ["the backend is off", { enabled: false, vapid_public_key: null }],
    ["there is no key", { enabled: true, vapid_public_key: null }],
  ])("does not resubscribe a lost subscription when %s", async (_n, config) => {
    const d = makeDeps({ env: granted, config });
    expect(await syncOnStart(d)).toBe(false);
    expect(d.pushManager.subscribe).not.toHaveBeenCalled();
    expect(d.setBadge).toHaveBeenCalledWith(0);
  });
  it("does nothing without granted permission", async () => {
    const d = makeDeps({ env: full });
    expect(await syncOnStart(d)).toBe(false);
    expect(d.api.registerPushSubscription).not.toHaveBeenCalled();
  });
  it("does nothing when the backend is disabled", async () => {
    const d = makeDeps({ env: granted, config: { enabled: false, vapid_public_key: null } });
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    expect(await syncOnStart(d)).toBe(false);
    expect(d.api.registerPushSubscription).not.toHaveBeenCalled();
    expect(d.api.getPushBadge).not.toHaveBeenCalled();
    expect(d.setBadge).toHaveBeenCalledWith(0);
  });
  it("re-posts the subscription and updates the badge", async () => {
    const d = makeDeps({ env: granted });
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    expect(await syncOnStart(d)).toBe(true);
    expect(d.api.registerPushSubscription).toHaveBeenCalledOnce();
    expect(d.setBadge).toHaveBeenCalledWith(2);
  });
  it("removes a subscription made with an old VAPID key (backend + browser) and does not re-post", async () => {
    const d = makeDeps({ env: granted, config: { enabled: true, vapid_public_key: "-_8" } });
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    expect(await syncOnStart(d)).toBe(false);
    expect(d.api.removePushSubscription).toHaveBeenCalledWith("https://push.example/1", { token: undefined });
    expect(d.created.unsubscribe).toHaveBeenCalled();
    expect(d.api.registerPushSubscription).not.toHaveBeenCalled();
  });
  it.each([["another user", "user-2"], ["no recorded owner", null]])("unsubscribes (does not re-post) a subscription with %s", async (_n, owner) => {
    const d = makeDeps({ env: granted, owner: { value: owner } });
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    expect(await syncOnStart(d)).toBe(false);
    expect(d.created.unsubscribe).toHaveBeenCalled();
    expect(d.api.registerPushSubscription).not.toHaveBeenCalled();
    expect(d.owner.value).toBeNull();
  });
  it("does nothing without a logged user", async () => {
    const d = makeDeps({ env: granted });
    d.getUserId = () => null;
    expect(await syncOnStart(d)).toBe(false);
    expect(d.pushManager.getSubscription).not.toHaveBeenCalled();
  });
  it("swallows backend failures", async () => {
    const d = makeDeps({ env: granted });
    d.pushManager.getSubscription.mockResolvedValue(d.created);
    d.api.registerPushSubscription.mockRejectedValue(new Error("x"));
    expect(await syncOnStart(d)).toBe(false);
  });
});

describe("createSyncThrottle", () => {
  it("runs at most once per interval unless forced", async () => {
    let t = 1_000_000;
    const run = vi.fn().mockResolvedValue(true);
    const sync = createSyncThrottle(run, { now: () => t });
    await sync(false);
    t += 5 * 60 * 1000;
    await sync(false);
    expect(run).toHaveBeenCalledTimes(1);
    await sync(true);
    expect(run).toHaveBeenCalledTimes(2);
    t += 10 * 60 * 1000;
    await sync(false);
    expect(run).toHaveBeenCalledTimes(3);
  });
});
