import { describe, expect, it } from "vitest";

import {
  bucketOrigin, completeSteps, displayedName, formKindOf, idleQuestion, maturityReward, newMoneyNotice, positionBody, previewReady, quickBody,
  readAmount, resolveInstitution, splitExceedsText, splitRest, suggestionOptions, typeGroups, validateInstitution, validateInvestmentStep,
  validateQuickValue, emptyInvestment, readNumber, prefilledAmount, readAmountParam, fieldSlot, createFieldText, idleFieldSlot,
} from "../createModel.js";

const m = (amount, currency = "BRL") => ({ amount, currency });

describe("R-CR1 passo 1", () => {
  it("nome vazio ou só espaços pede a instituição", () => {
    expect(validateInstitution({ name: "" })).toEqual({ name: "Informe onde está o dinheiro." });
    expect(validateInstitution({ name: "   " })).toEqual({ name: "Informe onde está o dinheiro." });
    expect(validateInstitution({ name: "Nu" })).toEqual({});
  });
});

describe("R-CR2 sugestões", () => {
  const list = [
    { source: "transfer_destination", account_id: null, name: "Nubank", hint: "seen_in_transfers", kind_hint: null },
    { source: "account", account_id: "a1", name: "XP Investimentos", hint: "already_in_accounts", kind_hint: "bank_or_broker" },
  ];
  it("filtra por prefixo sem diferenciar maiúsculas nem acentos", () => {
    expect(suggestionOptions(list, "nu").map((o) => o.label)).toEqual(["Nubank"]);
    expect(suggestionOptions(list, "XP").map((o) => o.label)).toEqual(["XP Investimentos"]);
    expect(suggestionOptions([{ ...list[0], name: "Itaú" }], "itau")).toHaveLength(1);
    expect(suggestionOptions(list, "zzz")).toEqual([]);
  });
  it("dica de origem", () => {
    expect(suggestionOptions(list, "Nu")[0].hint).toBe("aparece nas suas transferências");
  });
  it("instituição que já é conta reusa a conta; senão cria com o tipo de lugar", () => {
    expect(resolveInstitution({ name: "xp investimentos", suggestions: list })).toEqual({ account_id: "a1", name: "XP Investimentos" });
    expect(resolveInstitution({ name: "Nubank", placeKind: "bank_or_broker", suggestions: list })).toEqual({ new_account: { name: "Nubank", kind: "bank_or_broker" }, name: "Nubank" });
    expect(resolveInstitution({ name: "Binance", placeKind: "crypto", suggestions: [] }).new_account.kind).toBe("crypto");
  });
});

describe("R-CR4 / R-CR5 sobra da divisão (única conta do FE)", () => {
  const base = { valueText: "12.098,40", currency: "BRL" };
  it("12.098,40 − 10.000,00 (RV vazia = 0) = 2.098,40", () => {
    expect(splitRest({ ...base, fixedText: "10.000,00", equityText: "" })).toEqual({ rest: "2098.40", over: false, known: true });
  });
  it("sobra 0 → sem linha; passou → over, nunca negativo", () => {
    expect(splitRest({ ...base, fixedText: "12.098,40", equityText: "" })).toEqual({ rest: null, over: false, known: true });
    const over = splitRest({ ...base, fixedText: "10.000,00", equityText: "3.000,00" });
    expect(over).toMatchObject({ rest: null, over: true });
  });
  it("sem valor de hoje não há sobra conhecida", () => {
    expect(splitRest({ valueText: "", fixedText: "1,00", equityText: "" }).known).toBe(false);
  });
  it("o texto do 422 usa os números do servidor (901,60)", () => {
    expect(splitExceedsText({ excess: m("901.60"), value: m("12098.40") })).toBe("A divisão passou R$ 901,60 do valor de hoje (R$ 12.098,40). Ajuste um dos dois.");
    expect(splitExceedsText({})).toBe("A divisão passou do valor de hoje. Ajuste um dos dois.");
  });
});

