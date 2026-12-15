// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { hold } from "../../model/hooks/__tests__/debtHttpDouble.js";
import { CompleteFlow } from "../CompleteFlow.jsx";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { ACCOUNT, POUPANCA, fixtures, installCreateHttp, ok } from "./createHarness.js";

// K6 bloco 4 (e payroll/modal do bloco 2 e 3 no completo): “O dinheiro caiu na conta?”.

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); clearDebtNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const TODAY = "2026-12-05";
const HELPER = "Sai da renda e passa a ser o dinheiro do empréstimo. O saldo da conta não muda.";
const ITEM = { id: 101, description: "Empréstimo Banco Exemplo", date: "2026-11-30", amount: { amount: "59000.00", currency: "BRL" }, account: { id: "acc1", name: "Conta principal" } };
const ITEM_2 = { id: 102, description: "Pix recebido", date: "2026-12-01", amount: { amount: "58000.00", currency: "BRL" }, account: { id: "acc2", name: "Poupança" } };
const LIST = { items: [ITEM, ITEM_2], account_anchors: { acc1: "2026-12-02" } };
const EMPTY = { items: [], account_anchors: {} };

const spec = (id) => document.querySelector(`[data-spec="${id}"]`);
const caps = { method: "GET", match: /\/financial\/capabilities$/, reply: () => ok(fixtures.capabilities) };
const install = ({ disbursement = EMPTY, over = [], ...rest } = {}) =>
  installCreateHttp({ disbursement, preview: undefined, over: [...over, caps, { method: "POST", match: /^\/debts\/preview$/, reply: () => ok(fixtures.preview_complete_from_today) }], ...rest });
const next = () => fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
const typeInto = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const radio = (name) => fireEvent.click(screen.getByRole("radio", { name }));
const mount = (props = {}) => {
  const navigate = vi.fn();
  const utils = render(<CompleteFlow organizationId="org-1" isMobile={false} navigate={navigate} today={TODAY} {...props} />);
  return { navigate, ...utils };
};

