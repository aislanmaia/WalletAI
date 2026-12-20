/**
 * Regras puras de Minhas Contas (B3 §3: R-MC1, R-MC2, R-MC3, R-MC8, R-MC9, R-MC11, R-MC12, R-MC13, Q-B3-14, Q-B3-16).
 * Os números são os da Camila de 15/12/2026: `accounts_overview.json` (servidor, e21) e `carteira_numbers.out.txt`
 * (seções "Minhas Contas · direção 2 + O que mudou" e "conta fora do saldo disponível (P15)").
 */
import { describe, expect, it } from "vitest";
import overview from "../../../../../api/__fixtures__/investments/accounts_overview.json";
import {
  availableChange,
  availableLabel,
  cashAccountsView,
  cashChange,
  cashMeta,
  institutionMeta,
  investedLines,
  investedRendeu,
} from "../accountsOverviewModel.js";

const TODAY = overview.today;
const money = (amount, currency = "BRL") => ({ amount, currency });
const clone = (o) => JSON.parse(JSON.stringify(o));
const inst = (name) => overview.investment_accounts.find((a) => a.name === name);

describe("R-MC1 · contas de dinheiro", () => {
  it("lista as contas de dinheiro, maior saldo primeiro (R-MC8)", () => {
    expect(cashAccountsView(overview).map((a) => a.name)).toEqual(["Conta principal", "Reserva de emergência", "Dinheiro na mão"]);
  });
  it("conta fora do saldo disponível (P15) fica na grade, na ordem normal, marcada; a contagem do saldo é a do servidor", () => {
    const withTrip = clone(overview);
    withTrip.cash_accounts.push({ account_id: "a-trip", name: "Reserva da viagem", type: "savings", balance: money("4300.00"), change: null, stable: false, last_movement_on: "2026-12-01", outside_available: true });
    const view = cashAccountsView(withTrip);
    expect(view.map((a) => a.name)).toEqual(["Conta principal", "Reserva de emergência", "Reserva da viagem", "Dinheiro na mão"]);
    expect(view.find((a) => a.name === "Reserva da viagem").outside).toBe(true);
    expect(view.filter((a) => !a.outside)).toHaveLength(withTrip.available.account_count);
    expect(withTrip.available.total.total.amount).toBe("39448.67"); // o servidor já exclui; o FE não soma
  });
});

describe("R-MC3 / R-MC11 · variação (null ≠ zero)", () => {
  it("variação do saldo: a do servidor, na moeda mostrada", () => {
    expect(availableChange(overview)).toEqual({ month: "2026-12", amount: money("-1000.00") });
  });
  it("variação desconhecida (change null) não vira zero nem 'sem mudança'", () => {
    const o = clone(overview);
    o.available.change = null;
    expect(availableChange(o)).toBeNull();
    expect(cashChange({ change: null, stable: false })).toEqual({ kind: "missing" });
  });
  it("sem cotação e duas moedas, a variação de uma moeda não fala pelo total que não existe", () => {
    const o = clone(overview);
    o.available.total.total = null;
    o.available.change.by_currency.push({ currency: "USD", amount: money("5.00", "USD") });
    expect(availableChange(o)).toBeNull();
  });
  it("conta estável: variação conhecida igual a zero é 'stable', diferente de sem dados", () => {
    const reserva = overview.cash_accounts.find((a) => a.name === "Reserva de emergência");
    expect(cashChange(reserva)).toEqual({ kind: "stable", month: "2026-12" });
    expect(cashChange(overview.cash_accounts[0])).toEqual({ kind: "amount", amount: money("-1000.00"), month: "2026-12" });
  });
});

