import { describe, expect, it } from "vitest";
import {
  completeBody, completeCreateBody, completeSteps, firstPeriodWarning, lastInstallmentDelta, needsDisbursement, previewRows, rateConversion, rateWire,
  rangeFieldOf, systemOptions, termsBody, validateCompleteStep,
} from "../createModel.js";
import fixtures from "../../../../../api/__fixtures__/debt_family.example.json";

const TODAY = "2026-12-05";
const contract = {
  currency: "BRL", type: "vehicle_loan", name: "Financiamento do carro", mode: "contract", principalText: "60.000,00", rateText: "1,79", ratePeriod: "month", rateBasis: "effective",
  amortization: "price", originationDate: "2025-11-05", firstDue: "2025-12-10", numberText: "48", paidBeforeText: "12", contractPaymentText: "", accountId: "acc1", settlementMode: "auto",
};

describe("R-CC1 corpo por modo", () => {
  it("“Desde o começo” manda os campos do contrato e nenhum do saldo", () => {
    const b = completeBody(contract);
    expect(b).toMatchObject({ entry_mode: "complete", opening_mode: "contract", original_principal: "60000.00", origination_date: "2025-11-05", first_due_date: "2025-12-10", number_of_payments: 48, installments_paid_before: 12, amortization: "price" });
    expect(b.rate).toEqual({ value: "0.0179", period: "month", basis: "effective" });
    expect(b).not.toHaveProperty("balance");
    expect(b).not.toHaveProperty("remaining_installments");
  });
  it("“A partir de hoje” manda saldo, quantas faltam e próximo vencimento", () => {
    const b = completeBody({ ...contract, mode: "balance", balanceText: "49.403,17", balanceDate: TODAY, remainingText: "36", nextDue: "2026-12-10" });
    expect(b).toMatchObject({ opening_mode: "balance", balance: "49403.17", balance_as_of: TODAY, remaining_installments: 36, next_due_date: "2026-12-10" });
    expect(b).not.toHaveProperty("original_principal");
    expect(b).not.toHaveProperty("number_of_payments");
  });
  it("campos opcionais em branco não vão (nunca zero); CET vira Rate anual", () => {
    expect(completeBody(contract)).not.toHaveProperty("contract_payment_amount");
    expect(completeBody(contract)).not.toHaveProperty("cet_annual");
    const b = completeBody({ ...contract, contractPaymentText: "1.875,60", feesText: "", cetText: "31,2", paymentSource: "contract" });
    expect(b).toMatchObject({ contract_payment_amount: "1875.60", payment_source: "contract", cet_annual: { value: "0.312", period: "year", basis: "effective" } });
    expect(b).not.toHaveProperty("fees_per_installment");
  });
  it("payment_source só vai com a parcela do contrato", () => {
    expect(completeBody({ ...contract, paymentSource: "contract" })).not.toHaveProperty("payment_source");
  });
  it("E10 contract_terms leva só termos", () => {
    const b = termsBody(contract);
    expect(b.source).toBe("contract_terms");
    expect(b).not.toHaveProperty("name");
    expect(b).not.toHaveProperty("product_type");
    expect(b).not.toHaveProperty("entry_mode");
  });
});

