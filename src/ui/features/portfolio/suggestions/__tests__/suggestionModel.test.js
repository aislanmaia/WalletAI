import { describe, expect, it } from "vitest";

import list from "../../../../../api/__fixtures__/investments/suggestions_list.json";
import {
  buildSuggestionBody, cardView, createAccountBody, createAccountOption, matchInstitution, matchInvestmentAccount, effectView, fulfillBody, idleHelp, noticeText, respondFailure,
  sectionLabel, suggestionIdFromSearch, validateSuggestionForm, withdrawFailure,
} from "../suggestionModel.js";

const open = list.find((c) => c.status === "open");
const xp = { account_id: "a-xp", name: "XP Investimentos", short_name: "XP", currency: "BRL", idle_cash: { amount: "5000.00", currency: "BRL" }, value: { amount: "68000.00", currency: "BRL" } };
const usd = { account_id: "a-us", name: "Avenue", short_name: "Avenue", currency: "USD", idle_cash: null, value: { amount: "10.00", currency: "USD" } };

describe("cardView (B15 SC2–SC10): o cartão lê o que o servidor mandou", () => {
  it("selo, título, meta, data e mensagem da sugestão aberta", () => {
    const v = cardView(open, { institutions: [xp], today: "2026-12-18" });
    expect(v.label).toBe("Sugestão de Ricardo");
    expect(v.title).toBe("Tesouro Selic 2029 · R$ 5.000,00");
    expect(v.meta).toBe("renda fixa · na XP Investimentos");
    expect(v.sentOn).toBe("enviada em 15/12");
    expect(v.message).toBe("“Os R$ 5.000,00 parados na XP podem ir para o Tesouro Selic: dá para resgatar em qualquer dia.”");
  });
  it("a linha legal vem do servidor e nunca é montada: sem `legal_line`, nenhuma linha", () => {
    expect(cardView(open, { institutions: [xp] }).legalLine).toBe("Ricardo acompanha suas finanças. O Fincla não recomenda investimentos.");
    expect(cardView({ ...open, legal_line: null }, { institutions: [xp] }).legalLine).toBeNull();
    expect(cardView({ ...open, legal_line: "   " }, { institutions: [xp] }).legalLine).toBeNull();
    // o texto do servidor passa sem edição, mesmo que seja outro
    expect(cardView({ ...open, legal_line: "Outra frase." }, { institutions: [xp] }).legalLine).toBe("Outra frase.");
  });
  it("instituição fora da carteira usa o nome livre; sem nenhum dos dois a meta só tem a classe", () => {
    const inter = list.find((c) => c.status === "dismissed");
    expect(cardView(inter, { institutions: [xp] }).meta).toBe("renda fixa · na Inter");
    expect(cardView({ ...open, account_id: "zzz" }, { institutions: [xp] }).meta).toBe("renda fixa");
  });
  it("valor ausente é “—”, nunca R$ 0,00", () => {
    expect(cardView({ ...open, amount: null }, { institutions: [xp] }).title).toBe("Tesouro Selic 2029 · —");
    expect(cardView({ ...open, amount: { amount: null, currency: "BRL" } }, { institutions: [xp] }).title).toBe("Tesouro Selic 2029 · —");
  });
  it("sem mensagem não há balão; sem nome de quem sugeriu o selo não inventa nome", () => {
    expect(cardView({ ...open, message: null }, { institutions: [xp] }).message).toBeNull();
    expect(cardView({ ...open, message: "  " }, { institutions: [xp] }).message).toBeNull();
    expect(cardView({ ...open, badge_name: null }, { institutions: [xp] }).label).toBe("Sugestão de quem acompanha suas finanças");
  });
});

describe("sectionLabel (Q-B15-5)", () => {
  it("uma sugestão: singular; duas ou mais: plural com o nome", () => {
    expect(sectionLabel([open])).toBe("Sugestão de Ricardo");
    expect(sectionLabel([open, open])).toBe("Sugestões de Ricardo");
    expect(sectionLabel([{ ...open, badge_name: null }])).toBe("Sugestão de quem acompanha suas finanças");
  });
});

