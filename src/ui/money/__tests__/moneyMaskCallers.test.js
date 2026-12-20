import { describe, expect, it } from "vitest";

import { parseBudgetAmountInput } from "../../data/budgetsAdapter.js";
import { buildCreateGoalPayload } from "../../data/goalsAdapter.js";
import { moneyWire } from "../../features/debts/actions/actionsCommon.jsx";
import { readMoney } from "../../features/debts/create/createModel.js";
import { parseAmountInput } from "../../features/novaTransacao/accountConversion.js";
import { parseOnboardingMoney } from "../../features/onboarding/onboardingValueUtils.js";
import { readTypedValue } from "../../features/organization/baseCurrencyChange/baseCurrencyChangeModel.js";
import { readAmount } from "../../features/portfolio/create/createModel.js";
import { mapValueRangeToLegacy } from "../../features/transactions/filters/filtersToLegacyParams.js";
import { moneyInputStatus, parseMoneyInputFor } from "../moneyInput.js";
import { formatMoneyMinor } from "../moneyMask.js";

/**
 * F53 — o texto mascarado tem de sair IGUAL por todo leitor que os campos de dinheiro usam hoje, na
 * convenção de cada moeda (BRL, USD, EUR, JPY) e em valores grandes. Aqui cada leitor de campo é chamado
 * com o texto que a máscara produz para o mesmo valor pretendido.
 */
const CASES = [
  // [moeda, casas, valor pretendido, unidades menores digitadas]
  ["BRL", 2, 100, "10000"],
  ["BRL", 2, 1234.56, "123456"],
  ["BRL", 2, 1234567.89, "123456789"],
  ["BRL", 2, 0.05, "5"],
  ["EUR", 2, 1234567.89, "123456789"],
  ["EUR", 2, 99.9, "9990"],
  ["USD", 2, 100, "10000"],
  ["USD", 2, 1234.56, "123456"],
  ["USD", 2, 1234567.89, "123456789"],
  ["USD", 2, 0.05, "5"],
  ["JPY", 0, 10000, "10000"],
  ["JPY", 0, 1234567, "1234567"],
];

describe.each(CASES)("%s: valor %s digitado como %s", (currency, decimals, intended, minor) => {
  const masked = formatMoneyMinor(minor, currency);

  it("mostra a convenção da moeda", () => {
    if (currency === "JPY") expect(masked).toBe(intended.toLocaleString("en-US"));
    else if (currency === "USD") expect(masked).toBe(intended.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    else expect(masked).toBe(intended.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  });

  it("leitor compartilhado e estado do campo", () => {
    expect(parseMoneyInputFor(masked, currency)).toBe(intended);
    expect(moneyInputStatus(masked, currency)).toBe("ok");
  });

  it("orçamento, meta, conversão entre contas, onboarding, filtro de valor", () => {
    expect(parseBudgetAmountInput(masked, currency)).toBe(intended);
    expect(buildCreateGoalPayload({ nome: "x", meta: masked, monthly_target: masked }, currency)).toMatchObject({ target_amount: intended, monthly_target: intended });
    expect(parseAmountInput(masked, currency)).toBe(intended);
    expect(parseOnboardingMoney(masked, currency)).toBe(intended);
    expect(mapValueRangeToLegacy(masked, masked, currency)).toEqual({ valueMin: intended, valueMax: intended });
  });

  it("dívidas e carteira: o texto do fio sai igual", () => {
    const wire = intended.toFixed(decimals);
    expect(moneyWire(masked, currency)).toBe(wire);
    expect(readMoney(masked, currency)).toEqual({ status: "ok", value: intended });
    expect(readAmount(masked, currency)).toEqual({ status: "ok", decimal: wire });
  });

  it("troca de moeda base", () => {
    expect(readTypedValue(masked, currency).amount).toBe(intended.toFixed(2));
  });
});
