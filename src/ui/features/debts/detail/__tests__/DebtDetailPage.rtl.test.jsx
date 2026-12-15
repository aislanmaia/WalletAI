// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../../api/__fixtures__/debt_family.example.json";
import actionsFx from "../../../../../api/__fixtures__/debt_actions.example.json";

const api = vi.hoisted(() => ({ getDebt: vi.fn(), getDebtSchedule: vi.fn(), listDebtEvents: vi.fn(), completeDebtTerms: vi.fn(), reverseDebtMovement: vi.fn() }));
vi.mock("../../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));

import { clearCurrencyRegistry, setCurrencyRegistry } from "../../../../money/currencyRegistry.js";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { DebtDetailScreen } from "../DebtDetailScreen.jsx";
import { MobileChromeContext } from "../../../../layouts/mobileChrome.js";
import { useUrlChoice } from "../../../../routing/useUrlChoice.js";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const clone = (x) => JSON.parse(JSON.stringify(x));
const TODAY = "2026-12-05";
const ORG = "org-1";
const renderScreen = (props = {}) => render(<DebtDetailScreen organizationId={ORG} debtId="d1" today={TODAY} {...props} />);
const spec = (id) => document.querySelector(`[data-spec="${id}"]`);

beforeEach(() => {
  clearRequestMemory();
  api.getDebt.mockResolvedValue(clone(family.detail_calculated));
  api.getDebtSchedule.mockResolvedValue(clone(family.schedule));
  api.listDebtEvents.mockResolvedValue(clone(family.events));
});
afterEach(() => { clearCurrencyRegistry(); clearDebtNotice(); cleanup(); vi.clearAllMocks(); });

describe("B3 detalhe calculado (desktop)", () => {
  it("mostra cabeçalho, total a pagar e a linha das parcelas com a última diferente (R-D2, P11)", async () => {
    renderScreen();
    expect(await screen.findByRole("heading", { name: "Financiamento do carro" })).toBeTruthy();
    expect(spec("D3").textContent).toContain("Veículo");
    expect(spec("D3").textContent).toContain("Ativa");
    expect(spec("D4").textContent).toMatch(/^Cadastrada por .* \(consultora\) · \d{2}\/\d{2}\/\d{4}$/);
    const total = spec("D6");
    expect(total.textContent).toContain("R$ 67.444,68");
    await waitFor(() => expect(total.textContent).toContain("36 parcelas de R$ 1.873,47 · a última de R$ 1.873,23"));
    expect(total.textContent).toContain("com os juros, pelas parcelas do contrato");
  });

  it("“Se quitar hoje”: anotação do dia vira valor exato sem ≈; sem anotação, estimativa (R-D3, R-A12)", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    expect(spec("D7").textContent).toContain("R$ 50.010,00");
    expect(spec("D7").textContent).toContain("desconto de R$ 17.434,68 nos juros · valor do banco de 05/12");
    expect(spec("D7").textContent).toContain("o Fincla estimava ≈ R$ 50.139");
    cleanup();
    const d = clone(family.detail_calculated);
    d.position.payoff_today.lender_quote = null;
    api.getDebt.mockResolvedValue(d);
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    expect(spec("D7").textContent).toContain("≈ R$ 50.139");
    expect(spec("D7").textContent).toContain("desconto de ≈ R$ 17.306 nos juros");
    expect(spec("D7").textContent).toContain("pelo contrato, em 05/12 · o valor oficial vem do banco");
  });

  it("Detalhes abre no computador com as 3 linhas e a linha do saldo do banco", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    const det = spec("D8").textContent;
    expect(det).toContain("Detalhes ▴");
    expect(det).toContain("R$ 18.041,51");
    expect(det).toContain("12 pagas · 36 restantes");
    expect(det).toContain("do banco, 05/12");
    expect(det).toContain("diferença R$ 0,00");
  });

  it("progresso em barra acima de 24 parcelas, com a linha de datas (R-D5)", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    expect(spec("D9").textContent).toContain("12/48 · faltam 36 · a 13ª vence em 10/12 · a última em 10/11/2029");
    expect(spec("D9").querySelector('[data-mode="bar"]')).toBeTruthy();
  });

  it("Parcelas: linha antes do Fincla, próxima, recolhidas e total consistentes (R-D6, R-D10)", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("tab", { name: "Parcelas" }));
    await waitFor(() => expect(spec("D22")).toBeTruthy());
    expect(spec("D22").textContent).toContain("1ª a 8ª");
    expect(spec("D22").textContent).toContain("dez/25 a jul/26");
    expect(spec("D22").textContent).toContain("paga antes do Fincla");
    expect(spec("D24").textContent).toContain("prevista em 5 dias");
    expect(spec("D25").textContent).toContain("Mostrar da 17ª à 46ª (30 parcelas)");
    const total = spec("D26").textContent;
    expect(total).toContain("13ª a 48ª");
    expect(total).toContain("R$ 18.041,51");
    expect(total).toContain("R$ 49.403,17");
    expect(total).toContain("R$ 67.444,68");
  });

  it("menu ⋯ de dívida ativa na ordem da SPEC (B6.0)", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    const labels = within(screen.getByRole("menu")).getAllByRole("menuitem").map((b) => b.textContent);
    expect(labels).toEqual(["Pagamento extra", "Quitar", "Informar saldo do banco", "Informar valor para quitar", "Editar dados", "Arquivar", "Excluir"]);
  });
});

