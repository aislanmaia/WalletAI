// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { updateMyProfile } from "../../../api/auth";
import { confirmOrganizationTimezone, getOrganization, updateOrganizationTimezone } from "../../../api/organizations";
import { ActiveOrganizationProvider, useActiveOrganization } from "../ActiveOrganizationProvider.jsx";
import { useMinuteClock } from "../useMinuteClock.js";
import { useOrganizationTimezoneActions } from "../useOrganizationTimezoneActions.js";
import { useUserTimezone } from "../useUserTimezone.js";
import { useUserToday } from "../useUserToday.js";

vi.mock("../../../api/auth", () => ({ updateMyProfile: vi.fn() }));
vi.mock("../../../api/organizations", () => ({ getOrganization: vi.fn(), updateOrganizationTimezone: vi.fn(), confirmOrganizationTimezone: vi.fn() }));

const org = (over = {}) => ({ id: "org-a", name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: false, today: "2026-12-12", ...over });
const httpError = (status) => Object.assign(new Error(`http ${status}`), { response: { status, data: {} } });

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-12T15:00:00Z")); vi.mocked(getOrganization).mockReset(); vi.mocked(updateMyProfile).mockReset(); vi.mocked(updateOrganizationTimezone).mockReset(); vi.mocked(confirmOrganizationTimezone).mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

/** Provedor com a sessão mínima: o usuário vive num estado, como o `useSession` do App. */
function withSession(initialUser, initialOrg = org()) {
  vi.mocked(getOrganization).mockResolvedValue(initialOrg);
  return ({ children }) => {
    const [user, setUser] = useState(initialUser);
    return (
      <ActiveOrganizationProvider organizationId="org-a" initialOrganization={initialOrg} user={user} onUserChange={(next) => setUser((current) => ({ ...current, ...next }))}>
        {children}
      </ActiveOrganizationProvider>
    );
  };
}

describe("useMinuteClock (F-F7)", () => {
  it("ticks at the minute turn: 09:32:59 -> 09:33:00", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-12T12:32:59.000Z"));
    const { result } = renderHook(() => useMinuteClock());
    expect(result.current.getUTCMinutes()).toBe(32);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_100); });
    expect(result.current.getUTCMinutes()).toBe(33);
  });
  it("does not tick while the tab is hidden and updates on return", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-12T12:32:10.000Z"));
    const { result } = renderHook(() => useMinuteClock());
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60_000); });
    expect(result.current.getUTCMinutes()).toBe(32);
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(result.current.getUTCMinutes()).toBe(37);
  });
});

describe("useUserToday", () => {
  it("a Tokyo member at T22 in an SP organization sees 2026-12-13", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-13T01:00:00Z"));
    const { result } = renderHook(() => useUserToday(), { wrapper: withSession({ id: "u", timezone: "Asia/Tokyo" }) });
    expect(result.current).toBe("2026-12-13");
  });
  it("without own zone it follows the organization: 2026-12-12", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-13T01:00:00Z"));
    const { result } = renderHook(() => useUserToday(), { wrapper: withSession({ id: "u", timezone: null }) });
    expect(result.current).toBe("2026-12-12");
  });
});

describe("useUserTimezone", () => {
  it("PATCHes /users/me and the session shows the answer", async () => {
    vi.mocked(updateMyProfile).mockResolvedValue({ id: "u", timezone: "Asia/Tokyo" });
    const { result } = renderHook(() => useUserTimezone(), { wrapper: withSession({ id: "u", timezone: null }) });
    expect(result.current.timezone).toBeNull();
    let outcome;
    await act(async () => { outcome = await result.current.save("Asia/Tokyo"); });
    expect(updateMyProfile).toHaveBeenCalledWith({ timezone: "Asia/Tokyo" });
    expect(outcome.ok).toBe(true);
    expect(result.current.timezone).toBe("Asia/Tokyo");
    expect(result.current.saving).toBe(false);
  });
  it("saves null to go back to the organization's", async () => {
    vi.mocked(updateMyProfile).mockResolvedValue({ id: "u", timezone: null });
    const { result } = renderHook(() => useUserTimezone(), { wrapper: withSession({ id: "u", timezone: "Asia/Tokyo" }) });
    await act(async () => { await result.current.save(null); });
    expect(updateMyProfile).toHaveBeenCalledWith({ timezone: null });
    expect(result.current.timezone).toBeNull();
  });
  it("keeps the old zone and exposes the error when the PATCH fails", async () => {
    vi.mocked(updateMyProfile).mockRejectedValue(httpError(422));
    const { result } = renderHook(() => useUserTimezone(), { wrapper: withSession({ id: "u", timezone: "Asia/Tokyo" }) });
    let outcome;
    await act(async () => { outcome = await result.current.save("Mars/Olympus"); });
    expect(outcome.ok).toBe(false);
    expect(result.current.timezone).toBe("Asia/Tokyo");
    expect(result.current.error).toBeTruthy();
  });
});