describe("R-CR7 passo 2 e corpo do E5", () => {
  const ok = { valueText: "12.098,40", asOf: "2026-12-15", today: "2026-12-15", hasAccount: false, divide: false, fixedText: "", equityText: "" };
  it("valor em branco: conta nova pede, conta existente deixa (estimado); nunca vira zero", () => {
    expect(validateQuickValue({ ...ok, valueText: "" }).value).toBe("Informe o valor de hoje.");
    expect(validateQuickValue({ ...ok, valueText: "", hasAccount: true })).toEqual({});
    expect(quickBody({ institution: { account_id: "a1" }, valueText: "", asOf: "2026-12-15", divide: false }).value).toBeNull();
  });
  it("0 digitado é dado: vai 0.00", () => {
    expect(validateQuickValue({ ...ok, valueText: "0,00" })).toEqual({});
    expect(quickBody({ institution: { account_id: "a1" }, valueText: "0,00", divide: false }).value).toBe("0.00");
  });
  it("data futura recusada", () => {
    expect(validateQuickValue({ ...ok, asOf: "2026-12-16" }).as_of).toBe("A data não pode ser depois de hoje.");
  });
  it("divisão acima do valor bloqueia", () => {
    expect(validateQuickValue({ ...ok, divide: true, fixedText: "10.000,00", equityText: "3.000,00" }).split).toBe("A divisão passou do valor de hoje. Ajuste um dos dois.");
  });
  it("a divisão manda só o que foi preenchido; desmarcada não manda nada", () => {
    const inst = { new_account: { name: "Nubank", kind: "bank_or_broker" } };
    expect(quickBody({ institution: inst, valueText: "12.098,40", asOf: "2026-12-15", divide: true, fixedText: "10.000,00", equityText: "" }))
      .toEqual({ new_account: inst.new_account, value: "12098.40", as_of: "2026-12-15", split: { fixed_income: "10000.00" } });
    expect(quickBody({ institution: inst, valueText: "12.098,40", divide: false, fixedText: "10.000,00" }).split).toBeUndefined();
  });
});

describe("tipos e passos (R-CC1, L11)", () => {
  it("renda fixa 3 passos; ação, fundo, cripto e outro 2", () => {
    expect(completeSteps("cdb")).toEqual(["type", "terms", "value"]);
    for (const t of ["stock", "reit", "etf", "fund", "pension_fund", "crypto", "other"]) expect(completeSteps(t)).toEqual(["type", "terms"]);
  });
  it("grupos por classe; sem cripto no O que tem aqui", () => {
    expect(typeGroups().map((g) => g.label)).toEqual(["Renda fixa", "Renda variável", "Fundos", "Cripto", "Outros"]);
    expect(typeGroups({ withoutCrypto: true }).map((g) => g.group)).not.toContain("crypto");
    expect(typeGroups()[0].types.map((t) => t.label)).toEqual(["CDB", "LCI", "LCA", "Tesouro Direto", "Debênture", "Outro de renda fixa"]);
  });
  it("molde de campos", () => {
    expect([formKindOf("cdb"), formKindOf("stock"), formKindOf("crypto"), formKindOf("pension_fund"), formKindOf("other")]).toEqual(["fixed", "equity", "crypto", "fund", "fund"]);
  });
});

describe("validação do completo (A8)", () => {
  const today = "2026-12-15";
  it("renda fixa: aplicado, quando; textos de A8", () => {
    expect(validateInvestmentStep("terms", emptyInvestment(today), { today })).toMatchObject({ applied_amount: "Informe quanto você aplicou.", applied_on: "Informe quando você aplicou." });
  });
  it("vencimento antes da aplicação", () => {
    const form = { ...emptyInvestment(today), appliedText: "1,00", appliedOn: "2025-01-09", maturityOn: "2025-01-01" };
    expect(validateInvestmentStep("terms", form, { today }).maturity_on).toBe("O vencimento vem depois da aplicação.");
  });
  it("valor de hoje em branco ≠ zero; 0 vale", () => {
    expect(validateInvestmentStep("value", emptyInvestment(today), { today }).value).toBe("Informe o valor de hoje.");
    expect(validateInvestmentStep("value", { ...emptyInvestment(today), valueText: "0,00" }, { today })).toEqual({});
  });
  it("ação: código, quantidade, preço de hoje", () => {
    const e = validateInvestmentStep("terms", { ...emptyInvestment(today), productType: "stock" }, { today });
    expect(e).toMatchObject({ ticker: "Informe o código.", quantity: "Informe a quantidade." });
    expect(e.unit_price).toBe("Informe o preço de hoje.");
  });
  it("fundo/outro: nome obrigatório, aplicado opcional; cripto: moeda, quantidade e valor ou preço", () => {
    const fund = { ...emptyInvestment(today), productType: "fund" };
    expect(validateInvestmentStep("terms", fund, { today })).toMatchObject({ name: "Informe o nome.", value: "Informe o valor de hoje." });
    expect(validateInvestmentStep("terms", { ...fund, name: "Fundo X", valueText: "100,00" }, { today })).toEqual({});
    const crypto = { ...emptyInvestment(today), productType: "crypto", ticker: "Bitcoin", quantityText: "0,0052", unitText: "550.365,38" };
    expect(validateInvestmentStep("terms", crypto, { today })).toEqual({});
    expect(validateInvestmentStep("terms", { ...crypto, unitText: "" }, { today }).value).toBe("Informe o valor de hoje.");
  });
});

