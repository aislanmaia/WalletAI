// @vitest-environment jsdom
// SPEC-telas §3.6 linhas O: a organização em São Paulo e o aparelho já em outro dia. O aparelho do teste fica em UTC
// (`vite.config.ts` fixa `TZ=UTC`): em São Paulo o dia dele seria o da organização e nada distinguiria os dois.
//   T_NY  = 01/01/2027 01:00 UTC → aparelho 01/01, organização 31/12/2026
//   T_DEC = 10/12/2026 01:00 UTC → aparelho 10/12, organização 09/12/2026
// Cada teste prova que a tela mostra o mês/dia da ORGANIZAÇÃO.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));
vi.mock("../../../../api/debts", async (orig) => ({ ...(await orig()), getDebt: vi.fn(), getDebtSchedule: vi.fn(), listDebtEvents: vi.fn() }));
vi.mock("../../../../api/recurringSeries", async (orig) => ({
  ...(await orig()),
  listRecurringSeries: vi.fn(async () => ({
    series: [{
      id: "rs-1", logical_series_id: "log-1", organization_id: "org-1", type: "expense", value: 1500, value_kind: "exact", payment_method: "pix", frequency: "monthly",
      day_of_month: 2, start_date: "2026-01-02", next_occurrence: "2027-01-02", is_active: true, created_at: "", updated_at: "", description: "Aluguel", category: "Housing", tags: [],
    }],
    summary: { total_monthly_income: 0, total_monthly_expense: 1500, currency: "BRL", by_currency: [], active_count: 1, paused_count: 0 },
  })),
}));
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>, BarChart: ({ children }) => <div>{children}</div>, Bar: () => null, XAxis: () => null, Tooltip: () => null,
}));
vi.mock("../../cards/model/hooks/useInvoiceHistory.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, useInvoiceHistory: vi.fn(real.useInvoiceHistory) };
});

import { getOrganization } from "../../../../api/organizations";
import { getDebt, getDebtSchedule, listDebtEvents } from "../../../../api/debts";
import debtFixtures from "../../../../api/__fixtures__/debt_family.example.json";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { useInvoiceHistory } from "../../cards/model/hooks/useInvoiceHistory.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { installHttp as installDebtHttp, ok as debtOk } from "../../debts/model/hooks/__tests__/debtHttpDouble.js";
import { installCreateHttp } from "../../debts/create/__tests__/createHarness.js";
import { DebtsListPage } from "../../debts/list/DebtsListPage.jsx";
import { DebtDetailScreen } from "../../debts/detail/DebtDetailScreen.jsx";
import { QuickCreateFlow } from "../../debts/create/QuickCreateFlow.jsx";
import { CompleteFlow } from "../../debts/create/CompleteFlow.jsx";
import { ChangeDateForm } from "../../statementImport/BalanceCheckStep.jsx";
import { DashboardPeriodSelector } from "../../dashboard/DashboardPeriodSelector.jsx";
import { PeriodRangePicker } from "../../dashboard/PeriodRangePicker.jsx";
import { LocaleDatePicker } from "../../../components/LocaleDatePicker.jsx";
import { PeriodCalendar } from "../../transactions/PeriodCalendar.jsx";
import { RangeCalendarGrid } from "../../../components/RangeCalendarGrid.jsx";
import { LocaleDateRangePicker } from "../../../components/LocaleDateRangePicker.jsx";
import { RecorrenciasPage } from "../../../pages/RecorrenciasPage.jsx";
import { CardDetailFrame } from "../../cardDetail/CardDetailPage.jsx";
import { ArchivedCardsPanel } from "../../cardHome/archive/ArchivedCardsPanel.jsx";
import { ORG as CARD_ORG, PUB, routesFor as commitmentRoutes } from "../../cardCommitments/__tests__/commitmentsFixture.js";
import { clearDebtNotice } from "../../debts/shared/debtNotice.jsx";