describe("B3.6 declarado, B3.7 quitada, B3.8 indisponível", () => {
  it("declarado: números informados, “—” onde falta a taxa, cartão “Falta pouco”", async () => {
    api.getDebt.mockResolvedValue(clone(family.detail_declared));
    renderScreen();
    await screen.findByRole("heading", { name: "Empréstimo pessoal" });
    expect(spec("D60").textContent).toContain("R$ 7.961,20");
    expect(spec("D60").textContent).toContain("13 parcelas de R$ 612,40");
    expect(spec("D60").textContent).toContain("soma das parcelas que faltam, como você informou");
    expect(spec("D7").textContent).toContain("—");
    expect(spec("D7").textContent).toContain("Sem a taxa, o Fincla não estima o desconto.");
    expect(spec("D62").textContent).toContain("Falta do valor emprestado—");
    expect(spec("D63").textContent).toContain("11/24 · faltam 13 · a 12ª vence em 05/01/2027 · a última em");
    expect(await screen.findByText("3 de 6 informados")).toBeTruthy();
    expect(spec("D64").textContent).toContain("Taxa de juros —falta");
  });

  it("conta indisponível: faixa D76, “36 × R$ 1.873,47”, juros e se quitar hoje “—”, extra e quitar desabilitados com D79", async () => {
    api.getDebt.mockResolvedValue(clone(family.detail_unavailable));
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    expect(spec("D76").textContent).toContain("O Fincla não conseguiu refazer a conta desta dívida agora.");
    expect(spec("D6").textContent).toContain("36 × R$ 1.873,47");
    expect(spec("D7").textContent).not.toMatch(/R\$ \d/);
    expect(spec("D8").textContent).toContain("Juros que ainda vão correr—");
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Pagamento extra" }).disabled).toBe(true);
    expect(within(menu).getByRole("menuitem", { name: "Quitar" }).disabled).toBe(true);
    expect(within(menu).getByRole("menuitem", { name: "Editar dados" }).disabled).toBe(false);
    expect(within(menu).getAllByText("Indisponível enquanto a conta desta dívida não for refeita.")).toHaveLength(2);
    expect(menu.querySelectorAll('[data-spec="D79"]')).toHaveLength(2);
    // D80: os itens que continuam normais, e só eles
    expect(Array.from(menu.querySelectorAll('[data-spec="D80"]')).map((n) => n.textContent)).toEqual(expect.arrayContaining(["Editar dados", "Informar saldo do banco", "Arquivar"]));
    expect(menu.querySelectorAll('[data-spec="D80"]').length).toBe(5);
  });

  it("quitada com a forma real do BE (settle_response.debt: restante 0,00): sem “R$ 0,00” nem “0 quitadas juntas”; as quitadas juntas vêm do cronograma", async () => {
    api.getDebt.mockResolvedValue(clone(actionsFx.settle_response.debt));
    const sch = clone(family.schedule);
    sch.rows = sch.rows.map((r) => (r.status === "projected" ? { ...r, status: "settled" } : r));
    api.getDebtSchedule.mockResolvedValue(sch);
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    expect(spec("D71").textContent).toContain("R$ 50.010,00");
    expect(spec("D72").textContent).toContain("R$ 17.434,68");
    expect(spec("D72").textContent).not.toContain("R$ 0,00");
    await waitFor(() => expect(spec("D73").textContent).toContain("12 pagas · 36 quitadas juntas"));
    for (const id of ["D71", "D72", "D73", "D74"]) expect(spec(id).textContent).not.toMatch(/R\$ 0,00|0 quitadas/);
  });
  it("quitada: blocos do BE sem subtrair, menu reduzido (B6.0)", async () => {
    const d = clone(family.detail_calculated);
    d.status = "settled";
    d.settled_on = "2026-12-05";
    d.settlement = { settled_on: "2026-12-05", paid: { amount: "50010.00", currency: "BRL" }, principal: { amount: "49403.17", currency: "BRL" }, cost: { amount: "606.83", currency: "BRL" }, interest_forgone: { amount: "17434.68", currency: "BRL" }, estimate_at_the_time: { amount: "50139.01", currency: "BRL" }, account: { id: "a", name: "Conta principal" }, movement_id: "m", event_id: "e", reopens_if_undone: { installments: [], total: null } };
    api.getDebt.mockResolvedValue(d);
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    expect(spec("D70").textContent).toContain("Quitada");
    expect(spec("D71").textContent).toContain("Quitada em 05/12/2026");
    expect(spec("D71").textContent).toContain("R$ 50.010,00");
    expect(spec("D71").textContent).toContain("o Fincla estimava ≈ R$ 50.139; o banco pediu R$ 50.010,00");
    expect(spec("D72").textContent).toContain("R$ 17.434,68");
    expect(spec("D73").textContent).toContain("Juros do períodoR$ 606,83");
    expect(spec("D74").textContent).toBe("Nada a pagar. As parcelas deixaram de ser lançadas em 05/12/2026.");
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["Desfazer quitação", "Editar dados", "Arquivar", "Excluir"]);
  });
});

