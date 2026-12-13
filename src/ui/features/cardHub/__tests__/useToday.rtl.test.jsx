/** @vitest-environment jsdom */
// O "hoje" dos blocos de dinheiro (SPEC-telas F-H1/F-H2, §3.6 linhas O): vem da organização, nunca do aparelho.
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getOrganization } from "../../../../api/organizations";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { T08, T22 } from "../../../time/__tests__/instants.js";
import { PendingToday, useBlockToday } from "../useToday.js";

vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));

const org = (over = {}) => ({ id: "org-a", name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12", ...over });
const wrapperFor = (initial) => ({ children }) => (
  <ActiveOrganizationProvider organizationId="org-a" initialOrganization={initial}>{children}</ActiveOrganizationProvider>
);

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.mocked(getOrganization).mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("useBlockToday", () => {
  it("at T22 with the device already on 13/12 (UTC), an SP organization's block says 12/12", () => {
    vi.setSystemTime(T22);
    vi.mocked(getOrganization).mockResolvedValue(org());
    const { result } = renderHook(() => useBlockToday(), { wrapper: wrapperFor(org()) });
    // semente do login: carregando até a primeira leitura (F-H2) — nunca o dia do aparelho
    expect(result.current).toMatchObject({ today: null, state: "loading" });
  });
  it("is ready with the organization's day once it arrives", async () => {
    vi.setSystemTime(T22);
    vi.mocked(getOrganization).mockResolvedValue(org());
    const { result } = renderHook(() => useBlockToday(), { wrapper: wrapperFor(org()) });
    await vi.waitFor(() => expect(result.current).toMatchObject({ today: "2026-12-12", state: "ready" }));
  });
  it("never invents a day: without any organization it stays null", () => {
    vi.setSystemTime(T08);
    const { result } = renderHook(() => useBlockToday());
    expect(result.current.today).toBeNull();
  });
  it("an explicit day (the consultant's client, F-H4) wins and needs no organization of the session", () => {
    vi.setSystemTime(T22);
    const { result } = renderHook(() => useBlockToday("2026-12-13"));
    expect(result.current).toMatchObject({ today: "2026-12-13", state: "ready" });
  });
});

describe("PendingToday", () => {
  it("loading says so and offers nothing", () => {
    render(<PendingToday state="loading" />);
    expect(screen.getByRole("status").textContent).toMatch(/Carregando/);
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("error offers 'Tentar de novo', which re-reads the organization", () => {
    const onRetry = vi.fn();
    render(<PendingToday state="error" onRetry={onRetry} />);
    screen.getByRole("button", { name: "Tentar de novo" }).click();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
