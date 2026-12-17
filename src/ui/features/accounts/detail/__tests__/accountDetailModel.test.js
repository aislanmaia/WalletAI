/**
 * Detalhe da conta (B4 §3: R-DC1–R-DC11). Goldens: `carteira_numbers.out.txt` ("Conta principal · saldo no fim do mês",
 * "Lançamentos de dezembro", "XP Investimentos · conferências") e as fixtures do servidor (e2, e22, e22b).
 */
import { describe, expect, it } from "vitest";
import xp from "../../../../../api/__fixtures__/investments/investments_institution_xp.json";
import monthEnd from "../../../../../api/__fixtures__/investments/accounts_month_end_balances.json";
import monthSummary from "../../../../../api/__fixtures__/investments/accounts_month_summary.json";
import {
  backTarget,
  cashChartView,
  checksView,
  cumulativeView,
  detailVariant,
  flowText,
  holdingsView,
  institutionChartView,
  maturityTag,
  monthEntries,
  monthFlowText,
  monthRange,
  monthTitle,
} from "../accountDetailModel.js";

const TODAY = "2026-12-15";
const money = (amount, currency = "BRL") => ({ amount, currency });
const clone = (o) => JSON.parse(JSON.stringify(o));

describe("R-DC1 · variante", () => {
  it("dinheiro × instituição pelo tipo da conta", () => {
    expect(["checking", "savings", "wallet"].map(detailVariant)).toEqual(["cash", "cash", "cash"]);
    expect(["investment", "crypto"].map(detailVariant)).toEqual(["institution", "institution"]);
    expect(detailVariant("credit_card")).toBeNull();
  });
});

describe("R-DC2 · gráfico da conta de dinheiro", () => {
  it("pontos de fim de mês + hoje claro; rótulos curtos do mês", () => {
    const view = cashChartView(monthEnd.points, TODAY);
    expect(view.points.map((p) => p.label)).toEqual(["jun", "jul", "ago", "set", "out", "nov", "dez"]);
    expect(view.points.at(-1)).toMatchObject({ date: "2026-12-15", estimated: true });
    expect(view.points.at(-1).value).toEqual(money("30678.67"));
  });
  it("conta mais nova que o período começa no 1º mês com saldo, sem inventar passado (balance null)", () => {
    const young = clone(monthEnd.points);
    young[0].balance = null;
    young[1].balance = null;
    const view = cashChartView(young, TODAY);
    expect(view.points.map((p) => p.label)).toEqual(["ago", "set", "out", "nov", "dez"]);
  });
  it("nota: 'Ponto mais claro = dezembro até hoje (15/12), o mês ainda não acabou.' (celular, curta)", () => {
    expect(cashChartView(monthEnd.points, TODAY).note).toBe("Ponto mais claro = dezembro até hoje (15/12), o mês ainda não acabou.");
    expect(cashChartView(monthEnd.points, TODAY, { short: true }).note).toBe("Ponto claro = dezembro até hoje.");
  });
  it("saldo estável vira linha reta: todos os valores iguais passam sem alteração", () => {
    const flat = monthEnd.points.map((p) => ({ ...p, balance: money("8450.00") }));
    const values = cashChartView(flat, TODAY).points.map((p) => p.value.amount);
    expect(new Set(values)).toEqual(new Set(["8450.00"]));
  });
  it("sem nenhum ponto: sem gráfico", () => {
    expect(cashChartView([], TODAY).points).toEqual([]);
  });
});

describe("R-DC3 · gráfico da instituição", () => {
  it("um ponto por conferência; o de hoje (estimado) é claro", () => {
    const view = institutionChartView(xp, TODAY);
    expect(view.points.map((p) => [p.date, p.value.amount, p.estimated])).toEqual([
      ["2026-08-31", "58420.00", false], ["2026-09-30", "60958.40", false], ["2026-10-31", "63161.22", false], ["2026-11-30", "67000.00", false], ["2026-12-15", "68000.00", true],
    ]);
  });
  it("nota completa: primeira conferência, ponto claro e de onde vem o estimado", () => {
    expect(institutionChartView(xp, TODAY).note).toBe("Primeira conferência em 31/08. Ponto claro = hoje, estimado (conferido em 30/11 + R$ 1.000,00 que entrou em 05/12).");
    expect(institutionChartView(xp, TODAY, { short: true }).note).toBe("Ponto claro = hoje, estimado.");
  });
  it("conta conferida hoje: sem ponto claro e sem a frase", () => {
    const checked = clone(xp);
    checked.value_status = "checked";
    checked.chart = checked.chart.map((p) => ({ ...p, estimated: false }));
    expect(institutionChartView(checked, TODAY).note).toBe("Primeira conferência em 31/08.");
  });
  it("uma conferência só: o ponto existe, a linha não (single)", () => {
    const one = clone(xp);
    one.chart = [one.chart[0]];
    expect(institutionChartView(one, TODAY)).toMatchObject({ single: true });
  });
});

