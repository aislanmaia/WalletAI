// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { CompleteCreateFlow } from "../CompleteCreateFlow.jsx";
import { hold } from "../../model/__tests__/portfolioHttpDouble.js";
import { SUGGESTIONS, TODAY, UNDO, bucketPosition, fail, installCreateHttp, institution, money, ok } from "./harness.js";

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); clearPortfolioNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const XP = { method: "GET", match: /^\/investments\/institutions\/acc-xp$/, reply: () => ok(institution()) };
const previewCdb = (over = {}) => ({
  suggested_name: "CDB XP 110% do CDI", value: money("34180.42"), cost: money("30000.00"),
  since_applied: { gain: money("4180.42"), percent: "13.93", includes_dividends: null, reason: null },
  maturity: { on: "2027-01-09", days_left: 25, alert_on: "2026-12-10" }, bucket_after: null, available: null, excess: null, ...over,
});
const previewStock = () => ({
  suggested_name: "ITUB4", value: money("3500.00"), cost: money("3000.00"),
  since_applied: { gain: money("700.00"), percent: "23.33", includes_dividends: money("200.00"), reason: null },
  maturity: null, bucket_after: null, available: null, excess: null,
});
const created = (over = {}) => ({
  position: { position_id: "pos-1", name: "CDB XP 110% do CDI", value: money("34180.42") }, institution: institution({ value: money("68000.00") }),
  bucket_after: null, new_money_declared: null, check_requested: false, undo: { method: "POST", path: "/investments/positions/pos-1/undo", body: null }, ...over,
});

const mount = (props = {}) => {
  const navigate = vi.fn();
  render(<CompleteCreateFlow organizationId="org-1" isMobile={false} navigate={navigate} today={TODAY} accountId="acc-xp" {...props} />);
  return { navigate };
};
const header = () => screen.getByRole("dialog").textContent;
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const date = (label, value) => { type(label, value); fireEvent.blur(screen.getByLabelText(label)); };
// Salvar espera a prévia do que está na tela (review #8).
const clickSave = async () => {
  await waitFor(() => expect(screen.getByRole("button", { name: "Salvar investimento" })).toBeEnabled());
  click("Salvar investimento");
};
const radio = (name) => fireEvent.click(screen.getByRole("radio", { name }));

async function cdbStepThree({ over = [] } = {}) {
  http = installCreateHttp({ over: [...over, XP, { method: "POST", match: /\/positions\/preview$/, reply: () => ok(previewCdb()) }] });
  const out = mount();
  await screen.findByText("XP Investimentos");
  click("Continuar");
  await screen.findByRole("heading", { name: "Conte sobre o CDB" });
  type("Quanto você aplicou", "30.000,00");
  date("Quando aplicou", "09/01/2025");
  type("Quanto rende", "110");
  date("Vence em", "09/01/2027");
  click("Continuar");
  await screen.findByRole("heading", { name: "Quanto vale hoje?" });
  return out;
}

describe("passo 1 · tipo (CC1–CC6, L11)", () => {
  it("cabeçalho 1 de 3, instituição da origem com “trocar”, tipos agrupados pela classe e CDB marcado", async () => {
    http = installCreateHttp({ over: [XP] });
    mount();
    expect(await screen.findByText("XP Investimentos")).toBeInTheDocument();
    expect(header()).toContain("Informar um investimento · passo 1 de 3");
    expect(screen.getByRole("button", { name: "trocar" })).toBeInTheDocument();
    for (const g of ["Renda fixa", "Renda variável", "Fundos", "Cripto", "Outros"]) expect(screen.getAllByText(g).length).toBeGreaterThan(0);
    expect(screen.getByRole("radio", { name: "CDB" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Fundo imobiliário \(FII\)/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Previdência \(PGBL\/VGBL\)/ })).toBeInTheDocument();
  });

  it("o número de passos acompanha o tipo (renda fixa 3; ação 2)", async () => {
    http = installCreateHttp({ over: [XP] });
    mount();
    await screen.findByText("XP Investimentos");
    radio("Ações");
    expect(header()).toContain("passo 1 de 2");
    radio("CDB");
    expect(header()).toContain("passo 1 de 3");
  });

  it("instituição com dinheiro sem detalhe começa pelo “O que tem aqui?” (R-CC8)", async () => {
    http = installCreateHttp({ over: [{ ...XP, reply: () => ok(institution({ positions: [bucketPosition()] })) }] });
    const { navigate } = mount();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments/idle/acc-xp"));
  });

  it("review #5 · o redirecionamento ao “O que tem aqui?” leva a origem junto, e só se foi a conta", async () => {
    http = installCreateHttp({ over: [{ ...XP, reply: () => ok(institution({ positions: [bucketPosition()] })) }] });
    const { navigate } = mount({ from: "account" });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments/idle/acc-xp?from=account"));
  });
});

