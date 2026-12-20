/**
 * Contrato do E20 (SPEC-telas B7 §4; SPEC-servidor E20a–c, R-V9), preso à fixture do servidor
 * `income_conversion_preview.json` (cópia de `fincla-api/tests/contract_fixtures/investments/`, API main ae90d507).
 * O servidor deixa `account_id` e `transaction_id` como marcadores (`"<uuid>"`, `"<int>"`); aqui eles só provam que a chave existe.
 * Estes testes só leem o arquivo copiado (não há BE aqui).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiClient from "../client";
import { decideIncomeConversion, getIncomeConversionPreview, undoIncomeConversion } from "../incomeConversions";
import preview from "../__fixtures__/investments/income_conversion_preview.json";
import { buildEffect } from "../../ui/features/portfolio/conversion/conversionModel.js";
import { mapApiTransactionToUi } from "../../ui/data/transactionsAdapter.js";

vi.mock("../client", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn(), request: vi.fn() } }));

const ORG = "org-1";
const reply = (data) => ({ data, headers: {} });

beforeEach(() => {
  for (const m of ["get", "post"]) {
    apiClient[m].mockReset();
    apiClient[m].mockResolvedValue(reply({ ok: true }));
  }
});

describe("E20: cliente", () => {
  it("E20a pede o preview com organization_id e transaction_id, sem gravar (GET)", async () => {
    apiClient.get.mockResolvedValue(reply(preview));
    const got = await getIncomeConversionPreview(ORG, 42);
    expect(apiClient.get).toHaveBeenLastCalledWith("/investments/income-conversions/preview", { params: { organization_id: ORG, transaction_id: 42 } });
    expect(got).toBe(preview);
  });
  it("E20b manda {transaction_id, decision} com organization_id em query", async () => {
    await decideIncomeConversion(ORG, 42, "convert");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/income-conversions", { transaction_id: 42, decision: "convert" }, { params: { organization_id: ORG } });
    await decideIncomeConversion(ORG, 42, "keep");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/income-conversions", { transaction_id: 42, decision: "keep" }, { params: { organization_id: ORG } });
  });
  it("E20c desfaz por review_id, com corpo vazio e organization_id em query", async () => {
    await undoIncomeConversion(ORG, "rev/1");
    expect(apiClient.post).toHaveBeenLastCalledWith("/investments/income-conversions/rev%2F1/undo", {}, { params: { organization_id: ORG } });
  });
});

describe("E20a: a fixture do servidor é lida pelo modelo", () => {
  it("traz as chaves que a tela usa", () => {
    for (const key of ["transaction_id", "account_id", "institution_name", "amount", "income_month", "income_before", "income_after", "institution_month_gain", "institution_value"]) {
      expect(preview).toHaveProperty(key);
    }
  });
  it("buildEffect lê o efeito: 6.296,15 → 6.200,00; +96,15; valor continua 12.098,40 (R-CV2)", () => {
    const effect = buildEffect(preview, "2026-10-31");
    expect(effect.incomeLine).toBe("Receitas de outubro: R$ 6.296,15 → R$ 6.200,00");
    expect(effect.gainLine).toBe("Nubank rendeu em outubro: +R$ 96,15");
    expect(effect.valueLine).toBe("Nubank: valor continua R$ 12.098,40");
  });
});

describe("R-V9: investment_yield no item de GET /v1/transactions", () => {
  const base = { id: 7, type: "income", description: "Rendimento", value: "96.15", value_currency: "BRL", status: "paid", payment_method: "pix", tags: {} };
  it("candidate chega à linha com o objeto inteiro do servidor", () => {
    const y = { status: "candidate", review_id: null, institution_name: "Nubank", author_label: null };
    expect(mapApiTransactionToUi({ ...base, investment_yield: y }).investmentYield).toEqual(y);
  });
  it("converted com autor consultor e com conector", () => {
    const c = { status: "converted", review_id: "r1", institution_name: "Nubank", author_label: { kind: "consultant", name: "Ricardo" } };
    expect(mapApiTransactionToUi({ ...base, investment_yield: c }).investmentYield).toEqual(c);
    const k = { ...c, author_label: { kind: "connector", name: null, consultant: false } };
    expect(mapApiTransactionToUi({ ...base, investment_yield: k }).investmentYield).toEqual(k);
  });
  it("ausente ou null vira null, nunca undefined", () => {
    expect(mapApiTransactionToUi(base).investmentYield).toBeNull();
    expect(mapApiTransactionToUi({ ...base, investment_yield: null }).investmentYield).toBeNull();
  });
});