describe("R-SG1: ajuda do valor sugerido", () => {
  it("só com parado maior que zero na instituição escolhida", () => {
    expect(idleHelp({ clientName: "Camila", institution: xp })).toBe("Camila tem R$ 5.000,00 sem detalhe em XP.");
    expect(idleHelp({ clientName: "", institution: xp })).toBe("Seu cliente tem R$ 5.000,00 sem detalhe em XP.");
    expect(idleHelp({ clientName: "Camila", institution: { ...xp, idle_cash: null } })).toBeNull();
    expect(idleHelp({ clientName: "Camila", institution: { ...xp, idle_cash: { amount: "0.00", currency: "BRL" } } })).toBeNull();
    expect(idleHelp({ clientName: "Camila", institution: null })).toBeNull();
  });
});

describe("validateSuggestionForm (B14 §6)", () => {
  const good = { assetClass: "fixed_income", name: "Tesouro Selic 2029", where: "a-xp", otherName: "", amount: "5.000,00", message: "" };
  it("formulário completo não tem erro", () => { expect(validateSuggestionForm(good, { institutions: [xp] })).toEqual({}); });
  it("cada campo obrigatório diz o que falta", () => {
    expect(validateSuggestionForm({ ...good, assetClass: null }, { institutions: [xp] }).assetClass).toBe("Escolha o tipo.");
    expect(validateSuggestionForm({ ...good, name: "  " }, { institutions: [xp] }).name).toBe("Informe o nome do investimento.");
    expect(validateSuggestionForm({ ...good, name: "x".repeat(81) }, { institutions: [xp] }).name).toBe("O nome vai até 80 caracteres.");
    expect(validateSuggestionForm({ ...good, where: null }, { institutions: [xp] }).where).toBe("Escolha onde.");
    expect(validateSuggestionForm({ ...good, where: "other", otherName: " " }, { institutions: [xp] })).toEqual(expect.objectContaining({ otherName: "Informe o nome da instituição." }));
    expect(validateSuggestionForm({ ...good, where: "other", otherName: " " }, { institutions: [xp] }).where).toBeUndefined();
  });
  it("valor vazio, ilegível, zero e negativo são erro; nunca viram zero", () => {
    for (const amount of ["", "abc", "0,00", "-5,00"]) {
      expect(validateSuggestionForm({ ...good, amount }, { institutions: [xp] }).amount).toBe("Informe um valor maior que zero.");
    }
  });
  it("mensagem até 280 caracteres", () => {
    expect(validateSuggestionForm({ ...good, message: "m".repeat(281) }, { institutions: [xp] }).message).toBe("A mensagem vai até 280 caracteres.");
    expect(validateSuggestionForm({ ...good, message: "m".repeat(280) }, { institutions: [xp] }).message).toBeUndefined();
  });
});

describe("buildSuggestionBody (E19b, R-SG3)", () => {
  const form = { assetClass: "fixed_income", name: " Tesouro Selic 2029 ", where: "a-xp", otherName: "", amount: "5.000,00", message: " " };
  it("instituição da cliente: account_id e moeda dela; mensagem em branco some", () => {
    expect(buildSuggestionBody(form, { institutions: [xp] })).toEqual({ asset_class: "fixed_income", name: "Tesouro Selic 2029", account_id: "a-xp", amount: "5000.00", currency: "BRL" });
  });
  it("“outra”: nome livre e SEM moeda (o servidor usa a base da organização, Q-B14-3)", () => {
    const body = buildSuggestionBody({ ...form, where: "other", otherName: " Inter ", message: "Vale olhar." }, { institutions: [xp] });
    expect(body).toEqual({ asset_class: "fixed_income", name: "Tesouro Selic 2029", institution_name: "Inter", amount: "5000.00", message: "Vale olhar." });
    expect(body).not.toHaveProperty("currency");
    expect(body).not.toHaveProperty("account_id");
  });
  it("o valor segue a moeda da instituição (USD usa ponto)", () => {
    expect(buildSuggestionBody({ ...form, where: "a-us", amount: "1,234.50" }, { institutions: [usd] }).amount).toBe("1234.50");
  });
});