describe("renda fixa · CDB em 3 passos (CC7–CC17)", () => {
  it("campos do tipo, valor de hoje, prévia do servidor, recompensa e salvar; o corpo não leva a classe", async () => {
    let saved;
    let previewed;
    await cdbStepThree({ over: [
      { method: "POST", match: /\/positions\/preview$/, reply: (c) => { previewed = c.data; return ok(previewCdb()); } },
      { method: "POST", match: /^\/investments\/positions$/, reply: (c) => { saved = c.data; return { status: 201, data: created() }; } },
    ] });
    expect(header()).toContain("passo 3 de 3");
    type("Valor de hoje", "34.180,42");
    expect(await screen.findByText("Prévia")).toBeInTheDocument();
    expect(await screen.findByText(/13,93%/)).toBeInTheDocument();
    expect(screen.getByText(/R\$ 4\.180,42/)).toBeInTheDocument();
    expect(screen.getByText("R$ 30.000,00 em 09/01/2025")).toBeInTheDocument();
    expect(screen.getByText("Você recebe o aviso agora: vence em 25 dias.")).toBeInTheDocument();
    expect(previewed.asset_class).toBeUndefined();
    await clickSave();
    await waitFor(() => expect(saved).toBeDefined());
    expect(saved).toEqual({
      product_type: "cdb", account_id: "acc-xp", name: "CDB XP 110% do CDI", applied_amount: "30000.00", applied_on: "2025-01-09", yield_kind: "cdi_percent", yield_value: "110",
      maturity_on: "2027-01-09", liquidity: "at_maturity", value: "34180.42", as_of: TODAY,
    });
    expect(await screen.findByText(/entrou em Meus Investimentos: R\$ 34\.180,42/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeInTheDocument();
  });

  it("review #8 · Salvar espera a prévia responder (nome sugerido e checagem do excesso), e depois grava o nome sugerido", async () => {
    let saved;
    const gate = hold();
    await cdbStepThree({ over: [
      { method: "POST", match: /\/positions\/preview$/, reply: gate.reply },
      { method: "POST", match: /^\/investments\/positions$/, reply: (c) => { saved = c.data; return { status: 201, data: created() }; } },
    ] });
    type("Valor de hoje", "34.180,42");
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar investimento" })).toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Salvar investimento" }));
    expect(saved).toBeUndefined();
    gate.release(ok(previewCdb()));
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar investimento" })).toBeEnabled());
    await clickSave();
    await waitFor(() => expect(saved).toBeDefined());
    expect(saved.name).toBe("CDB XP 110% do CDI");
  });

  it("Vence em e liquidez dividem duas colunas iguais e o rótulo da liquidez quebra linha, nunca corta", async () => {
    http = installCreateHttp({ over: [XP, { method: "POST", match: /\/positions\/preview$/, reply: () => ok(previewCdb()) }] });
    mount();
    await screen.findByText("XP Investimentos");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o CDB" });
    let row = screen.getByRole("radiogroup", { name: "Quando dá para tirar o dinheiro?" });
    while (row && !row.style.gridTemplateColumns.startsWith("minmax(0, 1fr) minmax")) row = row.parentElement;
    expect(row).not.toBeNull();
    expect(row.style.gridTemplateColumns).toBe("minmax(0, 1fr) minmax(0, 1fr)");
    expect(screen.getByText("Só no vencimento").style.overflowWrap).toBe("break-word");
  });

  it("o nome vem sugerido pelo servidor (E7) e o digitado nunca é sobrescrito", async () => {
    http = installCreateHttp({ over: [XP, { method: "POST", match: /\/positions\/preview$/, reply: () => ok(previewCdb()) }] });
    mount();
    await screen.findByText("XP Investimentos");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o CDB" });
    type("Quanto você aplicou", "30.000,00");
    date("Quando aplicou", "09/01/2025");
    await waitFor(() => expect(screen.getByLabelText("Nome")).toHaveValue("CDB XP 110% do CDI"));
    type("Nome", "Meu CDB");
    type("Quanto rende", "120");
    await new Promise((r) => setTimeout(r, 400));
    expect(screen.getByLabelText("Nome")).toHaveValue("Meu CDB");
  });

  it("campos obrigatórios com os textos de A8; em branco ≠ zero (nada é enviado)", async () => {
    http = installCreateHttp({ over: [XP] });
    mount();
    await screen.findByText("XP Investimentos");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o CDB" });
    click("Continuar");
    expect(screen.getByText("Informe quanto você aplicou.")).toBeInTheDocument();
    expect(screen.getByText("Informe quando você aplicou.")).toBeInTheDocument();
    expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("vencimento antes da aplicação: “O vencimento vem depois da aplicação.”", async () => {
    http = installCreateHttp({ over: [XP] });
    mount();
    await screen.findByText("XP Investimentos");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o CDB" });
    type("Quanto você aplicou", "1,00");
    date("Quando aplicou", "09/01/2025");
    date("Vence em", "01/01/2025");
    click("Continuar");
    expect(screen.getByText("O vencimento vem depois da aplicação.")).toBeInTheDocument();
  });

  it("valor de hoje em branco no passo 3: “Informe o valor de hoje.”; sem prévia (nunca “0%”)", async () => {
    await cdbStepThree();
    await clickSave();
    expect(screen.getByText("Informe o valor de hoje.")).toBeInTheDocument();
    expect(screen.queryByText("Prévia")).toBeNull();
    expect(screen.queryByText(/0,00%/)).toBeNull();
  });

  it("422 de campo no lugar certo (A8) e a linha geral só quando não há campo", async () => {
    await cdbStepThree({ over: [{ method: "POST", match: /^\/investments\/positions$/, reply: () => fail(422, { error: "INVESTMENT_FIELD_INVALID", params: { field: "maturity_on" } }) }] });
    type("Valor de hoje", "34.180,42");
    await clickSave();
    expect(await screen.findByText("O vencimento vem depois da aplicação.")).toBeInTheDocument();
  });

  it("erro 5xx: linha de erro, dados mantidos", async () => {
    await cdbStepThree({ over: [{ method: "POST", match: /^\/investments\/positions$/, reply: () => fail(500) }] });
    type("Valor de hoje", "34.180,42");
    await clickSave();
    expect(await screen.findByText("Não foi possível salvar. Seus dados continuam aqui; tente de novo.")).toBeInTheDocument();
    expect(screen.getByLabelText("Valor de hoje")).toHaveValue("34.180,42");
  });
});

describe("ação / FII · 2 passos (CC18–CC23)", () => {
  it("prévia do servidor: custo, vale hoje, rendeu com dividendos; código em maiúsculas; dividendos em branco não vai", async () => {
    let saved;
    http = installCreateHttp({ over: [XP,
      { method: "POST", match: /\/positions\/preview$/, reply: () => ok(previewStock()) },
      { method: "POST", match: /^\/investments\/positions$/, reply: (c) => { saved = c.data; return { status: 201, data: created({ position: { position_id: "p2", name: "ITUB4 · 100 ações", value: money("3500.00") } }) }; } },
    ] });
    mount();
    await screen.findByText("XP Investimentos");
    radio("Ações");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre a ação" });
    expect(header()).toContain("passo 2 de 2");
    type("Código na bolsa", "itub4");
    type("Quantidade", "100");
    type("Preço médio", "30,00");
    type("Preço de hoje", "35,00");
    expect(await screen.findByText("Custo · 100 × R$ 30,00")).toBeInTheDocument();
    expect(screen.getByText("Vale hoje · 100 × R$ 35,00")).toBeInTheDocument();
    expect(await screen.findByText("R$ 3.000,00")).toBeInTheDocument();
    expect(screen.getByText("R$ 3.500,00")).toBeInTheDocument();
    expect(screen.getByText(/Rendeu desde a compra, com dividendos/)).toBeInTheDocument();
    expect(screen.getByText(/23,33%/)).toBeInTheDocument();
    await clickSave();
    await waitFor(() => expect(saved).toBeDefined());
    expect(saved).toEqual({ product_type: "stock", account_id: "acc-xp", ticker: "ITUB4", quantity: "100", average_price: "30.00", unit_price: "35.00" });
  });

  it("sem preço de hoje a linha “Vale hoje” é “—” (ausência não vira zero) e pede o campo", async () => {
    http = installCreateHttp({ over: [XP] });
    mount();
    await screen.findByText("XP Investimentos");
    radio("Ações");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre a ação" });
    await clickSave();
    expect(screen.getByText("Informe o código.")).toBeInTheDocument();
    expect(screen.getByText("Informe a quantidade.")).toBeInTheDocument();
    expect(screen.getByText("Informe o preço médio.")).toBeInTheDocument();
    expect(screen.getByText("Informe o preço de hoje.")).toBeInTheDocument();
    expect(screen.queryByText("Informe o valor de hoje.")).toBeNull();
  });
});

describe("fundo, previdência, outro e cripto (P13)", () => {
  it("fundo: nome obrigatório; aplicado e quando opcionais (omitidos em branco); valor de hoje", async () => {
    let saved;
    http = installCreateHttp({ over: [XP, { method: "POST", match: /\/positions\/preview$/, reply: () => ok(previewCdb({ since_applied: { gain: null, percent: null, includes_dividends: null, reason: null } })) },
      { method: "POST", match: /^\/investments\/positions$/, reply: (c) => { saved = c.data; return { status: 201, data: created() }; } }] });
    mount();
    await screen.findByText("XP Investimentos");
    radio(/Fundo de investimento/);
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o fundo" });
    await clickSave();
    expect(screen.getByText("Informe o nome.")).toBeInTheDocument();
    type("Nome", "Fundo Alfa");
    type("Valor de hoje", "1.000,00");
    await clickSave();
    await waitFor(() => expect(saved).toBeDefined());
    expect(saved).toMatchObject({ product_type: "fund", name: "Fundo Alfa", value: "1000.00" });
    expect(saved.applied_amount).toBeUndefined();
    expect(saved.applied_on).toBeUndefined();
  });

  it("cripto: moeda, quantidade e o preço de hoje no lugar do valor", async () => {
    let saved;
    http = installCreateHttp({ over: [XP, { method: "POST", match: /\/positions\/preview$/, reply: () => ok(previewCdb()) },
      { method: "POST", match: /^\/investments\/positions$/, reply: (c) => { saved = c.data; return { status: 201, data: created() }; } }] });
    mount();
    await screen.findByText("XP Investimentos");
    radio(/^Cripto/);
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre a moeda" });
    await clickSave();
    expect(screen.getByText("Informe a moeda.")).toBeInTheDocument();
    type("Moeda", "Bitcoin");
    type("Quantidade", "0,0052");
    type("Preço de hoje", "550.365,38");
    await clickSave();
    await waitFor(() => expect(saved).toBeDefined());
    expect(saved).toMatchObject({ product_type: "crypto", ticker: "Bitcoin", quantity: "0.0052", unit_price: "550365.38" });
    expect(saved.value).toBeUndefined();
  });
});

describe("sem instituição de origem (Q-B5-1)", () => {
  it("o primeiro passo escolhe uma instituição que já existe ou “Sem instituição”", async () => {
    let saved;
    http = installCreateHttp({ over: [{ method: "POST", match: /\/positions\/preview$/, reply: () => ok(previewCdb()) },
      { method: "POST", match: /^\/investments\/positions$/, reply: (c) => { saved = c.data; return { status: 201, data: created() }; } }] });
    mount({ accountId: null });
    expect(header()).toContain("passo 1 de 4");
    await screen.findByRole("radio", { name: /XP Investimentos/ });
    expect(screen.queryByRole("radio", { name: /Nubank/ })).toBeNull(); // sem conta, E6 não cria
    expect(screen.queryByRole("radiogroup", { name: "Tipo de lugar" })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Sem instituição/ }));
    click("Continuar");
    await screen.findByRole("heading", { name: "O que é?" });
    expect(screen.getByText(/Sem instituição/)).toBeInTheDocument();
    radio(/Fundo de investimento/);
    click("Continuar");
    type("Nome", "Fundo Alfa");
    type("Valor de hoje", "1,00");
    await clickSave();
    await waitFor(() => expect(saved).toBeDefined());
    expect(saved).toMatchObject({ account_id: null, currency: "BRL" });
  });

  it("“trocar” volta ao seletor de instituição", async () => {
    http = installCreateHttp({ over: [XP] });
    mount();
    await screen.findByText("XP Investimentos");
    click("trocar");
    expect(await screen.findByRole("heading", { name: "Onde está o dinheiro?" })).toBeInTheDocument();
  });
});

