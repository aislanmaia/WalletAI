// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { renderHook } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { fail, installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { useWalletEntries } from "../../cardHome/useCardHomeData.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, cardWire, entry, futureWire, histRow, historyWire, invoiceWire, money, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * A fatura ABERTA depois do fechamento é a do mês SEGUINTE e o histórico do backend termina no mês corrente: ela não vem de
 * `invoices/history`. A tela inicial lê `invoices/current`; a moldura do cartão tem de mostrar a MESMA aberta (N10/N11).
 * Cenário: o cartão fecha no dia 1, hoje é 15/12/2026; dezembro fechou (e foi paga) e janeiro está aberta.
 */
const text = (el) => el.textContent.replace(/ /g, " ");
let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const CARD = cardWire({ closing_day: 1, due_day: 20, used_limit: money(6857.18), cycle_rules: [{ effective_year: 2027, effective_month: 2, closing_day: 5, due_day: 10 }] });
const JAN = invoiceWire({ invoice_id: 301, month: "2027-01", closing_date: "2027-01-01", due_date: "2027-01-20", total_amount: money(1234.56), items_count: 4 });
const row = (year, month, total, status, extra = {}) => ({ ...histRow(month, total, status, extra), year, invoice_id: 200 + month, due_date: `${year}-${String(month).padStart(2, "0")}-20`, closing_date: `${year}-${String(month).padStart(2, "0")}-01` });
// O histórico para no mês corrente (dezembro): janeiro, a aberta, não está nele.
const HISTORY = historyWire([row(2026, 11, 1100, "paid", { paid_date: "2026-11-18" }), row(2026, 12, 1300, "paid", { paid_date: "2026-12-10" })]);
const FUTURE = futureWire({ by_invoice: [entry(2027, 1, "open"), entry(2027, 2, "forecast", { projected_total: money(980) })] });
const afterClosing = (o = {}) => routesFor({ cards: [CARD], invoice: JAN, history: HISTORY, current: JAN, future: FUTURE, ...o });

function mount(routes, { today, year = 2027, month = 1 } = {}) {
  vi.setSystemTime(today ?? new Date(2026, 11, 15, 12, 0, 0));
  http = installHttp(routes);
  return render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={year} month={month} navigate={vi.fn()} isMobile={false} organizationId={ORG}
    onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} />);
}
const tiles = async () => {
  await screen.findByTestId("invoice-panel");
  return screen.getAllByTestId("strip-tile").map((t) => [t.getAttribute("data-kind"), text(t).split(/R\$/)[0].trim()]);
};

describe("Depois do fechamento: a aberta é a do mês seguinte (A1)", () => {
  it("a linha das faturas mostra nov, dez, jan (aberta) e fev (prevista), nessa ordem", async () => {
    mount(afterClosing());
    expect(await tiles()).toEqual([["past", "novembro"], ["past", "dezembro"], ["open", "janeiro · vence 20/01"], ["forecast", "fevereiro · prevista"]]);
  });

  it("o cartão e a tela inicial mostram a MESMA aberta (mesmo mês e mesmo valor)", async () => {
    mount(afterClosing());
    await tiles();
    const open = screen.getAllByTestId("strip-tile").find((t) => t.getAttribute("data-kind") === "open");
    expect(text(open)).toContain("R$ 1.234,56");
    const wallet = renderHook(() => useWalletEntries({ organizationId: ORG, cards: [CARD], today: "2026-12-15" }));
    await waitFor(() => expect(wallet.result.current.status).toBe("ready"));
    expect(wallet.result.current.entries[0].open).toMatchObject({ year: 2027, month: 1, totalCents: 123456 });
  });

  it("o Limite usado agora descreve a aberta escolhida: 'esta fatura R$ 1.234,56 + parcelas futuras …'", async () => {
    mount(afterClosing());
    await screen.findByTestId("invoice-panel");
    await waitFor(() => expect(text(screen.getByTestId("metric-limit"))).toContain("esta fatura R$ 1.234,56 + parcelas futuras R$ 5.622,62"));
  });

  it("o cabeçalho conhece a fatura atual: a regra que vale depois dela aparece ('Da fatura de fevereiro em diante …')", async () => {
    mount(afterClosing());
    await screen.findByTestId("invoice-panel");
    expect(await screen.findByText(/Da fatura de fevereiro em diante: vence dia 10, fecha dia 5/)).toBeInTheDocument();
  });

  it("a leitura da atual falhou: erro nas faturas, nunca a linha sem a aberta", async () => {
    mount(afterClosing({ extra: [{ method: "GET", match: /\/invoices\/current$/, reply: () => fail(500) }] }));
    expect(await screen.findAllByText("Não foi possível carregar as faturas.")).not.toHaveLength(0);
    expect(screen.queryAllByTestId("strip-tile")).toHaveLength(0);
  });
});

describe("Fechamento no fim do mês: nada muda no caso normal", () => {
  it("a aberta já está no histórico: uma tile só, mesma ordem de sempre, e a atual é pedida uma vez", async () => {
    mount(routesFor(), { today: new Date(2026, 10, 27, 12, 0, 0), year: 2026, month: 11 });
    expect(await tiles()).toEqual([["past", "agosto"], ["past", "setembro"], ["past", "outubro"], ["open", "novembro · vence 07/12"], ["forecast", "dezembro · prevista"], ["forecast", "janeiro · prevista"]]);
    expect(http.count(/\/invoices\/current$/)).toBe(1);
  });
});