describe("corpo de E6/E7", () => {
  it("CDB: só o preenchido; classe nunca vai; nome sugerido vale se não digitou", () => {
    const form = { ...emptyInvestment("2026-12-15"), appliedText: "30.000,00", appliedOn: "2025-01-09", yieldText: "110", maturityOn: "2027-01-09", valueText: "34.180,42", asOf: "2026-12-15" };
    const body = positionBody(form, { accountId: "a1", suggestedName: "CDB XP 110% do CDI" });
    expect(body).toEqual({
      product_type: "cdb", account_id: "a1", name: "CDB XP 110% do CDI", applied_amount: "30000.00", applied_on: "2025-01-09", yield_kind: "cdi_percent", yield_value: "110",
      maturity_on: "2027-01-09", liquidity: "at_maturity", value: "34180.42", as_of: "2026-12-15",
    });
    expect(body.asset_class).toBeUndefined();
    expect(positionBody({ ...form, name: "Meu CDB", nameTouched: true }, { accountId: "a1", suggestedName: "x" }).name).toBe("Meu CDB");
  });
  it("sem instituição manda a moeda; taxa em branco omite os dois campos", () => {
    const body = positionBody({ ...emptyInvestment(), valueText: "1,00" }, { accountId: null, currency: "BRL" });
    expect(body).toMatchObject({ account_id: null, currency: "BRL" });
    expect(body.yield_kind).toBeUndefined();
    expect(body.applied_amount).toBeUndefined();
  });
  it("ação: código em maiúsculas, dividendos em branco omitido (nunca 0.00)", () => {
    const form = { ...emptyInvestment(), productType: "stock", ticker: "itub4", quantityText: "100", averageText: "30,00", unitText: "35,00" };
    const body = positionBody(form, { accountId: "a1" });
    expect(body).toEqual({ product_type: "stock", account_id: "a1", ticker: "ITUB4", quantity: "100", average_price: "30.00", unit_price: "35.00" });
    expect(positionBody({ ...form, dividendsText: "200,00" }, { accountId: "a1" }).dividends_received).toBe("200.00");
  });
  it("cripto: aplicado em branco = não sei (omitido)", () => {
    const form = { ...emptyInvestment(), productType: "crypto", ticker: "Bitcoin", quantityText: "0,0052", unitText: "550.365,38" };
    const body = positionBody(form, { accountId: "a1" });
    expect(body.applied_amount).toBeUndefined();
    expect(body.unit_price).toBe("550365.38");
    expect(body.value).toBeUndefined();
  });
  it("prévia só com os campos necessários", () => {
    expect(previewReady(emptyInvestment())).toBe(false);
    expect(previewReady({ ...emptyInvestment(), appliedText: "1,00", appliedOn: "2025-01-01", valueText: "2,00" })).toBe(true);
  });
  it("nome mostrado: digitado ou sugerido", () => {
    expect(displayedName({ nameTouched: false, name: "" }, "CDB XP")).toBe("CDB XP");
    expect(displayedName({ nameTouched: true, name: "" }, "CDB XP")).toBe("");
  });
});