describe("fulfillBody (E19d, R-S4/R-SC3): só o que a pessoa confirmou", () => {
  it("corpo mínimo: valor INFORMADO e data; nunca o valor sugerido", () => {
    expect(fulfillBody({ value: "4.800,00", asOf: "2026-12-15", currency: "BRL" })).toEqual({ value: "4800.00", as_of: "2026-12-15" });
  });
  it("campos trocados pela pessoa vão junto; os intocados ficam com o servidor", () => {
    expect(fulfillBody({ value: "4.800,00", asOf: "2026-12-15", currency: "BRL", changes: { name: "Selic 2031", account_id: "a-xp" } }))
      .toEqual({ value: "4800.00", as_of: "2026-12-15", name: "Selic 2031", account_id: "a-xp" });
  });
  it("resposta do excesso entra só quando existe", () => {
    expect(fulfillBody({ value: "6.000,00", asOf: "2026-12-15", currency: "BRL", excessAnswer: "new_money" }).excess_answer).toBe("new_money");
    expect(fulfillBody({ value: "6.000,00", asOf: "2026-12-15", currency: "BRL" })).not.toHaveProperty("excess_answer");
  });
  it("valor ilegível → null (a tela trava o envio)", () => {
    expect(fulfillBody({ value: "", asOf: "2026-12-15", currency: "BRL" })).toBeNull();
    expect(fulfillBody({ value: "0,00", asOf: "2026-12-15", currency: "BRL" })).toBeNull();
  });
});

describe("effectView (SC27, golden R-SC4): sai do parado e entra na barra; o total não muda", () => {
  it("5.000 parados, informado 4.800 → R$ 5.000,00 → R$ 200,00; XP continua R$ 68.000,00", () => {
    const v = effectView({ institution: xp, bucketAfter: { amount: "200.00", currency: "BRL" }, assetClass: "fixed_income" });
    expect(v).toEqual({ lead: "Sai do dinheiro parado da XP: ", strong: "R$ 5.000,00 → R$ 200,00", tail: " e entra na barra, em Renda fixa. O total da XP continua R$ 68.000,00." });
  });
  it("sem `bucket_after` (ou sem o parado de antes) não há linha, nunca “→ R$ 0,00”", () => {
    expect(effectView({ institution: xp, bucketAfter: null, assetClass: "fixed_income" })).toBeNull();
    expect(effectView({ institution: { ...xp, idle_cash: null }, bucketAfter: { amount: "200.00", currency: "BRL" }, assetClass: "fixed_income" })).toBeNull();
    expect(effectView({ institution: null, bucketAfter: { amount: "200.00", currency: "BRL" }, assetClass: "fixed_income" })).toBeNull();
  });
});

describe("textos dos avisos e dos erros (B14/B15, T32)", () => {
  it("avisos", () => {
    expect(noticeText("sent", { clientName: "Camila" })).toBe("Sugestão enviada para a Camila.");
    expect(noticeText("withdrawn")).toBe("Sugestão retirada.");
    expect(noticeText("dismissed", { card: open })).toBe("Sugestão dispensada. Ricardo vê como dispensada.");
    expect(noticeText("fulfilled", { card: open })).toBe("Tesouro Selic 2029 informado. A sugestão de Ricardo ficou como feita.");
  });
  it("404/409 ao responder: a sugestão saiu; outro erro: salvar falhou e o cartão volta", () => {
    expect(respondFailure({ response: { status: 409, data: { detail: { error: "SUGGESTION_NOT_OPEN" } } } })).toEqual({ gone: true, text: "Esta sugestão não está mais disponível." });
    expect(respondFailure({ response: { status: 404, data: { detail: { error: "SUGGESTION_NOT_FOUND" } } } })).toEqual({ gone: true, text: "Esta sugestão não está mais disponível." });
    expect(respondFailure({ response: { status: 500, data: {} } })).toEqual({ gone: false, text: null });
    expect(respondFailure(new Error("rede"))).toEqual({ gone: false, text: null });
  });
  it("retirar: 409 SUGGESTION_NOT_OPEN relê a lista com o texto da A8", () => {
    expect(withdrawFailure({ response: { status: 409, data: { detail: { error: "SUGGESTION_NOT_OPEN" } } } })).toEqual({ reload: true, text: "Esta sugestão já mudou. A lista foi atualizada." });
    expect(withdrawFailure({ response: { status: 403, data: { detail: { error: "SUGGESTION_ACTION_NOT_ALLOWED" } } } }).reload).toBe(false);
  });
});

