// @vitest-environment jsdom
// F-H2 (SPEC-telas §3.6 linhas O, §5 "Blocos O"): enquanto o hoje da organização não chegou, CADA bloco que depende dele
// fica em Carregando e não pede nada nem calcula nada com o relógio do aparelho. Uma família de bloco, um teste.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));
vi.mock("@tanstack/react-router", async (orig) => ({ ...(await orig()), useRouter: () => null, useNavigate: () => vi.fn(), useSearch: () => ({}), useParams: () => ({}) }));

import { getOrganization } from "../../../../api/organizations";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { T22 } from "../../../time/__tests__/instants.js";
import { AdjustBalanceModal } from "../../accounts/AdjustBalanceModal.jsx";
import { DashboardPeriodSelector } from "../../dashboard/DashboardPeriodSelector.jsx";
import { PeriodCalendar } from "../../transactions/PeriodCalendar.jsx";
import { DebtsListPage } from "../../debts/list/DebtsListPage.jsx";
import { DebtDetailScreen } from "../../debts/detail/DebtDetailScreen.jsx";
import { QuickCreateFlow } from "../../debts/create/QuickCreateFlow.jsx";
import { CompleteFlow } from "../../debts/create/CompleteFlow.jsx";
import { CardHomePage } from "../../cardHome/CardHomePage.jsx";
import { CalendarPage } from "../../../pages/CalendarPage.jsx";
import { PlannedVsActualPage } from "../../../pages/PlannedVsActualPage.jsx";
import { RecorrenciasPage } from "../../../pages/RecorrenciasPage.jsx";

const SP = { id: "org-1", name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12" };
let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(T22); http = installHttp([]); vi.mocked(getOrganization).mockReturnValue(new Promise(() => {})); });
afterEach(() => { cleanup(); http.uninstall(); vi.useRealTimers(); vi.clearAllMocks(); });

const inProvider = (ui) => render(<ActiveOrganizationProvider organizationId="org-1" initialOrganization={SP}>{ui}</ActiveOrganizationProvider>);
const account = { account_id: "a1", name: "Itaú", balance: 10, currency: "BRL" };

describe.each([
  ["DebtsListPage", () => <DebtsListPage organizationId="org-1" navigate={vi.fn()} />],
  ["DebtDetailScreen", () => <DebtDetailScreen organizationId="org-1" debtId="d1" />],
  ["QuickCreateFlow", () => <QuickCreateFlow organizationId="org-1" navigate={vi.fn()} />],
  ["CompleteFlow", () => <CompleteFlow organizationId="org-1" navigate={vi.fn()} />],
  ["CardHomePage", () => <CardHomePage organizationId="org-1" navigate={vi.fn()} />],
  ["DashboardPeriodSelector", () => <DashboardPeriodSelector presetId="este_mes" onPresetChange={vi.fn()} onCustomDatesChange={vi.fn()} />],
  ["PeriodCalendar", () => <PeriodCalendar period="mes" setPeriod={vi.fn()} setCustomFrom={vi.fn()} setCustomTo={vi.fn()} setVisible={vi.fn()} onClose={vi.fn()} />],
  ["AdjustBalanceModal", () => <AdjustBalanceModal account={account} onClose={vi.fn()} onSubmit={vi.fn()} loadAdjustments={vi.fn()} />],
  ["CalendarPage", () => <CalendarPage organizationId="org-1" />],
  ["PlannedVsActualPage", () => <PlannedVsActualPage organizationId="org-1" />],
  ["RecorrenciasPage", () => <RecorrenciasPage organizationId="org-1" dataMode="live" />],
])("%s with the organization day not yet read", (_name, ui) => {
  it("is Carregando (T22 device = 13/12 UTC) and makes no request", () => {
    inProvider(ui());
    expect(screen.getAllByRole("status").some((el) => /Carregando/.test(el.textContent))).toBe(true);
    expect(http.calls).toHaveLength(0);
  });
});

describe("organization read fails", () => {
  it("the block shows the error and 'Tentar de novo' re-reads the organization", async () => {
    vi.mocked(getOrganization).mockReset();
    vi.mocked(getOrganization).mockRejectedValue(new Error("down"));
    render(<ActiveOrganizationProvider organizationId="org-1" initialOrganization={null}><DebtsListPage organizationId="org-1" navigate={vi.fn()} /></ActiveOrganizationProvider>);
    const retry = await screen.findByRole("button", { name: "Tentar de novo" });
    vi.mocked(getOrganization).mockClear();
    fireEvent.click(retry);
    await waitFor(() => expect(getOrganization).toHaveBeenCalledTimes(1));
  });
});
