import { describe, expect, it } from "vitest";

import {
  backTarget, chartWindow, checkRows, conditionRows, isMarketPosition, lastMonthView, maturityBadge, maturityCardView,
  originView, productTypeLabel, quantityText, reasonExplain, sheetCopy, sinceAppliedView, yieldText,
} from "../investmentDetailModel.js";
import { cdb, itub4, money } from "./detailFixtures.js";

const TODAY = "2026-12-15";

describe("backTarget (DI1, DI-M1, B6 §4 Instituição)", () => {
  it("volta para a instituição pelo nome inteiro", () => {
    expect(backTarget(cdb())).toEqual({ label: "XP Investimentos", to: "/accounts/acc-xp" });
  });
  it("sem instituição volta para Meus Investimentos", () => {
    expect(backTarget(cdb({ account_id: null, institution_name: null }))).toEqual({ label: "Meus Investimentos", to: "/investments" });
  });
});

describe("maturityBadge (R-DI4)", () => {
  const at = (days_left, on = "2027-01-09") => cdb({ maturity: { on, days_left, alert_on: "2026-12-10", alert_sent_on: null } });
  it("25 dias → vence em 25 dias", () => expect(maturityBadge(at(25), TODAY)).toBe("vence em 25 dias"));
  it("30 entra, 31 não", () => {
    expect(maturityBadge(at(30), TODAY)).toBe("vence em 30 dias");
    expect(maturityBadge(at(31), TODAY)).toBeNull();
  });
  it("hoje e amanhã", () => {
    expect(maturityBadge(at(0), TODAY)).toBe("vence hoje");
    expect(maturityBadge(at(1), TODAY)).toBe("vence amanhã");
  });
  it("vencido sem conferência depois: venceu em dd/mm · confira o valor; conferido depois do vencimento: sem selo", () => {
    expect(maturityBadge(cdb({ maturity: { on: "2026-12-10", days_left: -5, alert_on: "2026-11-10", alert_sent_on: null } }), TODAY)).toBe("venceu em 10/12 · confira o valor");
    expect(maturityBadge(cdb({ valued_on: "2026-12-12", maturity: { on: "2026-12-10", days_left: -5, alert_on: "2026-11-10", alert_sent_on: null } }), TODAY)).toBeNull();
  });
  it("sem vencimento ou ação: sem selo", () => {
    expect(maturityBadge(itub4(), TODAY)).toBeNull();
    expect(maturityBadge(cdb({ maturity: null }), TODAY)).toBeNull();
  });
});

describe("originView (R-DI2, DI4)", () => {
  it("manual e calculado dizem conferido em", () => {
    expect(originView(cdb(), TODAY)).toEqual({ estimated: false, text: "conferido em 30/11" });
    expect(originView(cdb({ value_source: "calculated" }), TODAY)).toEqual({ estimated: false, text: "conferido em 30/11" });
  });
  it("bucket_move diz informado em", () => {
    expect(originView(cdb({ value_source: "bucket_move" }), TODAY).text).toBe("informado em 30/11");
  });
  it("estimado troca o texto pelo selo", () => {
    expect(originView(cdb({ value_status: "estimated" }), TODAY)).toEqual({ estimated: true, text: null });
  });
  it("data de outro ano mostra o ano", () => {
    expect(originView(cdb({ valued_on: "2025-11-30" }), TODAY).text).toBe("conferido em 30/11/2025");
  });
});