describe("estados e organização (R-G2, R-G15)", () => {
  it("erro do detalhe nunca vira vazio: mensagem + Tentar de novo", async () => {
    api.getDebt.mockRejectedValue({ response: { status: 500 } });
    renderScreen();
    expect(await screen.findByText("Não foi possível carregar esta dívida.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });

  it("404 vira “não encontrada” com link para Dívidas", async () => {
    api.getDebt.mockRejectedValue({ response: { status: 404 } });
    renderScreen();
    expect(await screen.findByText(/Dívida não encontrada/)).toBeTruthy();
  });

  it("a organização entra no pedido e a resposta atrasada da org anterior é descartada", async () => {
    let late;
    api.getDebt.mockImplementationOnce(() => new Promise((r) => { late = r; }));
    const { rerender } = renderScreen();
    api.getDebt.mockResolvedValueOnce({ ...clone(family.detail_calculated), name: "Da org 2" });
    rerender(<DebtDetailScreen organizationId="org-2" debtId="d1" today={TODAY} />);
    expect(await screen.findByRole("heading", { name: "Da org 2" })).toBeTruthy();
    late(clone(family.detail_calculated));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole("heading", { name: "Financiamento do carro" })).toBeNull();
    expect(api.getDebt).toHaveBeenCalledWith("org-2", "d1");
  });
});

describe("D14 convite pós-extra: só derivado dos eventos (E7) carregados", () => {
  const ev = (type, date, over = {}) => ({ ...clone(family.events.items[0]), id: `${type}-${date}`, type, effective_date: date, reversed: false, reversed_by_event_id: null, payload: {}, ...over });
  const show = async (items, debtOver = {}) => {
    api.getDebt.mockResolvedValue({ ...clone(family.detail_calculated), ...debtOver });
    api.listDebtEvents.mockResolvedValue({ ...clone(family.events), items });
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    await waitFor(() => expect(api.listDebtEvents).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 30));
  };
  it("extra depois do último saldo informado: o convite aparece", async () => {
    await show([ev("PREPAYMENT_APPLIED", "2026-12-04", { payload: { application: "reduce_term" } }), ev("BALANCE_OBSERVED", "2026-12-01")]);
    expect(spec("D14")).toBeTruthy();
  });
  it("saldo com data ≥ a do extra, ou extra estornado, ou sem extra: sem convite", async () => {
    await show([ev("PREPAYMENT_APPLIED", "2026-12-04"), ev("BALANCE_OBSERVED", "2026-12-04")]);
    expect(spec("D14")).toBeNull();
    cleanup();
    await show([ev("PREPAYMENT_APPLIED", "2026-12-04", { reversed: true })]);
    expect(spec("D14")).toBeNull();
    cleanup();
    await show([ev("OPENED", "2026-01-01")]);
    expect(spec("D14")).toBeNull();
  });
  it("campos que o contrato não tem (events_hint, position.last_extra_on) não fazem o convite aparecer", async () => {
    await show([ev("OPENED", "2026-01-01")], { events_hint: { invite_balance: true }, position: { ...clone(family.detail_calculated).position, last_extra_on: "2026-12-04", last_observed: null } });
    expect(spec("D14")).toBeNull();
  });
  it("“Pagamento extra · a confirmar” só quando application é null", async () => {
    api.getDebt.mockResolvedValue(clone(family.detail_calculated));
    api.listDebtEvents.mockResolvedValue({ ...clone(family.events), items: [ev("PREPAYMENT_APPLIED", "2026-12-04", { amount: { amount: "1000.00", currency: "BRL" }, payload: { application: "reduce_payment" } }), ev("PREPAYMENT_APPLIED", "2026-12-03", { amount: { amount: "500.00", currency: "BRL" }, payload: { application: null } })] });
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("tab", { name: "Termos e histórico" }));
    await waitFor(() => expect(spec("D53")).toBeTruthy());
    const text = spec("D53").textContent;
    expect(text).toContain("parcela menor");
    expect(text.match(/a confirmar/g)).toHaveLength(1);
  });
});

describe("Parcelas: linha parcial (A61)", () => {
  it("parcial mostra “Marcar como paga” (completa o resto) sem abrir a transação ao clicar; no celular também", async () => {
    const sch = clone(family.schedule);
    const row = sch.rows.find((r) => r.number === 12);
    row.status = "partially_paid";
    row.paid_amount = { amount: "1000.00", currency: "BRL" };
    api.getDebtSchedule.mockResolvedValue(sch);
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("tab", { name: "Parcelas" }));
    const tr = await waitFor(() => { const el = document.querySelector('tr[data-status="partially_paid"]'); if (!el) throw new Error("sem linha"); return el; });
    expect(within(tr).getByRole("button", { name: "Marcar como paga" })).toBeTruthy();
    cleanup();
    renderScreen({ isMobile: true });
    await waitFor(() => expect(spec("D-M1")).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Parcelas" }));
    const paidSection = within(await screen.findByRole("region", { name: "Pagas" }));
    expect(paidSection.getAllByRole("button", { name: "Marcar como paga" })).toHaveLength(1);
  });
});

describe("reload: true dos erros (R-G2)", () => {
  it("DEBT_OFFER_CHANGED: mostra a mensagem, refaz o E2 e a tela passa a mostrar a oferta nova", async () => {
    // O id da dívida é o da rota (`debtId`): a notificação de escrita só atinge a leitura da MESMA dívida.
    const first = { ...clone(family.detail_offer_pending), id: "d1" };
    const next = { ...clone(family.detail_offer_pending), id: "d1" };
    next.implied_rate_offer.rate = { value: "0.0185", period: "month", basis: "effective" };
    api.getDebt.mockResolvedValueOnce(first).mockResolvedValue(next);
    api.completeDebtTerms.mockRejectedValue({ response: { status: 409, data: { detail: { error: "DEBT_OFFER_CHANGED", params: {} } } } });
    renderScreen();
    const link = await screen.findByRole("button", { name: /usar a taxa estimada \(≈ 1,79%\)/ });
    expect(link.getAttribute("data-spec")).toBe("D67");
    fireEvent.click(link);
    expect(api.completeDebtTerms).toHaveBeenCalledWith(expect.any(String), "d1", { source: "implied_rate", offer_rate: "0.0179" });
    expect(await screen.findByText("A taxa estimada mudou. Confira de novo.")).toBeTruthy();
    expect(await screen.findByRole("button", { name: /usar a taxa estimada \(≈ 1,85%\)/ })).toBeTruthy();
    expect(api.getDebt).toHaveBeenCalledTimes(2);
  });
});

describe("dívida quitada e arquivada", () => {
  it("quitada → arquivada mostra o bloco de quitada, sem “Se quitar hoje” nem “Total a pagar”, mantendo o menu de arquivada", async () => {
    const d = clone(family.detail_calculated);
    d.status = "archived";
    d.settled_on = "2026-12-05";
    d.settlement = { settled_on: "2026-12-05", paid: { amount: "50010.00", currency: "BRL" }, principal: { amount: "49403.17", currency: "BRL" }, cost: { amount: "606.83", currency: "BRL" }, interest_forgone: { amount: "17434.68", currency: "BRL" }, account: { id: "a", name: "Conta principal BRL" } };
    api.getDebt.mockResolvedValue(d);
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    expect(spec("D71").textContent).toContain("Quitada em 05/12/2026");
    expect(document.body.textContent).not.toContain("Se quitar hoje");
    expect(document.body.textContent).not.toContain("Total a pagar");
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    expect(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Desarquivar" })).toBeTruthy();
  });
  it("o cartão de Detalhes não mostra “Juros que ainda vão correr” mesmo com future_interest diferente de zero", async () => {
    const d = clone(family.detail_calculated);
    d.status = "archived";
    d.settled_on = "2026-12-05";
    d.future_interest = { amount: "321.00", currency: "BRL" };
    api.getDebt.mockResolvedValue(d);
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    expect(document.body.textContent).not.toContain("Juros que ainda vão correr");
    expect(document.body.textContent).not.toContain("R$ 321,00");
    cleanup();
    const live = clone(family.detail_calculated);
    api.getDebt.mockResolvedValue(live);
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    expect(document.body.textContent).toContain("Juros que ainda vão correr");
  });
});

describe("B3.5 histórico: estornos", () => {
  const open = async (events) => {
    api.listDebtEvents.mockResolvedValue({ ...clone(family.events), items: events });
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("tab", { name: "Termos e histórico" }));
    await waitFor(() => expect(spec("D53")).toBeTruthy());
    return spec("D53");
  };
  const base = () => clone(family.events.items);
  // Forma real do BE: o estorno COPIA `effective_date` do original; o dia do estorno está em `recorded_at` (instante).
  const reversal = (original, over = {}) => ({ ...clone(original), id: "rev-1", type: "EVENT_REVERSED", reversed: false, reversed_by_event_id: null, effective_date: original.effective_date, recorded_at: "2026-12-07T15:00:00Z", sequence: 9, payload: {}, amount: null, ...over });
  it("saldo informado estornado: o original fica riscado com o dia LOCAL de recorded_at do estorno (não o effective_date copiado) e NÃO nasce “Quitação desfeita”", async () => {
    const items = base();
    const bal = items.find((e) => e.type === "BALANCE_OBSERVED");
    bal.reversed = true;
    bal.reversed_by_event_id = "rev-1";
    items.push(reversal(bal, { recorded_at: "2026-12-07T15:00:00Z" }));
    const hist = (await open(items)).textContent;
    expect(hist).not.toContain("Quitação desfeita");
    expect(spec("D54").textContent).toContain("desfeita em 07/12/2026");
    expect(spec("D54").textContent).not.toContain("desfeita em 05/12/2026");
    expect(document.querySelectorAll('[data-spec="D54"]')).toHaveLength(1);
  });
  it("quitação estornada: “Quitação desfeita” com a data do estorno, o valor da quitação e as parcelas a confirmar em ordinais (A47)", async () => {
    const items = base();
    items.push({ ...clone(items[0]), id: "settled-1", type: "SETTLED", reversed: true, reversed_by_event_id: "rev-2", effective_date: "2026-12-05", sequence: 7, payload: {}, amount: { amount: "50010.00", currency: "BRL" } });
    items.push({ ...clone(items[0]), id: "rev-2", type: "EVENT_REVERSED", reversed: false, reversed_by_event_id: null, effective_date: "2026-12-05", recorded_at: "2026-12-08T15:00:00Z", sequence: 8, payload: { to_confirm_seqs: [13, 14] }, amount: null, recorded_by: { name: "Camila" } });
    const hist = (await open(items)).textContent;
    expect(hist).toContain("Quitação desfeita");
    expect(hist).toContain("desfeita em 08/12/2026");
    expect(hist).toContain("pagamento de R$ 50.010,00 estornado · 13ª e 14ª a confirmar · por Camila");
  });
  describe("um pagamento, uma linha (extras agrupados por movimentação)", () => {
    const mov = (id) => ({ id, kind: "prepayment", account: { id: "a", name: "Conta principal BRL" } });
    const app = (id, movId, seq, application, over = {}) => ({ ...clone(base()[0]), id, type: "PREPAYMENT_APPLIED", movement: mov(movId), reversed: false, reversed_by_event_id: null, effective_date: "2026-12-05", recorded_at: "2026-12-05T12:00:00Z", sequence: seq, payload: { application }, amount: { amount: "1000.00", currency: "BRL" }, ...over });
    const rev = (id, seq, at) => ({ ...clone(base()[0]), id, type: "EVENT_REVERSED", reversed: false, reversed_by_event_id: null, effective_date: "2026-12-05", recorded_at: at, sequence: seq, payload: {}, amount: null });
    const rows = (hist) => [...hist.querySelectorAll("div")].map((d) => d.textContent).filter((t) => t.includes("Pagamento extra de"));
    it("E20 simples: uma linha só, com a escolha nova e sem risco", async () => {
      const a1 = app("x1", "m1", 5, null, { reversed: true, reversed_by_event_id: "r1" });
      const items = [...base(), a1, rev("r1", 6, "2026-12-06T12:00:00Z"), app("x2", "m1", 7, "reduce_payment")];
      const hist = await open(items);
      expect(rows(hist).filter((t) => t.startsWith("05/12/2026"))).toHaveLength(1);
      expect(hist.textContent).toContain("parcela menor");
      expect(hist.textContent).not.toContain("a confirmar");
      expect(hist.textContent).not.toContain("desfeita");
    });
    it("E20 e depois E21: uma linha, riscada, com o dia local do estorno que deixou sem evento vivo", async () => {
      const items = [...base(),
        app("x1", "m1", 5, null, { reversed: true, reversed_by_event_id: "r1" }), rev("r1", 6, "2026-12-06T12:00:00Z"),
        app("x2", "m1", 7, "reduce_payment", { reversed: true, reversed_by_event_id: "r2" }), rev("r2", 8, "2026-12-08T12:00:00Z")];
      const hist = await open(items);
      expect(document.querySelectorAll('[data-spec="D54"]')).toHaveLength(1);
      expect(spec("D54").textContent).toContain("desfeita em 08/12/2026");
      expect(spec("D54").querySelector("span[style*='line-through']")).toBeTruthy();
      expect(hist.textContent.match(/Pagamento extra de/g)).toHaveLength(1);
    });
    it("desfazer o E20: volta a valer a escolha anterior, ainda uma linha e viva", async () => {
      const items = [...base(),
        app("x1", "m1", 5, null), app("x2", "m1", 6, "reduce_payment", { reversed: true, reversed_by_event_id: "r2" }), rev("r2", 7, "2026-12-07T12:00:00Z")];
      const hist = await open(items);
      expect(hist.textContent.match(/Pagamento extra de/g)).toHaveLength(1);
      expect(hist.textContent).toContain("termina antes · a confirmar");
      expect(document.querySelector('[data-spec="D54"]')).toBeNull();
    });
    it("parcela com excesso apagada e restaurada: o extra aparece uma vez só", async () => {
      const items = [...base(),
        app("x1", "m1", 5, "reduce_payment", { reversed: true, reversed_by_event_id: "r1" }), rev("r1", 6, "2026-12-06T12:00:00Z"),
        app("x2", "m1", 7, "reduce_payment")];
      const hist = await open(items);
      expect(hist.textContent.match(/Pagamento extra de/g)).toHaveLength(1);
      expect(document.querySelector('[data-spec="D54"]')).toBeNull();
    });
    it("desfazer e refazer (duas movimentações): duas linhas, a primeira riscada", async () => {
      const items = [...base(),
        app("x1", "m1", 5, "reduce_payment", { reversed: true, reversed_by_event_id: "r1" }), rev("r1", 6, "2026-12-06T12:00:00Z"),
        app("x2", "m2", 7, "reduce_payment", { effective_date: "2026-12-07" })];
      const hist = await open(items);
      expect(hist.textContent.match(/Pagamento extra de/g)).toHaveLength(2);
      expect(document.querySelectorAll('[data-spec="D54"]')).toHaveLength(1);
    });
  });
  it("A47: a linha “Quitação desfeita” mostra e ordena pelo dia local de recorded_at do estorno (não o effective_date copiado)", async () => {
    const items = base();
    items.push({ ...clone(items[0]), id: "settled-1", type: "SETTLED", reversed: true, reversed_by_event_id: "rev-2", effective_date: "2026-12-05", recorded_at: "2026-12-05T12:00:00Z", sequence: 7, payload: {}, amount: { amount: "50010.00", currency: "BRL" } });
    items.push({ ...clone(items[0]), id: "rev-2", type: "EVENT_REVERSED", reversed: false, reversed_by_event_id: null, effective_date: "2026-12-05", recorded_at: "2026-12-09T15:00:00Z", sequence: 8, payload: {}, amount: null });
    await open(items);
    const undone = [...document.querySelectorAll('[data-spec="D53"] > div')].find((d) => d.textContent.includes("Quitação desfeita"));
    expect(undone.textContent.startsWith("09/12/2026")).toBe(true);
    const order = [...document.querySelectorAll('[data-spec="D53"] > div')].map((d) => d.textContent);
    expect(order.findIndex((t) => t.includes("Quitação desfeita"))).toBeLessThan(order.findIndex((t) => t.includes("Dívida quitada")));
    expect(document.querySelector('[data-spec="A47"]')).toBeTruthy();
  });
  it("Desfazer da linha agrupada manda o movement.id da movimentação (E21), mesmo depois de um E20", async () => {
    const mv = (id) => ({ id, kind: "prepayment", account: { id: "a", name: "Conta principal BRL" } });
    const mk = (id, seq, application, over = {}) => ({ ...clone(base()[0]), id, type: "PREPAYMENT_APPLIED", movement: mv("mov-77"), reversed: false, reversed_by_event_id: null, effective_date: "2026-12-05", recorded_at: "2026-12-05T12:00:00Z", sequence: seq, payload: { application }, amount: { amount: "1000.00", currency: "BRL" }, ...over });
    const r = { ...clone(base()[0]), id: "r1", type: "EVENT_REVERSED", reversed: false, reversed_by_event_id: null, recorded_at: "2026-12-06T12:00:00Z", sequence: 6, payload: {}, amount: null };
    const hist = await open([...base(), mk("x1", 5, null, { reversed: true, reversed_by_event_id: "r1" }), r, mk("x2", 7, "reduce_payment")]);
    api.reverseDebtMovement.mockResolvedValue({ ...clone(actionsFx.prepayment_response), undo: null });
    fireEvent.click(within(hist).getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(api.reverseDebtMovement).toHaveBeenCalled());
    expect(api.reverseDebtMovement.mock.calls[0].slice(0, 3)).toEqual([ORG, clone(family.detail_calculated).id, "mov-77"]);
  });
  it("paginação: estorno carregado sem a quitação original (outra página) NÃO some; nasce do estorno, sem valor", async () => {
    const items = base();
    items.push({ ...clone(items[0]), id: "rev-9", type: "EVENT_REVERSED", reversed: false, reversed_by_event_id: null, effective_date: "2026-12-05", recorded_at: "2026-12-08T15:00:00Z", sequence: 8, payload: { to_confirm_seqs: [13, 14] }, amount: null, recorded_by: { name: "Camila" } });
    const hist = (await open(items)).textContent;
    expect(hist).toContain("Quitação desfeita");
    expect(hist).toContain("13ª e 14ª a confirmar · por Camila");
    expect(hist).not.toContain("pagamento de");
  });
});

describe("B3.5 Termos e histórico e integração com o menu", () => {
  it("Termos: frase do contrato, campos, histórico intercalado com parcelas pagas e evento desfeito riscado (D50–D54)", async () => {
    setCurrencyRegistry([{ code: "BRL", name: "Real", symbol: "R$", decimal_places: 2, is_active: true }]);
    const ev = clone(family.events);
    ev.items[0].reversed = true;
    api.listDebtEvents.mockResolvedValue(ev);
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("tab", { name: "Termos e histórico" }));
    await waitFor(() => expect(spec("D50")).toBeTruthy());
    expect(spec("D50").textContent).toBe("Tabela Price · 1,79% ao mês (23,73% ao ano) · 48 parcelas mensais · vence todo dia 10");
    expect(spec("D51").textContent).toContain("Valor financiadoR$ 60.000,00");
    expect(spec("D51").textContent).toContain("1ª parcela10/12/2025");
    expect(spec("D51").textContent).toContain("Moeda e paísReal · Brasil");
    expect(spec("D51").textContent).toContain("Versão dos termos1 · desde o cadastro");
    expect(spec("D51").textContent).not.toContain("bate com a conta");
    await waitFor(() => expect(spec("D53")).toBeTruthy());
    const hist = spec("D53").textContent;
    expect(hist).toContain("Dívida cadastrada");
    expect(hist).toContain("9ª parcela paga");
    expect(spec("D54").textContent).toContain("desfeita");
    expect(spec("D54").querySelector("span[style*='line-through']")).toBeTruthy();
    expect(spec("D55").textContent).toBe("Editar dados");
    expect(document.body.textContent).not.toContain("Mudaram as condições");
  });

  it("erro do histórico fica no bloco com Tentar de novo (B3 §5)", async () => {
    api.listDebtEvents.mockRejectedValue({ response: { status: 500 } });
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("tab", { name: "Termos e histórico" }));
    expect(await screen.findByText("Não foi possível carregar o histórico.")).toBeTruthy();
  });

  it("erro do cronograma: Parcelas mostra o erro do bloco, não vazio (R-G2)", async () => {
    api.getDebtSchedule.mockRejectedValue({ response: { status: 500 } });
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("tab", { name: "Parcelas" }));
    expect(await screen.findByText("Não foi possível carregar as parcelas.")).toBeTruthy();
  });

  it("escolher “Pagamento extra” no ⋯ abre a janela; conta indisponível não abre (D79)", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Pagamento extra" }));
    expect(await screen.findByRole("dialog", { name: "Pagamento extra" })).toBeTruthy();
  });

  it("“Completar termos” navega para /debts/new/complete?debt={id}", async () => {
    api.getDebt.mockResolvedValue(clone(family.detail_declared));
    const nav = vi.fn();
    renderScreen({ onNavigate: nav });
    await screen.findByRole("heading", { name: "Empréstimo pessoal" });
    fireEvent.click(await screen.findByRole("button", { name: "Completar termos" }));
    expect(nav).toHaveBeenCalledWith("/debts/new/complete", { debt: "d1" });
  });

  it("celular: topo sem trilha, título no cabeçalho do topo nativo, abas “Termos”, Detalhes fechado e linha de progresso (D-M*)", async () => {
    renderScreen({ isMobile: true });
    await screen.findByText("Veículo · Banco", { exact: false }).catch(() => null);
    await waitFor(() => expect(spec("D-M1")).toBeTruthy());
    expect(spec("D1")).toBeNull();
    expect(spec("D-M1").textContent).toContain("Ativa");
    expect(screen.getByRole("tab", { name: "Termos" })).toBeTruthy();
    expect(spec("D-M4").textContent).toBe("Detalhes ▾");
    expect(spec("D-M5").textContent).toContain("12 de 48 pagas");
    expect(spec("D-M5").textContent).toContain("a 13ª vence em 10/12");
    expect(spec("D-M5").textContent).toContain("a última em 10/11/2029");
    expect(spec("D-M2").textContent).toContain("R$ 67.444,68");
  });

  it("celular, Parcelas: “Próximas” com “36 · R$ …”, 3 linhas, “Mostrar as outras 33”, “Pagas” com a contagem e “em 5 dias” (DetalheCelular 3)", async () => {
    renderScreen({ isMobile: true });
    await waitFor(() => expect(spec("D-M1")).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Parcelas" }));
    const next = within(await screen.findByRole("region", { name: "Próximas" }));
    expect(next.getByText("36 · R$ 67.444,68")).toBeTruthy();
    expect(next.getByText(/juros R\$ 884,32 · abate R\$ 989,15 · em 5 dias/)).toBeTruthy();
    expect(next.getAllByText(/^\d+ª · \d{2}\/\d{2}\/\d{4}$/).map((n) => n.textContent.slice(0, 3))).toEqual(["13ª", "14ª", "15ª"]);
    fireEvent.click(next.getByRole("button", { name: "Mostrar as outras 33" }));
    expect(next.getAllByText(/^\d+ª · /).length).toBe(36);
    const paid = within(screen.getByRole("region", { name: "Pagas" }));
    expect(paid.getByText("12")).toBeTruthy();
    expect(paid.getByText("1ª a 8ª · paga antes do Fincla")).toBeTruthy();
  });
  it("celular, última diferente (P11): 2 no começo, 3 no fim e “Mostrar da 3ª à …ª” (DetalheCelular 7)", async () => {
    const sch = clone(family.schedule);
    const rows = sch.rows.filter((r) => r.kind === "paid_before_group" || r.status === "paid");
    const open = sch.rows.filter((r) => r.status === "projected");
    const many = Array.from({ length: 100 }, (_, i) => ({ ...open[i % open.length], number: i + 1, seq: 1000 + i }));
    sch.rows = [...rows, ...many];
    sch.warnings = [{ code: "LAST_INSTALLMENT_DIVERGES", params: { last: { amount: "4698.21", currency: "BRL" } } }];
    api.getDebtSchedule.mockResolvedValue(sch);
    renderScreen({ isMobile: true });
    await waitFor(() => expect(spec("D-M1")).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Parcelas" }));
    const next = within(await screen.findByRole("region", { name: "Próximas" }));
    expect(next.getByRole("button", { name: "Mostrar da 3ª à 97ª (95 parcelas)" })).toBeTruthy();
    expect(next.getAllByText(/^\d+ª · /).map((n) => n.textContent.split(" ")[0])).toEqual(["1ª", "2ª", "98ª", "99ª", "100ª"]);
  });

  it("celular: o ⋯ vem do topo (useMobileMenu), com Pagamento extra e Quitar desabilitados e o motivo D79", async () => {
    api.getDebt.mockResolvedValue(clone(family.detail_unavailable));
    const setMenu = vi.fn();
    render(<MobileChromeContext.Provider value={{ setMenu, setTop: vi.fn(), setSelection: vi.fn(), setScroller: vi.fn() }}><DebtDetailScreen organizationId={ORG} debtId="d1" today={TODAY} isMobile /></MobileChromeContext.Provider>);
    await waitFor(() => expect(setMenu.mock.calls.some(([m]) => Array.isArray(m) && m.length === 7)).toBe(true));
    const items = setMenu.mock.calls.map(([m]) => m).filter((m) => Array.isArray(m) && m.length === 7).at(-1);
    expect(items.map((i) => i.label)).toEqual(["Pagamento extra", "Quitar", "Informar saldo do banco", "Informar valor para quitar", "Editar dados", "Arquivar", "Excluir"]);
    expect(items.filter((i) => i.disabled).map((i) => i.label)).toEqual(["Pagamento extra", "Quitar"]);
    expect(items[0].reason).toBe("Indisponível enquanto a conta desta dívida não for refeita.");
    expect(items.at(-1).danger).toBe(true);
    expect(screen.queryByRole("button", { name: "Mais ações" })).toBeNull();
  });
  it("atalho da Lista: ?action=record-balance abre “Informar valor para quitar” ao carregar e limpa o parâmetro (L35)", async () => {
    const Seed = () => { const [, set] = useUrlChoice("action", ["record-balance"]); React.useEffect(() => { set("record-balance"); }, []); return null; };
    render(<><Seed /><DebtDetailScreen organizationId={ORG} debtId="d1" today={TODAY} /></>);
    expect(await screen.findByRole("dialog", { name: "Informar valor para quitar" })).toBeTruthy();
    expect(spec("A55")).toBeTruthy();
  });
});