describe("R-MC9 · meta da instituição", () => {
  it("XP: conferido · entrou · estimado", () => {
    expect(institutionMeta(inst("XP Investimentos"), TODAY)).toBe("conferido em 30/11 · entrou R$ 1.000,00 em 05/12 · estimado até você conferir");
  });
  it("previdência, quantidade cripto, só conferido", () => {
    expect(institutionMeta(inst("Brasilprev"), TODAY)).toBe("previdência · conferido em 30/11");
    expect(institutionMeta(inst("Mercado Bitcoin"), TODAY)).toBe("0,0052 BTC · conferido em 30/11");
    expect(institutionMeta(inst("Nubank"), TODAY)).toBe("conferido em 30/11");
    expect(institutionMeta(inst("Avenue"), TODAY)).toBe("conferido em 31/10");
  });
  it("nunca conferida: 'ainda não conferido' (nunca uma data inventada)", () => {
    const novo = { ...clone(inst("Nubank")), last_check: null, value_status: "estimated" };
    expect(institutionMeta(novo, TODAY)).toBe("ainda não conferido · estimado até você conferir");
  });
  it("Q-B3-14: várias entradas depois da conferência somam e dizem 'desde' a primeira", () => {
    const xp = clone(inst("XP Investimentos"));
    xp.pending_new_money = { amount: money("1500.00"), since: "2026-12-05", items: [{ kind: "transfer", id: "t1", on: "2026-12-05", amount: money("1000.00") }, { kind: "transfer", id: "t2", on: "2026-12-10", amount: money("500.00") }] };
    expect(institutionMeta(xp, TODAY)).toBe("conferido em 30/11 · entrou R$ 1.500,00 desde 05/12 · estimado até você conferir");
  });
  it("data de outro ano ganha o ano (R-G12)", () => {
    const old = clone(inst("Nubank"));
    old.last_check.checked_on = "2025-11-30";
    expect(institutionMeta(old, TODAY)).toBe("conferido em 30/11/2025");
  });
});

describe("meta da conta de dinheiro (MC23, P15)", () => {
  it("'atualizado em dd/mm' com a data real; sem movimento não afirma data", () => {
    expect(cashMeta(overview.cash_accounts[0], TODAY)).toBe("atualizado em 05/12");
    expect(cashMeta(overview.cash_accounts[1], TODAY)).toBeNull();
  });
  it("hoje e ontem pela R-G12", () => {
    expect(cashMeta({ last_movement_on: "2026-12-15", outside_available: false }, TODAY)).toBe("atualizado hoje");
    expect(cashMeta({ last_movement_on: "2026-12-14", outside_available: false }, TODAY)).toBe("atualizado ontem");
  });
  it("fora do saldo disponível troca a meta", () => {
    expect(cashMeta({ last_movement_on: "2026-12-01", outside_available: true }, TODAY)).toBe("fora do saldo disponível");
  });
});

describe("R-MC2 · Investido por moeda, nunca consolidado", () => {
  it("base primeiro, depois as outras em ordem alfabética de código", () => {
    const o = clone(overview);
    o.invested.by_currency = [money("1741.20", "USD"), money("50.00", "EUR"), money("103100.95")];
    expect(investedLines(o).map((m) => m.currency)).toEqual(["BRL", "EUR", "USD"]);
  });
  it("as linhas são as do servidor (R$ 103.100,95 + US$ 1.741,20)", () => {
    expect(investedLines(overview)).toEqual([money("103100.95"), money("1741.20", "USD")]);
  });
});

describe("R-MC13 / Q-B3-16 · rendeu do topo", () => {
  it("só moedas com rendeu conhecido: o US$ sem dado fica de fora, nunca zero", () => {
    expect(investedRendeu(overview)).toEqual({ month: "2026-11", parts: [money("1038.03")] });
  });
  it("duas moedas conhecidas: um valor por moeda", () => {
    const o = clone(overview);
    o.invested.last_month.by_currency[1].gain = money("12.30", "USD");
    expect(investedRendeu(o).parts).toEqual([money("1038.03"), money("12.30", "USD")]);
  });
  it("nenhuma moeda conhecida ou sem mês: sem selo", () => {
    const o = clone(overview);
    o.invested.last_month.by_currency[0].gain = null;
    expect(investedRendeu(o)).toBeNull();
    o.invested.last_month = null;
    expect(investedRendeu(o)).toBeNull();
  });
  it("é o mesmo campo que a Carteira lê (E21 invested.last_month = E1 last_month)", async () => {
    const base = (await import("../../../../../api/__fixtures__/investments/investments_portfolio_base.json")).default;
    expect(overview.invested.last_month).toEqual(base.last_month);
  });
});

describe("rótulos de grupo", () => {
  it("'No saldo disponível · 3 contas' e 'Investido · 5 contas'", () => {
    expect(availableLabel("cash", 3)).toBe("No saldo disponível · 3 contas");
    expect(availableLabel("invested", 5)).toBe("Investido · 5 contas");
    expect(availableLabel("cash", 1)).toBe("No saldo disponível · 1 conta");
  });
});
