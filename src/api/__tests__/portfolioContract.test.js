/**
 * O contrato da Carteira (SPEC-servidor.md §4), preso às fixtures do servidor copiadas para
 * `src/api/__fixtures__/investments/` (de `fincla-api/tests/contract_fixtures/investments/`, API main db0808b9):
 *
 *   e1.json  → investments_portfolio_base.json        e21.json  → accounts_overview.json
 *   e2.json  → investments_institution_xp.json        e22.json  → accounts_month_end_balances.json
 *   e3.json  → investments_position_cdb.json          e22b.json → accounts_month_summary.json
 *
 * As chaves lidas pelos tipos ficam em `portfolioContractKeys.ts` (tsc). Aqui: o cliente (rota, query, corpo, cabeçalho)
 * e os valores das fixtures lidos pelas funções puras da tela. Estes testes só leem os arquivos copiados (não há BE aqui).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiClient from "../client";
import * as api from "../portfolio";
import * as accounts from "../accounts";
import base from "../__fixtures__/investments/investments_portfolio_base.json";
import xp from "../__fixtures__/investments/investments_institution_xp.json";
import cdb from "../__fixtures__/investments/investments_position_cdb.json";
import overview from "../__fixtures__/investments/accounts_overview.json";
import monthEnd from "../__fixtures__/investments/accounts_month_end_balances.json";
import monthSummary from "../__fixtures__/investments/accounts_month_summary.json";
import { fmtCurrencyLines, fmtMoney, fmtPercent, fmtQuote, fmtSignedMoney, estimatedLabel, totalsView } from "../../ui/features/portfolio/model/portfolioFormat.js";
import { gainView } from "../../ui/features/portfolio/model/portfolioReturns.js";

vi.mock("../client", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn(), request: vi.fn() } }));

const ORG = "org-1";
const P = { params: { organization_id: ORG } };
const KEY = { idempotencyKey: "11111111-1111-4111-8111-111111111111" };
const H = { ...P, headers: { "Idempotency-Key": KEY.idempotencyKey } };
const reply = (data) => ({ data, headers: {} });

beforeEach(() => {
  for (const m of ["get", "post", "patch", "put", "delete", "request"]) {
    apiClient[m].mockReset();
    apiClient[m].mockResolvedValue(reply({ ok: true }));
  }
});

describe("cliente: leituras (E1–E4, E11, E21, E22, E22b)", () => {
  it("E1 pede a carteira da organização; ordem padrão `value`, e `sort` vai como está", async () => {
    await api.getPortfolio(ORG);
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments", { params: { organization_id: ORG, sort: "value" } });
    await api.getPortfolio(ORG, { sort: "oldest_check" });
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments", { params: { organization_id: ORG, sort: "oldest_check" } });
  });
  it("E2 instituição (faixa do gráfico 6m por padrão) e E3 investimento", async () => {
    await api.getInstitution(ORG, "a-1");
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments/institutions/a-1", { params: { organization_id: ORG, chart_range: "6m" } });
    await api.getInstitution(ORG, "a-1", { chartRange: "all" });
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments/institutions/a-1", { params: { organization_id: ORG, chart_range: "all" } });
    await api.getPosition(ORG, "p-1");
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments/positions/p-1", P);
  });
  it("E1–E3 aceitam `signal` do AbortController", async () => {
    const signal = new AbortController().signal;
    await api.getPortfolio(ORG, {}, { signal });
    expect(apiClient.get.mock.calls.at(-1)[1].signal).toBe(signal);
  });
  it("E4 sugestões de instituição: `q` só quando existe", async () => {
    await api.listInstitutionSuggestions(ORG);
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments/institution-suggestions", P);
    await api.listInstitutionSuggestions(ORG, { q: "nu" });
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments/institution-suggestions", { params: { organization_id: ORG, q: "nu" } });
  });
  it("E11 rascunho de conferência: `account_id` só quando abre uma instituição", async () => {
    await api.getCheckDraft(ORG);
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments/checks/draft", P);
    await api.getCheckDraft(ORG, { accountId: "a-1" });
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments/checks/draft", { params: { organization_id: ORG, account_id: "a-1" } });
  });
  it("E21 visão de contas: `target_currency` só quando pedida; E22 e E22b por conta", async () => {
    await accounts.getAccountsOverview(ORG);
    expect(apiClient.get).toHaveBeenLastCalledWith("/accounts/overview", P);
    await accounts.getAccountsOverview(ORG, { targetCurrency: "USD" });
    expect(apiClient.get).toHaveBeenLastCalledWith("/accounts/overview", { params: { organization_id: ORG, target_currency: "USD" } });
    await accounts.getMonthEndBalances(ORG, "a-2");
    expect(apiClient.get).toHaveBeenLastCalledWith("/accounts/a-2/month-end-balances", { params: { organization_id: ORG, months: 6 } });
    await accounts.getMonthEndBalances(ORG, "a-2", { months: 12 });
    expect(apiClient.get).toHaveBeenLastCalledWith("/accounts/a-2/month-end-balances", { params: { organization_id: ORG, months: 12 } });
    await accounts.getMonthSummary(ORG, "a-2");
    expect(apiClient.get).toHaveBeenLastCalledWith("/accounts/a-2/month-summary", P);
    await accounts.getMonthSummary(ORG, "a-2", { month: "2026-12" });
    expect(apiClient.get).toHaveBeenLastCalledWith("/accounts/a-2/month-summary", { params: { organization_id: ORG, month: "2026-12" } });
  });
  it("devolve o corpo da resposta como está (sem normalizar: ausência continua null)", async () => {
    apiClient.get.mockResolvedValueOnce(reply(base));
    expect(await api.getPortfolio(ORG)).toBe(base);
  });
});

describe("cliente: escritas (E5–E10, E12–E18)", () => {
  it("E5 cadastro rápido leva a chave de idempotência; sem chave, sem header; undo é DELETE …/declaration", async () => {
    const body = { account_id: "a-1", value: "12098.40", as_of: "2026-12-15" };
    await api.createInstitution(ORG, body, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/institutions", body, H);
    await api.createInstitution(ORG, body);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/institutions", body, P);
    await api.undoInstitutionDeclaration(ORG, "a-1");
    expect(apiClient.delete).toHaveBeenLastCalledWith("/investments/institutions/a-1/declaration", P);
  });
  it("E6 cadastro completo e E7 prévia (prévia sem chave)", async () => {
    const body = { account_id: "a-1", product_type: "cdb", value: "34180.42" };
    await api.createPosition(ORG, body, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/positions", body, H);
    await api.previewPosition(ORG, body);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/positions/preview", body, P);
  });
  it("E6b “O que tem aqui?”: lote, prévia e desfazer do lote", async () => {
    const body = { source_bucket: "idle_cash", items: [{ product_type: "cdb", value: "3000.00" }], acknowledge_rest: false };
    await api.declareBucket(ORG, "a-1", body, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/institutions/a-1/bucket-declarations", body, H);
    await api.previewBucketDeclaration(ORG, "a-1", body);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/institutions/a-1/bucket-declarations/preview", body, P);
    await api.undoBucketDeclaration(ORG, "b-1");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/bucket-declarations/b-1/undo", {}, P);
  });
  it("E8 PATCH só com os campos enviados; E9 excluir e restaurar (com a resposta do excesso, se houver)", async () => {
    await api.updatePosition(ORG, "p-1", { name: "CDB XP" });
    expect(apiClient.patch).toHaveBeenLastCalledWith("/investments/positions/p-1", { name: "CDB XP" }, P);
    await api.deletePosition(ORG, "p-1");
    expect(apiClient.delete).toHaveBeenLastCalledWith("/investments/positions/p-1", P);
    await api.restorePosition(ORG, "p-1");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/positions/p-1/restore", {}, P);
    await api.restorePosition(ORG, "p-1", { excess_answer: "already_in_total" });
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/positions/p-1/restore", { excess_answer: "already_in_total" }, P);
  });
  it("E10 valor de hoje do investimento (com chave) e desfazer", async () => {
    await api.addValuation(ORG, "p-1", { value: "3500.00", as_of: "2026-12-15" }, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/positions/p-1/valuations", { value: "3500.00", as_of: "2026-12-15" }, H);
    await api.undoValuation(ORG, "p-1", "v-1");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/positions/p-1/valuations/v-1/undo", {}, P);
  });
  it("E17 PATCH da instituição", async () => {
    await api.updateInstitution(ORG, "a-1", { idle_acknowledged: true });
    expect(apiClient.patch).toHaveBeenLastCalledWith("/investments/institutions/a-1", { idle_acknowledged: true }, P);
  });
  it("E12 prévia, E13 salvar (com chave), E14 desfazer o lote", async () => {
    const body = { rows: [{ account_id: "a-1", value: "68384.20", flow_answer: "added", flow_amount: "1000.00" }] };
    await api.previewChecks(ORG, body);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/checks/preview", body, P);
    await api.saveChecks(ORG, body, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/checks", body, H);
    await api.undoChecks(ORG, "b-9");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/checks/batches/b-9/undo", {}, P);
  });
  it("E15 responder um mês é PUT; `untouched` leva flow_amount null; E15p prévia e desfazer", async () => {
    const body = { flow_answer: "untouched", flow_amount: null };
    await api.answerFlow(ORG, "c-1", body);
    expect(apiClient.put).toHaveBeenLastCalledWith("/investments/checks/c-1/flow", body, P);
    await api.previewFlowAnswer(ORG, "c-1", { flow_answer: "added", flow_amount: "500.00" });
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/checks/c-1/flow/preview", { flow_answer: "added", flow_amount: "500.00" }, P);
    await api.undoFlowAnswer(ORG, "c-1", "an-1");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/checks/c-1/flow/answers/an-1/undo", {}, P);
  });
  it("E16 colocou ou tirou sem conferir (com chave) e desfazer", async () => {
    await api.addInstitutionFlow(ORG, "a-1", { direction: "added", amount: "1000.00" }, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/institutions/a-1/flows", { direction: "added", amount: "1000.00" }, H);
    await api.undoInstitutionFlow(ORG, "a-1", "f-1");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/institutions/a-1/flows/f-1/undo", {}, P);
  });
  it("E18 adiar/dispensar aviso e desfazer (“Trazer de volta”)", async () => {
    const body = { alert_key: "stale:a-2:2026-11", action: "snooze", snooze_until: "2026-12-22" };
    await api.actOnAlert(ORG, body);
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/alerts/actions", body, P);
    await api.undoAlertAction(ORG, "al-1");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/alerts/actions/al-1/undo", {}, P);
  });
  it("ids com caracteres especiais são codificados no caminho", async () => {
    await api.getPosition(ORG, "a/b");
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments/positions/a%2Fb", P);
  });
});

describe("fixtures do servidor lidas pelas funções da tela (goldens da SPEC)", () => {
  it("E1: total consolidado, uma linha por moeda e a cotação que o sustenta (R-G2)", () => {
    const view = totalsView(base.totals);
    expect(fmtMoney(view.consolidated)).toBe("R$ 112.540,00");
    expect(fmtCurrencyLines(view.lines)).toBe("R$ 103.100,95 + US$ 1.741,20");
    expect(fmtQuote(view.quotes[0], base.today)).toBe("US$ 1 = R$ 5,4210 em 15/12");
    expect(base.totals_estimated_part.map((m) => fmtMoney(m))).toEqual(["R$ 1.000,00"]);
  });
  it("E1: rendeu em novembro em R$ é +R$ 1.038,03 · 1,05%; em dólar é “sem dados para calcular” (R-G1)", () => {
    const [brl, usd] = base.last_month.by_currency;
    expect(gainView(brl)).toMatchObject({ known: true, amountText: "+R$ 1.038,03", percentText: "1,05%" });
    expect(gainView(usd)).toMatchObject({ known: false, missingText: "sem dados para calcular", reasonCode: "NOT_CHECKED_IN_MONTH" });
    expect(usd.missing[0].name).toBe("Avenue");
  });
  it("E1: rendeu no ano em R$ não tem número (outubro sem resposta); em dólar é 5,53% (R-G5)", () => {
    const [brl, usd] = base.year.by_currency;
    expect(gainView(brl)).toMatchObject({ known: false, missingText: "sem dados para calcular", reasonCode: "CHAIN_BROKEN" });
    expect(brl.known_parts.map((p) => [p.short_name, fmtSignedMoney(p.gain)])).toEqual([
      ["Mercado Bitcoin", "+R$ 161,90"], ["Nubank", "+R$ 98,40"], ["XP", "+R$ 2.080,00"],
    ]);
    expect(gainView(usd)).toMatchObject({ known: true, amountText: "+US$ 91,20", percentText: "5,53%" });
  });
  it("E1: você colocou no ano em R$ é desconhecido (null), nunca R$ 0,00; em dólar o zero é dado (R-G1)", () => {
    const [brl, usd] = base.new_money_year.by_currency;
    expect(brl.amount).toBeNull();
    expect(fmtMoney(brl.amount, "BRL")).toBe("—");
    expect(fmtMoney(brl.known_amount)).toBe("R$ 8.800,00");
    expect(fmtMoney(usd.amount)).toBe("US$ 0,00");
  });
  it("E1: instituições na moeda de cada conta; XP estimada, Avenue em dólar sem rendimento (R-G1, R-G3)", () => {
    const byName = Object.fromEntries(base.institutions.map((i) => [i.short_name, i]));
    expect(fmtMoney(byName.XP.value)).toBe("R$ 68.000,00");
    expect(estimatedLabel(byName.XP)).toBe("estimado");
    expect(estimatedLabel(byName.Nubank)).toBeNull();
    expect(fmtMoney(byName.Avenue.value)).toBe("US$ 1.741,20");
    expect(gainView(byName.Avenue.last_month)).toMatchObject({ known: false, missingText: "sem dados para calcular" });
    expect(gainView(byName["Mercado Bitcoin"].last_month)).toMatchObject({ kind: "down", amountText: "−R$ 28,40", percentText: "−1,04%" });
  });
  it("E2: XP desde 31/08 rendeu 3,38% · R$ 2.080,00; conferências do mais novo ao mais velho; 1ª sem número", () => {
    expect(gainView(xp.cumulative)).toMatchObject({ amountText: "+R$ 2.080,00", percentText: "3,38%" });
    const rows = xp.checks.filter((c) => c.check_id);
    expect(rows.map((c) => c.month)).toEqual(["2026-11", "2026-10", "2026-09", "2026-08"]);
    expect(rows.map((c) => fmtPercent(c.percent))).toEqual(["1,30%", "1,14%", "0,91%", "—"]);
    expect(rows.at(-1).reason.code).toBe("FIRST_CHECK");
    expect(xp.checks[0]).toMatchObject({ month: "2026-12", status: "not_checked" });
    expect(fmtMoney(xp.checks[0].pending_new_money.amount)).toBe("R$ 1.000,00");
  });
  it("E3: CDB desde a aplicação +13,93% · R$ 4.180,42, sem dividendos; último mês +0,58%", () => {
    expect(gainView(cdb.since_applied)).toMatchObject({ amountText: "+R$ 4.180,42", percentText: "13,93%" });
    expect(cdb.since_applied.includes_dividends).toBeNull();
    expect(gainView(cdb.last_month)).toMatchObject({ amountText: "+R$ 197,10", percentText: "0,58%" });
    expect(cdb.last_month.assumptions).toContain("NO_NEW_MONEY_DECLARED");
  });
  it("E21: investido consolida com a mesma cotação de E1; saldo disponível só das contas dentro do total", () => {
    expect(fmtMoney(overview.invested.total.total)).toBe("R$ 112.540,00");
    expect(fmtMoney(overview.available.total.total)).toBe("R$ 39.448,67");
    expect(fmtSignedMoney(overview.available.change.by_currency[0].amount)).toBe("−R$ 1.000,00");
  });
  it("E22/E22b: gráfico de fim de mês (último ponto parcial) e resumo do mês", () => {
    expect(monthEnd.points.at(-1)).toMatchObject({ month: "2026-12", partial: true });
    expect(fmtMoney(monthEnd.points.at(-1).balance)).toBe("R$ 30.678,67");
    expect(fmtMoney(monthSummary.outflow)).toBe("R$ 1.000,00");
    expect(fmtMoney(monthSummary.debt_movements.inflow)).toBe("R$ 0,00");
  });
});

describe("fixtures que o servidor ainda não gerou", () => {
  it.todo("investments_portfolio_no_quote: E1 sem cotação (total null, uma linha por moeda, motivo) — cobre R-G2 estado 1 contra o servidor");
  it.todo("investments_portfolio_after_october_answer: E1 depois de responder outubro (Brasilprev outubro R$ 159,30 · 0,83%; carteira no ano R$ 2.780,95) — cobre R-G5");
  it.todo("investments_position_itub4: E3 de ITUB4 (23,33% · R$ 700,00 com R$ 200,00 de dividendos; FIRST_VALUATION) — cobre R-G7 contra o servidor");
});
