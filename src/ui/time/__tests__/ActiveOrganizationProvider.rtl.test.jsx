// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getOrganization } from "../../../api/organizations";
import { ActiveOrganizationProvider, useActiveOrganization } from "../ActiveOrganizationProvider.jsx";
import { useOrganizationToday } from "../useOrganizationToday.js";

vi.mock("../../../api/organizations", () => ({
  getOrganization: vi.fn(),
  updateOrganizationTimezone: vi.fn(),
  confirmOrganizationTimezone: vi.fn(),
}));

const org = (id, over = {}) => ({ id, name: id, timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12", ...over });
const deferred = () => { let resolve; let reject; const promise = new Promise((res, rej) => { resolve = res; reject = rej; }); return { promise, resolve, reject }; };

function setup(props) {
  const wrapper = ({ children, ...rest }) => <ActiveOrganizationProvider {...rest}>{children}</ActiveOrganizationProvider>;
  return renderHook(() => ({ active: useActiveOrganization(), today: useOrganizationToday() }), {
    wrapper: ({ children }) => wrapper({ children, ...props.current }),
  });
}

beforeEach(() => { getOrganization.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("F-H0 organization switch with a late answer", () => {
  it("discards the answer of A that arrives after the switch to B", async () => {
    const a = deferred();
    getOrganization.mockImplementation((id) => (id === "org-a" ? a.promise : Promise.resolve(org("org-b", { today: "2026-12-14" }))));
    const props = { current: { organizationId: "org-a" } };
    const { result, rerender } = setup(props);
    expect(result.current.today).toMatchObject({ today: null, status: "loading" });

    props.current = { organizationId: "org-b" };
    rerender();
    await waitFor(() => expect(result.current.today.today).toBe("2026-12-14"));

    await act(async () => { a.resolve(org("org-a", { today: "2026-12-30", timezone: "Asia/Tokyo" })); });
    expect(result.current.active.organization.id).toBe("org-b");
    expect(result.current.today).toMatchObject({ today: "2026-12-14", timezone: "America/Sao_Paulo" });
  });

  it("shows nothing of A in the render right after the switch", async () => {
    getOrganization.mockImplementation((id) => new Promise(() => { void id; }));
    const props = { current: { organizationId: "org-a", initialOrganization: org("org-a") } };
    const { result, rerender } = setup(props);
    expect(result.current.today.today).toBe("2026-12-12");
    props.current = { organizationId: "org-b" };
    rerender();
    expect(result.current.active.organization).toBeNull();
    expect(result.current.today).toMatchObject({ today: null, status: "loading" });
  });

  it("ignores an answer whose id is not the one asked for", async () => {
    getOrganization.mockResolvedValue(org("org-z"));
    const { result } = setup({ current: { organizationId: "org-a" } });
    await act(async () => {});
    expect(result.current.active.organization).toBeNull();
  });
});

describe("F-H1/F-H2 today never comes from the device", () => {
  it("is null with status loading until the organization arrives", async () => {
    const pending = deferred();
    getOrganization.mockReturnValue(pending.promise);
    const { result } = setup({ current: { organizationId: "org-a" } });
    expect(result.current.today).toEqual({ today: null, timezone: null, status: "loading" });
    await act(async () => { pending.resolve(org("org-a")); });
    expect(result.current.today).toEqual({ today: "2026-12-12", timezone: "America/Sao_Paulo", status: "ready" });
  });

  it("is null with status error when the read fails", async () => {
    getOrganization.mockRejectedValue(new Error("boom"));
    const { result } = setup({ current: { organizationId: "org-a" } });
    await waitFor(() => expect(result.current.active.status).toBe("error"));
    expect(result.current.today).toMatchObject({ today: null, status: "error" });
  });

  it("is null with status error when the organization has no `today` (old contract), whatever the device says", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-13T01:00:00Z"));
    const { today: _gone, ...old } = org("org-a");
    getOrganization.mockResolvedValue(old);
    const { result } = setup({ current: { organizationId: "org-a" } });
    await act(async () => {});
    expect(result.current.today).toEqual({ today: null, timezone: "America/Sao_Paulo", status: "error" });
  });

  it("keeps the last good organization when a later read fails", async () => {
    getOrganization.mockResolvedValueOnce(org("org-a")).mockRejectedValueOnce(new Error("offline"));
    const { result } = setup({ current: { organizationId: "org-a" } });
    await waitFor(() => expect(result.current.today.today).toBe("2026-12-12"));
    await act(async () => { await result.current.active.reload(); });
    expect(result.current.today.today).toBe("2026-12-12");
    expect(result.current.active.error).toBeTruthy();
  });
});

describe("F-H1 re-reads", () => {
  it("re-reads at the organization's midnight (SP 23:59:30 -> 00:00:01)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-13T02:59:30Z")); // 23:59:30 of 12/12 in São Paulo
    getOrganization
      .mockResolvedValueOnce(org("org-a", { today: "2026-12-12" }))
      .mockResolvedValue(org("org-a", { today: "2026-12-13" }));
    const { result } = setup({ current: { organizationId: "org-a" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.today.today).toBe("2026-12-12");
    expect(getOrganization).toHaveBeenCalledTimes(1);

    await act(async () => { await vi.advanceTimersByTimeAsync(31_000); }); // 00:00:01
    expect(getOrganization).toHaveBeenCalledTimes(2);
    expect(result.current.today.today).toBe("2026-12-13");
  });

  it("uses the organization's zone for the midnight, not the device's (Tokyo org, 23:59:30 in Tokyo)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-12T14:59:30Z")); // 23:59:30 in Tokyo, 11:59:30 in São Paulo
    getOrganization
      .mockResolvedValueOnce(org("org-t", { timezone: "Asia/Tokyo", today: "2026-12-12" }))
      .mockResolvedValue(org("org-t", { timezone: "Asia/Tokyo", today: "2026-12-13" }));
    const { result } = setup({ current: { organizationId: "org-t" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000); });
    expect(result.current.today.today).toBe("2026-12-13");
  });

  it("re-reads when the window gets focus again", async () => {
    getOrganization.mockResolvedValue(org("org-a"));
    setup({ current: { organizationId: "org-a" } });
    await waitFor(() => expect(getOrganization).toHaveBeenCalledTimes(1));
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    await waitFor(() => expect(getOrganization).toHaveBeenCalledTimes(2));
  });

  it("asks for the active organization's id on every read", async () => {
    getOrganization.mockResolvedValue(org("org-a"));
    setup({ current: { organizationId: "org-a" } });
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    for (const call of getOrganization.mock.calls) expect(call[0]).toBe("org-a");
  });
});