/** Tipo → modo “Desde o começo” → taxa → sistema → parcelas → conta (passo “Mais alguma coisa?”). */
async function toFees({ type = /^Financiamento de veículo/, firstDue = "10/01/2027", isMobile = false } = {}) {
  radio(type); next();
  await screen.findByRole("heading", { name: "Quanto você pegou?" });
  radio(/^Desde o começo/); typeInto("Valor financiado", "60.000,00"); next();
  await screen.findByRole("heading", { name: "Qual a taxa de juros?" });
  typeInto("Taxa de juros", "1,79"); next();
  await screen.findByRole("heading", { name: "Como as parcelas são calculadas?" });
  await screen.findByRole("radio", { name: /Tabela Price/ });
  next();
  await screen.findByRole("heading", { name: "E as parcelas?" });
  typeInto("Data do contrato", "30/11/2026"); typeInto("1ª parcela", firstDue); typeInto("Número de parcelas", "48"); typeInto("Quantas você já pagou?", "0");
  next();
  await screen.findByRole("heading", { name: "Mais alguma coisa?" });
}
async function toDisbursement(opts = {}) {
  await toFees(opts);
  fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
  await screen.findByRole("heading", { name: "O dinheiro caiu na sua conta?" });
}
const postedBody = async () => {
  await screen.findByRole("heading", { name: "Prévia das parcelas" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
  await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts")).toBe(true));
  return http.calls.find((c) => c.method === "POST" && c.path === "/debts").data;
};

describe("K6 bloco 4: quando o passo aparece", () => {
  it("0 pagas com a 1ª parcela já vencida: o passo também aparece", async () => {
    http = install();
    mount();
    await toDisbursement({ firstDue: "10/12/2026" });
    expect(screen.getByRole("radiogroup", { name: "O dinheiro caiu na conta?" })).toBeTruthy();
  });
});

describe("K6 bloco 4: lista “É esta?”", () => {
  it("pede o E32 com valor do contrato, data do contrato e moeda; mostra cada linha, o apoio e as duas opções", async () => {
    http = install({ disbursement: LIST });
    mount();
    await toDisbursement();
    expect(await screen.findByRole("radio", { name: /Empréstimo Banco Exemplo · 30\/11 · R\$ 59\.000,00 · Conta principal/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Pix recebido · 01\/12 · R\$ 58\.000,00 · Poupança/ })).toBeTruthy();
    expect(screen.getAllByText(HELPER)).toHaveLength(2);
    expect(screen.getByRole("radio", { name: "Não é nenhuma destas, registrar agora" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Lanço depois" })).toBeTruthy();
    expect(spec("K6-CANDIDATES")).not.toBeNull();
    expect(spec("K6-REGISTER-NOW")).not.toBeNull();
    expect(spec("K6-LATER")).not.toBeNull();
    const call = http.calls.find((c) => /disbursement-candidates$/.test(c.path));
    expect(call.params).toEqual({ organization_id: "org-1", amount: "60000.00", date: "2026-11-30", currency: "BRL" });
  });

  it("celular: descrição numa linha e “data · valor · conta” na outra", async () => {
    http = install({ disbursement: LIST });
    mount({ isMobile: true });
    await toDisbursement();
    const row = (await screen.findByRole("radio", { name: /Empréstimo Banco Exemplo/ }));
    const lines = [...row.querySelectorAll("span[style*='display: block']")].map((n) => n.textContent);
    expect(lines).toEqual(["Empréstimo Banco Exemplo", "30/11 · R$ 59.000,00 · Conta principal"]);
  });

  it("escolher a entrada manda só disbursement.transaction_id (sem conta, data nem valor)", async () => {
    http = install({ disbursement: LIST });
    mount();
    await toDisbursement();
    fireEvent.click(await screen.findByRole("radio", { name: /Empréstimo Banco Exemplo/ }));
    // O id do BE é inteiro: a escolha precisa ficar marcada (a comparação com o item não pode limpá-la) e Continuar seguir.
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByRole("radio", { name: /Empréstimo Banco Exemplo/ }).getAttribute("aria-checked")).toBe("true");
    next();
    expect(screen.queryByText("Escolha se o dinheiro caiu na conta.")).toBeNull();
    const body = await postedBody();
    expect(body.disbursement).toEqual({ transaction_id: 101 });
    expect(typeof body.disbursement.transaction_id).toBe("number");
  });

  it("sem candidatas: não há lista e as opções se chamam “Registrar agora” e “Lanço depois”", async () => {
    http = install({ disbursement: EMPTY });
    mount();
    await toDisbursement();
    await waitFor(() => expect(http.count(/disbursement-candidates$/)).toBe(1));
    expect(await screen.findByRole("radio", { name: "Registrar agora" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Lanço depois" })).toBeTruthy();
    expect(screen.queryByText(HELPER)).toBeNull();
    expect(spec("K6-CANDIDATES")).toBeNull();
  });

  it("as quatro opções do passo: entrada, registrar agora, direto para o vendedor (com o apoio) e lanço depois", async () => {
    http = install({ disbursement: LIST });
    mount();
    await toDisbursement();
    await screen.findByRole("radio", { name: /Empréstimo Banco Exemplo/ });
    for (const name of ["Não é nenhuma destas, registrar agora", /^Não, foi direto para o vendedor/, "Lanço depois"]) expect(screen.getByRole("radio", { name })).toBeTruthy();
    expect(screen.getByText("carro ou imóvel: o banco pagou a loja")).toBeTruthy();
    radio(/^Não, foi direto/);
    expect(screen.getByText("Só a dívida nasce; nenhuma conta muda. Se você deu entrada com dinheiro seu, lance à parte como um gasto comum.")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Lanço depois" }).getAttribute("aria-checked")).toBe("false");
    next();
    expect(await postedBody()).not.toHaveProperty("disbursement");
  });

  it("sem candidatas as opções são Registrar agora, vendedor e Lanço depois", async () => {
    http = install({ disbursement: EMPTY });
    mount();
    await toDisbursement();
    await screen.findByRole("radio", { name: "Registrar agora" });
    expect(screen.getByRole("radio", { name: /^Não, foi direto para o vendedor/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Lanço depois" })).toBeTruthy();
  });

  it("“Lanço depois” segue sem disbursement", async () => {
    http = install({ disbursement: LIST });
    mount();
    await toDisbursement();
    await screen.findByRole("radio", { name: /Empréstimo Banco Exemplo/ });
    radio("Lanço depois");
    next();
    const body = await postedBody();
    expect(body).not.toHaveProperty("disbursement");
  });

  it("“Registrar agora” manda conta, data e valor como antes", async () => {
    http = install({ disbursement: LIST });
    mount();
    await toDisbursement();
    radio("Não é nenhuma destas, registrar agora");
    typeInto("Valor que caiu", "59.000,00");
    next();
    const body = await postedBody();
    expect(body.disbursement).toEqual({ account_id: ACCOUNT.id, amount: "59000.00", occurred_on: TODAY });
  });

  it("sem escolher nada, Continuar pede a escolha e não avança", async () => {
    http = install({ disbursement: LIST });
    mount();
    await toDisbursement();
    next();
    expect(await screen.findByText("Escolha se o dinheiro caiu na conta.")).toBeTruthy();
  });
});

describe("K6 bloco 4: linha da âncora", () => {
  const registerNow = async (disbursement, date) => {
    http = install({ disbursement });
    mount();
    await toDisbursement();
    await waitFor(() => expect(http.count(/disbursement-candidates$/)).toBe(1));
    fireEvent.click(await screen.findByRole("radio", { name: /Registrar agora|Não é nenhuma destas/ }));
    if (date) typeInto("Data em que o dinheiro caiu", date);
  };

  it("âncora depois da data do dinheiro: “Já está no saldo que você informou em 02/12.”", async () => {
    await registerNow(LIST, "30/11/2026");
    expect((await screen.findByText("Já está no saldo que você informou em 02/12.")).closest("[data-spec]").getAttribute("data-spec")).toBe("K6-ANCHOR");
  });

  it("âncora antes da data do dinheiro: a linha não aparece", async () => {
    await registerNow(LIST, "04/12/2026");
    await screen.findByLabelText("Valor que caiu");
    expect(spec("K6-ANCHOR")).toBeNull();
  });

  it("conta sem âncora: a linha não aparece", async () => {
    await registerNow({ items: [], account_anchors: { acc2: "2026-12-02" } }, "30/11/2026");
    await screen.findByLabelText("Valor que caiu");
    expect(spec("K6-ANCHOR")).toBeNull();
  });

  it("âncora no mesmo dia: a linha aparece só se o BE diz que o saldo informado já inclui o dia", async () => {
    await registerNow({ items: [], account_anchors: { acc1: "2026-12-02" }, account_anchors_include_same_day: { acc1: true } }, "02/12/2026");
    expect(await screen.findByText("Já está no saldo que você informou em 02/12.")).toBeTruthy();
  });

  it.each([
    ["mapa diz false", { account_anchors_include_same_day: { acc1: false } }],
    ["mapa sem a conta", { account_anchors_include_same_day: { acc2: true } }],
    ["mapa ausente (API antiga)", {}],
  ])("âncora no mesmo dia, %s: a linha não aparece", async (_n, extra) => {
    await registerNow({ items: [], account_anchors: { acc1: "2026-12-02" }, ...extra }, "02/12/2026");
    await screen.findByLabelText("Valor que caiu");
    expect(spec("K6-ANCHOR")).toBeNull();
  });

  it("trocar para a conta que tem âncora mostra a linha", async () => {
    await registerNow({ items: [], account_anchors: { acc2: "2026-12-02" } }, "30/11/2026");
    await screen.findByLabelText("Valor que caiu");
    expect(spec("K6-ANCHOR")).toBeNull();
    fireEvent.click(screen.getAllByRole("radio", { name: /Poupança/ }).at(-1));
    expect(await screen.findByText("Já está no saldo que você informou em 02/12.")).toBeTruthy();
  });
});

describe("K6 bloco 4: espera, erro e organização", () => {
  it("erro do E32: frase com “Tentar de novo”; as duas opções seguem escolhíveis; tentar de novo traz a lista", async () => {
    let calls = 0;
    http = install({ over: [{ method: "GET", match: /disbursement-candidates$/, reply: () => { calls += 1; return calls === 1 ? { status: 500, data: {} } : ok(LIST); } }] });
    mount();
    await toDisbursement();
    expect(await screen.findByText("Não foi possível procurar a entrada.")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Lanço depois" })).toBeTruthy();
    radio("Registrar agora");
    expect(screen.getByLabelText("Valor que caiu")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("radio", { name: /Empréstimo Banco Exemplo/ })).toBeTruthy();
    expect(screen.queryByText("Não foi possível procurar a entrada.")).toBeNull();
  });

  it("enquanto o E32 não responde: esqueleto, e as opções já existem", async () => {
    const gate = hold();
    http = install({ over: [{ method: "GET", match: /disbursement-candidates$/, reply: gate.reply }] });
    mount();
    await toDisbursement();
    expect((await screen.findByRole("status", { name: "Procurando a entrada" })).getAttribute("aria-busy")).toBe("true");
    expect(screen.getByRole("radio", { name: "Lanço depois" })).toBeTruthy();
    gate.release(ok(LIST));
    expect(await screen.findByRole("radio", { name: /Empréstimo Banco Exemplo/ })).toBeTruthy();
  });

  it("troca de organização com resposta atrasada da anterior: a lista antiga nunca aparece", async () => {
    const late = hold();
    http = install({ over: [
      { method: "GET", match: /disbursement-candidates$/, reply: (c) => (c.params.organization_id === "org-1" ? late.reply() : ok({ items: [ITEM_2], account_anchors: {} })) },
      { method: "GET", match: /^\/organizations\/org-2$/, reply: () => ok({ id: "org-2", base_currency: "BRL" }) },
    ] });
    const { rerender, navigate } = mount();
    await toDisbursement();
    await waitFor(() => expect(http.calls.some((c) => /disbursement-candidates$/.test(c.path) && c.params.organization_id === "org-1")).toBe(true));
    rerender(<CompleteFlow organizationId="org-2" isMobile={false} navigate={navigate} today={TODAY} />);
    expect(await screen.findByRole("radio", { name: /Pix recebido/ })).toBeTruthy();
    late.release(ok(LIST));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("radio", { name: /Empréstimo Banco Exemplo/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /Pix recebido/ })).toBeTruthy();
  });
});

describe("K6 completo: salário e conta nova", () => {
  it("Consignado no completo abre em “Descontada no salário” e salva payment_kind sem settlement_mode", async () => {
    http = install();
    mount();
    await toFees({ type: /^Consignado/ });
    expect(screen.getByRole("button", { name: "Descontada no salário" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Em que conta o salário cai?")).toBeTruthy();
    expect(screen.queryByText("Quando vencer")).toBeNull();
    expect(spec("K6-PAYROLL-INFO")).not.toBeNull();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    await screen.findByRole("heading", { name: "O dinheiro caiu na sua conta?" });
    radio("Lanço depois"); next();
    const body = await postedBody();
    expect(body).toMatchObject({ payment_kind: "payroll", payment_account_id: "acc1" });
    expect(body).not.toHaveProperty("settlement_mode");
  });

  it("“Cadastrar outra conta” no passo do dinheiro escolhe a nova conta e mantém o valor digitado", async () => {
    const NEW = { ...ACCOUNT, id: "acc-new", name: "Conta nova" };
    let list = [ACCOUNT, POUPANCA];
    http = install({ over: [
      { method: "GET", match: /^\/accounts$/, reply: () => ok(list) },
      { method: "POST", match: /^\/accounts$/, reply: () => { list = [...list, NEW]; return { status: 201, data: NEW }; } },
    ] });
    mount();
    await toDisbursement();
    await waitFor(() => expect(http.count(/disbursement-candidates$/)).toBe(1));
    radio("Registrar agora");
    typeInto("Valor que caiu", "59.000,00");
    fireEvent.click(spec("K6-NEW-ACCOUNT"));
    fireEvent.change(screen.getByPlaceholderText("Ex.: Conta corrente"), { target: { value: "Conta nova" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar conta" }));
    await waitFor(() => expect(screen.getAllByRole("radio", { name: /Conta nova/ }).at(-1).getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByLabelText("Valor que caiu").value).toBe("59.000,00");
    next();
    const body = await postedBody();
    expect(body.disbursement).toEqual({ account_id: "acc-new", amount: "59000.00", occurred_on: TODAY });
  });
});

describe("E4 recusou o vínculo da entrada", () => {
  it("DEBT_LINK_REFUSED no cadastro mostra o motivo do K7, não o texto genérico", async () => {
    http = install({
      disbursement: LIST,
      over: [{ method: "POST", match: /^\/debts$/, reply: () => ({ status: 422, data: { detail: { error: "DEBT_LINK_REFUSED", params: { reason: "already_linked" } } } }) }],
    });
    mount();
    await toDisbursement();
    fireEvent.click(await screen.findByRole("radio", { name: /Empréstimo Banco Exemplo/ }));
    next();
    await screen.findByRole("heading", { name: "Prévia das parcelas" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    expect(await screen.findByText("Não deu para vincular: esta transação já está ligada a uma dívida.")).toBeTruthy();
  });
});
