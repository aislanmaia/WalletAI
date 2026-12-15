// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, invoiceWire, money, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const LEDGER = `/cards/${PUB}/transactions`;
const text = (el) => el.textContent.replace(/ /g, " ");

function mount(over = {}) {
  http = installHttp(routesFor(over));
  const navigate = vi.fn();
  render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={navigate} organizationId={ORG} onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} />);
  return navigate;
}
const block = async (id) => screen.findByTestId(id);

const WEEKS_OCT = ["Semana 01–04/10: R$ 0,00", "Semana 05–11/10: R$ 100,00", "Semana 12–18/10: R$ 250,00", "Semana 19–25/10: R$ 0,00", "Semana 26–30/10: R$ 0,00"];

describe("Atalhos: cada linha e cada barra leva ao destino com o chip ou a busca exatos", () => {
  it("Gasto por categoria → Extrato desta fatura filtrado pela categoria", async () => {
    const navigate = mount();
    const rows = await within(await block("category-breakdown")).findAllByTestId("category-row");
    expect(text(rows[0])).toBe("Alimentação31%R$ 509,15");
    fireEvent.click(rows[0]);
    expect(navigate).toHaveBeenCalledWith({ to: LEDGER, search: { fc_inv: "2026-11", fc_lcat: "cat-food" } });
  });

  it("Mudou: categoria → chip da categoria; 'não teve em …' e '−100%' como no gabarito", async () => {
    const navigate = mount();
    const rows = await within(await block("invoice-changes")).findAllByTestId("change-row");
    expect(rows.map(text)).toEqual([
      "Alimentação+R$ 430,00›",
      "Transporte · não teve em outubro+R$ 231,09›",
      "Lazer · não teve em novembro−100%›",
      "Compras do cicloR$ 400,23 → R$ 874,18 · 8 → 7 compras›",
    ]);
    fireEvent.click(rows[1]);
    expect(navigate).toHaveBeenLastCalledWith({ to: LEDGER, search: { fc_inv: "2026-11", fc_lcat: "cat-trans" } });
    fireEvent.click(rows[3]);
    expect(navigate).toHaveBeenLastCalledWith({ to: LEDGER, search: { fc_inv: "2026-11" } });
  });

  it("Mudou: compra Novo/Saiu/Subiu → busca preenchida com a descrição, nesta fatura", async () => {
    const invoice = invoiceWire();
    invoice.changes.items = [
      { change_type: "new", commitment_type: "installment", series_id: "s9", description: "Notebook Dell", category_id: null, category_name: null, current_amount: money(489.9), previous_amount: null, change_amount: null, installment_number: 1, total_installments: 10, occurrences_current: null, occurrences_previous: null },
      { change_type: "removed", commitment_type: "recurring", series_id: "s8", description: "Netflix", category_id: null, category_name: null, current_amount: null, previous_amount: money(55.9), change_amount: null, installment_number: null, total_installments: null, occurrences_current: 0, occurrences_previous: 1 },
      { change_type: "changed_value", commitment_type: "recurring", series_id: "s7", description: "Spotify", category_id: null, category_name: null, current_amount: money(23.9), previous_amount: money(21.9), change_amount: money(2), installment_number: null, total_installments: null, occurrences_current: 1, occurrences_previous: 1 },
    ];
    const navigate = mount({ invoice });
    const rows = await within(await block("invoice-changes")).findAllByTestId("change-row");
    const named = rows.filter((r) => /Notebook|Netflix|Spotify/.test(text(r)));
    expect(named.map(text)).toEqual(["Notebook DellNovo+R$ 489,90›", "NetflixSaiu−R$ 55,90›", "SpotifySubiu+R$ 2,00›"]);
    fireEvent.click(named[1]);
    expect(navigate).toHaveBeenLastCalledWith({ to: LEDGER, search: { fc_inv: "2026-11", fc_q: "Netflix" } });
  });

  it("Mudou sem fatura anterior: 'Sem fatura de outubro para comparar.'", async () => {
    const invoice = invoiceWire();
    invoice.changes = { previous_available: false, previous_month: null, categories: [], items: [], one_off: null };
    mount({ invoice });
    expect(text(await block("invoice-changes"))).toContain("Sem fatura de outubro para comparar.");
  });

  it("Saídas por semana → chip 'Semana' (início e fim); só compras avulsas e sem parcelas; semana sem compra = R$ 0,00", async () => {
    const navigate = mount();
    const weeks = await block("weeks-block");
    const bar = await within(weeks).findByRole("button", { name: "Semana 02–08/11: R$ 640,68" });
    expect(within(weeks).getByRole("button", { name: "Semana 09–15/11: R$ 0,00" })).toBeTruthy();
    fireEvent.click(bar);
    expect(navigate).toHaveBeenLastCalledWith({ to: LEDGER, search: { fc_inv: "2026-11", fc_wk: "2026-11-02..2026-11-08" } });
    const call = http.calls.find((c) => c.path === "/transactions/summary");
    expect(call.params).toMatchObject({ credit_card_id: 1, invoice_id: 111, commitment_kind: "one_off", include_breakdown: true });
    expect(text(weeks)).toContain("Parcelas (R$ 764,07) ficam fora das semanas · barras sólidas");
    expect(text(within(weeks).getByRole("button", { name: "Semana 23–29/11, em curso: R$ 71,82" }))).toContain("em curso");
  });

  it("valor só na barra escolhida: a de maior valor por padrão, e a barra sob o mouse", async () => {
    mount();
    const weeks = await block("weeks-block");
    await within(weeks).findByRole("button", { name: "Semana 02–08/11: R$ 640,68" });
    const visible = () => within(weeks).getAllByTestId("chart-bar").filter((b) => b.firstChild.style.visibility === "visible").map((b) => b.getAttribute("aria-label"));
    expect(visible()).toEqual(["Semana 02–08/11: R$ 640,68"]);
    fireEvent.mouseEnter(within(weeks).getByRole("button", { name: "Semana 16–22/11: R$ 133,94" }));
    expect(visible()).toEqual(["Semana 16–22/11: R$ 133,94"]);
  });

  it("Orçamentos: só categorias com orçamento; a linha abre a categoria; sem nenhum, 'Criar orçamento' vai ao formulário novo", async () => {
    const navigate = mount({ budgets: { budgets: [{ tag_id: "cat-food", period_type: "monthly", is_active: true, amount: money(600), spent_amount: money(540) }] } });
    const row = await screen.findByTestId("budget-row");
    expect(text(row)).toBe("Alimentação · R$ 540,00 de R$ 600,00 no mêsR$ 509,15 nesta fatura");
    fireEvent.click(row);
    expect(navigate).toHaveBeenLastCalledWith({ to: LEDGER, search: { fc_inv: "2026-11", fc_lcat: "cat-food" } });
  });

  it("Orçamentos vazio: 'Nenhuma categoria desta fatura tem orçamento.' e Criar orçamento", async () => {
    const navigate = mount();
    const b = await block("budgets-block");
    await within(b).findByText("Nenhuma categoria desta fatura tem orçamento.");
    fireEvent.click(within(b).getByRole("button", { name: "Criar orçamento" }));
    const arg = navigate.mock.calls.at(-1)[0];
    expect(arg.to).toBe("/planning/budgets");
    expect(arg.search({})).toMatchObject({ new: "budget" });
  });

  it("Resumo da fatura: 'Parcelas · 2' abre as parcelas desta fatura; as outras duas linhas dizem o que há", async () => {
    const navigate = mount();
    const b = await block("budgets-block");
    const parcels = await within(b).findByRole("button", { name: /Parcelas · 2/ });
    expect(text(parcels)).toBe("Parcelas · 2R$ 764,07");
    expect(text(b)).toContain("Recorrências e estornosnenhum nesta fatura");
    expect(text(b)).toContain("Terminam neste ciclonenhuma");
    fireEvent.click(parcels);
    expect(navigate).toHaveBeenLastCalledWith({ to: LEDGER, search: { fc_inv: "2026-11", fc_kind: "installment" } });
  });

  it("Evolução: 'out · paga' abre outubro; 'dez · prevista' abre a própria fatura prevista; a atual é a escolhida", async () => {
    const navigate = mount();
    const evo = await block("evolution-block");
    const labels = (await within(evo).findAllByTestId("chart-bar")).map((b) => text(b.lastChild));
    expect(labels).toEqual(["jun", "jul", "ago", "set", "out · paga", "nov · aberta", "dez · prevista"]);
    fireEvent.click(within(evo).getByRole("button", { name: /Fatura de outubro/ }));
    expect(navigate).toHaveBeenLastCalledWith({ to: `/cards/${PUB}/invoices/2026/10` });
    const forecast = within(evo).getByRole("button", { name: "Fatura de dezembro, prevista: R$ 1.201,17" });
    fireEvent.click(forecast);
    expect(navigate).toHaveBeenLastCalledWith({ to: `/cards/${PUB}/invoices/2026/12` });
    expect(within(evo).getByRole("button", { name: /Fatura de novembro, aberta/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("Tendência: cada linha abre a categoria; só entram as categorias da fatura", async () => {
    const navigate = mount();
    const rows = await within(await block("trend-block")).findAllByTestId("trend-row");
    // Owner 05/12: o bloco mostra o que já aconteceu, não uma previsão; "Tendência" lia como previsão.
    expect(within(await block("trend-block")).getByRole("heading", { level: 2 }).textContent).toBe("Como cada categoria mudou");
    expect(rows.map((r) => text(r.children[1]))).toEqual(["Alimentação", "Compras pessoais", "Transporte"]);
    // Owner 05/12: toda linha mostra o valor desta fatura (nada em branco); o nome não é cortado numa linha só.
    for (const r of rows) expect(within(r).getByTestId("trend-amount").textContent).toMatch(/^R\$/);
    expect(within(rows[0]).getByTestId("trend-name").style.whiteSpace).not.toBe("nowrap");
    fireEvent.click(rows[0]);
    expect(navigate).toHaveBeenLastCalledWith({ to: LEDGER, search: { fc_inv: "2026-11", fc_lcat: "cat-food" } });
  });

  it("Itens recentes: a linha abre a compra destacada; 'Ver todos na aba Extrato' abre sem item", async () => {
    const navigate = mount();
    const recent = await block("recent-block");
    const rows = await within(recent).findAllByTestId("recent-item");
    expect(rows.map(text)).toEqual(["27 nov.iFoodAlimentação−R$ 71,82›", "19 nov.DrogasilSaúde−R$ 50,97›", "17 nov.DrogasilSaúde−R$ 82,97›"]);
    fireEvent.click(rows[0]);
    expect(navigate).toHaveBeenLastCalledWith({ to: LEDGER, search: { fc_inv: "2026-11", fc_row: "901" } });
    fireEvent.click(within(recent).getByRole("button", { name: "Ver todos na aba Extrato" }));
    expect(navigate).toHaveBeenLastCalledWith({ to: LEDGER, search: { fc_inv: "2026-11" } });
  });

  it("os atalhos de uma fatura passada carregam a fatura DELA (não a de novembro)", async () => {
    http = installHttp(routesFor({ invoice: invoiceWire({ month: "2026-10", status: "paid", paid_date: "2026-11-07", closing_date: "2026-10-30", due_date: "2026-11-07" }) }));
    const navigate = vi.fn();
    render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={10} navigate={navigate} organizationId={ORG} onReconcileInvoice={vi.fn()} />);
    fireEvent.click((await within(await block("category-breakdown")).findAllByTestId("category-row"))[0]);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: LEDGER, search: { fc_inv: "2026-10", fc_lcat: "cat-food" } }));
  });

  it("fatura passada (outubro): 'Saídas por semana' mostra as semanas do ciclo de OUTUBRO e o chip leva fc_inv 2026-10 com a semana de outubro", async () => {
    const octWeeks = { total_income: money(0), total_expenses: money(350), balance: money(-350), breakdown: { by_category: [], by_month: [], by_invoice: [], by_week: [{ week_start: "2026-10-05", amount: money(100) }, { week_start: "2026-10-12", amount: money(250) }] } };
    http = installHttp(routesFor({ week: octWeeks, invoice: invoiceWire({ month: "2026-10", status: "paid", paid_date: "2026-11-07", closing_date: "2026-10-30", due_date: "2026-11-07", spending_pace: { cycle_start: "2026-10-01", cycle_end: "2026-10-30", current: [], previous: null } }) }));
    const navigate = vi.fn();
    render(<CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={10} navigate={navigate} organizationId={ORG} onReconcileInvoice={vi.fn()} />);
    const weeks = await block("weeks-block");
    const labels = (await within(weeks).findAllByTestId("chart-bar")).map((b) => b.getAttribute("aria-label"));
    expect(labels).toEqual(WEEKS_OCT);
    expect(labels.join(" ")).not.toMatch(/\/11/);
    fireEvent.click(within(weeks).getByRole("button", { name: "Semana 12–18/10: R$ 250,00" }));
    expect(navigate).toHaveBeenLastCalledWith({ to: LEDGER, search: { fc_inv: "2026-10", fc_wk: "2026-10-12..2026-10-18" } });
  });
});