describe("sinceAppliedView (R-DI1, R-DI1b: o FE só formata o que veio)", () => {
  it("CDB: 13,93% · ganho 4.180,42 · aplicado 30.000,00", () => {
    const v = sinceAppliedView(cdb(), TODAY);
    expect(v).toMatchObject({
      known: true, label: "RENDEU DESDE QUE VOCÊ APLICOU (09/01/2025)", labelMobile: "DESDE QUE VOCÊ APLICOU (09/01/2025)",
      percentText: "+13,93%", gainText: "R$ 4.180,42", appliedText: "R$ 30.000,00", dividendsText: null, tone: "greenDeep",
    });
  });
  it("ação: desde a compra, 23,33%, com os dividendos (16,67% é o erro que a tela evita)", () => {
    const v = sinceAppliedView(itub4(), TODAY);
    expect(v).toMatchObject({ label: "RENDEU DESDE A COMPRA", labelMobile: "DESDE A COMPRA", percentText: "+23,33%", gainText: "R$ 700,00", dividendsText: "com R$ 200,00 de dividendos", appliedText: null });
    expect(v.percentText).not.toBe("+16,67%");
  });
  it("não conta nada localmente: o percentual é o que o servidor mandou", () => {
    expect(sinceAppliedView(cdb({ since_applied: { method: "simple_return", gain: money("10.00"), percent: "99.99", includes_dividends: null, reason: null } }), TODAY).percentText).toBe("+99,99%");
  });
  it("ausência não vira zero: sem ganho, sem dados + motivo", () => {
    const v = sinceAppliedView(cdb({ since_applied: { method: "simple_return", gain: null, percent: null, includes_dividends: null, reason: { code: "MISSING_COST", params: {} } } }), TODAY);
    expect(v).toMatchObject({ known: false, percentText: null, gainText: null, reasonCode: "MISSING_COST" });
  });
  it("perda: vermelho e menos U+2212", () => {
    const v = sinceAppliedView(cdb({ since_applied: { method: "simple_return", gain: money("-120.50"), percent: "-0.40", includes_dividends: null, reason: null } }), TODAY);
    expect(v).toMatchObject({ percentText: "−0,40%", gainText: "−R$ 120,50", tone: "redDeep" });
  });
  it("ganho conhecido sem porcentagem: traço no número grande", () => {
    const v = sinceAppliedView(cdb({ since_applied: { method: "simple_return", gain: money("10.00"), percent: null, includes_dividends: null, reason: null } }), TODAY);
    expect(v).toMatchObject({ known: true, percentText: "—", gainText: "R$ 10,00" });
  });
  it("dica do ⓘ: compara com o rendimento da instituição desde a 1ª avaliação", () => {
    expect(sinceAppliedView(cdb(), TODAY).tip).toBe("Conta o tempo todo desde a aplicação, por isso é maior que o rendimento de XP desde 31/08.");
    expect(sinceAppliedView(itub4(), TODAY).tip).toBeNull();
    expect(sinceAppliedView(cdb({ institution_short_name: null }), TODAY).tip).toBeNull();
  });
});

describe("lastMonthView (R-DI3, R-DI5)", () => {
  it("CDB: rendeu em novembro +0,58% · +R$ 197,10 · sem dinheiro colocado ou tirado (aplicação única)", () => {
    expect(lastMonthView(cdb(), TODAY)).toMatchObject({
      known: true, label: "RENDEU EM NOVEMBRO", labelMobile: "EM NOVEMBRO", percentText: "+0,58%", gainText: "+R$ 197,10",
      note: "sem dinheiro colocado ou tirado (aplicação única)", tone: "greenDeep",
    });
  });
  it("sem a suposição, sem a nota", () => {
    const base = cdb();
    expect(lastMonthView({ ...base, last_month: { ...base.last_month, assumptions: [] } }, TODAY).note).toBeNull();
  });
  it("conferência no meio do mês: até dd/mm", () => {
    const base = cdb();
    const v = lastMonthView({ ...base, last_month: { ...base.last_month, month: "2026-12", period_end: "2026-12-15" } }, TODAY);
    expect(v).toMatchObject({ label: "RENDEU EM DEZEMBRO · ATÉ 15/12", labelMobile: "EM DEZEMBRO · ATÉ 15/12" });
  });
  it("ITUB4 (1 conferência): por mês, sem dados, motivo da 1ª avaliação, nunca 0,00%", () => {
    const v = lastMonthView(itub4(), TODAY);
    expect(v).toMatchObject({ known: false, label: "POR MÊS", labelMobile: "POR MÊS", percentText: null, gainText: null, reasonCode: "FIRST_VALUATION" });
  });
  it("mês sem resposta: sem dados com o motivo do servidor e o nome do mês", () => {
    const base = cdb();
    const v = lastMonthView({ ...base, last_month: { ...base.last_month, gain: null, percent: null, reason: { code: "FLOW_ANSWER_MISSING", params: { month: "2026-11" } } } }, TODAY);
    expect(v).toMatchObject({ known: false, label: "RENDEU EM NOVEMBRO", reasonCode: "FLOW_ANSWER_MISSING" });
  });
});