describe("R-DC10 · resumo do mês (lido do servidor, o FE não soma)", () => {
  it("título, entradas e saídas", () => {
    expect(monthTitle("2026-12", 8)).toBe("Dezembro · 8 lançamentos");
    expect(monthTitle("2026-12", 1)).toBe("Dezembro · 1 lançamento");
    const summary = { ...monthSummary, inflow: money("6200.00"), outflow: money("7440.00") };
    expect(monthFlowText(summary)).toEqual({ inflow: "R$ 6.200,00", outflow: "R$ 7.440,00" });
  });
  it("resumo ausente não afirma entradas e saídas (nunca R$ 0,00)", () => {
    expect(monthFlowText(null)).toBeNull();
  });
  it("faixa do mês para o link 'Ver em Transações'", () => {
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});

describe("lançamentos do mês (DC13/DC14, Q-B4-4)", () => {
  const tx = (id, day, description, type, val, cat = "Moradia") => ({ id, desc: description, cat, val, currency: "BRL", dateIsoForEdit: `${day}T12:00:00`, type });
  const transfers = [{ id: "t1", from_account_id: "main", to_account_id: "xp", amount: 1000, to_amount: 1000, from_currency: "BRL", to_currency: "BRL", day: "2026-12-05", date: "2026-12-05T00:00:00Z" }];
  const names = { main: "Conta principal", xp: "XP Investimentos" };
  const rows = () => monthEntries({ transactions: [tx("a", "2026-12-05", "Salário", "income", 6200, "Receita"), tx("b", "2026-12-13", "Restaurante", "expense", -132.8, "Alimentação"), tx("c", "2026-12-10", "Conta de luz", "expense", -214.9)], transfers, accountId: "main", accountNames: names, month: "2026-12" });
  it("mais novo primeiro, com a transferência no meio, como lançamento próprio", () => {
    expect(rows().map((r) => r.name)).toEqual(["Restaurante", "Conta de luz", "Salário", "Transferência para XP Investimentos"]);
  });
  it("transferência de saída é negativa e diz que não é despesa; a de entrada é positiva", () => {
    const out = rows().find((r) => r.kind === "transfer");
    expect(out).toMatchObject({ meta: "transferência entre suas contas", value: { amount: "-1000.00", currency: "BRL" } });
    const incoming = monthEntries({ transactions: [], transfers, accountId: "xp", accountNames: names, month: "2026-12" })[0];
    expect(incoming).toMatchObject({ name: "Transferência de Conta principal", value: { amount: "1000.00", currency: "BRL" } });
  });
  it("só o mês pedido", () => {
    const other = [...transfers, { ...transfers[0], id: "t2", day: "2026-11-30" }];
    expect(monthEntries({ transactions: [], transfers: other, accountId: "main", accountNames: names, month: "2026-12" })).toHaveLength(1);
  });
  it("receita é a única em verde; o resto em tinta", () => {
    const byName = Object.fromEntries(rows().map((r) => [r.name, r.tone]));
    expect(byName["Salário"]).toBe("income");
    expect(byName["Restaurante"]).toBe("default");
    expect(byName["Transferência para XP Investimentos"]).toBe("default");
  });
  it("transferência entre moedas: entrada na moeda de quem recebe", () => {
    const usd = [{ ...transfers[0], to_amount: 180.5, to_currency: "USD" }];
    expect(monthEntries({ transactions: [], transfers: usd, accountId: "xp", accountNames: names, month: "2026-12" })[0].value).toEqual({ amount: "180.50", currency: "USD" });
  });
});

describe("R-DC9 · etiqueta de vencimento", () => {
  it("até 30 dias: 'vence em N dias'; hoje; depois de 30 ou vencido: nada", () => {
    expect(maturityTag(25)).toBe("vence em 25 dias");
    expect(maturityTag(1)).toBe("vence em 1 dia");
    expect(maturityTag(0)).toBe("vence hoje");
    expect(maturityTag(30)).toBe("vence em 30 dias");
    expect(maturityTag(31)).toBeNull();
    expect(maturityTag(-3)).toBeNull();
    expect(maturityTag(null)).toBeNull();
  });
});

describe("R-DC8 · lista de investimentos", () => {
  it("maior valor primeiro, parado por último; 'Investimentos · 4 + dinheiro parado' e o total é o da instituição", () => {
    const view = holdingsView(xp, TODAY);
    expect(view.rows.map((r) => r.name)).toEqual(["CDB XP 110% do CDI", "Tesouro IPCA+ 2035", "ITUB4 · 100 ações", "HGLG11 · 20 cotas", "Sem detalhe"]);
    expect(view.title).toBe("Investimentos · 4 + dinheiro parado");
    expect(view.total).toEqual(money("68000.00"));
  });
  it("metas por tipo (L11): o tipo, nunca a classe", () => {
    const rows = Object.fromEntries(holdingsView(xp, TODAY).rows.map((r) => [r.name, r.meta]));
    expect(rows["CDB XP 110% do CDI"]).toBe("CDB · vence em 09/01/2027");
    expect(rows["Tesouro IPCA+ 2035"]).toBe("Tesouro Direto");
    expect(rows["ITUB4 · 100 ações"]).toBe("Ações · preço médio R$ 30,00");
    expect(rows["HGLG11 · 20 cotas"]).toBe("Fundo imobiliário");
  });
  it("etiqueta 'vence em 25 dias' só no CDB", () => {
    const tags = holdingsView(xp, TODAY).rows.map((r) => r.tag);
    expect(tags).toEqual(["vence em 25 dias", null, null, null, null]);
  });
  it("dinheiro parado: R$ 4.000,00 informado + R$ 1.000,00 que entrou em 05/12 (L25), link 'O que tem aqui?'", () => {
    const idle = holdingsView(xp, TODAY).rows.at(-1);
    expect(idle).toMatchObject({ kind: "bucket", meta: "R$ 4.000,00 informado + R$ 1.000,00 que entrou em 05/12", value: money("5000.00"), askWhatsHere: true });
  });
  it("com dinheiro parado reconhecido o nome é 'Dinheiro parado'; sem dinheiro novo a meta é 'informado em dd/mm'", () => {
    const x = clone(xp);
    const bucket = x.positions.find((p) => p.is_bucket);
    bucket.bucket_detail = { ...bucket.bucket_detail, acknowledged: true, pending: null, pending_since: null };
    const idle = holdingsView(x, TODAY).rows.at(-1);
    expect(idle.name).toBe("Dinheiro parado");
    expect(idle.meta).toBe("informado em 30/11");
  });
  it("parado zero: a linha some; sem parado o título é 'Investimentos · N'", () => {
    const x = clone(xp);
    x.positions = x.positions.filter((p) => !p.is_bucket);
    expect(holdingsView(x, TODAY).title).toBe("Investimentos · 4");
    const zero = clone(xp);
    zero.positions.find((p) => p.is_bucket).value = money("0.00");
    expect(holdingsView(zero, TODAY).rows.some((r) => r.kind === "bucket")).toBe(false);
  });
});

describe("R-DC5/R-DC7 · tabela de conferências", () => {
  const view = () => checksView(xp, TODAY);
  it("linha do mês pendente primeiro, depois as conferências, mais nova primeiro", () => {
    expect(view().rows.map((r) => [r.kind, r.dateLabel])).toEqual([["pending", "dezembro"], ["check", "30/11"], ["check", "31/10"], ["check", "30/09"], ["check", "31/08"]]);
  });
  it("mês pendente: 'ainda não conferido' e 'entrou R$ 1.000,00 em 05/12'; sem dinheiro novo, '—' (Q-B4-8)", () => {
    expect(view().rows[0]).toMatchObject({ status: "ainda não conferido", flow: "entrou R$ 1.000,00 em 05/12" });
    const x = clone(xp);
    x.checks[0].pending_new_money = null;
    expect(checksView(x, TODAY).rows[0].flow).toBe("—");
  });
  it("30/11: R$ 67.000,00 · colocou R$ 3.000,00 · +R$ 838,78 · 1,30% (golden do servidor e do SPEC)", () => {
    expect(view().rows[1]).toMatchObject({ value: money("67000.00"), flow: "colocou R$ 3.000,00", gain: money("838.78"), percent: "1.30" });
  });
  it("1ª conferência: 'primeira conferência' e sem dados para calcular com a dica própria (DC32)", () => {
    const first = view().rows.at(-1);
    expect(first).toMatchObject({ dateLabel: "31/08", flow: "primeira conferência", gain: null, noDataTip: "Primeira conferência: ainda não há mês anterior para comparar" });
  });
  it("conferência substituída no mês (superseded) não aparece (R-G11)", () => {
    const x = clone(xp);
    x.checks.find((c) => c.check_id === xp.checks[1].check_id).superseded = true;
    expect(checksView(x, TODAY).rows.map((r) => r.dateLabel)).not.toContain("30/11");
  });
  it("sem resposta de colocou/tirou: texto 'sem resposta' e a linha oferece responder; o fluxo nunca vira zero", () => {
    const x = clone(xp);
    Object.assign(x.checks[1], { flow_answer: null, flow_amount: null, new_money: null, gain: null, percent: null, reason: { code: "FLOW_ANSWER_MISSING", params: { month: "2026-11" } } });
    const row = checksView(x, TODAY).rows[1];
    expect(row).toMatchObject({ flow: "sem resposta", canAnswer: true, gain: null });
  });
  it("não mexeu e tirou", () => {
    expect(flowText({ flow_answer: "untouched", flow_amount: null })).toBe("não mexeu");
    expect(flowText({ flow_answer: "withdrew", flow_amount: money("500.00") })).toBe("tirou R$ 500,00");
    expect(flowText({ flow_answer: "added", flow_amount: null })).toBe("colocou —");
    expect(flowText({ flow_answer: null })).toBe("sem resposta");
  });
  it("autoria vem do servidor (R-G15); a própria pessoa não leva nome", () => {
    const x = clone(xp);
    x.checks[1].author_label = { kind: "consultant", name: "Ricardo" };
    const rows = checksView(x, TODAY).rows;
    expect(rows[1].author).toEqual({ kind: "consultant", name: "Ricardo" });
    expect(rows[2].author).toBeNull();
  });
  it("mês pendente não existe quando o mês já foi conferido", () => {
    const x = clone(xp);
    x.checks = x.checks.filter((c) => c.status !== "not_checked");
    expect(checksView(x, TODAY).rows[0].kind).toBe("check");
  });
  it("nunca conferida: só o mês pendente", () => {
    const x = clone(xp);
    x.checks = x.checks.filter((c) => c.status === "not_checked");
    expect(checksView(x, TODAY).rows.map((r) => r.kind)).toEqual(["pending"]);
  });
});

describe("R-DC6 · acumulado", () => {
  it("'Rendeu desde 31/08, quando você começou a conferir: +3,38% · ganho R$ 2.080,00' (golden)", () => {
    expect(cumulativeView(xp.cumulative, TODAY)).toMatchObject({ known: true, since: "31/08", percentText: "+3,38%", gain: money("2080.00") });
  });
  it("corrente quebrada: sem dados para calcular, nunca zero", () => {
    const broken = { since: "2026-08-31", gain: null, percent: null, reason: { code: "CHAIN_BROKEN", params: {} }, assumptions: [], missing: [] };
    expect(cumulativeView(broken, TODAY)).toMatchObject({ known: false });
    expect(cumulativeView(null, TODAY)).toMatchObject({ known: false });
  });
  it("percentual negativo", () => {
    expect(cumulativeView({ ...xp.cumulative, percent: "-1.04" }, TODAY).percentText).toBe("−1,04%");
  });
});

describe("R-DC11 · voltar", () => {
  it("origem 'investments' volta para Meus Investimentos; o resto, Minhas Contas", () => {
    expect(backTarget("investments")).toEqual({ label: "Meus Investimentos", to: "/investments" });
    expect(backTarget(null)).toEqual({ label: "Minhas Contas", to: "/accounts" });
    expect(backTarget("accounts")).toEqual({ label: "Minhas Contas", to: "/accounts" });
  });
});

describe("F36-2 · idlePositionTarget", () => {
  it("manda `amount` decimal; sem valor, sem parâmetro", async () => {
    const { idlePositionTarget } = await import("../accountDetailModel.js");
    expect(idlePositionTarget("<id:4>", { amount: "500.00", currency: "BRL" })).toEqual({ to: "/investments/idle/%3Cid%3A4%3E", search: { amount: "500.00" } });
    expect(idlePositionTarget("<id:4>", null)).toEqual({ to: "/investments/idle/%3Cid%3A4%3E", search: undefined });
  });
});
