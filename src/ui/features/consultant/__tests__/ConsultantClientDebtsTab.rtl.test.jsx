// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../api/__fixtures__/debt_family.example.json";
import sim from "../../../../api/__fixtures__/debt_simulation.example.json";
import actions from "../../../../api/__fixtures__/debt_actions.example.json";

const api = vi.hoisted(() => ({
  listDebts: vi.fn(), getDebt: vi.fn(), getDebtSchedule: vi.fn(), listDebtEvents: vi.fn(), simulatePayoff: vi.fn(),
  previewPrepayment: vi.fn(), registerPrepayment: vi.fn(), replayUndo: vi.fn(),
}));
vi.mock("../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { clearDebtNotice } from "../../debts/shared/debtNotice.jsx";
import { hold } from "../../debts/model/hooks/__tests__/debtHttpDouble.js";
import { ACCOUNT, CREATED, installCreateHttp, ok } from "../../debts/create/__tests__/createHarness.js";
import { ConsultantClientDebtsTab, installmentsOverIncome } from "../ConsultantClientDebtsTab.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const clone = (x) => JSON.parse(JSON.stringify(x));
const TODAY = "2026-12-05";
const ORG = "org-cliente";
const CLOSED = { ...clone(family.list), groups: [], items: [{ id: "d-closed", name: "Financiamento do carro", status: "settled", settled_on: "2026-12-05", settlement_paid: { amount: "50010.00", currency: "BRL" }, counterparty_name: "Banco Exemplo" }] };
const withClosed = (n = 1) => ({ ...clone(family.list), closed_counts: { settled: n, archived: 0 } });

const mount = (props = {}) => {
  const onOpenCards = vi.fn();
  render(<ConsultantClientDebtsTab organizationId={ORG} clientName="Camila Andrade" currency="BRL" monthlyIncome={9809} today={TODAY} onOpenCards={onOpenCards} {...props} />);
  return { onOpenCards };
};
let http = null;
const READ_ONLY_BADGE = "Só leitura · quem edita é o cliente";

beforeEach(() => {
  clearRequestMemory();
  api.listDebts.mockImplementation(async (_org, { status }) => (status === "closed" ? clone(CLOSED) : withClosed()));
  api.getDebt.mockResolvedValue(clone(family.detail_calculated));
  api.getDebtSchedule.mockResolvedValue(clone(family.schedule));
  api.listDebtEvents.mockResolvedValue(clone(family.events));
  api.simulatePayoff.mockResolvedValue(clone(sim.payoff_scenarios));
});
afterEach(() => { cleanup(); clearDebtNotice(); http?.uninstall(); http = null; vi.clearAllMocks(); clearRequestMemory(); });

describe("aba Dívidas do consultor: números", () => {
  it("mostra os quatro números, sem o selo de só leitura", async () => {
    mount();
    expect(await screen.findByText("Apartamento")).toBeTruthy();
    expect(screen.queryByText(READ_ONLY_BADGE)).toBeNull();
    expect(screen.getByText("Visto em 05/12/2026 · não muda com o período")).toBeTruthy();
    const nums = within(screen.getByTestId("debts-numbers"));
    expect(nums.getByText("Quanto deve").parentElement.textContent).toContain("R$ 366.783,88");
    expect(nums.getByText("dívidas + cartões")).toBeTruthy();
    expect(nums.getByText("Parcelas de dezembro").parentElement.textContent).toContain("R$ 4.477,87");
    expect(nums.getByText("1 paga · 2 a pagar")).toBeTruthy();
    expect(nums.getByText("Parcelas ÷ renda").parentElement.textContent).toContain("45,7%");
    expect(nums.getByText("renda mensal R$ 9.809")).toBeTruthy();
    expect(nums.getByText("Juros que ainda vão correr").parentElement.textContent).toContain("R$ 147.209,51");
    expect(nums.getByText("só das dívidas com taxa")).toBeTruthy();
  });

  it("sem renda no relatório: Parcelas ÷ renda é “—”, nunca 0%", async () => {
    mount({ monthlyIncome: null });
    await screen.findByText("Apartamento");
    const card = screen.getByText("Parcelas ÷ renda").parentElement;
    expect(card.textContent).toContain("—");
    expect(card.textContent).not.toContain("0%");
    expect(installmentsOverIncome({ total: { amount: "100.00", currency: "BRL" } }, 0, "BRL")).toBeNull();
    expect(installmentsOverIncome({ total: { amount: "100.00", currency: "BRL" } }, 1000, "USD")).toBeNull();
    expect(installmentsOverIncome({ total: null }, 1000, "BRL")).toBeNull();
  });

  it("a tabela traz a linha de cada dívida, Cartões e as quitadas", async () => {
    mount();
    const row = (await screen.findByText("Apartamento")).closest('[role="row"]');
    expect(row.textContent).toContain("Imóvel · Caixa");
    expect(row.textContent).toContain("SAC · 0,80% a.m.");
    expect(row.textContent).toContain("33/240");
    expect(row.textContent).toContain("R$ 284.418,00");
    expect(row.textContent).toContain("R$ 129.168,00");
    const noRate = screen.getByText("Empréstimo pessoal").closest('[role="row"]');
    expect(noRate.textContent).toContain("sem taxa");
    expect(noRate.textContent).toContain("—");
    expect(screen.getByText("vem de Cartões").closest('[role="row"]').textContent).toContain("R$ 6.960,00");
    expect(await screen.findByText("Dívidas quitadas e arquivadas (1)")).toBeTruthy();
    expect(await screen.findByText("Financiamento do carro · quitada em 05/12 · pagou R$ 50.010,00")).toBeTruthy();
    expect(screen.getByRole("group", { name: /Quanto deve por tipo/ })).toBeTruthy();
  });

  it("duas moedas sem cotação: “—” no total e a quebra por moeda", async () => {
    const list = withClosed(0);
    list.totals.owed_total = { total: null, by_currency: [{ amount: "100.00", currency: "BRL" }, { amount: "50.00", currency: "USD" }], consolidation: { target_currency: "BRL", rates: [], unavailable: "no_rate" } };
    api.listDebts.mockResolvedValue(list);
    mount();
    await screen.findByText("Apartamento");
    const owed = screen.getByText("Quanto deve").parentElement;
    expect(owed.textContent).toContain("—");
    expect(owed.textContent).toContain("R$ 100,00 + US$ 50,00");
  });
});

describe("aba Dívidas do consultor: ações da lista", () => {
  it("a lista (computador e celular) oferece o cadastro e nenhum ⋯ de linha", async () => {
    mount();
    await screen.findByText("Apartamento");
    expect(screen.getByRole("button", { name: "+ Cadastrar dívida" })).toBeTruthy();
    expect(screen.queryByText("⋯")).toBeNull();
    cleanup();
    mount({ narrow: true });
    await screen.findByText("Apartamento");
    expect(screen.getByRole("button", { name: "+ Cadastrar dívida" })).toBeTruthy();
  });

  it("cartões com erro: texto do piloto, sem ação de configurar", async () => {
    const list = withClosed(0);
    list.card_commitments = { status: "error" };
    api.listDebts.mockResolvedValue(list);
    mount();
    expect((await screen.findByRole("alert")).textContent).toContain("Não foi possível carregar os cartões. As dívidas acima estão certas.");
    expect(screen.queryByRole("button", { name: /configurar/i })).toBeNull();
    expect(screen.getByText("Quanto deve").parentElement.textContent).toContain("—");
  });
});

describe("aba Dívidas do consultor: navegação", () => {
  it("linha → detalhe com ações → ‹ Dívidas volta", async () => {
    mount();
    fireEvent.click((await screen.findByText("Apartamento")).closest('[role="row"]'));
    expect(await screen.findByRole("heading", { name: "Financiamento do carro" })).toBeTruthy();
    expect(api.getDebt.mock.calls[0].slice(0, 2)).toEqual([ORG, "00000000-0000-4000-8000-000000000006"]);
    expect(screen.getByRole("button", { name: /mais ações/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "‹ Dívidas" }));
    expect(await screen.findByRole("button", { name: "+ Cadastrar dívida" })).toBeTruthy();
    expect(screen.queryByText(READ_ONLY_BADGE)).toBeNull();
    expect(screen.getByText("Empréstimo pessoal")).toBeTruthy();
  });

  it("a linha de Cartões troca de aba", async () => {
    const { onOpenCards } = mount();
    fireEvent.click((await screen.findByText("vem de Cartões")).closest('[role="row"]'));
    expect(onOpenCards).toHaveBeenCalledTimes(1);
  });

  it("quitadas abre a gaveta (com Desarquivar nas arquivadas) e uma dívida dela abre o detalhe", async () => {
    CLOSED.items.push({ id: "d-arch", name: "Crediário", status: "archived", archived_at: "2026-08-01", counterparty_name: "Loja" });
    api.listDebts.mockImplementation(async (_org, { status }) => (status === "closed" ? clone(CLOSED) : withClosed(2)));
    mount();
    fireEvent.click((await screen.findByText("Dívidas quitadas e arquivadas (2)")).closest('[role="row"]'));
    expect(await screen.findByText("Crediário")).toBeTruthy();
    expect(screen.getByRole("button", { name: /desarquivar/i })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Detalhe" })[0]);
    expect(await screen.findByRole("button", { name: "‹ Dívidas" })).toBeTruthy();
    CLOSED.items.pop();
  });
});

describe("aba Dívidas do consultor: detalhe com escrita", () => {
  const openDetail = async (narrow = false) => {
    mount({ narrow });
    fireEvent.click((await screen.findByText("Apartamento")).closest(narrow ? "button" : '[role="row"]'));
    await screen.findByRole("heading", { name: "Financiamento do carro" });
  };

  it("o ⋯ traz as ações do app e a aba Termos traz Editar dados", async () => {
    await openDetail();
    fireEvent.click(screen.getByRole("button", { name: /mais ações/i }));
    for (const label of ["Pagamento extra", "Quitar", "Informar saldo do banco", "Informar valor para quitar", "Editar dados", "Arquivar", "Excluir"]) {
      expect(screen.getByRole("menuitem", { name: label })).toBeTruthy();
    }
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.click(screen.getByRole("tab", { name: "Termos e histórico" }));
    expect(await screen.findByRole("button", { name: "Editar dados" })).toBeTruthy();
  });

  it("o Simular traz o botão que grava e ele abre o pagamento extra com o valor", async () => {
    await openDetail();
    fireEvent.click(screen.getByRole("tab", { name: "Simular" }));
    fireEvent.change(await screen.findByLabelText("Valor extra"), { target: { value: "10.000,00" } });
    expect(await screen.findByText("Economia de R$ 7.276,18 em juros e termina 9 meses antes", { exact: false })).toBeTruthy();
    expect(screen.getByRole("button", { name: /aplicar esta amortização/i })).toBeTruthy();
  });

  // O tratamento do texto é da consultora (terceira pessoa), separado das ações: o relatório ganha as ações, não a segunda pessoa.
  it("nenhum texto em segunda pessoa no detalhe (celular), em nenhuma aba, e com as ações presentes", async () => {
    await openDetail(true);
    expect(screen.getByText(/^Já pagou 25% das parcelas/)).toBeTruthy();
    expect(screen.queryByText(/^Você pagou 25% das parcelas/)).toBeNull();
    expect(screen.getByRole("button", { name: /mais ações/i })).toBeTruthy();
    const SECOND = /\b(você|voce|seu|sua|seus|suas|vocês)\b/i;
    for (const tab of ["Resumo", "Parcelas", "Simular", "Termos"]) {
      fireEvent.click(screen.getByRole("tab", { name: tab }));
      await waitFor(() => expect(screen.getByRole("tab", { name: tab }).getAttribute("aria-selected")).toBe("true"));
      if (tab === "Simular") {
        fireEvent.change(await screen.findByLabelText("Valor extra"), { target: { value: "10.000,00" } });
        await screen.findByText(/Economia de R\$ 7\.276,18 em juros/);
        expect(screen.getByRole("button", { name: /aplicar esta amortização/i })).toBeTruthy();
      }
      if (tab === "Termos") await screen.findByText("Histórico");
      expect(document.body.textContent).not.toMatch(SECOND);
    }
  });

  it("quitada: o detalhe e o histórico falam sem 'você' e as ações do app seguem no ⋯", async () => {
    const settled = clone(family.detail_calculated);
    settled.status = "settled";
    settled.settled_on = "2026-12-05";
    settled.settlement = { settled_on: "2026-12-05", paid: { amount: "50010.00", currency: "BRL" }, principal: { amount: "49403.17", currency: "BRL" }, cost: { amount: "607.00", currency: "BRL" }, interest_forgone: { amount: "17434.68", currency: "BRL" }, account: { name: "Conta corrente" } };
    api.getDebt.mockResolvedValue(settled);
    const ev = clone(family.events);
    ev.items.push({ ...clone(ev.items[0]), id: "ev-settled", type: "SETTLED", sequence: 99, effective_date: "2026-12-05", amount: { amount: "50010.00", currency: "BRL" }, payload: {}, reversed: false, reversed_by_event_id: null });
    api.listDebtEvents.mockResolvedValue(ev);
    await openDetail(true);
    expect(document.body.textContent).toContain("Juros que deixou de pagar");
    expect(document.body.textContent).not.toMatch(/\b(você|seu|sua)\b/i);
    fireEvent.click(screen.getByRole("tab", { name: "Termos" }));
    expect(await screen.findByText("Dívida quitada · pago R$ 50.010,00")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /mais ações/i }));
    expect(screen.getByRole("menuitem", { name: "Desfazer quitação" })).toBeTruthy();
  });

  it("sem readOnly nem embedded (piloto) a frase continua em segunda pessoa no celular", async () => {
    const { DebtDetailScreen } = await import("../../debts/detail/DebtDetailScreen.jsx");
    render(<DebtDetailScreen organizationId={ORG} debtId="d" isMobile today={TODAY} />);
    expect(await screen.findByText(/^Você pagou 25% das parcelas/)).toBeTruthy();
  });

  it("detalhe no celular: a volta e o ⋯ ficam na própria página (o topo do app não é da aba)", async () => {
    await openDetail(true);
    expect(screen.getByRole("button", { name: "‹ Dívidas" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /mais ações/i })).toBeTruthy();
  });

  it("não oferece 'ver transação' nem linha de parcela paga clicável: a transação é da organização do cliente", async () => {
    await openDetail();
    fireEvent.click(screen.getByRole("tab", { name: "Termos e histórico" }));
    await screen.findByText("Histórico");
    expect(screen.queryByRole("button", { name: /ver transação/i })).toBeNull();
    // Controle: o mesmo histórico, na tela do piloto, traz o link (o teste acima não passa por falta de dado).
    cleanup();
    const { DebtDetailScreen } = await import("../../debts/detail/DebtDetailScreen.jsx");
    render(<DebtDetailScreen organizationId={ORG} debtId="d" today={TODAY} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Termos e histórico" }));
    await screen.findByText("Histórico");
    expect(screen.getAllByRole("button", { name: /ver transação/i }).length).toBeGreaterThan(0);
  });
});

describe("aba Dívidas do consultor: estados", () => {
  it("carregando: esqueleto; erro: tentar de novo", async () => {
    api.listDebts.mockImplementation(() => new Promise(() => {}));
    mount();
    expect(screen.getByRole("status", { name: /carregando/i })).toBeTruthy();
    cleanup(); clearRequestMemory();
    api.listDebts.mockRejectedValue(Object.assign(new Error("x"), { response: { status: 500 } }));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(api.listDebts.mock.calls.length).toBeGreaterThan(1));
  });

  it("vazio: nome do cliente e o botão de cadastrar dívida", async () => {
    api.listDebts.mockResolvedValue({ ...clone(family.list_empty), card_commitments: null });
    mount();
    expect(await screen.findByText("Camila ainda não cadastrou dívidas")).toBeTruthy();
    expect(screen.getByRole("button", { name: "+ Cadastrar dívida" })).toBeTruthy();
  });

  it("só cartões, sem dívida: só a linha de cartões", async () => {
    const empty = clone(family.list_empty);
    empty.card_commitments = clone(family.list.card_commitments);
    api.listDebts.mockResolvedValue(empty);
    mount();
    expect(await screen.findByText("vem de Cartões")).toBeTruthy();
    expect(screen.queryByText(/ainda não cadastrou/)).toBeNull();
    expect(screen.queryByTestId("debts-numbers")).toBeNull();
  });

  it("sem nenhuma linha (nem dívida, nem cartões, nem quitadas): só a mensagem, sem tabela", async () => {
    api.listDebts.mockResolvedValue({ ...clone(family.list_empty), card_commitments: null });
    mount();
    expect(await screen.findByText("Camila ainda não cadastrou dívidas")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Como calcula")).toBeNull();
    expect(screen.queryByText("Dívida")).toBeNull();
    expect(screen.queryByText(/não tem dívidas ativas/)).toBeNull();
  });

  it("sem dívida ativa e com quitadas: 'não tem dívidas ativas' e a linha das quitadas, sem cabeçalho da tabela", async () => {
    api.listDebts.mockImplementation(async (_o, { status }) => (status === "closed" ? clone(CLOSED) : { ...clone(family.list_empty), card_commitments: null, closed_counts: { settled: 1, archived: 0 } }));
    mount();
    expect(await screen.findByText("Camila não tem dívidas ativas")).toBeTruthy();
    expect(screen.queryByText(/ainda não cadastrou/)).toBeNull();
    expect(await screen.findByText("Dívidas quitadas e arquivadas (1)")).toBeTruthy();
    expect(screen.queryByText("Como calcula")).toBeNull();
    expect(screen.queryByText("Juros que faltam")).toBeNull();
  });

  it("estado vazio no celular também traz 'Visto em…'; a lista não tem o título de grupo 'Dívidas'", async () => {
    api.listDebts.mockResolvedValue({ ...clone(family.list_empty), card_commitments: null });
    mount({ narrow: true });
    await screen.findByText("Camila ainda não cadastrou dívidas");
    expect(screen.getByText("Visto em 05/12/2026 · não muda com o período")).toBeTruthy();
    cleanup();
    clearRequestMemory();
    api.listDebts.mockImplementation(async (_org, { status }) => (status === "closed" ? clone(CLOSED) : withClosed()));
    mount({ narrow: true });
    await screen.findByText("Apartamento");
    expect(screen.queryByRole("heading", { name: "Dívidas" })).toBeNull();
  });
});

describe("aba Dívidas do consultor: celular", () => {
  it("quatro números em 2 × 2, barra com legenda e lista", async () => {
    mount({ narrow: true });
    await screen.findByText("Apartamento");
    expect(screen.getByTestId("debts-numbers").style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
    expect(screen.getByText("Juros a correr")).toBeTruthy();
    expect(screen.getByRole("group", { name: /Quanto deve por tipo/ })).toBeTruthy();
    expect(screen.getAllByRole("listitem").some((li) => li.textContent.includes("Imóvel"))).toBe(true);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("Visto em 05/12/2026 · não muda com o período")).toBeTruthy();
  });

  describe("B3: fatura vencida na aba do consultor", () => {
  const SENT = "Fatura do Nubank venceu em 03/12 e não está marcada como paga. Se pagou só uma parte, o resto vira rotativo, com juros altos.";
  const lateList = () => {
    const list = withClosed();
    list.card_commitments = { ...list.card_commitments, by_card: [{ card_id: 1, card_name: "Nubank", overdue_invoice: { year: 2026, month: 11, due_date: "2026-12-03", amount: { amount: "100.00", currency: "BRL" } } }] };
    return list;
  };

  it.each([[false], [true]])("mostra a frase, só texto, sem ação nova (narrow=%s)", async (narrow) => {
    api.listDebts.mockImplementation(async (_org, { status }) => (status === "closed" ? clone(CLOSED) : lateList()));
    mount({ narrow });
    const text = await screen.findByText(SENT);
    expect(text.tagName).toBe("SPAN");
    expect(text.closest("button")).toBeNull();
    expect(within(screen.getByTestId("card-overdue-warnings")).queryAllByRole("button")).toHaveLength(0);
  });
});

describe("subtítulo das quitadas", () => {
    const withPaid = (paid) => api.listDebts.mockImplementation(async (_o, { status }) => (status === "closed"
      ? { ...clone(CLOSED), items: [{ ...CLOSED.items[0], settlement_paid: paid }] } : withClosed()));

    it("computador: com valor pago traz 'pagou'; com null fica sem o trecho", async () => {
      mount();
      expect(await screen.findByText("Financiamento do carro · quitada em 05/12 · pagou R$ 50.010,00")).toBeTruthy();
      cleanup();
      withPaid(null);
      mount();
      expect(await screen.findByText("Financiamento do carro · quitada em 05/12")).toBeTruthy();
      expect(screen.queryByText(/ · pagou R\$/)).toBeNull();
    });

    it("celular segue a prancha: 'Nome · dd/mm', com ou sem valor pago", async () => {
      mount({ narrow: true });
      expect(await screen.findByText("Financiamento do carro · 05/12")).toBeTruthy();
      expect(screen.queryByText(/ · pagou R\$|quitada em/)).toBeNull();
      cleanup();
      withPaid(null);
      mount({ narrow: true });
      expect(await screen.findByText("Financiamento do carro · 05/12")).toBeTruthy();
    });
  });
});

describe("9. coluna “Pagas” sem total do contrato", () => {
  const listWith = (items, groups) => ({ ...clone(family.list), items, groups, closed_counts: { settled: 0, archived: 0 } });
  const group = (family_, ids) => ({ family: family_, count: ids.length, remaining_total: { total: { amount: "1000.00", currency: "BRL" }, by_currency: [{ amount: "1000.00", currency: "BRL" }], consolidation: { target_currency: "BRL", rates: [], unavailable: null } }, this_month: { total: null, by_currency: [], consolidation: { target_currency: "BRL", rates: [], unavailable: null } }, debt_ids: ids });

  it("sem total: “—”, nunca 0; cheque especial: “sem parcelas”; com total: “pagas/total”", async () => {
    const base = clone(family.list.items[0]);
    const quick = { ...base, id: "q1", name: "Empréstimo rápido", family: "loans", installments: { paid: 0, total: null, remaining: 5 } };
    const od = { ...clone(family.detail_overdraft_calculated), id: "od1", name: "Conta garantida" };
    const full = { ...base, id: "f1", name: "Financiamento completo", family: "loans", installments: { paid: 3, total: 12, remaining: 9 } };
    api.listDebts.mockImplementation(async (_o, { status }) => (status === "closed" ? clone(CLOSED) : listWith([quick, od, full], [group("loans", ["q1", "f1"]), group("overdraft", ["od1"])])));
    mount();
    await screen.findByText("Empréstimo rápido");
    const cellsOf = (name) => within(screen.getByText(name).closest('[data-spec="C-row"]')).getAllByRole("cell").map((c) => c.textContent);
    expect(cellsOf("Empréstimo rápido")).toContain("—");
    expect(cellsOf("Empréstimo rápido")).not.toContain("0");
    expect(cellsOf("Conta garantida")).toContain("sem parcelas");
    expect(cellsOf("Financiamento completo")).toContain("3/12");
  });
});


// ---------------------------------------------------------------- K8: a consultora escreve nas dívidas do cliente

const ACCOUNT_CLIENT = { ...ACCOUNT, id: "00000000-0000-4000-8000-000000000003", name: "Conta do cliente" };
/** Dublê HTTP da org do cliente: contas, candidatas, prévia e `POST /debts`; o resto da aba segue nos mocks de `api/debts`. */
const installClientHttp = (created = CREATED("debt-novo")) => installCreateHttp({
  accounts: [ACCOUNT_CLIENT], created,
  over: [{ method: "GET", match: /^\/organizations\/org-cliente$/, reply: () => ok({ id: ORG, base_currency: "BRL" }) }],
});
const next = () => fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
const typeInto = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const postedDebt = () => http.calls.find((c) => c.method === "POST" && c.path === "/debts");

describe("K8: cadastro dentro do relatório", () => {
  const startQuick = async (narrow = false) => {
    mount({ narrow });
    fireEvent.click(await screen.findByRole("button", { name: "+ Cadastrar dívida" }));
    fireEvent.click(await screen.findByRole(narrow ? "menuitem" : "menuitem", { name: /Cadastro rápido/ }));
    fireEvent.click(await screen.findByRole("radio", { name: /^Empréstimo/ })); next();
    typeInto(narrow ? "Com quem" : "Com quem · banco, financeira ou pessoa", "Financeira Exemplo"); next();
    next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
    typeInto("Valor da parcela", "612,40"); typeInto("Quantas faltam", "13"); typeInto("Próximo vencimento", "05/01/2027");
    next();
    await screen.findByRole("heading", { name: "De onde sai a parcela?" });
    fireEvent.click(await screen.findByRole("radio", { name: /Conta do cliente/ })); next();
    await screen.findByRole("heading", { name: "Confere?" });
  };

  it("cadastra com a organização do cliente, sem sair do relatório, e abre a dívida nova dentro dele", async () => {
    http = installClientHttp();
    const before = window.location.href;
    await startQuick();
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(postedDebt()).toBeTruthy());
    expect(postedDebt().params.organization_id).toBe(ORG);
    expect(postedDebt().data).toMatchObject({ payment_account_id: ACCOUNT_CLIENT.id });
    for (const c of http.calls) expect(c.params.organization_id ?? ORG).toBe(ORG);
    // o detalhe da dívida nova abre na própria aba (a lista de dívidas do piloto não é tocada) e a rota não muda
    await waitFor(() => expect(api.getDebt.mock.calls.some((c) => c[0] === ORG && c[1] === "debt-novo")).toBe(true));
    expect(window.location.href).toBe(before);
    expect(await screen.findByText("Empréstimo pessoal cadastrado")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "‹ Dívidas" }));
    expect(await screen.findByRole("button", { name: "+ Cadastrar dívida" })).toBeTruthy();
    await waitFor(() => expect(api.listDebts.mock.calls.filter((c) => c[0] === ORG).length).toBeGreaterThan(2));
  });

  it("fechar o cadastro sem digitar volta à aba, com a lista; o celular troca a aba pelo cadastro", async () => {
    http = installClientHttp();
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "+ Cadastrar dívida" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Cadastro completo/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Fechar" }));
    expect(await screen.findByText("Apartamento")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Fechar" })).toBeNull();
    cleanup();
    mount({ narrow: true });
    fireEvent.click(await screen.findByRole("button", { name: "+ Cadastrar dívida" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Cadastro rápido/ }));
    expect(await screen.findByRole("radio", { name: /^Empréstimo/ })).toBeTruthy();
    expect(screen.queryByText("Apartamento")).toBeNull();
  });
});