describe("R-CC7 recompensa do vencimento", () => {
  it("vencimento − 30 dias", () => {
    // Golden CC16 (qa/carteira-boards/numbers): vence 09/01/2027, aviso 10/12/2026. A prancha usa o 30/11 como "hoje" do exemplo.
    expect(maturityReward("2027-01-09", "2026-11-30")).toBe("Você recebe um aviso em 10/12/2026, 30 dias antes de vencer.");
  });
  it("menos de 30 dias: o aviso é agora", () => {
    expect(maturityReward("2027-01-09", "2026-12-20")).toBe("Você recebe o aviso agora: vence em 20 dias.");
    expect(maturityReward("2026-12-16", "2026-12-15")).toBe("Você recebe o aviso agora: vence em 1 dia.");
    expect(maturityReward("2027-01-09", "2026-12-10")).toBe("Você recebe um aviso em 10/12/2026, 30 dias antes de vencer.");
  });
  it("sem vencimento ou vencido: nada", () => {
    expect(maturityReward("", "2026-12-15")).toBeNull();
    expect(maturityReward("2026-12-15", "2026-12-15")).toBeNull();
  });
});

describe("R-OT4 origem do parado e textos", () => {
  it("declarado + o que entrou depois, com a data", () => {
    const detail = { declared: m("4000.00"), pending: m("1000.00"), pending_since: "2026-12-05" };
    expect(bucketOrigin(detail, { today: "2026-12-15" })).toBe("De onde vem: R$ 4.000,00 que você declarou + R$ 1.000,00 que entrou em 05/12.");
    expect(bucketOrigin(detail, { today: "2026-12-15", pendingCount: 2 })).toContain("que entrou desde 05/12");
  });
  it("só uma parcela; parcela sem data sai", () => {
    expect(bucketOrigin({ declared: m("4000.00"), pending: null, pending_since: null })).toBe("De onde vem: R$ 4.000,00 que você declarou.");
    expect(bucketOrigin({ declared: m("0.00"), pending: m("1000.00"), pending_since: null })).toBeNull();
  });
  it("pergunta: parado × sem detalhe do rápido", () => {
    expect(idleQuestion({ bucketClass: "idle_cash", value: m("5000.00") })).toBe("O que tem nos R$ 5.000,00 sem detalhe?");
    expect(idleQuestion({ bucketClass: "unspecified", value: m("12098.40"), institutionShortName: "Nubank" })).toBe("O que são os R$ 12.098,40 em Nubank?");
  });
  it("T34", () => {
    expect(newMoneyNotice({ name: "CDB XP 110% do CDI", shortName: "XP", institutionValue: m("68500.00"), excess: m("500.00") }))
      .toBe("CDB XP 110% do CDI informado. XP agora soma R$ 68.500,00, com R$ 500,00 que você colocou. Fica estimado até você conferir.");
  });
  it("readAmount: vazio, inválido, negativo", () => {
    expect(readAmount("").status).toBe("empty");
    expect(readAmount("abc").status).toBe("invalid");
    expect(readAmount("-5,00").status).toBe("invalid");
    expect(readAmount("0,00")).toEqual({ status: "ok", decimal: "0.00" });
  });
});

describe("review #1 · readNumber (quantidade e taxa)", () => {
  it.each([
    ["0.005", "0.005"], ["0.125", "0.125"], ["1.234,56", "1234.56"], ["1,234.56", "1234.56"], ["1234", "1234"], ["110", "110"], ["1.234.567", "1234567"], ["12,5", "12.5"],
  ])("lê %s como %s", (text, decimal) => {
    expect(readNumber(text)).toEqual({ status: "ok", decimal });
  });
  it("vazio, zero e texto", () => {
    expect(readNumber("").status).toBe("empty");
    expect(readNumber("0").status).toBe("invalid");
    expect(readNumber("abc").status).toBe("invalid");
  });
});

describe("review #9 · campos obrigatórios da ação (rascunho de copy)", () => {
  it("preço médio e preço de hoje em branco têm texto próprio, e o valor de hoje não aparece neles", () => {
    const form = { ...emptyInvestment("2026-12-15"), productType: "stock", ticker: "ITUB4", quantityText: "100" };
    const errors = validateInvestmentStep("terms", form, { today: "2026-12-15" });
    expect(errors.average_price).toBe("Informe o preço médio.");
    expect(errors.unit_price).toBe("Informe o preço de hoje.");
    expect(Object.values(errors)).not.toContain("Informe o valor de hoje.");
  });
});