const T_NY = new Date("2027-01-01T01:00:00Z");
const T_DEC = new Date("2026-12-10T01:00:00Z");
const ORG = "org-1";
const org = (today) => ({ id: ORG, name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today });
const clone = (x) => JSON.parse(JSON.stringify(x));

/** Aparelho em `device`; a organização lê `today`. */
function at(device, today) {
  vi.setSystemTime(device);
  vi.mocked(getOrganization).mockResolvedValue(org(today));
  return (ui) => render(<ActiveOrganizationProvider organizationId={ORG} initialOrganization={org(today)}>{ui}</ActiveOrganizationProvider>);
}

let http;
beforeEach(() => { clearRequestMemory(); clearDebtNotice(); vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { cleanup(); http?.uninstall(); http = null; vi.useRealTimers(); vi.clearAllMocks(); });

describe("pré-condição", () => {
  it("com o aparelho em UTC o relógio do teste cai em 01/01 e 10/12 (a organização está um dia atrás)", () => {
    vi.setSystemTime(T_NY);
    expect([new Date().getFullYear(), new Date().getMonth(), new Date().getDate()]).toEqual([2027, 0, 1]);
    vi.setSystemTime(T_DEC);
    expect(new Date().getDate()).toBe(10);
  });
});

describe("dívidas", () => {
  it("DebtsListPage: o resumo do mês é o de dezembro (organização), não o de janeiro (aparelho)", async () => {
    http = installDebtHttp([
      { method: "GET", match: /adoption-candidates$/, reply: () => debtOk({ items: [] }) },
      { method: "GET", match: /^\/debts$/, reply: () => debtOk(debtFixtures.list) },
    ]);
    at(T_NY, "2026-12-31")(<DebtsListPage organizationId={ORG} navigate={vi.fn()} />);
    await screen.findByText("Apartamento");
    expect(document.body.textContent).toMatch(/dezembro/i);
    expect(document.body.textContent).not.toMatch(/janeiro/i);
  });

  it("DebtDetailScreen: a 13ª parcela, que vence em 10/12, está 'prevista em 1 dia' (organização em 09/12), não 'vence hoje'", async () => {
    vi.mocked(getDebt).mockResolvedValue(clone(debtFixtures.detail_calculated));
    vi.mocked(getDebtSchedule).mockResolvedValue(clone(debtFixtures.schedule));
    vi.mocked(listDebtEvents).mockResolvedValue(clone(debtFixtures.events));
    at(T_DEC, "2026-12-09")(<DebtDetailScreen organizationId={ORG} debtId="d1" />);
    fireEvent.click(await screen.findByRole("tab", { name: /^Parcelas/ }));
    expect(await screen.findByText("prevista em 1 dia")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/vence hoje/);
  });

  it("QuickCreateFlow: a data do saldo parte do dia da organização (31/12/2026), não do aparelho (01/01/2027)", async () => {
    http = installCreateHttp();
    at(T_NY, "2026-12-31")(<QuickCreateFlow organizationId={ORG} isMobile={false} navigate={vi.fn()} />);
    fireEvent.click(await screen.findByRole("radio", { name: /^Empréstimo/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.change(screen.getByLabelText("Com quem · banco, financeira ou pessoa"), { target: { value: "Financeira Exemplo" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    const date = await screen.findByLabelText("Data do saldo");
    expect(date.value).toBe("31/12/2026");
  });

  it("CompleteFlow: o cadastro completo parte do dia da organização (31/12/2026)", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /\/financial\/capabilities$/, reply: () => debtOk(debtFixtures.capabilities) }] });
    at(T_NY, "2026-12-31")(<CompleteFlow organizationId={ORG} isMobile={false} navigate={vi.fn()} />);
    fireEvent.click(await screen.findByRole("radio", { name: /^Financiamento de veículo/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Quanto você pegou?" });
    fireEvent.click(screen.getByRole("radio", { name: /^A partir de hoje/ }));
    const date = await screen.findByLabelText(/Data do saldo|data do saldo/);
    expect(date.value).toBe("31/12/2026");
  });
});

describe("conciliação e períodos", () => {
  it("ChangeDateForm (Conferir o saldo): a data nova não passa de 09/12 (hoje da organização), não de 10/12", async () => {
    at(T_DEC, "2026-12-09")(<ChangeDateForm item={{ transaction_id: 7, day: "2026-12-01", new_date: null }} periodEnd={null} busy={false} onApply={vi.fn()} onCancel={vi.fn()} />);
    const input = await screen.findByLabelText("Nova data");
    expect(input.max).toBe("2026-12-09");
  });

  it("ChangeDateForm: escolher EXATAMENTE o hoje da organização (09/12) mantém 'Mudar para esta data' habilitado; 10/12 (hoje do aparelho) a desabilita", async () => {
    const onApply = vi.fn();
    const item = { transaction_id: 7, day: "2026-12-01", new_date: null };
    at(T_DEC, "2026-12-09")(<ChangeDateForm item={item} periodEnd={null} busy={false} onApply={onApply} onCancel={vi.fn()} />);
    const input = await screen.findByLabelText("Nova data");
    const button = screen.getByRole("button", { name: "Mudar para esta data" });
    fireEvent.change(input, { target: { value: "2026-12-09" } });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(onApply).toHaveBeenCalledWith(item, "2026-12-09");
    fireEvent.change(input, { target: { value: "2026-12-10" } });
    expect(button.disabled).toBe(true);
  });

  it("DashboardPeriodSelector: 'Este mês' vai de 01/12 a 31/12 (organização), não de 01/01 a 01/01", async () => {
    at(T_NY, "2026-12-31")(<DashboardPeriodSelector isMobile={false} showArrows presetId="este_mes" onPresetChange={vi.fn()} customStart="2026-12-01" customEnd="2026-12-31" onCustomDatesChange={vi.fn()} />);
    const trigger = await screen.findByRole("button", { name: /Trocar período/ });
    expect(trigger.textContent).toContain("01/12 – 31/12");
    expect(trigger.textContent).not.toMatch(/01\/01/);
  });

  it("PeriodRangePicker: digitar '3112' completa com o ano da organização (2026) e é aceito; com o do aparelho (2027) passaria do limite", async () => {
    const view = at(T_NY, "2026-12-31");
    view(<PeriodRangePicker start="2026-12-01" end="2026-12-31" todayYmd="2026-12-31" onApply={vi.fn()} onClose={vi.fn()} />);
    const start = screen.getByLabelText("Data inicial");
    fireEvent.change(start, { target: { value: "3112" } });
    fireEvent.blur(start);
    await waitFor(() => expect(start.value).toBe("31/12/2026"));
    expect(start.getAttribute("aria-invalid")).toBeNull();
  });

  it("LocaleDatePicker: sem valor, o calendário abre no mês de hoje do usuário (dezembro), não no do aparelho (janeiro)", async () => {
    at(T_NY, "2026-12-31")(<LocaleDatePicker id="d" ariaLabel="Data" value="" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Data|dd\/mm/i }));
    await waitFor(() => expect(document.body.textContent).toMatch(/dezembro/i));
    expect(document.body.textContent).not.toMatch(/janeiro/i);
  });

  it("PeriodCalendar: abre em dezembro de 2026 (organização), não em janeiro de 2027", async () => {
    at(T_NY, "2026-12-31")(<PeriodCalendar period="tudo" setPeriod={vi.fn()} customFrom="" setCustomFrom={vi.fn()} customTo="" setCustomTo={vi.fn()} setVisible={vi.fn()} PAGE_SIZE={20} onClose={vi.fn()} />);
    await waitFor(() => expect(document.body.textContent).toMatch(/dezembro/i));
    expect(document.body.textContent).not.toMatch(/janeiro/i);
  });

  it("RangeCalendarGrid: a marca 'hoje' está no 31/12 (organização) e não no 01/01 (aparelho)", async () => {
    at(T_NY, "2026-12-31")(<RangeCalendarGrid cursorYear={2026} cursorMonth={11} monthCount={2} onDayClick={vi.fn()} onDayHover={vi.fn()} onPrevMonth={vi.fn()} onNextMonth={vi.fn()} />);
    const day = (ymd) => screen.getByRole("button", { name: new RegExp(`^${ymd}`) });
    const marked = (el) => [el, ...el.querySelectorAll("*")].some((node) => node.style.border.includes("1.5px"));
    await waitFor(() => expect(marked(day("2026-12-31"))).toBe(true));
    expect(marked(day("2027-01-01"))).toBe(false);
  });

  it("LocaleDateRangePicker: sem intervalo escolhido o calendário abre em dezembro (organização)", async () => {
    at(T_NY, "2026-12-31")(<LocaleDateRangePicker period="custom" customFrom="" customTo="" setCustomFrom={vi.fn()} setCustomTo={vi.fn()} onCustomPeriod={vi.fn()} />);
    // O calendário mostra dois meses lado a lado: dezembro + janeiro (organização); do aparelho seriam janeiro + fevereiro.
    await waitFor(() => expect(document.body.textContent).toMatch(/dezembro/i));
    expect(document.body.textContent).not.toMatch(/fevereiro/i);
  });
});

describe("recorrências e cartões", () => {
  it("RecorrenciasPage: o mini-calendário abre em dezembro (organização), não em janeiro (aparelho)", async () => {
    at(T_NY, "2026-12-31")(<RecorrenciasPage onNav={vi.fn()} cenarios={[]} dataMode="live" organizationId={ORG} recurringRefreshToken={0} onNovaRec={vi.fn()} onEditar={vi.fn()} isMobile={false} />);
    await screen.findAllByText(/Aluguel/);
    expect(screen.getAllByText(/dezembro/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/janeiro/i)).toBeNull();
  });

  it("CardDetailFrame (Compromissos): a fatura 'já prevista' é a de dezembro (organização em 30/11), não a de janeiro (aparelho em 01/12)", async () => {
    http = installHttp(commitmentRoutes());
    vi.setSystemTime(new Date("2026-12-01T01:00:00Z"));
    const cardOrg = { ...org("2026-11-30"), id: CARD_ORG };
    vi.mocked(getOrganization).mockResolvedValue(cardOrg);
    render(
      <ActiveOrganizationProvider organizationId={CARD_ORG} initialOrganization={cardOrg}>
      <CardDetailFrame cardPublicId={PUB} tab="commitments" navigate={vi.fn()} isMobile={false} organizationId={CARD_ORG} onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} />
      </ActiveOrganizationProvider>,
    );
    const top = await screen.findByTestId("commitments-summary");
    const label = await within(top).findByTestId("forecast-label");
    expect(label.textContent.replace(/ /g, " ")).toBe("Fatura de dezembro · já prevista");
    expect(vi.mocked(useInvoiceHistory).mock.calls.every(([args]) => args.today === "2026-11-30")).toBe(true);
  });

  it("ArchivedCardsPanel: o histórico de cada cartão é lido com o dia que o painel recebe (30/11), não com o do aparelho (01/12)", async () => {
    http = installHttp([{ match: /\/invoices\/current$/, reply: () => ({ status: 200, data: null }) }, { match: /history$/, reply: () => ({ status: 200, data: { monthly_data: [] } }) }]);
    at(new Date("2026-12-01T01:00:00Z"), "2026-11-30");
    render(<ArchivedCardsPanel organizationId="o1" cards={[{ id: 5, description: "Travel", brand: "Visa", last4: "1093", currency: "BRL", color: "#7C3AED", closing_day: 30, due_day: 7, archived_at: "2026-11-28T15:00:00Z" }]} today="2026-11-30" onUnarchive={vi.fn()} onOpenCard={vi.fn()} onClose={vi.fn()} />);
    await screen.findAllByTestId("archived-row");
    expect(vi.mocked(useInvoiceHistory).mock.calls.length).toBeGreaterThan(0);
    expect(vi.mocked(useInvoiceHistory).mock.calls.every(([args]) => args.today === "2026-11-30")).toBe(true);
  });
});
