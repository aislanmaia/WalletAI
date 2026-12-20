// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));

import { ACCESS_DENIED_EVENT } from "../../../../api/accessEvents";
import { getOrganization } from "../../../../api/organizations";
import { readCachedBaseCurrency, writeCachedBaseCurrency } from "../../dashboard/dashboardCache.js";
import { readShape, writeShape } from "../../dashboard/dashboardShape.js";
import { useClientViewState } from "../useClientViewState.js";

const link = (id) => ({ organization: { id }, membership: { role: "consultant" } });
const choice = { organizationId: "cli", clientName: "Camila Duarte", origin: "portfolio" };
const org = { id: "cli", name: "Família Duarte", base_currency: "BRL", monthly_income: null };

let session;
let navigate;
const base = (over = {}) => ({
  isAuthenticated: true, isBootstrapping: false, activeOrgId: "own", organizations: [],
  viewedClient: choice, consultantMemberships: [link("cli")],
  setViewedClient: vi.fn(), refreshMemberships: vi.fn(async () => [link("cli")]),
  ...over,
});
const mount = (path = "/dashboard") => renderHook(({ pathname, current }) => useClientViewState({ session: current, pathname, navigate }), {
  initialProps: { pathname: path, current: session },
});

beforeEach(() => {
  session = base();
  navigate = vi.fn();
  vi.mocked(getOrganization).mockReset().mockResolvedValue(org);
});
afterEach(cleanup);

describe("useClientViewState", () => {
  it("opens the client: loading with no organization, then ready", async () => {
    const { result } = mount();
    expect(result.current).toMatchObject({ status: "loading", organizationId: null, clientName: "Camila Duarte" });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toMatchObject({ organizationId: "cli", organization: org, role: "consultant", clientFirstName: "Camila" });
    expect(getOrganization).toHaveBeenCalledWith("cli");
  });

  it("an organization other than the one asked is never put on screen", async () => {
    vi.mocked(getOrganization).mockResolvedValue({ ...org, id: "other" });
    const { result } = mount();
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.organizationId).toBeNull();
  });

  it("error, then retry() opens it", async () => {
    vi.mocked(getOrganization).mockRejectedValueOnce({ response: { status: 500 } });
    const { result } = mount();
    await waitFor(() => expect(result.current.status).toBe("error"));
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("the list of clients cannot be asked: error, nothing lost", async () => {
    session = base({ consultantMemberships: [], refreshMemberships: vi.fn(async () => { throw new Error("offline"); }) });
    const { result } = mount();
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.notice).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    expect(getOrganization).not.toHaveBeenCalled();
  });

  it("R4: no link — lost, notice, back to the portfolio; dismissNotice() removes it", async () => {
    session = base({ consultantMemberships: [], refreshMemberships: vi.fn(async () => []) });
    const { result } = mount();
    await waitFor(() => expect(result.current.status).toBe("lost"));
    expect(result.current.organizationId).toBeNull();
    expect(result.current.notice).toEqual({ type: "access-lost", organizationId: "cli", clientName: "Camila Duarte" });
    expect(navigate).toHaveBeenCalledWith({ to: "/consultant/clients", search: {}, replace: true });
    expect(getOrganization).not.toHaveBeenCalled();
    act(() => result.current.dismissNotice());
    expect(result.current.notice).toBeNull();
  });

  it("R4: a 403 while it is opening wins over the organization that arrives later", async () => {
    let release;
    vi.mocked(getOrganization).mockReturnValue(new Promise((resolve) => { release = resolve; }));
    session = base({ refreshMemberships: vi.fn(async () => []) });
    const { result } = mount();
    await act(async () => { window.dispatchEvent(new CustomEvent(ACCESS_DENIED_EVENT)); });
    await waitFor(() => expect(result.current.status).toBe("lost"));
    await act(async () => release(org));
    expect(result.current.status).toBe("lost");
    expect(result.current.organizationId).toBeNull();
  });

  it("R4: the refreshed list no longer has the client — confirms with the server and leaves", async () => {
    const { result, rerender } = mount();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    session.refreshMemberships.mockResolvedValue([]);
    rerender({ pathname: "/dashboard", current: { ...session, consultantMemberships: [] } });
    await waitFor(() => expect(result.current.status).toBe("lost"));
  });

  it("R7: only arriving on a consultant route clears the choice; entering from one does not", async () => {
    session = base({ viewedClient: null });
    const { result, rerender } = mount("/consultant/clients");
    act(() => result.current.enterClient({ organizationId: "cli", clientName: "Camila Duarte" }));
    expect(session.setViewedClient).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith({ to: "/dashboard", search: {} });
    rerender({ pathname: "/consultant/clients", current: { ...session, viewedClient: choice } });
    expect(session.setViewedClient).toHaveBeenCalledTimes(1);
    rerender({ pathname: "/dashboard", current: { ...session, viewedClient: choice } });
    expect(session.setViewedClient).toHaveBeenCalledTimes(1);
    rerender({ pathname: "/consultant", current: { ...session, viewedClient: choice } });
    expect(session.setViewedClient).toHaveBeenLastCalledWith(null);
  });

  it("leaveClient() goes to where it came from; without a client, nothing", async () => {
    session = base({ viewedClient: { ...choice, origin: "report" } });
    const { result, rerender } = mount();
    act(() => result.current.leaveClient());
    expect(navigate).toHaveBeenCalledWith({ to: "/consultant/clients/cli", search: {} });
    navigate.mockClear();
    rerender({ pathname: "/dashboard", current: { ...session, viewedClient: null } });
    act(() => result.current.leaveClient());
    expect(navigate).not.toHaveBeenCalled();
  });

  it("R8: leaving drops the client's cached data and saved layout; the personal layout stays", async () => {
    writeShape("own", { accounts: 3 });
    const { result, rerender } = mount();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    writeCachedBaseCurrency("cli", "BRL");
    writeShape("cli", { accounts: 4 });
    rerender({ pathname: "/consultant", current: { ...session, viewedClient: null } });
    expect(readCachedBaseCurrency("cli")).toBeNull();
    expect(window.localStorage.getItem("fincla:vg-shape:cli")).toBeNull();
    expect(readShape("own").accounts).toBe(3);
  });

  it("the notice does not survive the end of the session", async () => {
    session = base({ consultantMemberships: [], refreshMemberships: vi.fn(async () => []) });
    const { result, rerender } = mount();
    await waitFor(() => expect(result.current.notice).not.toBeNull());
    rerender({ pathname: "/", current: base({ isAuthenticated: false, viewedClient: null }) });
    expect(result.current.notice).toBeNull();
  });
});