describe("review #6 · prefilledAmount (o “Quanto” nasce com as casas da moeda)", () => {
  it.each([["5000.00", "BRL", "5.000,00"], ["5000", "JPY", "5,000"], ["5000.00", "USD", "5,000.00"]])("%s em %s vira %s e o campo lê de volta", (amount, currency, text) => {
    expect(prefilledAmount(amount, currency)).toBe(text);
    expect(readAmount(text, currency)).toEqual({ status: "ok", decimal: Number(amount).toFixed(currency === "JPY" ? 0 : 2) });
  });
  it("sem valor, vazio (ausência não vira zero)", () => {
    expect(prefilledAmount(null, "BRL")).toBe("");
    expect(prefilledAmount("abc", "BRL")).toBe("");
  });
});

describe("F36 · readAmountParam (?amount= da página “O que tem aqui?”)", () => {
  it.each([["5000.00", "5000.00"], ["1234.5", "1234.5"], ["100", "100"]])("%s vale", (text, decimal) => expect(readAmountParam(text)).toBe(decimal));
  it.each([["-5"], ["0"], ["0.00"], ["abc"], [""], [null], [undefined], ["1,5"], ["1e3"]])("%s é ignorado (sem prefill, sem erro)", (text) => expect(readAmountParam(text)).toBeNull());
});

import { formFromPosition, positionPatchBody, validateEditStep } from "../createModel.js";
import { equityDetail, positionDetail } from "./harness.js";

describe("Q-B6-2 · modo edição: formFromPosition, positionPatchBody, validateEditStep", () => {
  it("renda fixa: pré-preenche o que o E8 aceita, nas casas da moeda", () => {
    const form = formFromPosition(positionDetail());
    expect(form).toMatchObject({ productType: "cdb", name: "CDB XP 110% do CDI", nameTouched: true, yieldKind: "cdi_percent", yieldText: "110,00", maturityOn: "2027-01-09", liquidity: "at_maturity" });
  });
  it("ação: código, quantidade, preço médio e dividendos", () => {
    expect(formFromPosition(equityDetail())).toMatchObject({ productType: "stock", ticker: "ITUB4", quantityText: "100", averageText: "30,00", dividendsText: "200,00" });
  });
  it("sem mudança, corpo vazio; só vai o que mudou (valor, aplicado e data nunca vão)", () => {
    const base = formFromPosition(positionDetail());
    expect(positionPatchBody(base, base)).toEqual({});
    expect(positionPatchBody({ ...base, name: "CDB novo" }, base)).toEqual({ name: "CDB novo" });
    expect(positionPatchBody({ ...base, yieldText: "112", liquidity: "daily" }, base)).toEqual({ yield_kind: "cdi_percent", yield_value: "112", liquidity: "daily" });
    const body = positionPatchBody({ ...base, name: "x", appliedText: "1,00", valueText: "9,99", appliedOn: "2020-01-01" }, base);
    expect(Object.keys(body)).toEqual(["name"]);
  });
  it("campo opcional apagado limpa com null; obrigatório em branco não vira corpo", () => {
    const base = formFromPosition(positionDetail());
    expect(positionPatchBody({ ...base, maturityOn: "", yieldText: "" }, base)).toEqual({ yield_kind: null, yield_value: null, maturity_on: null });
    const eq = formFromPosition(equityDetail());
    expect(positionPatchBody({ ...eq, dividendsText: "" }, eq)).toEqual({ dividends_received: null });
    expect(positionPatchBody({ ...eq, quantityText: "150", averageText: "31,50", ticker: " vale3 " }, eq)).toEqual({ ticker: "VALE3", quantity: "150", average_price: "31.50" });
  });
  it("posição sem product_type (registro rápido): o formulário mostra “Outro”, mas o PATCH nunca manda product_type sem a pessoa escolher", () => {
    const quick = positionDetail({ product_type: null, conditions: { ...positionDetail().conditions, product_type: null } });
    const base = formFromPosition(quick);
    expect(base.productType).toBe("other");
    expect(positionPatchBody({ ...base, name: "Renomeado" }, base)).toEqual({ name: "Renomeado" });
    expect(positionPatchBody(base, base)).toEqual({});
  });
  it("validação do modo edição ignora o que não se edita e mantém os textos de A8", () => {
    const eq = formFromPosition(equityDetail());
    expect(validateEditStep({ ...eq, ticker: "", quantityText: "" })).toMatchObject({ ticker: "Informe o código.", quantity: "Informe a quantidade." });
    expect(validateEditStep(eq)).toEqual({});
    expect(validateEditStep(formFromPosition(positionDetail()))).toEqual({});
  });
});

