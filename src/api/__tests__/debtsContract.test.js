/**
 * O contrato de Dívidas (SPEC-backend.md §4), preso aos exemplos do backend (`src/api/__fixtures__/`, cópias byte a byte
 * de `fincla-api/docs/contracts/`): `debt_family` (D2b, aqui), `debt_actions` (D3b, `debtsContractActions.test.js`) e
 * `debt_simulation` (D4, `debtsContractSimulation.test.js`). As chaves lidas pelos tipos ficam em `debtsContractKeys.ts` (tsc).
 *
 * A igualdade byte a byte com o BE foi conferida com `cmp` contra a worktree do backend no momento da cópia (commits
 * 39b71e23, 433376f2 e 9d2d1b09); estes testes NÃO comparam com o BE (não há BE aqui): só leem o arquivo copiado.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiClient from "../client";
import familia from "../__fixtures__/debt_family.example.json";
import * as api from "../debts";
import { familyLabel, familyColor } from "../../ui/features/debts/model/debtFamilies.js";
import { fmtMoney, isCalculationUnavailable, remainingTotalText, productTypeLabel } from "../../ui/features/debts/model/debtFormat.js";
import { errorMessage, warningText } from "../../ui/features/debts/model/debtMessages.js";

vi.mock("../client", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), request: vi.fn() } }));

const ORG = "org-1";
const DEBT = "d-1";
const P = { params: { organization_id: ORG } };
const reply = (data) => ({ data, headers: {} });

beforeEach(() => {
  for (const m of ["get", "post", "patch", "delete", "request"]) {
    apiClient[m].mockReset();
    apiClient[m].mockResolvedValue(reply({ ok: true }));
  }
});

describe("cliente: leituras (E1, E2, E3, E6, E7, E8, E9, E25)", () => {
  it("E1 lista ativas por tipo por padrão; status e sort vão como estão", async () => {
    await api.listDebts(ORG);
    expect(apiClient.get).toHaveBeenLastCalledWith("/debts", { params: { organization_id: ORG, status: "active", sort: "family" } });
    await api.listDebts(ORG, { status: "closed", sort: "rate_desc" });
    expect(apiClient.get).toHaveBeenLastCalledWith("/debts", { params: { organization_id: ORG, status: "closed", sort: "rate_desc" } });
  });
  it("E2 detalhe, E6 cronograma", async () => {
    expect(await api.getDebt(ORG, DEBT)).toEqual({ ok: true });
    expect(apiClient.get).toHaveBeenLastCalledWith(`/debts/${DEBT}`, P);
    await api.getDebtSchedule(ORG, DEBT);
    expect(apiClient.get).toHaveBeenLastCalledWith(`/debts/${DEBT}/schedule`, P);
  });
  it("E3 prévia do cadastro é POST sem chave de idempotência", async () => {
    const body = { entry_mode: "quick", name: "Empréstimo pessoal", product_type: "personal_loan", installment_amount: "612.40", remaining_installments: 13, next_due_date: "2027-01-05" };
    await api.previewDebt(ORG, body);
    expect(apiClient.post).toHaveBeenLastCalledWith("/debts/preview", body, P);
  });
  it("E7 histórico: limite 50 por padrão; cursor só quando existe", async () => {
    await api.listDebtEvents(ORG, DEBT);
    expect(apiClient.get).toHaveBeenLastCalledWith(`/debts/${DEBT}/events`, { params: { organization_id: ORG, limit: 50 } });
    await api.listDebtEvents(ORG, DEBT, { limit: 20, beforeSequence: 7 });
    expect(apiClient.get).toHaveBeenLastCalledWith(`/debts/${DEBT}/events`, { params: { organization_id: ORG, limit: 20, before_sequence: 7 } });
  });
  it("E8 candidatas: os três filtros juntos, stops_on pede next_due_date, dispensadas só quando pedidas", async () => {
    await api.listAdoptionCandidates(ORG, { installmentAmount: "612.40", dueDay: 5, currency: "BRL", nextDueDate: "2027-01-05", includeDismissed: true });
    expect(apiClient.get).toHaveBeenLastCalledWith("/debts/adoption-candidates", {
      params: { organization_id: ORG, installment_amount: "612.40", due_day: 5, currency: "BRL", next_due_date: "2027-01-05", include_dismissed: true },
    });
    await api.listAdoptionCandidates(ORG);
    expect(apiClient.get).toHaveBeenLastCalledWith("/debts/adoption-candidates", P);
  });
  it("E32 candidatas do dinheiro do empréstimo: valor, data e moeda, sem corpo", async () => {
    await api.listDisbursementCandidates(ORG, { amount: "100774.21", date: "2026-11-30", currency: "BRL" });
    expect(apiClient.get).toHaveBeenLastCalledWith("/debts/disbursement-candidates", { params: { organization_id: ORG, amount: "100774.21", date: "2026-11-30", currency: "BRL" } });
  });
  it("E9 capacidades por jurisdição", async () => {
    await api.getFinancialCapabilities(ORG, { jurisdiction: "BR" });
    expect(apiClient.get).toHaveBeenLastCalledWith("/financial/capabilities", { params: { organization_id: ORG, jurisdiction: "BR" } });
  });
  it("E25 estimativa de quitação numa data, com sinal de cancelamento", async () => {
    const signal = new AbortController().signal;
    await api.getPayoffEstimate(ORG, DEBT, "2026-12-05", { signal });
    expect(apiClient.get).toHaveBeenLastCalledWith(`/debts/${DEBT}/payoff-estimate`, { params: { organization_id: ORG, on: "2026-12-05" }, signal });
  });
});

describe("cliente: escritas (E4, E5, E10–E23, E28)", () => {
  const KEY = { idempotencyKey: "11111111-1111-4111-8111-111111111111" };
  const H = { ...P, headers: { "Idempotency-Key": KEY.idempotencyKey } };

  it("E4 criar leva a chave de idempotência; sem chave, sem header", async () => {
    const body = { entry_mode: "complete", name: "Carro", product_type: "vehicle_loan" };
    await api.createDebt(ORG, body, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith("/debts", body, H);
    await api.createDebt(ORG, body);
    expect(apiClient.post).toHaveBeenLastCalledWith("/debts", body, P);
  });
  it("E5 PATCH só com os campos enviados", async () => {
    await api.updateDebt(ORG, DEBT, { name: "Financiamento do carro" });
    expect(apiClient.patch).toHaveBeenLastCalledWith(`/debts/${DEBT}`, { name: "Financiamento do carro" }, P);
  });
  it("E10 completar termos; E11 saldo; E12 valor para quitar; E13 estornar evento", async () => {
    const offer = { source: "implied_rate", offer_rate: "0.0179" };
    await api.completeDebtTerms(ORG, DEBT, offer);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/complete-terms`, offer, P);
    await api.recordObservedBalance(ORG, DEBT, { principal_outstanding: "6620.00", observed_on: "2026-12-05", source: "bank_app" }, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/observed-balances`, { principal_outstanding: "6620.00", observed_on: "2026-12-05", source: "bank_app" }, H);
    await api.recordPayoffQuote(ORG, DEBT, { amount: "50010.00", quoted_on: "2026-12-05" }, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/payoff-quotes`, { amount: "50010.00", quoted_on: "2026-12-05" }, H);
    await api.reverseDebtEvent(ORG, DEBT, "ev-9");
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/events/ev-9/reverse`, {}, P);
  });
  it("E14 arquivar/desarquivar; E15 excluir/restaurar", async () => {
    await api.archiveDebt(ORG, DEBT);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/archive`, {}, P);
    await api.unarchiveDebt(ORG, DEBT);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/unarchive`, {}, P);
    await api.deleteDebt(ORG, DEBT);
    expect(apiClient.delete).toHaveBeenLastCalledWith(`/debts/${DEBT}`, P);
    await api.restoreDebt(ORG, DEBT);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/restore`, {}, P);
  });
  it("E16 marcar paga: `excess_application: null` (não sei) vai no corpo; ausente fica ausente (P18)", async () => {
    await api.payInstallment(ORG, DEBT, 13, { amount: "2500.00", paid_on: "2026-12-15", account_id: "acc-1", excess_application: null }, KEY);
    const [url, body, config] = apiClient.post.mock.calls.at(-1);
    expect(url).toBe(`/debts/${DEBT}/installments/13/payments`);
    expect(config).toEqual(H);
    expect(Object.prototype.hasOwnProperty.call(body, "excess_application")).toBe(true);
    expect(body.excess_application).toBeNull();
    await api.payInstallment(ORG, DEBT, 13, { amount: "1873.47" });
    expect(Object.prototype.hasOwnProperty.call(apiClient.post.mock.calls.at(-1)[1], "excess_application")).toBe(false);
  });
  it("E17 desfazer pagamento; E18 não paguei", async () => {
    await api.undoInstallmentPayment(ORG, DEBT, 13, 555);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/installments/13/payments/555/undo`, {}, P);
    await api.dismissInstallmentConfirmation(ORG, DEBT, 14);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/installments/14/dismiss-confirmation`, {}, P);
  });
  it("E19 extra; E20 confirmar escolha; E21 desfazer extra", async () => {
    const body = { amount: "10000.00", occurred_on: "2026-12-10", application: null, source: { kind: "none" } };
    await api.registerPrepayment(ORG, DEBT, body, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/prepayments`, body, H);
    await api.confirmPrepaymentApplication(ORG, DEBT, "mv-1", "reduce_payment");
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/prepayments/mv-1/application`, { application: "reduce_payment" }, P);
    await api.reverseDebtMovement(ORG, DEBT, "mv-1");
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/movements/mv-1/reverse`, {}, P);
  });
  it("E22 quitar; E23 desfazer quitação", async () => {
    const body = { paid_amount: "50010.00", settled_on: "2026-12-05", source: { kind: "account", account_id: "acc-1" }, open_installments: [] };
    await api.settleDebt(ORG, DEBT, body, KEY);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/settle`, body, H);
    await api.undoDebtSettlement(ORG, DEBT);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/settle/undo`, {}, P);
  });
  it("E28 dispensar e desfazer a dispensa de candidatas", async () => {
    await api.dismissAdoptionCandidates(ORG, ["s-1"]);
    expect(apiClient.post).toHaveBeenLastCalledWith("/debts/adoption-candidates/dismiss", { series_ids: ["s-1"] }, P);
    await api.undismissAdoptionCandidates(ORG, ["s-1"]);
    expect(apiClient.post).toHaveBeenLastCalledWith("/debts/adoption-candidates/undismiss", { series_ids: ["s-1"] }, P);
  });
});

describe("cliente: prévias que nada gravam (E26, E27, E29), com cancelamento", () => {
  it("E26 simular", async () => {
    const signal = new AbortController().signal;
    const body = { extra_payments: [{ type: "one_off", on: "2026-12-10", amount: "10000.00" }], settle_on: null, penalty: null };
    await api.simulatePayoff(ORG, DEBT, body, { signal });
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/payoff-scenarios`, body, { ...P, signal });
  });
  it("E27 prévia da quitação", async () => {
    const body = { paid_amount: "50010.00", settled_on: "2026-12-05", source: { kind: "none" }, open_installments: [] };
    await api.previewSettlement(ORG, DEBT, body);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/settle/preview`, body, { ...P, signal: undefined });
  });
  it("E29 prévia do extra leva `installment_seq` (P18)", async () => {
    const body = { amount: "626.53", occurred_on: "2026-12-15", source: { kind: "account", account_id: "acc-1" }, installment_seq: 13 };
    await api.previewPrepayment(ORG, DEBT, body);
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/prepayments/preview`, body, { ...P, signal: undefined });
  });
});

describe("R-G13: Desfazer só reenvia o `undo` da resposta", () => {
  it("tira o /v1 (o cliente já o tem) e não repete organization_id que já está no caminho", () => {
    expect(api.undoToRequest({ method: "DELETE", path: `/v1/debts/${DEBT}?organization_id=${ORG}`, body: null }, ORG)).toEqual({
      method: "DELETE", url: `/debts/${DEBT}?organization_id=${ORG}`, data: undefined, params: undefined,
    });
  });
  it("caminho sem organization_id ganha o da tela; corpo vai como está, com a chave do Desfazer", () => {
    expect(api.undoToRequest({ method: "POST", path: "/v1/debts/adoption-candidates/undismiss", body: { series_ids: ["s-1"] } }, ORG, "key-0000-0001")).toEqual({
      method: "POST", url: "/debts/adoption-candidates/undismiss", data: { series_ids: ["s-1"] }, params: { organization_id: ORG },
      headers: { "Idempotency-Key": "key-0000-0001" },
    });
  });
  it("só POST com corpo leva Idempotency-Key; POST sem corpo, DELETE e PATCH sem corpo não", () => {
    for (const undo of [
      { method: "POST", path: `/v1/debts/${DEBT}/movements/mv-1/reverse`, body: null },
      { method: "DELETE", path: `/v1/debts/${DEBT}`, body: null },
      { method: "PATCH", path: `/v1/debts/${DEBT}`, body: null },
    ]) expect(api.undoToRequest(undo, ORG, "key-0000-0001").headers).toBeUndefined();
  });
  it("toque duplo no mesmo Desfazer reenvia a MESMA chave (o BE devolve a resposta original, sem repetir o efeito)", async () => {
    const undo = { method: "POST", path: "/v1/debts/adoption-candidates/undismiss", body: { series_ids: ["s-1"] } };
    const key = api.newUndoKey();
    await Promise.all([api.replayUndo(ORG, undo, { idempotencyKey: key }), api.replayUndo(ORG, undo, { idempotencyKey: key })]);
    const keys = apiClient.request.mock.calls.map(([request]) => request.headers["Idempotency-Key"]);
    expect(keys).toEqual([key, key]);
    expect(key).toMatch(/^[A-Za-z0-9._:-]{8,255}$/);
  });
  it("sem chave informada, cada replay de POST com corpo leva uma chave válida e nova; dois Desfazer distintos têm chaves distintas", () => {
    expect(api.newUndoKey()).not.toBe(api.newUndoKey());
    const undo = { method: "POST", path: "/v1/debts/adoption-candidates/undismiss", body: { series_ids: ["s-1"] } };
    expect(api.undoToRequest(undo, ORG).headers["Idempotency-Key"]).toMatch(/^[A-Za-z0-9._:-]{8,255}$/);
  });
  it("replayUndo manda o pedido montado", async () => {
    await api.replayUndo(ORG, { method: "POST", path: `/v1/debts/${DEBT}/movements/mv-1/reverse`, body: null });
    expect(apiClient.request).toHaveBeenLastCalledWith({ method: "POST", url: `/debts/${DEBT}/movements/mv-1/reverse`, data: undefined, params: { organization_id: ORG } });
  });
});

/* ---------------------------------------------------------------- fixture do D2 (`debt_family`) */