describe("R-CC2/R-CC3 passos e desembolso", () => {
  const base = { ...contract, paidBeforeText: "0", firstDue: "2027-01-10" };
  it("com 12 pagas: 7 passos; com 0 pagas e 1ª parcela futura: 8", () => {
    expect(completeSteps({ state: contract, today: TODAY })).toHaveLength(7);
    expect(completeSteps({ state: base, today: TODAY })).toHaveLength(8);
    expect(completeSteps({ state: base, today: TODAY }).at(-2)).toBe("disbursement");
  });
  it("0 pagas pergunta qualquer que seja a data da 1ª parcela (K6); com pagas ou no modo saldo não pergunta", () => {
    expect(needsDisbursement({ ...base, firstDue: TODAY }, TODAY)).toBe(true);
    expect(needsDisbursement({ ...base, firstDue: "2026-11-10" }, TODAY)).toBe(true);
    expect(needsDisbursement({ ...base, paidBeforeText: "1" }, TODAY)).toBe(false);
    expect(needsDisbursement({ ...base, mode: "balance" }, TODAY)).toBe(false);
  });
  it("recorrência candidata acrescenta um passo antes do desembolso", () => {
    const steps = completeSteps({ state: base, today: TODAY, hasCandidates: true });
    expect(steps).toHaveLength(9);
    expect(steps.indexOf("adoption")).toBeLessThan(steps.indexOf("disbursement"));
  });
  it("desembolso: escolha obrigatória; “sim” pede conta, valor e data ≤ hoje", () => {
    expect(validateCompleteStep("disbursement", { ...base, disbursed: null }, TODAY).disbursed).toBe("Escolha se o dinheiro caiu na conta.");
    const sim = { ...base, disbursed: "yes", disbAccountId: "a", disbAmountText: "20.000,00", disbDate: "2026-12-06" };
    expect(validateCompleteStep("disbursement", sim, TODAY).disbDate).toBeTruthy();
    expect(validateCompleteStep("disbursement", { ...sim, disbDate: TODAY }, TODAY)).toEqual({});
    expect(validateCompleteStep("disbursement", { ...base, disbursed: "no" }, TODAY)).toEqual({});
  });
  it("disbursement só vai no E4 com “sim”", () => {
    const sim = { ...base, disbursed: "yes", disbAccountId: "acc1", disbAmountText: "20.000,00", disbDate: TODAY };
    expect(completeCreateBody(sim, TODAY).disbursement).toEqual({ account_id: "acc1", amount: "20000.00", occurred_on: TODAY });
    expect(completeCreateBody({ ...sim, disbursed: "no" }, TODAY)).not.toHaveProperty("disbursement");
  });
  it("“foi direto para o vendedor” manda disbursement_to_vendor: true e nenhum disbursement; as outras escolhas não mandam o campo", () => {
    const sim = { ...base, disbursed: "yes", disbAccountId: "acc1", disbAmountText: "20.000,00", disbDate: TODAY };
    const vendor = completeCreateBody({ ...sim, disbursed: "no" }, TODAY);
    expect(vendor.disbursement_to_vendor).toBe(true);
    expect(vendor).not.toHaveProperty("disbursement");
    for (const state of [sim, { ...sim, disbursed: "later" }, { ...sim, disbursed: "linked", disbTransactionId: 7 }]) {
      expect(completeCreateBody(state, TODAY)).not.toHaveProperty("disbursement_to_vendor");
    }
  });
});