describe("review T3 #8 · readNumber segue o pt-BR (vírgula decimal, ponto milhar)", () => {
  it.each([["1.500,25", "1500.25"], ["0,0052", "0.0052"], ["1500", "1500"], ["12.345.678", "12345678"], ["0.005", "0.005"], ["1.5", "1.5"], ["100", "100"]])("%s vira %s", (text, decimal) => {
    expect(readNumber(text)).toEqual({ status: "ok", decimal });
  });
  it("a quantidade que o E3 devolve é mostrada com vírgula, para o campo ler de volta o mesmo número", () => {
    const form = formFromPosition(equityDetail({ conditions: { ...equityDetail().conditions, quantity: "1.500" } }));
    expect(form.quantityText).toBe("1,500");
    expect(readNumber(form.quantityText).decimal).toBe("1.500");
    expect(formFromPosition(equityDetail()).quantityText).toBe("100");
  });
});

describe("review T3 #9 · modo edição exige o nome na renda fixa", () => {
  it("nome em branco: Informe o nome.; preenchido: sem erro", () => {
    const base = formFromPosition(positionDetail());
    expect(validateEditStep({ ...base, name: "  " })).toEqual({ name: "Informe o nome." });
    expect(validateEditStep(base)).toEqual({});
  });
});

describe("review T3 #3 · fieldSlot: só há erro de campo onde a tela tem o campo", () => {
  it.each([
    ["ticker", "crypto", false, "name"], ["ticker", "stock", false, "ticker"], ["quantity", "crypto", false, "quantity"], ["name", "cdb", false, "name"], ["value", "cdb", false, "value"],
    ["account_id", "cdb", false, null], ["currency", "cdb", false, null], ["product_type", "cdb", false, null], ["liquidity", "cdb", false, null],
    ["value", "cdb", true, null], ["applied_amount", "cdb", true, null], ["unit_price", "stock", true, null], ["product_type", "cdb", true, null], ["ticker", "stock", true, "ticker"], ["ticker", "crypto", true, "name"],
  ])("%s em %s (edição: %s) → %s", (field, productType, editing, slot) => {
    expect(fieldSlot(field, productType, { editing })).toBe(slot);
  });
});

describe("review T3 #7 · createFieldText", () => {
  it("no cadastro, `value` inválido é “Confira este campo.” (o texto de “use Conferir valor” é da edição)", () => {
    expect(createFieldText({ code: "INVESTMENT_FIELD_INVALID", field: "value", text: "Para mudar o valor, use Conferir valor." })).toBe("Confira este campo.");
    expect(createFieldText({ code: "INVESTMENT_FIELD_REQUIRED", field: "value", text: "Informe o valor de hoje." })).toBe("Informe o valor de hoje.");
    expect(createFieldText({ code: "INVESTMENT_FIELD_INVALID", field: "quantity", text: "Confira este campo." })).toBe("Confira este campo.");
  });
});