describe("replace (PATCH / confirm / Desfazer hand the answer over)", () => {
  it("shows the replaced organization and drops an older read still in flight", async () => {
    const slow = deferred();
    getOrganization.mockReturnValueOnce(Promise.resolve(org("org-a"))).mockReturnValueOnce(slow.promise);
    const { result } = setup({ current: { organizationId: "org-a" } });
    await waitFor(() => expect(result.current.today.today).toBe("2026-12-12"));
    let reading;
    act(() => { reading = result.current.active.reload(); });
    act(() => { result.current.active.replace(org("org-a", { timezone: "Asia/Tokyo", today: "2026-12-13" })); });
    await act(async () => { slow.resolve(org("org-a", { today: "2026-12-12" })); await reading; });
    expect(result.current.today).toMatchObject({ today: "2026-12-13", timezone: "Asia/Tokyo" });
  });

  it("ignores an answer for another organization", async () => {
    getOrganization.mockResolvedValue(org("org-a"));
    const { result } = setup({ current: { organizationId: "org-a" } });
    await waitFor(() => expect(result.current.today.today).toBe("2026-12-12"));
    let accepted;
    act(() => { accepted = result.current.active.replace(org("org-b", { today: "2030-01-01" })); });
    expect(accepted).toBe(false);
    expect(result.current.today.today).toBe("2026-12-12");
  });
});