describe("suggestionIdFromSearch (R-SC7)", () => {
  it("lê ?suggestion= de texto ou de objeto; vazio → null", () => {
    expect(suggestionIdFromSearch("?suggestion=sg-open&x=1")).toBe("sg-open");
    expect(suggestionIdFromSearch({ suggestion: "sg-open" })).toBe("sg-open");
    expect(suggestionIdFromSearch("")).toBeNull();
    expect(suggestionIdFromSearch(null)).toBeNull();
    expect(suggestionIdFromSearch("?suggestion=")).toBeNull();
  });
});

describe("Q-B14-2 (a): “Fiz” numa instituição “outra” (nome livre)", () => {
  const inter = { account_id: "a-in", name: "Inter", short_name: "Inter", currency: "BRL" };
  const free = { ...clone(list.find((c) => c.status === "dismissed")) };
  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  it("matchInstitution: o nome livre que já é uma instituição declarada (sem acento nem caixa) escolhe aquela, nunca cria outra", () => {
    expect(matchInstitution("  INTER ", [xp, inter])).toEqual(inter);
    expect(matchInstitution("Banco Inter", [xp, inter])).toBeNull();
    expect(matchInstitution("", [xp])).toBeNull();
    expect(matchInstitution(null, [xp])).toBeNull();
    expect(matchInstitution("Xp Investimentos", [xp])).toEqual(xp);
  });

  it("createAccountOption: só para sugestão de nome livre que não é instituição declarada; o rótulo leva o nome", () => {
    expect(createAccountOption(free, [xp])).toEqual({ name: "Inter", label: "Criar a conta Inter" });
    expect(createAccountOption(free, [xp, inter])).toBeNull();
    expect(createAccountOption(open, [xp])).toBeNull(); // sugestão de uma instituição que a cliente já tem
    expect(createAccountOption({ ...free, institution_name: "  " }, [xp])).toBeNull();
    expect(createAccountOption(free, [xp], [{ id: "x", name: "Inter", type: "investment", is_active: true }])).toBeNull();
    expect(createAccountOption(free, [xp], [{ id: "x", name: "Inter", type: "checking", is_active: true }])).toEqual({ name: "Inter", label: "Criar a conta Inter" });
  });

  it("matchInvestmentAccount: só investimento/cripto ativas, sem acento nem caixa", () => {
    const a = (over) => ({ id: "x", name: "Inter", type: "investment", is_active: true, ...over });
    expect(matchInvestmentAccount("ÍNTER", [a()])?.id).toBe("x");
    expect(matchInvestmentAccount("Inter", [a({ type: "crypto" })])?.id).toBe("x");
    expect(matchInvestmentAccount("Inter", [a({ type: "checking" })])).toBeNull();
    expect(matchInvestmentAccount("Inter", [a({ type: "savings" })])).toBeNull();
    expect(matchInvestmentAccount("Inter", [a({ is_active: false })])).toBeNull();
    expect(matchInvestmentAccount("", [a()])).toBeNull();
    expect(matchInvestmentAccount("Inter", null)).toBeNull();
  });

  it("createAccountBody: conta de investimento (cripto para classe cripto) na moeda da sugestão, sem saldo", () => {
    expect(createAccountBody({ name: "Inter", assetClass: "fixed_income", currency: "BRL" })).toEqual({ name: "Inter", type: "investment", currency: "BRL" });
    expect(createAccountBody({ name: "Binance", assetClass: "crypto", currency: "USD" })).toEqual({ name: "Binance", type: "crypto", currency: "USD" });
  });
});

describe("round 6 (N9): o nome de quem sugeriu é o que o servidor manda", () => {
  it("o selo e o rótulo usam `badge_name` como veio; `suggested_by.name` não é recomposto nem somado", () => {
    const card = { ...open, badge_name: "Ricardo", suggested_by: { name: "Ricardo Alves Pereira", role: "consultant", user_id: "u", via: "web" } };
    expect(cardView(card, { institutions: [xp] }).badge).toBe("Ricardo");
    expect(cardView(card, { institutions: [xp] }).label).toBe("Sugestão de Ricardo");
    expect(sectionLabel([card])).toBe("Sugestão de Ricardo");
    expect(JSON.stringify(cardView(card, { institutions: [xp] }))).not.toContain("Alves");
  });
});