describe("R-CC8 taxa e conversão (R-G4)", () => {
  it("1,79 ao mês = 23,73 ao ano", () => expect(rateConversion({ rateText: "1,79", ratePeriod: "month" })).toBe("= 23,73% ao ano"));
  it("ao ano converte para ao mês; nominal não converte", () => {
    expect(rateConversion({ rateText: "23,73", ratePeriod: "year" })).toBe("= 1,79% ao mês");
    expect(rateConversion({ rateText: "1,79", ratePeriod: "month", rateBasis: "nominal" })).toBeNull();
  });
  it("taxa inválida não vira número; taxa em branco é permitida para descoberta", () => {
    expect(rateWire({ rateText: "abc" })).toBeNull();
    expect(validateCompleteStep("rate", { rateText: "" }, TODAY)).toEqual({});
    expect(validateCompleteStep("rate", { rateText: "abc" }, TODAY).rate).toBeTruthy();
  });
  it("sem taxa: corpo omite rate, passo 5 exige parcela por sistema/modo e rangeFieldOf mapeia IMPLIED_RATE_NOT_FOUND", () => {
    const body = completeBody({ ...contract, rateText: "", contractPaymentText: "1.873,47" });
    expect(body).not.toHaveProperty("rate");
    expect(body.contract_payment_amount).toBe("1873.47");
    expect(validateCompleteStep("installments", { ...contract, rateText: "", amortization: "price" }, TODAY).contractPayment).toBe(
      "Digite o valor da parcela para descobrir a taxa.",
    );
    expect(validateCompleteStep("installments", { ...contract, rateText: "", amortization: "sac", mode: "contract" }, TODAY).contractPayment).toBe(
      "Digite o valor da 1ª parcela do contrato para descobrir a taxa.",
    );
    expect(validateCompleteStep("installments", { ...contract, rateText: "", amortization: "sac", mode: "balance" }, TODAY).contractPayment).toBe(
      "Digite o valor da próxima parcela para descobrir a taxa.",
    );
    expect(rangeFieldOf({ detail: { error: "IMPLIED_RATE_NOT_FOUND", params: {} } })).toBe("contractPayment");
    expect(rangeFieldOf({ detail: { error: "DEBT_TERMS_INVALID", params: { field: "contract_payment_amount", engine_code: "IMPLIED_RATE_NOT_FOUND" } } })).toBe(
      "contractPayment",
    );
  });
  it("validações de parcelas", () => {
    expect(validateCompleteStep("installments", { ...contract, firstDue: "2025-11-05" }, TODAY).firstDue).toBe("A 1ª parcela vem depois da data do contrato.");
    expect(validateCompleteStep("installments", { ...contract, paidBeforeText: "48" }, TODAY).paidBefore).toBe("Quantas já pagou: de 0 a 47.");
    expect(validateCompleteStep("amount", { ...contract, principalText: "" }, TODAY).principal).toBe("Digite o valor financiado.");
  });
});

describe("sistemas vêm das capacidades (CC4)", () => {
  it("sugestão = preset do tipo; sem regra, o sistema não aparece", () => {
    const opts = systemOptions(fixtures.capabilities, "vehicle_loan");
    expect(opts.find((o) => o.key === "price")).toMatchObject({ suggested: true });
    expect(systemOptions(fixtures.capabilities, "mortgage").find((o) => o.key === "sac").suggested).toBe(true);
    expect(systemOptions({ rules: [], presets: [] }, "mortgage")).toEqual([]);
  });
});

describe("prévia (R-CC4, R-CC6, R-CC7)", () => {
  it("1ª a 12ª viram uma linha; mostra 3, “…” e a última (48 parcelas)", () => {
    const lines = previewRows(fixtures.preview_complete_mismatch.schedule.rows);
    expect(lines[0]).toEqual({ type: "paid", from: 1, to: 12 });
    expect(lines.filter((l) => l.type === "row").map((l) => l.row.number)).toEqual([13, 14, 15, 48]);
    expect(lines.find((l) => l.type === "gap")).toMatchObject({ from: 16, to: 47, each: null });
  });
  it("P11 mostra as 3 últimas e o miolo com “cada”", () => {
    const lines = previewRows(fixtures.preview_p11.schedule.rows, { diverges: true });
    expect(lines.filter((l) => l.type === "row").map((l) => l.row.number)).toEqual([1, 2, 3, 98, 99, 100]);
    expect(lines.find((l) => l.type === "gap")).toMatchObject({ from: 4, to: 97, each: { amount: "1200.01" } });
  });
  it("a última parcela menor (R$ 0,24)", () => {
    expect(lastInstallmentDelta(fixtures.preview_complete_mismatch.schedule.rows)).toEqual({ smaller: true, amount: "0.24" });
  });
  it("P12: um dos dois códigos, nunca depende do limiar da tela", () => {
    expect(firstPeriodWarning({ warnings: [{ code: "FIRST_PERIOD_NOT_ONE_MONTH", params: { days: 35 } }] })).toBeTruthy();
    expect(firstPeriodWarning({ warnings: [{ code: "IRREGULAR_FIRST_PERIOD_APPROXIMATED", params: {} }] })).toBeTruthy();
    expect(firstPeriodWarning({ warnings: [] })).toBeNull();
  });
});