describe("“De onde veio o resto?” (R-CC8, P5)", () => {
  const over = (record) => [
    { method: "POST", match: /\/positions\/preview$/, reply: () => ok(previewCdb({ available: money("2000.00"), value: money("2500.00"), excess: money("500.00"), bucket_after: money("0.00") })) },
    { method: "POST", match: /^\/investments\/positions$/, reply: (c) => { record.push(c.data); return { status: 201, data: created(record.next ?? {}) }; } },
  ];
  const toSave = async (record) => {
    await cdbStepThree({ over: over(record) });
    type("Valor de hoje", "2.500,00");
    await screen.findByText("Prévia");
    await clickSave();
    return screen.findByRole("dialog", { name: "De onde veio o resto?" });
  };

  it("com excesso a tela pergunta ANTES de enviar: nada é gravado sem resposta; Cancelar volta ao formulário", async () => {
    const record = [];
    const dialog = await toSave(record);
    expect(within(dialog).getByText("Em XP havia R$ 2.000,00 sem detalhe, e este investimento é de R$ 2.500,00. De onde vieram os outros R$ 500,00?")).toBeInTheDocument();
    expect(record).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "De onde veio o resto?" })).toBeNull());
    expect(record).toHaveLength(0);
    expect(screen.getByLabelText("Valor de hoje")).toHaveValue("2.500,00");
  });

  it("“Coloquei mais dinheiro em XP” envia new_money e o aviso diz quanto XP soma agora", async () => {
    const record = [];
    record.next = { new_money_declared: money("500.00"), institution: institution({ value: money("68500.00") }) };
    const dialog = await toSave(record);
    fireEvent.click(within(dialog).getByRole("button", { name: "Coloquei mais dinheiro em XP" }));
    await waitFor(() => expect(record).toHaveLength(1));
    expect(record[0].excess_answer).toBe("new_money");
    expect(await screen.findByText("CDB XP 110% do CDI informado. XP agora soma R$ 68.500,00, com R$ 500,00 que você colocou. Fica estimado até você conferir.")).toBeInTheDocument();
  });

  it("“Já estava em XP. Conferir o total” envia already_in_total e abre Conferir valor", async () => {
    const record = [];
    record.next = { check_requested: true };
    const dialog = await toSave(record);
    fireEvent.click(within(dialog).getByRole("button", { name: "Já estava em XP. Conferir o total" }));
    await waitFor(() => expect(record).toHaveLength(1));
    expect(record[0].excess_answer).toBe("already_in_total");
    await waitFor(() => expect(http.calls.some((c) => /checks\/draft$/.test(c.path) && c.params.account_id === "acc-xp")).toBe(true));
    expect(await screen.findByText("CDB XP 110% do CDI informado. Confira o valor de hoje para acertar o total.")).toBeInTheDocument();
  });

  it("422 EXCESS_ANSWER_REQUIRED (prévia que não chegou) abre a mesma pergunta", async () => {
    await cdbStepThree({ over: [{ method: "POST", match: /^\/investments\/positions$/, reply: () => fail(422, { error: "EXCESS_ANSWER_REQUIRED", params: { source_bucket: "unspecified", available: "2000.00", value: "2500.00", excess: "500.00" } }) }] });
    type("Valor de hoje", "2.500,00");
    await clickSave();
    expect(await screen.findByRole("dialog", { name: "De onde veio o resto?" })).toBeInTheDocument();
    expect(screen.queryByText("Não foi possível salvar. Seus dados continuam aqui; tente de novo.")).toBeNull();
  });
});

