import { describe, expect, it, vi } from "vitest";

import { buildNotification, focusOrOpen, resolveNotificationUrl } from "../pushPayload.js";

const ORIGIN = "https://app.fincla.com";

describe("buildNotification", () => {
  it("builds the notification from a valid JSON payload", () => {
    const { title, options, badge } = buildNotification(JSON.stringify({ title: "Fatura vence amanhã", body: "Nubank: R$ 100", url: "/cards", tag: "inv-1", badge: 3 }));
    expect(title).toBe("Fatura vence amanhã");
    expect(options).toMatchObject({ body: "Nubank: R$ 100", tag: "inv-1", renotify: true, icon: "/icon-192.png", badge: "/badge-96.png", data: { url: "/cards" } });
    expect(badge).toBe(3);
  });

  it("passes a same-origin icon path through and keeps the app icon otherwise", () => {
    expect(buildNotification('{"icon":"/push-icons/ana-192.png"}').options.icon).toBe("/push-icons/ana-192.png");
    for (const bad of ['"https://evil.test/x.png"', '"//evil.test/x.png"', '"javascript:1"', '""', "42", "null", '"/a b.png"']) {
      expect(buildNotification(`{"icon":${bad}}`).options.icon).toBe("/icon-192.png");
    }
    expect(buildNotification('{"title":"x"}').options.icon).toBe("/icon-192.png");
  });

  it.each([null, undefined, "", "not json", "[1]", "42"])("falls back to a generic notification for %j", (raw) => {
    const { title, options, badge } = buildNotification(raw);
    expect(title).toBe("Fincla");
    expect(options.data.url).toBe("/");
    expect(options.renotify).toBe(false);
    expect(options.body).toBe("Você tem um aviso no Fincla.");
    expect(badge).toBeNull();
  });

  it("keeps badge 0 (clears) and ignores a non numeric badge", () => {
    expect(buildNotification('{"badge":0}').badge).toBe(0);
    for (const bad of ['"x"', '"3"', "true", "-1", "null", "[]"]) expect(buildNotification(`{"badge":${bad}}`).badge).toBeNull();
  });
});

describe("resolveNotificationUrl", () => {
  it("keeps same-origin paths, query and hash", () => {
    expect(resolveNotificationUrl("/cards?x=1#a", ORIGIN)).toBe("/cards?x=1#a");
    expect(resolveNotificationUrl(`${ORIGIN}/dashboard`, ORIGIN)).toBe("/dashboard");
  });
  it("sends external, invalid or missing urls to the home", () => {
    expect(resolveNotificationUrl("https://evil.example/x", ORIGIN)).toBe("/");
    expect(resolveNotificationUrl("//evil.example/x", ORIGIN)).toBe("/");
    expect(resolveNotificationUrl(undefined, ORIGIN)).toBe("/");
    expect(resolveNotificationUrl("javascript:alert(1)", ORIGIN)).toBe("/");
  });
});

describe("focusOrOpen", () => {
  const win = (over = {}) => {
    const calls = [];
    return { url: `${ORIGIN}/dashboard`, calls, focus: vi.fn(async () => { calls.push("focus"); }), postMessage: vi.fn((m) => { calls.push(["post", m]); }), navigate: vi.fn(), ...over };
  };
  const clientsWith = (windows) => ({ matchAll: vi.fn().mockResolvedValue(windows), openWindow: vi.fn().mockResolvedValue(null) });

  it("focuses, then asks the app to navigate by message; never reloads nor opens another window", async () => {
    const w = win();
    const clients = clientsWith([w]);
    expect(await focusOrOpen(clients, "/cards", ORIGIN)).toBe("messaged");
    expect(w.calls).toEqual(["focus", ["post", { type: "fincla:navigate", url: "/cards" }]]);
    expect(w.navigate).not.toHaveBeenCalled();
    expect(clients.openWindow).not.toHaveBeenCalled();
    expect(clients.matchAll).toHaveBeenCalledWith({ type: "window", includeUncontrolled: true });
  });
  it("still messages the app when focus is refused", async () => {
    const w = win({ focus: vi.fn().mockRejectedValue(new Error("no")) });
    await focusOrOpen(clientsWith([w]), "/cards", ORIGIN);
    expect(w.postMessage).toHaveBeenCalled();
  });
  it("opens a window when there is no app window (other origins ignored)", async () => {
    const clients = clientsWith([win({ url: "https://other.example/x" })]);
    expect(await focusOrOpen(clients, "/cards", ORIGIN)).toBe("opened");
    expect(clients.openWindow).toHaveBeenCalledWith("/cards");
  });
});

describe("inlineNotificationImages", () => {
  const png = new Uint8Array([137, 80, 78, 71]).buffer;

  it("puts the icon and the badge inside the notification as data URLs", async () => {
    const { inlineNotificationImages } = await import("../pushPayload.js");
    const load = vi.fn(async () => ({ bytes: png, type: "image/png" }));
    const out = await inlineNotificationImages({ body: "b", icon: "/push-icons/ana-192.png", badge: "/badge-96.png" }, load);
    expect(load).toHaveBeenCalledWith("/push-icons/ana-192.png");
    expect(load).toHaveBeenCalledWith("/badge-96.png");
    expect(out).toEqual({ body: "b", icon: "data:image/png;base64,iVBORw==", badge: "data:image/png;base64,iVBORw==" });
  });

  it("keeps the original path when the image is not cached or loading fails", async () => {
    const { inlineNotificationImages } = await import("../pushPayload.js");
    const load = vi.fn(async (p) => {
      if (p === "/badge-96.png") throw new Error("boom");
      return null;
    });
    const out = await inlineNotificationImages({ icon: "/icon-192.png", badge: "/badge-96.png" }, load);
    expect(out).toEqual({ icon: "/icon-192.png", badge: "/badge-96.png" });
  });
});
