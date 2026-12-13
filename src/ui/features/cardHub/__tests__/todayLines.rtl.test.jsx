// @vitest-environment jsdom
// SPEC-telas §3.6 com a organização em São Paulo (12/12) e o aparelho já em 13/12 (T22 = 13/12 01:00 UTC):
// linhas O leem o dia da organização; linhas U leem o do USUÁRIO (membro em Tóquio: 13/12; sem fuso próprio: 12/12).
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));
vi.mock("../../../../api/overviewAlerts", () => ({ getOverviewAlerts: vi.fn(() => Promise.resolve({})) }));

import { getOrganization } from "../../../../api/organizations";
import { getOverviewAlerts } from "../../../../api/overviewAlerts";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { T22 } from "../../../time/__tests__/instants.js";
import { LocaleDatePicker } from "../../../components/LocaleDatePicker.jsx";
import { AdjustBalanceModal } from "../../accounts/AdjustBalanceModal.jsx";
import { TransferModal } from "../../accounts/TransferModal.jsx";
import { ContributionModal } from "../../goals/ContributionModal.jsx";
import { useCategoryAverages } from "../../budgets/useCategoryAverages.js";

const SP = { id: "org-1", name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12" };
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(T22); vi.mocked(getOrganization).mockResolvedValue(SP); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

const inOrg = (ui, user = { timezone: null }) => render(<ActiveOrganizationProvider organizationId="org-1" initialOrganization={SP} user={user}>{ui}</ActiveOrganizationProvider>);
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

describe("O lines: the organization's day", () => {
  it("AdjustBalanceModal: default day and `max` are 12/12 (the server refuses a day after the organization's)", async () => {
    inOrg(<AdjustBalanceModal account={{ account_id: "a1", name: "Itaú", balance: 10, currency: "BRL" }} onClose={vi.fn()} onSubmit={vi.fn()} loadAdjustments={vi.fn(() => Promise.resolve([]))} />);
    await flush();
    await waitFor(() => expect(document.querySelector('input[type="date"]')).toBeTruthy());
    const input = document.querySelector('input[type="date"]');
    expect(input.value).toBe("2026-12-12");
    expect(input.max).toBe("2026-12-12");
  });
  it("useCategoryAverages: asks the alerts for 12/12 once the day is known", async () => {
    renderHook(() => useCategoryAverages({ organizationId: "org-1" }), { wrapper: ({ children }) => <ActiveOrganizationProvider organizationId="org-1" initialOrganization={SP}>{children}</ActiveOrganizationProvider> });
    await flush();
    await waitFor(() => expect(getOverviewAlerts).toHaveBeenCalledWith("org-1", "2026-12-12"));
  });
  it("useCategoryAverages: no request while the day is unknown", async () => {
    vi.mocked(getOrganization).mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useCategoryAverages({ organizationId: "org-1" }), { wrapper: ({ children }) => <ActiveOrganizationProvider organizationId="org-1" initialOrganization={SP}>{children}</ActiveOrganizationProvider> });
    await flush();
    expect(getOverviewAlerts).not.toHaveBeenCalled();
    expect(result.current.ready).toBe(false);
  });
});

describe("U lines: the user's day", () => {
  const accounts = [{ account_id: "a1", name: "A", currency: "BRL", balance: 1 }, { account_id: "a2", name: "B", currency: "BRL", balance: 1 }];
  it("TransferModal: Tokyo member gets 13/12 as the suggested day; a member without a zone gets 12/12", async () => {
    inOrg(<TransferModal accounts={accounts} onClose={vi.fn()} onSubmit={vi.fn()} />, { timezone: "Asia/Tokyo" });
    expect(document.querySelector('input[type="date"]').value).toBe("2026-12-13");
    cleanup();
    inOrg(<TransferModal accounts={accounts} onClose={vi.fn()} onSubmit={vi.fn()} />, { timezone: null });
    expect(document.querySelector('input[type="date"]').value).toBe("2026-12-12");
  });
  it("ContributionModal: suggested day and `max` follow the user (Tokyo: 13/12)", () => {
    inOrg(<ContributionModal goal={{ id: "g", nome: "Meta", moeda: "BRL" }} onClose={vi.fn()} onSubmit={vi.fn()} />, { timezone: "Asia/Tokyo" });
    const input = document.getElementById("contrib-date");
    expect(input.value).toBe("2026-12-13");
    expect(input.max).toBe("2026-12-13");
  });
  it("LocaleDatePicker: the 'Hoje' button picks the user's day (Tokyo: 13/12)", async () => {
    const onChange = vi.fn();
    function Host() { const [v, setV] = useState("2026-12-01"); return <LocaleDatePicker id="d" ariaLabel="Data" value={v} onChange={(x) => { onChange(x); setV(x); }} />; }
    inOrg(<Host />, { timezone: "Asia/Tokyo" });
    fireEvent.click(screen.getByRole("button", { name: /Data|01\/12/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Hoje" }));
    expect(onChange).toHaveBeenCalledWith("2026-12-13");
  });
});