describe("fechar, trocar de organização, visão do cliente", () => {
  it("a organização muda: fecha sem gravar", async () => {
    http = installCreateHttp({ over: [XP] });
    const navigate = vi.fn();
    const { rerender } = render(<CompleteCreateFlow organizationId="org-1" navigate={navigate} today={TODAY} accountId="acc-xp" />);
    await screen.findByText("XP Investimentos");
    rerender(<CompleteCreateFlow organizationId="org-2" navigate={navigate} today={TODAY} accountId="acc-xp" />);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
    expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("fechar com algo digitado confirma o descarte e volta à origem", async () => {
    http = installCreateHttp({ over: [XP] });
    const { navigate } = mount();
    await screen.findByText("XP Investimentos");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o CDB" });
    type("Quanto você aplicou", "1,00");
    fireEvent.click(screen.getAllByRole("button", { name: "Fechar" })[0]);
    expect(await screen.findByText("Sair sem cadastrar?")).toBeInTheDocument();
    click("Sair");
    expect(navigate).toHaveBeenCalledWith("/investments");
  });

  it("review #5 · volta à conta só quando a origem foi a conta (`from=\"account\"`)", async () => {
    http = installCreateHttp({ over: [XP] });
    const { navigate } = mount({ from: "account" });
    await screen.findByText("XP Investimentos");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o CDB" });
    type("Quanto você aplicou", "1,00");
    fireEvent.click(screen.getAllByRole("button", { name: "Fechar" })[0]);
    click("Sair");
    expect(navigate).toHaveBeenCalledWith("/accounts/acc-xp");
  });

  it("instituição não carrega: a janela não finge dados", async () => {
    http = installCreateHttp({ over: [{ ...XP, reply: () => fail(500) }] });
    mount();
    expect(await screen.findByText("Não foi possível carregar a instituição.")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "CDB" })).toBeNull();
  });
});

