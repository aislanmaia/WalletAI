/**
 * "O que mudou" (B3 §3: R-MC4, R-MC5, R-MC6, R-MC7). Golden: `carteira_numbers.out.txt`, seção "Minhas Contas · 2 + O que mudou"
 * (Ordem A): dinheiro em dezembro −1.240,00 e −120,00; investimentos em novembro +838,78, +129,25, +98,40, −28,40.
 * Larguras da SPEC R-MC5: 100 / 9,7 / 67,6 / 10,4 / 7,9 %. 6 itens → 5 no computador, 3 no celular.
 */
import { describe, expect, it } from "vitest";
import overview from "../../../../../api/__fixtures__/investments/accounts_overview.json";
import { quietLines, reasonShort, selectChanges } from "../changesModel.js";

const m = (amount) => ({ amount, currency: "BRL" });
const CAMILA = {
  cash: { month: "2026-12", items: [{ account_id: "c2", name: "Dinheiro na mão", amount: m("-120.00") }, { account_id: "c1", name: "Conta principal", amount: m("-1240.00") }] },
  investments: {
    month: "2026-11",
    items: [
      { account_id: "i4", name: "Mercado Bitcoin", gain: m("-28.40") },
      { account_id: "i3", name: "Nubank", gain: m("98.40") },
      { account_id: "i2", name: "Brasilprev", gain: m("129.25") },
      { account_id: "i1", name: "XP Investimentos", gain: m("838.78") },
    ],
  },
  stable: [], no_data: [], new_money_not_yield: [], changed_count: 6,
};
const names = (rows) => rows.map((r) => r.name);

describe("R-MC4 / R-MC6 · quais linhas e em que ordem", () => {
  it("computador: 5 de 6, agrupadas, maior primeiro dentro de cada grupo", () => {
    const view = selectChanges(CAMILA, { limit: 5 });
    expect(names(view.cash)).toEqual(["Conta principal", "Dinheiro na mão"]);
    expect(names(view.investments)).toEqual(["XP Investimentos", "Brasilprev", "Nubank"]);
    expect(view.hiddenCount).toBe(1);
    expect(view.showAll).toBe(true);
    expect(view.total).toBe(6);
  });
  it("celular: 3 de 6, a seleção junta os dois grupos (1 de dinheiro + 2 de investimentos)", () => {
    const view = selectChanges(CAMILA, { limit: 3 });
    expect(names(view.cash)).toEqual(["Conta principal"]);
    expect(names(view.investments)).toEqual(["XP Investimentos", "Brasilprev"]);
  });
  it("total <= N: sem botão 'Ver todas'", () => {
    const view = selectChanges({ ...CAMILA, cash: { ...CAMILA.cash, items: [CAMILA.cash.items[1]] }, investments: { ...CAMILA.investments, items: [CAMILA.investments.items[3]] }, changed_count: 2 }, { limit: 5 });
    expect(view.showAll).toBe(false);
  });
  it("expandido: todos os itens, ainda agrupados", () => {
    const view = selectChanges(CAMILA, { limit: 5, expanded: true });
    expect(names(view.investments)).toEqual(["XP Investimentos", "Brasilprev", "Nubank", "Mercado Bitcoin"]);
  });
  it("empate pelo nome, de A a Z", () => {
    const tie = { ...CAMILA, cash: { month: "2026-12", items: [{ account_id: "b", name: "Bravo", amount: m("-10.00") }, { account_id: "a", name: "Alfa", amount: m("-10.00") }] }, investments: { month: "2026-11", items: [] }, changed_count: 2 };
    expect(names(selectChanges(tie, { limit: 5 }).cash)).toEqual(["Alfa", "Bravo"]);
  });
  it("grupo sem item visível não existe (o rótulo some com ele)", () => {
    const view = selectChanges({ ...CAMILA, cash: { month: "2026-12", items: [] }, changed_count: 4 }, { limit: 5 });
    expect(view.cash).toEqual([]);
    expect(view.cashMonth).toBe("2026-12");
  });
  it("variação zero não é mudança (fica para a linha quieta)", () => {
    const zero = { ...CAMILA, cash: { month: "2026-12", items: [{ account_id: "z", name: "Zero", amount: m("0.00") }] }, investments: { month: "2026-11", items: [] }, changed_count: 0 };
    expect(selectChanges(zero, { limit: 5 }).cash).toEqual([]);
  });
});

describe("R-MC5 · largura da barra", () => {
  it("proporção sobre o maior |valor| entre TODAS as linhas visíveis dos dois grupos", () => {
    const view = selectChanges(CAMILA, { limit: 5 });
    const width = Object.fromEntries([...view.cash, ...view.investments].map((r) => [r.name, r.widthPct]));
    expect(width).toEqual({ "Conta principal": 100, "Dinheiro na mão": 9.7, "XP Investimentos": 67.6, Brasilprev: 10.4, Nubank: 7.9 });
  });
  it("no celular o maior visível continua 100% e as outras seguem a mesma regra", () => {
    const view = selectChanges(CAMILA, { limit: 3 });
    expect(view.cash[0].widthPct).toBe(100);
    expect(view.investments[0].widthPct).toBe(67.6);
  });
  it("o sinal diz o lado da barra (queda à esquerda, alta à direita)", () => {
    const view = selectChanges(CAMILA, { limit: 5 });
    expect(view.cash[0].side).toBe("down");
    expect(view.investments[0].side).toBe("up");
  });
});

describe("R-MC7 · linhas quietas", () => {
  const ctx = { cashAccounts: overview.cash_accounts, institutions: overview.investment_accounts, today: overview.today };
  it("Camila: sem mudança, sem dados e colocado por você, com as frases do texto final", () => {
    const lines = quietLines(overview.changes, ctx);
    expect(lines.map((l) => l.kind)).toEqual(["stable", "no_data", "new_money"]);
    expect(lines[0]).toMatchObject({ label: "Sem mudança:", text: "Reserva de emergência, Dinheiro na mão" });
    expect(lines[1]).toMatchObject({ label: "Sem dados para calcular:", text: "Avenue · novembro não conferido" });
    expect(lines[2]).toMatchObject({ label: "Colocado por você:", text: "R$ 1.000,00 em XP, em 05/12 · fica fora do que rendeu." });
  });
  it("cada linha só existe se tiver item", () => {
    expect(quietLines({ ...overview.changes, stable: [], no_data: [], new_money_not_yield: [] }, { ...ctx, cashAccounts: [] })).toEqual([]);
  });
  it("conta de dinheiro sem variação entra em 'Sem dados para calcular' com o nome (R-MC3 null)", () => {
    const lines = quietLines({ ...overview.changes, stable: [], no_data: [], new_money_not_yield: [] }, { ...ctx, cashAccounts: [{ account_id: "x", name: "Conta nova", change: null, stable: false }] });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ kind: "no_data", text: "Conta nova" });
  });
  it("motivo 'sem resposta' (Q-B3-7)", () => {
    const lines = quietLines({ ...overview.changes, stable: [], new_money_not_yield: [], no_data: [{ account_id: "b", name: "Brasilprev", reason: { code: "FLOW_ANSWER_MISSING", params: { month: "2026-11" } } }] }, { ...ctx, cashAccounts: [] });
    expect(lines[0].text).toBe("Brasilprev · novembro sem resposta");
    expect(reasonShort({ code: "FLOW_ANSWER_MISSING", params: { month: "2026-10" } })).toBe("outubro sem resposta");
    expect(reasonShort({ code: "FIRST_CHECK", params: {} })).toBeNull();
  });
});