describe("useOrganizationTimezoneActions", () => {
  // The login-seeded organization is "loading" until the first read; the actions need the real one.
  const setup = async () => {
    const hook = renderHook(() => ({ actions: useOrganizationTimezoneActions(), active: useActiveOrganization() }), { wrapper: withSession({ id: "u", timezone: null }) });
    await waitFor(() => expect(hook.result.current.active.organization).not.toBeNull());
    return hook;
  };

  it("change: success hands the organization to the provider, so `today` is new everywhere", async () => {
    vi.mocked(updateOrganizationTimezone).mockResolvedValue(org({ timezone: "Asia/Tokyo", timezone_confirmed: true, today: "2026-12-13" }));
    const { result } = await setup();
    let outcome;
    await act(async () => { outcome = await result.current.actions.change("Asia/Tokyo"); });
    expect(updateOrganizationTimezone).toHaveBeenCalledWith("org-a", "Asia/Tokyo");
    expect(outcome.ok).toBe(true);
    expect(result.current.active.organization).toMatchObject({ timezone: "Asia/Tokyo", today: "2026-12-13" });
  });

  it("undo: PATCHes back to the zone from before the change and the provider follows", async () => {
    vi.mocked(updateOrganizationTimezone)
      .mockResolvedValueOnce(org({ timezone: "Asia/Tokyo", today: "2026-12-13" }))
      .mockResolvedValueOnce(org({ timezone: "America/Sao_Paulo", today: "2026-12-12" }));
    const { result } = await setup();
    await act(async () => { await result.current.actions.change("Asia/Tokyo"); });
    await act(async () => { await result.current.actions.undoLastChange(); });
    expect(updateOrganizationTimezone).toHaveBeenLastCalledWith("org-a", "America/Sao_Paulo");
    expect(result.current.active.organization).toMatchObject({ timezone: "America/Sao_Paulo", today: "2026-12-12" });
  });

  it("undo with nothing to undo does not call the API", async () => {
    const { result } = await setup();
    let outcome;
    await act(async () => { outcome = await result.current.actions.undoLastChange(); });
    expect(outcome).toMatchObject({ ok: false, kind: "nothing-to-undo" });
    expect(updateOrganizationTimezone).not.toHaveBeenCalled();
  });

  it("confirm: success replaces; 409 re-reads the organization and returns a typed `conflict` with the fresh one", async () => {
    vi.mocked(confirmOrganizationTimezone).mockRejectedValue(httpError(409));
    const { result } = await setup();
    vi.mocked(getOrganization).mockResolvedValue(org({ timezone: "America/New_York", timezone_confirmed: true }));
    let outcome;
    await act(async () => { outcome = await result.current.actions.confirm("America/Sao_Paulo"); });
    expect(confirmOrganizationTimezone).toHaveBeenCalledWith("org-a", "America/Sao_Paulo");
    expect(outcome).toMatchObject({ ok: false, kind: "conflict" });
    expect(outcome.organization.timezone).toBe("America/New_York");
    await waitFor(() => expect(result.current.active.organization.timezone).toBe("America/New_York"));
  });

  it("maps 403, 422 and network failures to typed results and never throws", async () => {
    const { result } = await setup();
    for (const [failure, kind] of [[httpError(403), "forbidden"], [httpError(422), "invalid"], [httpError(500), "unavailable"], [new Error("Network Error"), "unavailable"]]) {
      vi.mocked(updateOrganizationTimezone).mockRejectedValueOnce(failure);
      let outcome;
      await act(async () => { outcome = await result.current.actions.change("Asia/Tokyo"); });
      expect(outcome).toMatchObject({ ok: false, kind });
    }
    expect(result.current.active.organization.timezone).toBe("America/Sao_Paulo");
  });

  it("an answer that arrives after switching organizations is not shown", async () => {
    let finish;
    vi.mocked(updateOrganizationTimezone).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    vi.mocked(getOrganization).mockResolvedValue(org());
    function Wrapper({ children }) {
      const [id, setId] = useState("org-a");
      globalThis.__switch = setId;
      return <ActiveOrganizationProvider organizationId={id} initialOrganization={id === "org-a" ? org() : null}>{children}</ActiveOrganizationProvider>;
    }
    const { result } = renderHook(() => ({ actions: useOrganizationTimezoneActions(), active: useActiveOrganization() }), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.active.organization).not.toBeNull());
    let pending;
    act(() => { pending = result.current.actions.change("Asia/Tokyo"); });
    vi.mocked(getOrganization).mockResolvedValue(org({ id: "org-b", today: "2026-12-20" }));
    await act(async () => { globalThis.__switch("org-b"); });
    await act(async () => { finish(org({ timezone: "Asia/Tokyo", today: "2026-12-13" })); await pending; });
    expect(result.current.active.organization).toMatchObject({ id: "org-b", timezone: "America/Sao_Paulo" });
  });

  it("a 409 that arrives after the active organization changed is discarded: no re-read, no state change, a `stale` result", async () => {
    let fail;
    vi.mocked(confirmOrganizationTimezone).mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    vi.mocked(getOrganization).mockResolvedValue(org());
    function Wrapper({ children }) {
      const [id, setId] = useState("org-a");
      globalThis.__switch = setId;
      return <ActiveOrganizationProvider organizationId={id} initialOrganization={id === "org-a" ? org() : null}>{children}</ActiveOrganizationProvider>;
    }
    const { result } = renderHook(() => ({ actions: useOrganizationTimezoneActions(), active: useActiveOrganization() }), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.active.organization).not.toBeNull());
    let pending;
    act(() => { pending = result.current.actions.confirm("America/Sao_Paulo"); });
    vi.mocked(getOrganization).mockResolvedValue(org({ id: "org-b", name: "B", today: "2026-12-20" }));
    await act(async () => { globalThis.__switch("org-b"); });
    const readsBefore = vi.mocked(getOrganization).mock.calls.length;
    let outcome;
    await act(async () => { fail(httpError(409)); outcome = await pending; });
    expect(outcome).toEqual({ ok: false, kind: "stale" });
    expect(vi.mocked(getOrganization).mock.calls.length).toBe(readsBefore);
    expect(result.current.active.organization).toMatchObject({ id: "org-b" });
  });

  it("a success that arrives after the switch is not remembered for Desfazer", async () => {
    let finish;
    vi.mocked(updateOrganizationTimezone).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    vi.mocked(getOrganization).mockResolvedValue(org());
    function Wrapper({ children }) {
      const [id, setId] = useState("org-a");
      globalThis.__switch = setId;
      return <ActiveOrganizationProvider organizationId={id} initialOrganization={id === "org-a" ? org() : null}>{children}</ActiveOrganizationProvider>;
    }
    const { result } = renderHook(() => ({ actions: useOrganizationTimezoneActions(), active: useActiveOrganization() }), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.active.organization).not.toBeNull());
    let pending;
    act(() => { pending = result.current.actions.change("Asia/Tokyo"); });
    vi.mocked(getOrganization).mockResolvedValue(org({ id: "org-b" }));
    await act(async () => { globalThis.__switch("org-b"); });
    await act(async () => { finish(org({ timezone: "Asia/Tokyo" })); await pending; });
    let undo;
    await act(async () => { undo = await result.current.actions.undoLastChange(); });
    expect(undo).toMatchObject({ ok: false, kind: "nothing-to-undo" });
  });
});