describe("maturityCardView (DI8, R-DI6)", () => {
  it("CDB: vence em 09/01/2027 · em 25 dias · aviso enviado em 10/12", () => {
    expect(maturityCardView(cdb(), TODAY)).toEqual({ label: "VENCE EM 09/01/2027", number: "em 25 dias", support: "aviso enviado em 10/12" });
  });
  it("aviso ainda não saiu: você recebe o aviso em", () => {
    const v = maturityCardView(cdb({ maturity: { on: "2027-01-09", days_left: 40, alert_on: "2026-12-20", alert_sent_on: null } }), TODAY);
    expect(v.support).toBe("você recebe o aviso em 20/12");
    expect(v.number).toBe("em 40 dias");
  });
  it("aviso com data de envio real vence a data prevista", () => {
    expect(maturityCardView(cdb({ maturity: { on: "2027-01-09", days_left: 25, alert_on: "2026-12-10", alert_sent_on: "2026-12-11" } }), TODAY).support).toBe("aviso enviado em 11/12");
  });
  it("alert_on passou mas alert_sent_on é nulo: nunca afirma que o aviso saiu", () => {
    const v = maturityCardView(cdb({ maturity: { on: "2027-01-09", days_left: 25, alert_on: "2026-12-10", alert_sent_on: null } }), TODAY);
    expect(v.support).toBeNull();
  });
  it("hoje e amanhã; vencido", () => {
    expect(maturityCardView(cdb({ maturity: { on: "2026-12-15", days_left: 0, alert_on: "2026-11-15", alert_sent_on: null } }), TODAY).number).toBe("hoje");
    expect(maturityCardView(cdb({ maturity: { on: "2026-12-16", days_left: 1, alert_on: "2026-11-16", alert_sent_on: null } }), TODAY).number).toBe("amanhã");
    expect(maturityCardView(cdb({ maturity: { on: "2026-12-10", days_left: -5, alert_on: "2026-11-10", alert_sent_on: null } }), TODAY)).toMatchObject({ label: "VENCEU EM 10/12", number: "há 5 dias" });
  });
  it("sem vencimento, sem cartão", () => {
    expect(maturityCardView(itub4(), TODAY)).toBeNull();
    expect(maturityCardView(cdb({ maturity: null }), TODAY)).toBeNull();
  });
});

describe("reasonExplain (DI13, DI-M12, F30)", () => {
  it("1ª avaliação: dica do computador e quadro do celular com nome, data e próximo mês", () => {
    expect(reasonExplain(itub4(), { code: "FIRST_VALUATION", params: {} }, TODAY)).toEqual({
      tip: "Primeira conferência: não há mês anterior para comparar",
      boxTitle: "Por que “sem dados”?",
      boxBody: "Você informou o valor de ITUB4 em 30/11. O quanto rendeu no mês precisa de duas conferências: aparece depois da próxima, em dezembro.",
    });
  });
  it("outros códigos usam o texto único da F30; código desconhecido, o texto geral", () => {
    expect(reasonExplain(cdb(), { code: "MISSING_COST", params: {} }, TODAY).tip).toBe("Falta o valor aplicado para saber quanto rendeu desde o começo.");
    expect(reasonExplain(cdb(), { code: "FLOW_ANSWER_MISSING", params: { month: "2026-11" } }, TODAY).boxBody).toBe("Falta dizer se você colocou ou tirou dinheiro em novembro.");
    expect(reasonExplain(cdb(), { code: "ALGO_NOVO", params: {} }, TODAY).tip).toBe("Sem dados para calcular.");
    expect(reasonExplain(cdb(), null, TODAY).tip).toBe("Sem dados para calcular.");
  });
  it("nunca chama de “a próxima” um mês que já passou: conferência velha cai no mês de hoje", () => {
    const old = itub4({ valuations: [{ ...itub4().valuations[0], as_of: "2026-09-30" }] });
    const body = reasonExplain(old, { code: "FIRST_VALUATION", params: {} }, TODAY).boxBody;
    expect(body).toContain("em dezembro.");
    expect(body).not.toContain("outubro");
  });
  it("dezembro → janeiro na virada", () => {
    const december = itub4({ valuations: [{ ...itub4().valuations[0], as_of: "2026-12-10" }] });
    expect(reasonExplain(december, { code: "FIRST_VALUATION", params: {} }, TODAY).boxBody).toContain("em janeiro.");
  });
});

