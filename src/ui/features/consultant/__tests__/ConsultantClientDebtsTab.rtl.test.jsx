// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../api/__fixtures__/debt_family.example.json";
import sim from "../../../../api/__fixtures__/debt_simulation.example.json";

const api = vi.hoisted(() => ({ listDebts: vi.fn(), getDebt: vi.fn(), getDebtSchedule: vi.fn(), listDebtEvents: vi.fn(), simulatePayoff: vi.fn() }));
vi.mock("../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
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
const WRITE = /pagar|quitar|extra|saldo|criar|nova|desfazer|arquivar|desarquivar|confirm/i;

beforeEach(() => {
  clearRequestMemory();
  api.listDebts.mockImplementation(async (_org, { status }) => (status === "closed" ? clone(CLOSED) : withClosed()));
  api.getDebt.mockResolvedValue(clone(family.detail_calculated));
  api.getDebtSchedule.mockResolvedValue(clone(family.schedule));
  api.listDebtEvents.mockResolvedValue(clone(family.events));
  api.simulatePayoff.mockResolvedValue(clone(sim.payoff_scenarios));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); clearRequestMemory(); });

describe("aba Dívidas do consultor: números", () => {
  it("mostra os quatro números e o selo de só leitura", async () => {
    mount();
    expect(await screen.findByText("Apartamento")).toBeTruthy();
    expect(screen.getByText("Só leitura · quem edita é o cliente")).toBeTruthy();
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

describe("aba Dívidas do consultor: nenhuma ação", () => {
  it("lista (computador e celular) sem botão de escrita nem ⋯", async () => {
    mount();
    await screen.findByText("Apartamento");
    expect(screen.queryByRole("button", { name: WRITE })).toBeNull();
    expect(screen.queryByText("⋯")).toBeNull();
    cleanup();
    mount({ narrow: true });
    await screen.findByText("Apartamento");
    expect(screen.queryByRole("button", { name: WRITE })).toBeNull();
  });

  it("cartões com erro: texto do piloto, sem ação de configurar", async () => {
    const list = withClosed(0);
    list.card_commitments = { status: "error" };
    api.listDebts.mockResolvedValue(list);
    mount();
    expect((await screen.findByRole("alert")).textContent).toContain("Não foi possível carregar os cartões. As dívidas acima estão certas.");
    expect(screen.queryByRole("button", { name: /configurar|cadastrar/i })).toBeNull();
    expect(screen.getByText("Quanto deve").parentElement.textContent).toContain("—");
  });
});

describe("aba Dívidas do consultor: navegação", () => {
  it("linha → detalhe só leitura → ‹ Dívidas volta", async () => {
    mount();
    fireEvent.click((await screen.findByText("Apartamento")).closest('[role="row"]'));
    expect(await screen.findByRole("heading", { name: "Financiamento do carro" })).toBeTruthy();
    expect(api.getDebt.mock.calls[0].slice(0, 2)).toEqual([ORG, "00000000-0000-4000-8000-000000000006"]);
    expect(screen.queryByRole("button", { name: WRITE })).toBeNull();
    expect(screen.queryByRole("button", { name: /mais ações/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "‹ Dívidas" }));
    expect(await screen.findByText("Só leitura · quem edita é o cliente")).toBeTruthy();
    expect(screen.getByText("Empréstimo pessoal")).toBeTruthy();
  });

  it("a linha de Cartões troca de aba", async () => {
    const { onOpenCards } = mount();
    fireEvent.click((await screen.findByText("vem de Cartões")).closest('[role="row"]'));
    expect(onOpenCards).toHaveBeenCalledTimes(1);
  });

  it("quitadas abre a lista só leitura (sem Desarquivar) e uma dívida dela abre o detalhe", async () => {
    CLOSED.items.push({ id: "d-arch", name: "Crediário", status: "archived", archived_at: "2026-08-01", counterparty_name: "Loja" });
    api.listDebts.mockImplementation(async (_org, { status }) => (status === "closed" ? clone(CLOSED) : withClosed(2)));
    mount();
    fireEvent.click((await screen.findByText("Dívidas quitadas e arquivadas (2)")).closest('[role="row"]'));
    expect(await screen.findByText("Crediário")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /desarquivar/i })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Detalhe" })[0]);
    expect(await screen.findByRole("button", { name: "‹ Dívidas" })).toBeTruthy();
    CLOSED.items.pop();
  });
});

describe("aba Dívidas do consultor: detalhe readOnly", () => {
  const openDetail = async (narrow = false) => {
    mount({ narrow });
    fireEvent.click((await screen.findByText("Apartamento")).closest(narrow ? "button" : '[role="row"]'));
    await screen.findByRole("heading", { name: "Financiamento do carro" });
  };

  it("nenhuma aba do detalhe tem controle de escrita", async () => {
    await openDetail();
    for (const tab of ["Resumo", "Parcelas", "Termos e histórico"]) {
      fireEvent.click(screen.getByRole("tab", { name: tab }));
      await waitFor(() => expect(screen.getByRole("tab", { name: tab }).getAttribute("aria-selected")).toBe("true"));
      expect(screen.queryByRole("button", { name: /já paguei|não paguei|marcar como paga|editar|desfazer|anotar|informar|completar|usar essa taxa|aplicar/i })).toBeNull();
    }
    expect(screen.queryByRole("button", { name: /mais ações/i })).toBeNull();
  });

  it("o Simular continua, sem o botão que grava", async () => {
    await openDetail();
    fireEvent.click(screen.getByRole("tab", { name: "Simular" }));
    fireEvent.change(await screen.findByLabelText("Valor extra"), { target: { value: "10.000,00" } });
    expect(await screen.findByText("Economia de R$ 7.276,18 em juros e termina 9 meses antes", { exact: false })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /aplicar esta amortização/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^quitar$/i })).toBeNull();
  });

  it("nenhum texto em segunda pessoa no detalhe (celular), em nenhuma aba", async () => {
    await openDetail(true);
    expect(screen.getByText(/^Já pagou 25% das parcelas/)).toBeTruthy();
    const SECOND = /\b(você|voce|seu|sua|seus|suas|vocês)\b/i;
    for (const tab of ["Resumo", "Parcelas", "Simular", "Termos"]) {
      fireEvent.click(screen.getByRole("tab", { name: tab }));
      await waitFor(() => expect(screen.getByRole("tab", { name: tab }).getAttribute("aria-selected")).toBe("true"));
      if (tab === "Simular") {
        fireEvent.change(await screen.findByLabelText("Valor extra"), { target: { value: "10.000,00" } });
        await screen.findByText(/Economia de R\$ 7\.276,18 em juros/);
      }
      if (tab === "Termos") await screen.findByText("Histórico");
      expect(document.body.textContent).not.toMatch(SECOND);
    }
  });

  it("quitada: o detalhe e o histórico também falam sem 'você'", async () => {
    const settled = clone(family.detail_calculated);
    settled.status = "settled";
    settled.settled_on = "2026-12-05";
    settled.settlement = { settled_on: "2026-12-05", paid: { amount: "50010.00", currency: "BRL" }, principal: { amount: "49403.17", currency: "BRL" }, cost: { amount: "607.00", currency: "BRL" }, interest_forgone: { amount: "17434.68", currency: "BRL" }, account: { name: "Conta corrente" } };
    api.getDebt.mockResolvedValue(settled);
    await openDetail(true);
    expect(document.body.textContent).toContain("Juros que deixou de pagar");
    expect(document.body.textContent).not.toMatch(/\b(você|seu|sua)\b/i);
  });

  it("sem readOnly (piloto) a frase continua em segunda pessoa no celular", async () => {
    const { DebtDetailScreen } = await import("../../debts/detail/DebtDetailScreen.jsx");
    render(<DebtDetailScreen organizationId={ORG} debtId="d" isMobile today={TODAY} />);
    expect(await screen.findByText(/^Você pagou 25% das parcelas/)).toBeTruthy();
  });

  it("detalhe no celular: sem ações e com a volta", async () => {
    await openDetail(true);
    expect(screen.getByRole("button", { name: "‹ Dívidas" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /anotar|informar|mais ações/i })).toBeNull();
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

  it("vazio: nome do cliente e nenhum botão de criar", async () => {
    api.listDebts.mockResolvedValue({ ...clone(family.list_empty), card_commitments: null });
    mount();
    expect(await screen.findByText("Camila ainda não cadastrou dívidas")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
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