void SUGGESTIONS; void UNDO;

describe("review T3 · cadastro completo (erros de campo, moeda)", () => {
  async function cryptoStep() {
    http = installCreateHttp({ over: [XP, { method: "POST", match: /\/positions\/preview$/, reply: () => ok(previewCdb()) }, { method: "POST", match: /^\/investments\/positions$/, reply: () => fail(422, { error: "INVESTMENT_FIELD_INVALID", params: { field: window.__field } }) }] });
    mount();
    await screen.findByText("XP Investimentos");
    radio(/^Cripto/);
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre a moeda" });
    type("Moeda", "Bitcoin");
    type("Quantidade", "0,5");
    type("Valor de hoje", "1.000,00");
  }

  it("#3 erro do servidor em `ticker` (cripto) cai no campo “Moeda”", async () => {
    window.__field = "ticker";
    await cryptoStep();
    await clickSave();
    expect(await screen.findByText("Confira este campo.")).toBeInTheDocument();
    expect(screen.queryByText("Não foi possível salvar. Seus dados continuam aqui; tente de novo.")).toBeNull();
  });

  it.each(["account_id", "currency", "product_type"])("#3 erro em `%s` (sem campo na tela) vira a linha geral, nunca um erro escondido", async (field) => {
    window.__field = field;
    await cryptoStep();
    await clickSave();
    expect(await screen.findByText("Não foi possível salvar. Seus dados continuam aqui; tente de novo.")).toBeInTheDocument();
  });

  it("#7 `value` inválido no cadastro é “Confira este campo.”", async () => {
    window.__field = "value";
    await cryptoStep();
    await clickSave();
    expect(await screen.findByText("Confira este campo.")).toBeInTheDocument();
    expect(screen.queryByText("Para mudar o valor, use Conferir valor.")).toBeNull();
  });

  it("#6 sem instituição, a moeda base é obrigatória: Salvar espera e a falha tem “Tentar de novo”", async () => {
    let n = 0;
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/organizations\/[^/]+$/, reply: () => (++n === 1 ? fail(500) : ok({ base_currency: "BRL" })) }] });
    mount({ accountId: null });
    fireEvent.click(await screen.findByRole("radio", { name: /Sem instituição/ }));
    click("Continuar");
    radio(/Fundo de investimento/);
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o fundo" });
    expect(await screen.findByText("Não foi possível carregar a moeda da organização.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar investimento" })).toBeDisabled();
    click("Tentar de novo");
    await waitFor(() => expect(screen.queryByText("Não foi possível carregar a moeda da organização.")).toBeNull());
    type("Nome", "Fundo X");
    type("Valor de hoje", "100,00");
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar investimento" })).toBeEnabled());
  });
});

