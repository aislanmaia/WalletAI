// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getOrganization } from "../../../api/organizations";
import { ActiveOrganizationProvider } from "../../time/ActiveOrganizationProvider.jsx";
import { useOrganizationBaseCurrency } from "../useOrganizationBaseCurrency.js";

vi.mock("../../../api/organizations", () => ({ getOrganization: vi.fn() }));

const org = (id, over = {}) => ({ id, name: id, timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-17", base_currency: "USD", ...over });

function renderWithActive(activeId, askedId, options) {
  return renderHook(() => useOrganizationBaseCurrency(askedId, options), {
    wrapper: ({ children }) => <ActiveOrganizationProvider organizationId={activeId}>{children}</ActiveOrganizationProvider>,
  });
}

beforeEach(() => { getOrganization.mockReset(); });
afterEach(() => { cleanup(); });

describe("useOrganizationBaseCurrency reuses the active organization", () => {
  it("reads the base currency of the active organization without asking the server again", async () => {
    getOrganization.mockResolvedValue(org("org-a"));
    const { result } = renderWithActive("org-a", "org-a");
    expect(result.current).toEqual({ status: "loading", currency: null });
    await waitFor(() => expect(result.current).toEqual({ status: "ready", currency: "USD" }));
    // Only the provider's own read: the hook did not fetch the same organization a second time.
    expect(getOrganization).toHaveBeenCalledTimes(1);
  });

  it("still fetches an organization that is not the active one (consultant reading a client)", async () => {
    getOrganization.mockImplementation((id) => Promise.resolve(org(id, { base_currency: id === "org-b" ? "EUR" : "USD" })));
    const { result } = renderWithActive("org-a", "org-b");
    await waitFor(() => expect(result.current).toEqual({ status: "ready", currency: "EUR" }));
    expect(getOrganization.mock.calls.map((call) => call[0]).sort()).toEqual(["org-a", "org-b"]);
  });

  it("falls back to its own read when the active organization failed to load", async () => {
    getOrganization.mockRejectedValueOnce(new Error("down")).mockResolvedValue(org("org-a", { base_currency: "BRL" }));
    const { result } = renderWithActive("org-a", "org-a");
    await waitFor(() => expect(result.current).toEqual({ status: "ready", currency: "BRL" }));
  });

  it("without a provider it keeps fetching on its own", async () => {
    getOrganization.mockResolvedValue(org("org-a", { base_currency: "BRL" }));
    const { result } = renderHook(() => useOrganizationBaseCurrency("org-a"));
    await waitFor(() => expect(result.current).toEqual({ status: "ready", currency: "BRL" }));
    expect(getOrganization).toHaveBeenCalledTimes(1);
  });
});