describe("K8: uma ação do detalhe, com Desfazer", () => {
  it("pagamento extra grava na organização do cliente e o Desfazer reenvia o undo como veio", async () => {
    http = installClientHttp();
    api.previewPrepayment.mockResolvedValue(clone(actions.prepayment_preview));
    const res = { ...clone(actions.prepayment_response), account_created: null };
    api.registerPrepayment.mockResolvedValue(res);
    mount();
    fireEvent.click((await screen.findByText("Apartamento")).closest('[role="row"]'));
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("button", { name: /mais ações/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Pagamento extra" }));
    fireEvent.change(await screen.findByLabelText("Valor"), { target: { value: "10.000,00" } });
    expect(await screen.findByText("R$ 7.276,18")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /Termina antes, mesma parcela/ }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar pagamento extra" }));
    await waitFor(() => expect(api.registerPrepayment).toHaveBeenCalled());
    const [org, debtId, body, opts] = api.registerPrepayment.mock.calls[0];
    expect([org, debtId]).toEqual([ORG, family.detail_calculated.id]);
    expect(body).toMatchObject({ amount: "10000.00", application: "reduce_term" });
    expect(opts.idempotencyKey).toBeTruthy();
    expect(await screen.findByText("Pagamento extra de R$ 10.000,00 registrado.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(api.replayUndo).toHaveBeenCalledWith(ORG, res.undo, { idempotencyKey: expect.any(String) }));
  });
});

describe("K8: autoria no histórico", () => {
  const withAuthors = () => {
    const ev = clone(family.events);
    const by = (e, role, name) => { e.recorded_by = { user_id: "u", name, role }; return e; };
    by(ev.items.find((e) => e.type === "OPENED"), "consultant", "Rita Souza");
    by(ev.items.find((e) => e.type === "BALANCE_OBSERVED"), "consultant", "Rita Souza");
    by(ev.items.find((e) => e.type === "PAYOFF_QUOTED"), "owner", "Camila Andrade");
    return ev;
  };

  it("linha de consultora mostra “por {nome} · consultoria”; a do dono segue sem a marca", async () => {
    api.listDebtEvents.mockResolvedValue(withAuthors());
    mount();
    fireEvent.click((await screen.findByText("Apartamento")).closest('[role="row"]'));
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("tab", { name: "Termos e histórico" }));
    const history = await screen.findByText("Histórico");
    const text = history.parentElement.textContent;
    expect(text).toContain("por Rita Souza · consultoria");
    expect(text).toContain("anotado por Rita Souza · consultoria");
    expect(text).toContain("por Camila Andrade");
    expect(text).not.toContain("Camila Andrade · consultoria");
    expect(text).not.toContain("(consultora)");
    expect(text).not.toContain(", consultor");
  });
});

describe("K8: autoria no cabeçalho", () => {
  it("o detalhe diz 'Cadastrada por {nome} · consultoria · data', como o histórico", async () => {
    mount();
    fireEvent.click((await screen.findByText("Apartamento")).closest('[role="row"]'));
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    expect(document.querySelector('[data-spec="D4"]').textContent).toMatch(/^Cadastrada por .* · consultoria · \d{2}\/\d{2}\/\d{4}$/);
  });
});

describe("K8: isolamento entre clientes", () => {
  it("a resposta atrasada de outro cliente não entra na aba, nem o detalhe nem o cadastro aberto de antes", async () => {
    let releaseOld;
    const slowOld = new Promise((resolve) => { releaseOld = resolve; });
    const other = withClosed(0);
    other.items = other.items.map((i) => ({ ...i, name: `${i.name} (outro)` }));
    api.listDebts.mockImplementation((org, { status }) => {
      if (status === "closed") return Promise.resolve(clone(CLOSED));
      return org === "org-outro" ? slowOld : Promise.resolve(withClosed());
    });
    const tab = (org) => <ConsultantClientDebtsTab organizationId={org} clientName="Camila Andrade" currency="BRL" monthlyIncome={9809} today={TODAY} onOpenCards={vi.fn()} />;
    const { rerender } = render(tab("org-outro"));
    rerender(tab(ORG));
    expect(await screen.findByText("Apartamento")).toBeTruthy();
    releaseOld(other);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/\(outro\)/)).toBeNull();
    expect(screen.getByText("Apartamento")).toBeTruthy();
  });

  it("trocar de cliente fecha o detalhe aberto do anterior", async () => {
    const tab = (org) => <ConsultantClientDebtsTab organizationId={org} clientName="Camila Andrade" currency="BRL" monthlyIncome={9809} today={TODAY} onOpenCards={vi.fn()} />;
    const { rerender } = render(tab(ORG));
    fireEvent.click((await screen.findByText("Apartamento")).closest('[role="row"]'));
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    const oldId = api.getDebt.mock.calls[0][1];
    rerender(tab("org-outro"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Financiamento do carro" })).toBeNull());
    expect(await screen.findByRole("button", { name: "+ Cadastrar dívida" })).toBeTruthy();
    // nenhum pedido do detalhe do cliente anterior com a organização do novo (a chave do detalhe leva a organização)
    expect(api.getDebt.mock.calls.filter((c) => c[0] === "org-outro" && c[1] === oldId)).toEqual([]);
  });

  it("o aviso com Desfazer do cliente anterior sai quando o relatório troca de cliente", async () => {
    http = installClientHttp();
    api.previewPrepayment.mockResolvedValue(clone(actions.prepayment_preview));
    api.registerPrepayment.mockResolvedValue({ ...clone(actions.prepayment_response), account_created: null });
    const tab = (org) => <ConsultantClientDebtsTab organizationId={org} clientName="Camila Andrade" currency="BRL" monthlyIncome={9809} today={TODAY} onOpenCards={vi.fn()} />;
    const { rerender } = render(tab(ORG));
    fireEvent.click((await screen.findByText("Apartamento")).closest('[role="row"]'));
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("button", { name: /mais ações/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Pagamento extra" }));
    fireEvent.change(await screen.findByLabelText("Valor"), { target: { value: "10.000,00" } });
    await screen.findByText("R$ 7.276,18");
    fireEvent.click(screen.getByRole("radio", { name: /Termina antes, mesma parcela/ }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar pagamento extra" }));
    expect(await screen.findByText("Pagamento extra de R$ 10.000,00 registrado.")).toBeTruthy();
    rerender(tab("org-outro"));
    await waitFor(() => expect(screen.queryByText("Pagamento extra de R$ 10.000,00 registrado.")).toBeNull());
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
  });

  it("resposta atrasada do cadastro de outro cliente: não abre a dívida dele aqui e não deixa o aviso dele", async () => {
    const gate = hold();
    http = installClientHttp();
    http.uninstall();
    http = installCreateHttp({
      accounts: [ACCOUNT_CLIENT],
      over: [
        { method: "POST", match: /^\/debts$/, reply: gate.reply },
        { method: "GET", match: /^\/organizations\/org-cliente$/, reply: () => ok({ id: ORG, base_currency: "BRL" }) },
      ],
    });
    const tab = (org) => <ConsultantClientDebtsTab organizationId={org} clientName="Camila Andrade" currency="BRL" monthlyIncome={9809} today={TODAY} onOpenCards={vi.fn()} />;
    const { rerender } = render(tab(ORG));
    fireEvent.click(await screen.findByRole("button", { name: "+ Cadastrar dívida" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Cadastro rápido/ }));
    fireEvent.click(await screen.findByRole("radio", { name: /^Empréstimo/ })); next();
    typeInto("Com quem · banco, financeira ou pessoa", "Financeira Exemplo"); next();
    next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
    typeInto("Valor da parcela", "612,40"); typeInto("Quantas faltam", "13"); typeInto("Próximo vencimento", "05/01/2027");
    next();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta do cliente/ })); next();
    await screen.findByRole("heading", { name: "Confere?" });
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(postedDebt()).toBeTruthy());
    rerender(tab("org-outro"));
    expect(await screen.findByRole("button", { name: "+ Cadastrar dívida" })).toBeTruthy();
    gate.release({ status: 201, data: CREATED("debt-novo") });
    await new Promise((r) => setTimeout(r, 80));
    expect(api.getDebt.mock.calls.filter((c) => c[1] === "debt-novo")).toEqual([]);
    expect(screen.queryByRole("heading", { name: "Financiamento do carro" })).toBeNull();
    expect(screen.queryByText("Empréstimo pessoal cadastrado")).toBeNull();
    expect(screen.getByRole("button", { name: "+ Cadastrar dívida" })).toBeTruthy();
  });
});