describe("round 3 · taxa e decimais do servidor entram no texto em pt-BR", () => {
  it("#2 yield_value “6.125” (ponto do servidor) vira “6,125” e lê 6.125, nunca 6125", () => {
    const form = formFromPosition(positionDetail({ conditions: { ...positionDetail().conditions, yield_kind: "ipca_plus", yield_value: "6.125" } }));
    expect(form.yieldText).toBe("6,125");
    expect(readNumber(form.yieldText)).toMatchObject({ status: "ok", decimal: "6.125" });
  });

  it("#2 os outros decimais copiados (preço médio, dividendos, quantidade) também voltam em pt-BR e lidos iguais", () => {
    const form = formFromPosition(equityDetail());
    expect(readAmount(form.averageText, "BRL").decimal).toBe(amountDecimal(equityDetail().conditions.average_price));
    expect(readAmount(form.dividendsText, "BRL").decimal).toBe(amountDecimal(equityDetail().conditions.dividends_received));
    const crypto = formFromPosition(positionDetail({ product_type: "crypto", conditions: { quantity: "1.50000000" } }));
    expect(readNumber(crypto.quantityText).decimal).toBe("1.50000000");
  });

  it("#5 aplicado 0 não passa (o servidor exige positivo): “Confira este campo.”", () => {
    const fixed = { ...emptyInvestment("2026-12-15"), productType: "cdb", appliedText: "0,00", appliedOn: "2026-12-01" };
    expect(validateInvestmentStep("terms", fixed, { today: "2026-12-15" }).applied_amount).toBe("Confira este campo.");
    const fund = { ...emptyInvestment("2026-12-15"), productType: "fund", name: "F", valueText: "10,00", appliedText: "0" };
    expect(validateInvestmentStep("terms", fund, { today: "2026-12-15" }).applied_amount).toBe("Confira este campo.");
    const ok = { ...fixed, appliedText: "0,01" };
    expect(validateInvestmentStep("terms", ok, { today: "2026-12-15" }).applied_amount).toBeUndefined();
  });
});
const amountDecimal = (money) => money?.amount ?? money;

describe("round 4 #3 · ponto + 3 dígitos é ambíguo em quantidade e taxa: recusa", () => {
  it.each(["1.234", "6.125", "1.500", "12.345"])("%s é recusado (a pessoa digita a vírgula)", (text) => {
    expect(readNumber(text)).toEqual({ status: "invalid", decimal: null });
  });
  it.each([["1.500,25", "1500.25"], ["0,0052", "0.0052"], ["6,125", "6.125"], ["0.005", "0.005"], ["1,234", "1.234"]])("%s continua valendo (%s)", (text, decimal) => {
    expect(readNumber(text)).toEqual({ status: "ok", decimal });
  });
  it("quantidade cripto “1.234” e taxa digitada “6.125” dão “Confira este campo.”", () => {
    const crypto = { ...emptyInvestment("2026-12-15"), productType: "crypto", ticker: "Bitcoin", quantityText: "1.234", valueText: "100,00" };
    expect(validateInvestmentStep("terms", crypto, { today: "2026-12-15" }).quantity).toBe("Confira este campo.");
    const fixed = { ...emptyInvestment("2026-12-15"), productType: "cdb", appliedText: "100,00", appliedOn: "2026-12-01", yieldText: "6.125" };
    expect(validateInvestmentStep("terms", fixed, { today: "2026-12-15" }).yield_value).toBe("Confira este campo.");
  });
});

describe("round 4 #2 · rápido: Dividir com valores digitados exige o valor", () => {
  it("conta existente, valor em branco e a divisão preenchida: erro no valor (nunca solta a divisão)", () => {
    const errors = validateQuickValue({ valueText: "", hasAccount: true, divide: true, fixedText: "100,00", equityText: "", today: "2026-12-15", asOf: "2026-12-15" });
    expect(errors.value).toBe("Informe o valor de hoje.");
  });
  it("sem nada digitado na divisão, o valor em branco continua permitido", () => {
    expect(validateQuickValue({ valueText: "", hasAccount: true, divide: true, fixedText: "", equityText: "" })).toEqual({});
  });
});

describe("round 4 #5 · idleFieldSlot: só o que a janela do idle desenha", () => {
  it.each([
    ["value", "cdb", { key: "value", step: "kind" }],
    ["name", "fund", { key: "name", step: "kind" }],
    ["applied_amount", "cdb", { key: "applied_amount", step: "terms" }],
    ["yield_value", "cdb", { key: "yield_value", step: "terms" }],
    ["quantity", "stock", { key: "quantity", step: "terms" }],
    ["ticker", "crypto", { key: "name", step: "terms" }],
    ["as_of", "cdb", null],
    ["as_of", "fund", null],
    ["value", "stock", null],
    ["account_id", "cdb", null],
    ["maturity_on", "fund", null],
  ])("%s em %s", (field, type, expected) => {
    expect(idleFieldSlot(field, type)).toEqual(expected);
  });
});