describe("tipo, quantidade e rendimento em texto", () => {
  it("rótulos do tipo (A4)", () => {
    expect(productTypeLabel("cdb")).toBe("CDB");
    expect(productTypeLabel("stock")).toBe("Ações");
    expect(productTypeLabel("reit")).toBe("Fundo imobiliário (FII)");
    expect(productTypeLabel("pension_fund")).toBe("Previdência (PGBL/VGBL)");
    expect(productTypeLabel(null)).toBeNull();
  });
  it("ação, cota e unidade", () => {
    expect(isMarketPosition(itub4())).toBe(true);
    expect(isMarketPosition(cdb())).toBe(false);
    expect(quantityText(itub4())).toBe("100 ações");
    expect(quantityText(itub4({ product_type: "reit", conditions: { ...itub4().conditions, product_type: "reit", quantity: "10" } }))).toBe("10 cotas");
    expect(quantityText(itub4({ product_type: "crypto", conditions: { ...itub4().conditions, product_type: "crypto", ticker: "BTC", quantity: "0.0052" } }))).toBe("0,0052 BTC");
  });
  it("yieldText", () => {
    expect(yieldText("cdi_percent", "110")).toBe("110% do CDI");
    expect(yieldText("ipca_plus", "6.5")).toBe("IPCA + 6,5% ao ano");
    expect(yieldText("prefixed_annual", "13.25")).toBe("13,25% ao ano");
    expect(yieldText("selic_plus", "0.1")).toBe("Selic + 0,1% ao ano");
    expect(yieldText(null, null)).toBeNull();
    expect(yieldText("cdi_percent", null)).toBeNull();
  });
});

describe("conditionRows (DI11, DI-M13)", () => {
  const rows = (p) => conditionRows(p, TODAY).map((r) => [r.label, r.value]);
  it("CDB na ordem da prancha", () => {
    expect(rows(cdb())).toEqual([
      ["Tipo", "CDB"], ["Classe", "Renda fixa"], ["Quanto rende", "110% do CDI"], ["Aplicado", "R$ 30.000,00 em 09/01/2025"],
      ["Vence em", "09/01/2027"], ["Tirar o dinheiro", "só no vencimento"], ["Instituição", "XP Investimentos"],
    ]);
    expect(conditionRows(cdb(), TODAY).at(-1)).toMatchObject({ link: "/accounts/acc-xp" });
  });
  it("renda fixa: campo ausente some a linha (nunca zero)", () => {
    const labels = conditionRows(cdb({ conditions: { ...cdb().conditions, yield_kind: null, applied_amount: null, applied_on: null, maturity_on: null, liquidity: null } }), TODAY).map((r) => r.label);
    expect(labels).toEqual(["Tipo", "Classe", "Instituição"]);
  });
  it("sem tipo, a linha Tipo é omitida; liquidez diária tem texto próprio", () => {
    const labels = conditionRows(cdb({ product_type: null, conditions: { ...cdb().conditions, product_type: null, liquidity: "daily" } }), TODAY);
    expect(labels.map((r) => r.label)).not.toContain("Tipo");
    expect(labels.find((r) => r.label === "Tirar o dinheiro").value).toBe("a qualquer momento");
  });
  it("ação: quantidade, preço médio, custo, preço de hoje e dividendos; ausente é traço", () => {
    expect(rows(itub4())).toEqual([
      ["Tipo", "Ações"], ["Classe", "Renda variável"], ["Quantidade", "100 ações"], ["Preço médio", "R$ 30,00"], ["Custo", "R$ 3.000,00"],
      ["Preço de hoje", "R$ 35,00"], ["Dividendos recebidos", "R$ 200,00"], ["Instituição", "XP Investimentos"],
    ]);
    const bare = conditionRows(itub4({ conditions: { ...itub4().conditions, average_price: null, cost: null, unit_price: null, dividends_received: null } }), TODAY);
    expect(bare.filter((r) => ["Preço médio", "Custo", "Preço de hoje", "Dividendos recebidos"].includes(r.label)).map((r) => r.value)).toEqual(["—", "—", "—", "—"]);
  });
  it("dividendo zero digitado é R$ 0,00 (zero é dado)", () => {
    expect(rows(itub4({ conditions: { ...itub4().conditions, dividends_received: money("0.00") } })).find(([l]) => l === "Dividendos recebidos")[1]).toBe("R$ 0,00");
  });
  it("sem instituição: texto sem link", () => {
    const row = conditionRows(cdb({ account_id: null, institution_name: null }), TODAY).at(-1);
    expect(row).toMatchObject({ label: "Instituição", value: "sem instituição", link: null });
  });
});