const FAMILY_KEYS = [
  "list", "list_empty", "detail_calculated", "detail_declared", "detail_offer_pending", "detail_unavailable",
  "preview_complete_mismatch", "preview_complete_from_today", "preview_p11", "preview_unsupported", "preview_grace", "detail_grace",
  "schedule", "events", "adoption_candidates", "capabilities", "errors",
  // cheque especial (rotativo): `debtsRevolving.test.js` lê estas quatro
  "preview_overdraft", "detail_overdraft_declared", "detail_overdraft_calculated", "revolving_payoff",
];
/** Toda chave do exemplo está preenchida desde o D2b: chave `null` aqui é regressão do BE, não "pendente". */
const whenFilled = () => it;

describe("fixture debt_family (cópia do BE)", () => {
  it("o arquivo é JSON válido e traz exatamente as chaves de SPEC-backend §7.4", () => {
    const raw = readFileSync(path.resolve(__dirname, "../__fixtures__/debt_family.example.json"), "utf8");
    expect(JSON.parse(raw)).toEqual(familia);
    expect(Object.keys(familia).sort()).toEqual([...FAMILY_KEYS].sort());
  });

  whenFilled("list")("list: cada item tem família traduzível, cor e total legível (R-G9, R-G18)", () => {
    for (const item of familia.list.items) {
      expect(familyLabel(item.family)).not.toBe("");
      expect(familyColor(item.family)).toMatch(/^#/);
      expect(remainingTotalText(item)).not.toMatch(/NaN|undefined/);
    }
  });

  whenFilled("list_empty")("list_empty: totals null (Vazio), sem cartões", () => {
    expect(familia.list_empty.totals).toBeNull();
    expect(familia.list_empty.items).toEqual([]);
  });

  whenFilled("detail_unavailable")("detail_unavailable: status 'unavailable' lido como conta indisponível com total “{n} × R$ {parcela}”", () => {
    const d = familia.detail_unavailable;
    expect(isCalculationUnavailable(d)).toBe(true);
    expect(remainingTotalText(d)).toMatch(/^\d+ × /);
  });

  whenFilled("detail_calculated")("detail_calculated: dinheiro do fio sai formatado (R-G3) e o tipo tem nome (R-G10)", () => {
    const d = familia.detail_calculated;
    expect(fmtMoney(d.remaining_total)).toMatch(/^R\$ /);
    expect(productTypeLabel(d.product_type)).not.toBe("");
  });

  for (const key of ["preview_complete_mismatch", "preview_p11"]) {
    whenFilled(key)(`${key}: todo aviso tem texto (A4.1)`, () => {
      for (const w of familia[key].calculation.warnings) expect(warningText(w, { currency: "BRL" })).toBeTruthy();
    });
  }
  whenFilled("errors")("errors: todo erro tem texto (C-Erros)", () => {
    for (const e of familia.errors) expect(errorMessage(e).text).toBeTruthy();
  });

  it("ScheduleRow.kind: toda linha normal do cronograma e toda parcela do exemplo manda o literal \"installment\"; o grupo manda \"paid_before_group\"", () => {
    const kinds = new Set(familia.schedule.rows.map((r) => r.kind));
    expect([...kinds].every((k) => k === "installment" || k === "paid_before_group")).toBe(true);
    expect(familia.schedule.rows.filter((r) => r.kind !== "paid_before_group").every((r) => r.kind === "installment")).toBe(true);
    expect(familia.schedule.rows.some((r) => r.kind === "installment")).toBe(true);
  });

  it("nenhuma chave do exemplo é null (o D2b preencheu todas)", () => {
    for (const key of FAMILY_KEYS) expect(familia[key], key).not.toBeNull();
  });

  it("detalhe calculado: cotação do banco com origem, evento e desconto; estimativa de hoje com a cotação dentro", () => {
    const { position } = familia.detail_calculated;
    const q = position.latest_lender_quote;
    expect(fmtMoney(q.amount)).toBe("R$ 50.010,00");
    expect(q.quoted_on).toBe("2026-12-05");
    expect(q.source).toBe("support");
    expect(q.event_id).toBeTruthy();
    expect(fmtMoney(q.discount)).toBe("R$ 17.434,68");
    expect(position.payoff_today.lender_quote.event_id).toBe(q.event_id);
  });

  it("detalhe declarado: sem posição do motor, tudo null e nunca zero (R-G1)", () => {
    const d = familia.detail_declared;
    expect(d.calculation_mode).toBe("declared");
    expect(d.position).toMatchObject({ principal_not_due: null, payoff_today: null, latest_lender_quote: null, next_installment_split: null });
    expect(remainingTotalText(d)).not.toMatch(/NaN|undefined/);
  });

  it("detalhe com oferta de taxa pendente lê a oferta (R-C6)", () => {
    const d = familia.detail_offer_pending;
    expect(d.implied_rate_offer.rate.value).toBeTruthy();
    expect(remainingTotalText(d)).toMatch(/^\d+ × /);
  });

  it("cronograma e histórico: linhas com status e dinheiro; histórico pagina por next_before_sequence", () => {
    for (const row of familia.schedule.rows) {
      if (row.kind === "paid_before_group") expect(fmtMoney(row.payment)).toMatch(/^R\$ /);
      else { expect(row.status).toBeTruthy(); expect(fmtMoney(row.payment)).toMatch(/^R\$ /); }
    }
    expect(familia.schedule.balance_series[0]).toMatchObject({ date: expect.any(String), principal: { amount: expect.any(String) } });
    expect(familia.events.items.length).toBeGreaterThan(0);
    expect(familia.events.next_before_sequence === null || Number.isInteger(familia.events.next_before_sequence)).toBe(true);
  });
});

describe("K4 E33/E34: vínculo de transação (K7)", () => {
  it("E33 é GET em /transactions/{id}/debt-link-options com a organização", async () => {
    await api.getTransactionDebtLinkOptions(ORG, 101);
    expect(apiClient.get).toHaveBeenLastCalledWith("/transactions/101/debt-link-options", P);
  });
  it("E34 é POST com o corpo como veio e a Idempotency-Key no header", async () => {
    const body = { transaction_id: 101, as: "disbursement" };
    await api.linkTransactionToDebt(ORG, DEBT, body, { idempotencyKey: "key-12345678" });
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/link-transaction`, body, { ...P, headers: { "Idempotency-Key": "key-12345678" } });
  });
  it("E34 sem chave não manda header", async () => {
    await api.linkTransactionToDebt(ORG, DEBT, { transaction_id: 1, as: "installment", installment_seq: 3 });
    expect(apiClient.post).toHaveBeenLastCalledWith(`/debts/${DEBT}/link-transaction`, { transaction_id: 1, as: "installment", installment_seq: 3 }, P);
  });
});