describe("paridade visual e layout (sem padding duplicado nem card zerado)", () => {
  it("computador: raiz não duplica recuo do shell, cards têm padding, D13 mostra valores (nunca —)", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    const rootPad = document.querySelector('[data-page="debtDetail"]').style.padding;
    expect(rootPad === "" || rootPad === "0px").toBe(true);
    for (const id of ["D11", "D12", "D13"]) {
      const p = spec(id).style.padding;
      expect(p, id).toBeTruthy();
      expect(p, id).not.toBe("0px");
    }
    expect(spec("D13").textContent).toContain("12 parcelas · 25%");
    expect(spec("D13").textContent).toContain("36 parcelas");
    expect(spec("D13").textContent).not.toContain("—");
    fireEvent.click(screen.getByRole("tab", { name: "Termos e histórico" }));
    await waitFor(() => expect(spec("D51")).toBeTruthy());
    await waitFor(() => expect(spec("D53")).toBeTruthy());
    expect(spec("D51").parentElement.style.padding).not.toBe("");
    expect(spec("D53").parentElement.style.padding).not.toBe("");
  });

  it("declarado: D64 e D65 têm padding e D11 não é exibido", async () => {
    api.getDebt.mockResolvedValue(clone(family.detail_declared));
    renderScreen();
    await screen.findByRole("heading", { name: "Empréstimo pessoal" });
    expect(spec("D11")).toBeNull();
    expect(document.body.textContent).not.toContain("Sem a conta refeita");
    expect(spec("D64").style.padding).toBeTruthy();
    expect(spec("D65").style.padding).toBeTruthy();
  });

  it("celular: exibe <h1> no topo da página e cards têm padding", async () => {
    renderScreen({ isMobile: true });
    await waitFor(() => expect(spec("D-M1")).toBeTruthy());
    expect(screen.getByRole("heading", { name: "Financiamento do carro", level: 1 })).toBeTruthy();
    for (const id of ["D11", "D12", "D13"]) {
      expect(spec(id).style.padding, id).toBeTruthy();
    }
  });
});