describe("round 3 #7 · Continuar espera a moeda base", () => {
  it("sem instituição, enquanto a moeda base carrega o Continuar do passo de campos está desabilitado; depois habilita", async () => {
    const gate = hold();
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/organizations\/[^/]+$/, reply: gate.reply }] });
    mount({ accountId: null });
    fireEvent.click(await screen.findByRole("radio", { name: /Sem instituição/ }));
    click("Continuar");
    radio("CDB");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o CDB" });
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    gate.release(ok({ base_currency: "BRL" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled());
  });
});

describe("round 4 · completo", () => {
  it("#6 sem a moeda base, os campos de dinheiro do passo ficam desabilitados", async () => {
    const gate = hold();
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/organizations\/[^/]+$/, reply: gate.reply }] });
    mount({ accountId: null });
    fireEvent.click(await screen.findByRole("radio", { name: /Sem instituição/ }));
    click("Continuar");
    radio("CDB");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o CDB" });
    expect(screen.getByLabelText("Quanto você aplicou")).toBeDisabled();
    gate.release(ok({ base_currency: "BRL" }));
    await waitFor(() => expect(screen.getByLabelText("Quanto você aplicou")).toBeEnabled());
  });

  it("#9 a resposta do excesso falha com erro de campo: a pergunta fecha e o campo aparece", async () => {
    http = installCreateHttp({ over: [
      XP,
      { method: "POST", match: /\/positions\/preview$/, reply: () => ok(previewCdb({ available: money("2000.00"), value: money("2500.00"), excess: money("500.00"), bucket_after: money("0.00") })) },
      { method: "POST", match: /^\/investments\/positions$/, reply: () => fail(422, { error: "INVESTMENT_FIELD_INVALID", params: { field: "yield_value" } }) },
    ] });
    mount();
    await screen.findByText("XP Investimentos");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o CDB" });
    type("Quanto você aplicou", "30.000,00");
    date("Quando aplicou", "09/01/2025");
    type("Quanto rende", "110");
    date("Vence em", "09/01/2027");
    click("Continuar");
    await screen.findByRole("heading", { name: "Quanto vale hoje?" });
    type("Valor de hoje", "2.500,00");
    await screen.findByText("Prévia");
    await clickSave();
    const dialog = await screen.findByRole("dialog", { name: "De onde veio o resto?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Coloquei mais dinheiro em XP" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "De onde veio o resto?" })).toBeNull());
    expect(await screen.findByText("Confira este campo.")).toBeInTheDocument();
  });
});

