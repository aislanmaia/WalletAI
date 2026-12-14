// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BRUNO, CAMILA, CARD_ID, PERSONAL, createFakeServer, openApp, setWidth, viewing } from "../../clientView/__tests__/appClientViewHarness.jsx";
import { viewedClientStore } from "../../clientView/viewedClientStore.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/** The card detail frame, in the real app, with a client chosen: every request names the CLIENT's organization. */
let server;
beforeEach(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  window.localStorage.clear(); window.sessionStorage.clear(); viewedClientStore.clear();
  setWidth(1280);
  server = createFakeServer();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const idle = (ms = 300) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

describe("Card detail in the client's panel (R1)", () => {
  it.each([[CAMILA, BRUNO], [BRUNO, CAMILA]])("/cards/<id>/invoices/2026/11 asks for %s, never %s nor the personal organization", async (client, other) => {
    viewing(client);
    const app = await openApp("/dashboard");
    await waitFor(() => expect(server.naming(client).length).toBeGreaterThan(3));
    const before = server.requests.length;
    await app.go(`/cards/${CARD_ID}/invoices/2026/11`);
    await idle();
    const asked = server.requests.slice(before);
    expect(asked.filter((r) => r.text.includes(client)).length).toBeGreaterThan(0);
    expect(asked.some((r) => /\/invoices\/2026\/11/.test(r.url) && r.text.includes(client))).toBe(true);
    expect(asked.filter((r) => r.text.includes(PERSONAL) || r.text.includes(other))).toEqual([]);
    expect(app.path()).toBe(`/cards/${CARD_ID}/invoices/2026/11`);
  }, 60_000);
});