describe("chartWindow (R-DI7, Q-B6-3)", () => {
  it("6 meses mostra tudo que cabe; 12 meses e tudo também", () => {
    expect(chartWindow(cdb(), "6m", TODAY).points.map((p) => p.date)).toEqual(["2026-08-31", "2026-09-30", "2026-10-31", "2026-11-30"]);
    expect(chartWindow(cdb(), "all", TODAY).status).toBe("ok");
  });
  it("o período filtra pela data da conferência", () => {
    const old = cdb({ chart: [{ on: "2025-01-31", value: money("30000.00"), estimated: false }, { on: "2026-10-31", value: money("33983.32"), estimated: false }, { on: "2026-11-30", value: money("34180.42"), estimated: false }] });
    expect(chartWindow(old, "6m", TODAY).points.map((p) => p.date)).toEqual(["2026-10-31", "2026-11-30"]);
    expect(chartWindow(old, "all", TODAY).points).toHaveLength(3);
  });
  it("menos de 2 no período: Poucas conferências neste período.", () => {
    const old = cdb({ chart: [{ on: "2025-01-31", value: money("30000.00"), estimated: false }, { on: "2026-11-30", value: money("34180.42"), estimated: false }] });
    expect(chartWindow(old, "6m", TODAY)).toMatchObject({ status: "short", text: "Poucas conferências neste período." });
    expect(chartWindow(old, "all", TODAY).status).toBe("ok");
  });
  it("menos de 2 conferências no total: sem gráfico (ITUB4); balde: chart null", () => {
    expect(chartWindow(itub4(), "6m", TODAY).status).toBe("hidden");
    expect(chartWindow(cdb({ chart: null }), "6m", TODAY).status).toBe("hidden");
  });
  it("nunca há ponto estimado no investimento (Q-B6-3 a)", () => {
    const withEstimated = cdb({ chart: [...cdb().chart, { on: "2026-12-15", value: money("35000.00"), estimated: true }] });
    expect(chartWindow(withEstimated, "6m", TODAY).points.map((p) => p.date)).not.toContain("2026-12-15");
  });
  it("ponto sem valor não vira zero: sai", () => {
    const hole = cdb({ chart: [{ on: "2026-09-30", estimated: false }, ...cdb().chart.slice(2)] });
    const view = chartWindow(hole, "6m", TODAY);
    expect(view.points.map((p) => p.date)).toEqual(["2026-10-31", "2026-11-30"]);
  });
});

describe("checkRows (DI12, R-DI9)", () => {
  it("mais recente primeiro, cada linha com o ganho do mês dela", () => {
    const rows = checkRows(cdb(), TODAY);
    expect(rows.map((r) => r.dateText)).toEqual(["30/11", "31/10", "30/09", "31/08"]);
    expect(rows[0]).toMatchObject({ valueText: "R$ 34.180,42", known: true, gain: money("197.10"), percent: "0.58" });
  });
  it("ordena mesmo que o servidor mande fora de ordem", () => {
    const base = cdb();
    expect(checkRows({ ...base, valuations: [...base.valuations].reverse() }, TODAY)[0].dateText).toBe("30/11");
  });
  it("1ª conferência: sem dados + motivo; nunca 0,00%", () => {
    const first = checkRows(cdb(), TODAY).at(-1);
    expect(first).toMatchObject({ known: false, reason: { code: "FIRST_VALUATION", params: {} } });
  });
  it("autoria por conferência segue o author_label", () => {
    const base = cdb();
    const rows = checkRows({ ...base, valuations: [{ ...base.valuations[0], author_label: { kind: "consultant", name: "Ricardo" } }, ...base.valuations.slice(1)] }, TODAY);
    expect(rows[0].authorLabel).toEqual({ kind: "consultant", name: "Ricardo" });
    expect(rows[1].authorLabel).toBeNull();
  });
});

describe("sheetCopy (DI15)", () => {
  it("renda fixa: valor de hoje, ajuda do valor bruto", () => {
    expect(sheetCopy(cdb())).toMatchObject({
      market: false, title: "Valor de hoje deste investimento", subtitle: "CDB XP 110% do CDI · XP", fieldLabel: "Valor de hoje",
      help: "O valor total que o app mostra, antes do imposto (às vezes aparece como “valor bruto”).", note: "O total de XP continua vindo da conferência do mês.",
    });
  });
  it("ação: preço de hoje, sem a ajuda do valor, com a quantidade lida", () => {
    expect(sheetCopy(itub4())).toMatchObject({ market: true, title: "Preço de hoje", fieldLabel: "Preço de hoje", help: null, quantity: "100 ações" });
  });
  it("sem instituição: sem a nota do total", () => {
    expect(sheetCopy(cdb({ account_id: null, institution_name: null, institution_short_name: null }))).toMatchObject({ subtitle: "CDB XP 110% do CDI", note: null });
  });
});