describe("round 5 · F43: sem origem, a instituição declarada se escolhe", () => {
  it("digitar “xp investimentos” (declarada, vem do E1) segue com account_id em vez de “Informe onde está o dinheiro.”", async () => {
    http = installCreateHttp({ over: [XP] });
    mount({ accountId: null });
    await screen.findByRole("radio", { name: /XP Investimentos/ });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "xp investimentos" } });
    click("Continuar");
    expect(screen.queryByText("Informe onde está o dinheiro.")).toBeNull();
    expect(await screen.findByRole("heading", { name: "O que é?" })).toBeInTheDocument();
    expect(await screen.findByText("XP Investimentos")).toBeInTheDocument();
  });
});

describe("round 6 · completo", () => {
  it("#1 com o E4 fora, escolher a XP (do E1) segue com account_id", async () => {
    http = installCreateHttp({ over: [XP, { method: "GET", match: /^\/investments\/institution-suggestions$/, reply: () => fail(500) }] });
    mount({ accountId: null });
    fireEvent.click(await screen.findByRole("radio", { name: /XP Investimentos/ }));
    click("Continuar");
    expect(await screen.findByRole("heading", { name: "O que é?" })).toBeInTheDocument();
    expect(screen.queryByText("Informe onde está o dinheiro.")).toBeNull();
  });
  it("#4 em “trocar”, Fechar volta ao passo anterior em vez de sair do fluxo", async () => {
    http = installCreateHttp({ over: [XP] });
    const { navigate } = mount();
    await screen.findByText("XP Investimentos");
    click("trocar");
    await screen.findByRole("heading", { name: "Onde está o dinheiro?" });
    click("Fechar");
    expect(await screen.findByRole("heading", { name: "O que é?" })).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });
});
