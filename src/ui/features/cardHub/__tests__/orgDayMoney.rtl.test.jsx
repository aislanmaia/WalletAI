// @vitest-environment jsdom
// T22 sobre telas de DINHEIRO que antes só tinham teste com a organização = aparelho (o mock `orgTodayMock` agora põe a
// organização um dia atrás, mas estes casos montam o provedor de verdade e fixam os dois dias de propósito).
//   T_DEC = 10/12/2026 01:00 UTC → aparelho 10/12, organização 09/12 (America/Sao_Paulo)
//   T_MAR = 01/04/2026 01:00 UTC → aparelho 01/04, organização 31/03
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));
vi.mock("../../../../api/recurringSeries", async (orig) => ({
  ...(await orig()),
  listRecurringSeries: vi.fn(async () => ({
    series: [{
      id: "rs-1", logical_series_id: "log-1", organization_id: "org-1", type: "expense", value: 1500, value_kind: "exact", payment_method: "pix", frequency: "monthly",
      day_of_month: 9, start_date: "2026-01-09", next_occurrence: "2026-12-09", is_active: true, created_at: "", updated_at: "", description: "Aluguel", category: "Housing", tags: [],
    }],
    summary: { total_monthly_income: 0, total_monthly_expense: 1500, currency: "BRL", by_currency: [], active_count: 1, paused_count: 0 },
  })),
}));

import { getOrganization } from "../../../../api/organizations";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp, ok, money, card, invoiceWire } from "../../cards/model/hooks/__tests__/httpDouble.js";
import futuros from "../../../../api/__fixtures__/card_future_commitments.example.json";
import { CardHomePage } from "../../cardHome/CardHomePage.jsx";
import { RecorrenciasPage } from "../../../pages/RecorrenciasPage.jsx";

// jsdom has no ResizeObserver; the card home charts (recharts ResponsiveContainer) need one after the assertions.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const T_DEC = new Date("2026-12-10T01:00:00Z");
const ORG = "org-1";
const org = (today) => ({ id: ORG, name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today });

/** Aparelho em `device`; a organização lê `today`. */
function at(device, today) {
  vi.setSystemTime(device);
  vi.mocked(getOrganization).mockResolvedValue(org(today));
  return (ui) => render(<ActiveOrganizationProvider organizationId={ORG} initialOrganization={org(today)}>{ui}</ActiveOrganizationProvider>);
}

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { cleanup(); http?.uninstall(); http = null; vi.useRealTimers(); vi.clearAllMocks(); });

const loja = card({ id: 2, public_id: "p2", description: "Loja", last4: "7710", color: "#D97706", credit_limit: money(1000), used_limit: money(845.17), closing_day: 10, due_day: 17 });
const text = (el) => el.textContent.replace(/ /g, " ");

const routes = ({ overdue = null } = {}) => [
  { match: /\/credit-cards$/, reply: () => ok([loja]) },
  { match: /\/credit-cards\/overdue-invoices$/, reply: () => ok(overdue ?? { count: 0, total_amount: money(0), by_currency: [], oldest_due_date: null, items: [] }) },
  { match: /\/credit-cards\/2\/invoices\/current$/, reply: () => ok(invoiceWire({ month: "2026-12", closing_date: "2026-12-10", due_date: "2026-12-17", total_amount: money(529.41) })) },
  { match: /\/credit-cards\/2\/invoices\/2026\/12$/, reply: () => ok(invoiceWire({ month: "2026-12", closing_date: "2026-12-10", due_date: "2026-12-17", total_amount: money(529.41) })) },
  { match: /\/credit-cards\/2\/invoices\/2026\/11$/, reply: () => ok(invoiceWire({ month: "2026-11", status: "closed", closing_date: "2026-11-10", due_date: "2026-11-17", total_amount: money(315.76) })) },
  { match: /\/credit-cards\/\d+\/future-commitments$/, reply: () => ok(structuredClone(futuros)) },
  { match: /\/transactions$/, reply: () => ok({ data: [], pagination: { total: 0 } }) },
];

describe("Recorrências: 'Próximos 7 dias' usa o dia da ORGANIZAÇÃO, não o do usuário", () => {
  it("usuário em Lisboa (já em 10/12) e organização em São Paulo (09/12, 22:00): a conta que vence HOJE na organização entra (R$ 1.500, 1 vencimento)", async () => {
    vi.setSystemTime(new Date("2026-12-10T01:00:00Z")); // Lisboa 01:00 de 10/12; São Paulo 22:00 de 09/12
    const o = org("2026-12-09");
    vi.mocked(getOrganization).mockResolvedValue(o);
    render(
      <ActiveOrganizationProvider organizationId={ORG} initialOrganization={o} user={{ id: "u1", timezone: "Europe/Lisbon" }}>
        <RecorrenciasPage onNav={vi.fn()} cenarios={[]} dataMode="live" organizationId={ORG} recurringRefreshToken={0} onNovaRec={vi.fn()} onEditar={vi.fn()} isMobile={false} />
      </ActiveOrganizationProvider>,
    );
    await screen.findAllByText(/Aluguel/);
    await waitFor(() => {
      const t = text(document.body);
      expect(t).toMatch(/1 vencimentos? chegando/);
      expect(t).toMatch(/R\$\s?1\.500,00/);
      expect(t).not.toMatch(/0 vencimentos chegando/);
    });
  });
});

describe("Cartões (tela inicial): o dia da organização manda", () => {
  it("fechamento dia 10, organização em 09/12 e aparelho em 10/12: dezembro segue ABERTA e o 'A pagar' da carteira não muda", async () => {
    http = installHttp(routes());
    at(T_DEC, "2026-12-09")(<CardHomePage organizationId={ORG} navigate={() => {}} />);
    await waitFor(() => expect(screen.getByTestId("card-home-page")).toBeTruthy());
    // A fatura de dezembro (fecha dia 10) ainda está ABERTA na organização; o "A pagar" da carteira é só a de novembro.
    await waitFor(() => expect(text(document.body)).toMatch(/fatura de dezembro, ainda aberta/));
    expect(text(document.body)).toMatch(/A pagar até 17\/11 · 1 faturaR\$ 315,76/);
  });

  it("dias de atraso: vencida em 05/12 com a organização em 09/12 = 4 dias (o aparelho, em 10/12, diria 5)", async () => {
    const overdue = { count: 1, total_amount: money(315.76), by_currency: [], oldest_due_date: "2026-12-05", items: [{ credit_card_id: 2, card_name: "Loja", invoice_id: 9, month: "2026-11", due_date: "2026-12-05", amount: money(315.76), days_overdue: 4 }] };
    http = installHttp([
      ...routes({ overdue }),
    ].map((r) => (/invoices\\\/2026\\\/11/.test(String(r.match)) ? { ...r, reply: () => ok(invoiceWire({ month: "2026-11", status: "closed", is_overdue: true, closing_date: "2026-11-10", due_date: "2026-12-05", total_amount: money(315.76) })) } : r)));
    at(T_DEC, "2026-12-09")(<CardHomePage organizationId={ORG} navigate={() => {}} />);
    await waitFor(() => expect(text(document.body)).toMatch(/Vencida há 4 dias/));
    expect(text(document.body)).not.toMatch(/há 5 dias/);
  });
});