describe("round 5 · aplicado e data andam juntos (E6)", () => {
  const base = { ...emptyInvestment("2026-12-15"), productType: "fund", name: "Fundo", valueText: "100,00" };
  it("só o valor: pede a data; só a data: pede o valor; os dois ou nenhum passam", () => {
    expect(validateInvestmentStep("terms", { ...base, appliedText: "50,00" }, { today: "2026-12-15" }).applied_on).toBe("Informe quando você aplicou.");
    expect(validateInvestmentStep("terms", { ...base, appliedOn: "2026-12-01" }, { today: "2026-12-15" }).applied_amount).toBe("Informe quanto você aplicou.");
    const both = validateInvestmentStep("terms", { ...base, appliedText: "50,00", appliedOn: "2026-12-01" }, { today: "2026-12-15" });
    expect(both.applied_on).toBeUndefined();
    expect(both.applied_amount).toBeUndefined();
    const none = validateInvestmentStep("terms", base, { today: "2026-12-15" });
    expect(none.applied_on).toBeUndefined();
    expect(none.applied_amount).toBeUndefined();
  });
  it("cripto: o mesmo par", () => {
    const crypto = { ...emptyInvestment("2026-12-15"), productType: "crypto", ticker: "Bitcoin", quantityText: "0,5", valueText: "100,00", appliedText: "50,00" };
    expect(validateInvestmentStep("terms", crypto, { today: "2026-12-15" }).applied_on).toBe("Informe quando você aplicou.");
  });
});

describe("D1 · readAmountParam aceita o número que a URL traz", () => {
  it("número vira o texto decimal exato; “9999999999.99” faz a ida e a volta", () => {
    expect(readAmountParam(1234.56)).toBe("1234.56");
    expect(readAmountParam(9999999999.99)).toBe("9999999999.99");
    expect(readAmountParam("1500.50")).toBe("1500.50");
    expect(readAmountParam(0)).toBeNull();
    expect(readAmountParam(-3)).toBeNull();
    expect(readAmountParam(Number.NaN)).toBeNull();
  });
});

describe("round 6 #3 · duas ou mais vírgulas sem ponto são ambíguas: recusa", () => {
  it.each(["0,00,52", "1,500,000", "1,2,3"])("%s é recusado", (t) => {
    expect(readNumber(t)).toEqual({ status: "invalid", decimal: null });
  });
  it.each([["1,5", "1.5"], ["1,234.56", "1234.56"], ["1.234.567,89", "1234567.89"]])("%s continua valendo", (t, d) => {
    expect(readNumber(t)).toEqual({ status: "ok", decimal: d });
  });
});

describe("N2 · readAmount em moeda de vírgula decimal recusa o que é ambíguo ou malformado", () => {
  it.each([
    ["1234", "1234.00"], ["1234,5", "1234.50"], ["1234,56", "1234.56"], ["1.234,56", "1234.56"], ["12.345.678,90", "12345678.90"],
    ["R$ 1.234,56", "1234.56"], ["  1.234,56  ", "1234.56"], ["R$1234,5", "1234.50"], ["0,50", "0.50"], ["1.234", "1234.00"], ["0,00", "0.00"],
  ])("aceita %s como %s", (text, decimal) => {
    expect(readAmount(text, "BRL")).toEqual({ status: "ok", decimal });
  });
  it.each(["1,234,56", "1,2,3", "1234,567", "1.23,45", "12.34", "1.2345,00", "12,34,56", "1.234,56,7", "1,234", "1a2,30", "R$ abc", ",", "12.34.56", "1 234,56 7", "--5", "5-"])(
    "recusa %s", (text) => {
      expect(readAmount(text, "BRL")).toEqual({ status: "invalid", decimal: null });
    },
  );
  it("respeita as casas da moeda: sem casas (CLP) a vírgula com dígitos é recusada", () => {
    expect(readAmount("1.234", "CLP")).toEqual({ status: "ok", decimal: "1234" });
    expect(readAmount("1234,5", "CLP").status).toBe("invalid");
  });
});
