// @vitest-environment jsdom
// F-H4 (SPEC-telas §3.6): a aba Dívidas do consultor usa o `today` da ORGANIZAÇÃO CLIENTE (item de
// `GET /v1/consultant/clients`), nunca o da organização do consultor nem o do aparelho.
// Às 22:00 em São Paulo (T22) o cliente de Lisboa já está em 13/12 e o de São Paulo ainda em 12/12.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../api/__fixtures__/debt_family.example.json";

const api = vi.hoisted(() => ({ listDebts: vi.fn(), getDebt: vi.fn(), getDebtSchedule: vi.fn(), listDebtEvents: vi.fn(), simulatePayoff: vi.fn() }));
vi.mock("../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));
vi.mock("../../../../api/consultant", () => ({ getConsultantClients: vi.fn() }));
vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));

import { getConsultantClients } from "../../../../api/consultant";
import { getOrganization } from "../../../../api/organizations";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { T22 } from "../../../time/__tests__/instants.js";
import { ConsultantClientDebtsTab } from "../ConsultantClientDebtsTab.jsx";

const clone = (x) => JSON.parse(JSON.stringify(x));
const CONSULTANT_ORG = { id: "org-consultor", name: "Consultor", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12" };
const lisbon = { organization_id: "org-lisboa", client_name: "Rui", today: "2026-12-13", timezone: "Europe/Lisbon", balance: 1 };
const saoPaulo = { organization_id: "org-sp", client_name: "Ana", today: "2026-12-12", timezone: "America/Sao_Paulo", balance: 1 };

beforeEach(() => {
  clearRequestMemory();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T22);
  vi.mocked(getOrganization).mockResolvedValue(CONSULTANT_ORG);
  api.listDebts.mockResolvedValue({ ...clone(family.list), closed_counts: { settled: 0, archived: 0 } });
  api.getDebt.mockResolvedValue(clone(family.detail_calculated));
  api.getDebtSchedule.mockResolvedValue(clone(family.schedule));
  api.listDebtEvents.mockResolvedValue(clone(family.events));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); clearRequestMemory(); });

const mount = (organizationId) => render(
  <ActiveOrganizationProvider organizationId="org-consultor" initialOrganization={CONSULTANT_ORG}>
    <ConsultantClientDebtsTab organizationId={organizationId} clientName="Cliente" currency="BRL" monthlyIncome={9809} onOpenCards={vi.fn()} />
  </ActiveOrganizationProvider>,
);

describe("client today on the consultant debts tab", () => {
  it("Lisbon client at T22: 13/12 (not the consultant's 12/12)", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [lisbon, saoPaulo] });
    mount("org-lisboa");
    expect(await screen.findByText("Visto em 13/12/2026 · não muda com o período")).toBeTruthy();
  });
  it("São Paulo client at T22: 12/12", async () => {
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 2, clients: [lisbon, saoPaulo] });
    mount("org-sp");
    expect(await screen.findByText("Visto em 12/12/2026 · não muda com o período")).toBeTruthy();
  });
  it("until the clients answer: Carregando, and no debt request", () => {
    vi.mocked(getConsultantClients).mockReturnValue(new Promise(() => {}));
    mount("org-lisboa");
    expect(screen.getByRole("status").textContent).toMatch(/Carregando/);
    expect(api.listDebts).not.toHaveBeenCalled();
  });
  it("a client without `today` (old contract) is an error with 'Tentar de novo', never a device or consultant day", async () => {
    const { today, ...old } = lisbon;
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [old] });
    mount("org-lisboa");
    const retry = await screen.findByRole("button", { name: "Tentar de novo" });
    expect(api.listDebts).not.toHaveBeenCalled();
    vi.mocked(getConsultantClients).mockResolvedValue({ total: 1, clients: [lisbon] });
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByText("Visto em 13/12/2026 · não muda com o período")).toBeTruthy());
  });
});
