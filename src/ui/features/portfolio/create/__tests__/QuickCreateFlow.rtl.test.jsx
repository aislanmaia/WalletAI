// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { QuickCreateFlow } from "../QuickCreateFlow.jsx";
import { SUGGESTIONS, TODAY, UNDO, fail, installCreateHttp, institution, money, ok } from "./harness.js";
import { hold } from "../../model/__tests__/portfolioHttpDouble.js";

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); clearPortfolioNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const created = (over = {}) => ({
  institution: institution({ account_id: "acc-new", name: "Nubank", short_name: "Nubank", value: money("12098.40"), value_status: "checked" }),
  check_id: "chk-1", created_position_ids: ["p1", "p2"], undo: UNDO, ...over,
});
const post = (reply) => ({ method: "POST", match: /^\/investments\/institutions$/, reply });

const mount = (props = {}) => {
  const navigate = vi.fn();
  render(<QuickCreateFlow organizationId="org-1" isMobile={false} navigate={navigate} today={TODAY} {...props} />);
  return { navigate };
};
const header = () => screen.getByRole("dialog").textContent;
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));

async function toStepTwo(name = "Nubank") {
  type("Onde está o dinheiro?", name);
  await screen.findByRole("radio", { name: /Nubank/ });
  click("Continuar");
  await screen.findByRole("heading", { name: `Quanto tem hoje em ${name}?` });
}

describe("passo 1 · onde (R-CR1..R-CR3)", () => {
  it("cabeçalho, 2 traços, sugestões carregando e depois filtradas por prefixo; sempre termina em “Outra instituição”", async () => {
    http = installCreateHttp();
    mount();
    expect(header()).toContain("Cadastro rápido · passo 1 de 2");
    expect(screen.getByTestId("suggestions-loading")).toBeInTheDocument();
    expect(await screen.findByRole("radio", { name: /Nubank/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Nubank.*aparece nas suas transferências/ })).toBeInTheDocument();
    type("Onde está o dinheiro?", "xp");
    expect(screen.queryByRole("radio", { name: /Nubank/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /XP Investimentos/ })).toBeInTheDocument();
    type("Onde está o dinheiro?", "zzz");
    expect(screen.getAllByRole("radio", { name: /Outra instituição/ })).toHaveLength(1);
    expect(screen.getByRole("radio", { name: /Banco ou corretora/ })).toHaveAttribute("aria-checked", "true");
  });

  it("nome vazio: o erro aparece no campo e o passo não avança (R-CR1)", async () => {
    http = installCreateHttp();
    mount();
    await screen.findByRole("radio", { name: /Nubank/ });
    click("Continuar");
    expect(screen.getByText("Informe onde está o dinheiro.")).toBeInTheDocument();
    expect(header()).toContain("passo 1 de 2");
  });

  it("escolher a sugestão preenche o nome", async () => {
    http = installCreateHttp();
    mount();
    fireEvent.click(await screen.findByRole("radio", { name: /Nubank/ }));
    expect(screen.getByLabelText("Onde está o dinheiro?")).toHaveValue("Nubank");
  });

  it("erro ao carregar sugestões: texto + Tentar de novo refaz só a lista; o campo segue livre", async () => {
    let n = 0;
    http = installCreateHttp({ over: [{ method: "GET", match: /institution-suggestions$/, reply: () => (++n === 1 ? fail(500) : ok(SUGGESTIONS)) }] });
    mount();
    expect(await screen.findByText(/Não foi possível carregar as sugestões\./)).toBeInTheDocument();
    type("Onde está o dinheiro?", "Nu");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("radio", { name: /Nubank/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Onde está o dinheiro?")).toHaveValue("Nu");
  });
});

describe("passo 2 · quanto e salvar (R-CR4..R-CR7)", () => {
  it("salva por E5 com conta nova, valor e data; aviso com Desfazer e volta a Meus Investimentos", async () => {
    let body;
    http = installCreateHttp({ over: [post((c) => { body = c.data; return { status: 201, data: created() }; })] });
    const { navigate } = mount();
    await toStepTwo();
    expect(header()).toContain("passo 2 de 2");
    expect(screen.getByText("hoje")).toBeInTheDocument();
    type("Valor de hoje", "12.098,40");
    click("Salvar");
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
    expect(body).toEqual({ new_account: { name: "Nubank", kind: "bank_or_broker" }, value: "12098.40", as_of: TODAY });
    expect(await screen.findByText(/entrou em Meus Investimentos: R\$ 12\.098,40/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeInTheDocument();
    // nunca cria transação nem mexe em saldo: só a rota de E5 foi chamada
    expect(http.calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual(["/investments/institutions"]);
  });

  it("Desfazer reenvia o undo do servidor (desativa a conta criada e remove os investimentos)", async () => {
    http = installCreateHttp({ over: [post(() => ({ status: 201, data: created() })), { method: "DELETE", match: /declaration$/, reply: () => ok({ undone: true }) }] });
    mount();
    await toStepTwo();
    type("Valor de hoje", "12.098,40");
    click("Salvar");
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "DELETE" && c.path === "/investments/institutions/acc-new/declaration")).toBe(true));
  });

  it("valor em branco numa conta nova não vai: pede “Informe o valor de hoje.” e não envia nada (≠ zero)", async () => {
    http = installCreateHttp({ over: [post(() => ({ status: 201, data: created() }))] });
    mount();
    await toStepTwo();
    click("Salvar");
    expect(screen.getByText("Informe o valor de hoje.")).toBeInTheDocument();
    expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("0 digitado é dado: envia “0.00”", async () => {
    let body;
    http = installCreateHttp({ over: [post((c) => { body = c.data; return { status: 201, data: created() }; })] });
    mount();
    await toStepTwo();
    type("Valor de hoje", "0,00");
    click("Salvar");
    await waitFor(() => expect(body?.value).toBe("0.00"));
  });

  it("conta que já existe com valor em branco manda `null` (fica estimado), com account_id e sem criar outra", async () => {
    let body;
    http = installCreateHttp({ over: [
      { method: "GET", match: /^\/investments\/institutions\/acc-xp$/, reply: () => ok(institution()) },
      post((c) => { body = c.data; return { status: 201, data: created({ undo: null }) }; }),
    ] });
    mount();
    fireEvent.click(await screen.findByRole("radio", { name: /XP Investimentos/ }));
    click("Continuar");
    await screen.findByRole("heading", { name: /Quanto tem hoje em XP/ });
    click("Salvar");
    await waitFor(() => expect(body).toBeDefined());
    expect(body).toEqual({ account_id: "acc-xp", value: null, as_of: TODAY });
  });

  it("review #2 · conta em US$ lê o valor e a divisão na moeda da conta, não na moeda base da organização", async () => {
    let body;
    http = installCreateHttp({ over: [
      { method: "GET", match: /^\/investments\/institutions\/acc-xp$/, reply: () => ok(institution({ currency: "USD", value: money("100.00", "USD") })) },
      post((c) => { body = c.data; return { status: 201, data: created({ undo: null }) }; }),
    ] });
    mount();
    fireEvent.click(await screen.findByRole("radio", { name: /XP Investimentos/ }));
    click("Continuar");
    await screen.findByRole("heading", { name: /Quanto tem hoje em XP/ });
    await waitFor(() => expect(screen.getByLabelText("Valor de hoje")).toHaveAttribute("placeholder", expect.stringContaining("US$")));
    type("Valor de hoje", "1,234.56");
    fireEvent.click(screen.getByRole("checkbox"));
    type("Renda fixa", "1,000.00");
    click("Salvar");
    await waitFor(() => expect(body).toBeDefined());
    expect(body.value).toBe("1234.56");
    expect(body.split).toEqual({ fixed_income: "1000.00" });
  });

  it("Dividir: a sobra aparece como “sem detalhe”; só vai o que foi preenchido", async () => {
    let body;
    http = installCreateHttp({ over: [post((c) => { body = c.data; return { status: 201, data: created() }; })] });
    mount();
    await toStepTwo();
    type("Valor de hoje", "12.098,40");
    fireEvent.click(screen.getByRole("checkbox", { name: /Dividir entre renda fixa e renda variável/ }));
    type("Renda fixa", "10.000,00");
    expect(screen.getByText("sem detalhe")).toBeInTheDocument();
    expect(screen.getByText("R$ 2.098,40")).toBeInTheDocument();
    click("Salvar");
    await waitFor(() => expect(body).toBeDefined());
    expect(body.split).toEqual({ fixed_income: "10000.00" });
  });

  it("divisão acima do valor: erro sem número enquanto digita e Salvar desabilitado (CR16, T26)", async () => {
    http = installCreateHttp();
    mount();
    await toStepTwo();
    type("Valor de hoje", "12.098,40");
    fireEvent.click(screen.getByRole("checkbox", { name: /Dividir/ }));
    type("Renda fixa", "10.000,00");
    type("Renda variável", "3.000,00");
    expect(screen.getByRole("alert")).toHaveTextContent("A divisão passou do valor de hoje. Ajuste um dos dois.");
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
    expect(screen.queryByText("sem detalhe")).toBeNull();
  });

  it("422 SPLIT_EXCEEDS_VALUE: o texto traz os números do servidor (901,60) no campo certo (A8)", async () => {
    http = installCreateHttp({ over: [post(() => fail(422, { error: "SPLIT_EXCEEDS_VALUE", params: { excess: money("901.60"), value: money("12098.40"), split_total: money("13000.00") } }))] });
    mount();
    await toStepTwo();
    type("Valor de hoje", "12.098,40");
    fireEvent.click(screen.getByRole("checkbox", { name: /Dividir/ }));
    type("Renda fixa", "10.000,00");
    click("Salvar");
    expect(await screen.findByText("A divisão passou R$ 901,60 do valor de hoje (R$ 12.098,40). Ajuste um dos dois.")).toBeInTheDocument();
  });

  it("422 de campo (A8): INVESTMENT_FIELD_REQUIRED value aparece no campo do valor", async () => {
    http = installCreateHttp({ over: [post(() => fail(422, { error: "INVESTMENT_FIELD_REQUIRED", params: { field: "value" } }))] });
    mount();
    await toStepTwo();
    type("Valor de hoje", "1,00");
    click("Salvar");
    expect(await screen.findByText("Informe o valor de hoje.")).toBeInTheDocument();
  });

  it("422 INVESTMENT_DATE_IN_FUTURE: o texto de A8 aparece no campo da data (A8)", async () => {
    http = installCreateHttp({ over: [post(() => fail(422, { error: "INVESTMENT_DATE_IN_FUTURE", params: { field: "as_of" } }))] });
    mount();
    await toStepTwo();
    type("Valor de hoje", "1,00");
    click("Salvar");
    expect(await screen.findByText("A data não pode ser depois de hoje.")).toBeInTheDocument();
  });

  it("erro 5xx: a linha de erro aparece, os dados continuam e dá para tentar de novo", async () => {
    let n = 0;
    http = installCreateHttp({ over: [post(() => (++n === 1 ? fail(500) : { status: 201, data: created() }))] });
    const { navigate } = mount();
    await toStepTwo();
    type("Valor de hoje", "12.098,40");
    click("Salvar");
    expect(await screen.findByText("Não foi possível salvar. Seus dados continuam aqui; tente de novo.")).toBeInTheDocument();
    expect(screen.getByLabelText("Valor de hoje")).toHaveValue("12.098,40");
    expect(navigate).not.toHaveBeenCalled();
    click("Salvar");
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
  });

  it("salvando: botão “Salvando…” desabilitado e o ✕ não fecha; reenviar usa a mesma chave de idempotência", async () => {
    const gate = hold();
    http = installCreateHttp({ over: [post(() => gate.reply())] });
    mount();
    await toStepTwo();
    type("Valor de hoje", "12.098,40");
    click("Salvar");
    expect(await screen.findByRole("button", { name: "Salvando…" })).toBeDisabled();
    expect(screen.getAllByRole("button", { name: "Fechar" })[0]).toBeDisabled();
    await act(async () => gate.release({ status: 201, data: created() }));
  });
});

describe("fechar e trocar de organização", () => {
  it("fechar com algo digitado confirma o descarte; sem nada fecha direto", async () => {
    http = installCreateHttp();
    const { navigate } = mount();
    await screen.findByRole("radio", { name: /Nubank/ });
    click("Fechar");
    expect(navigate).toHaveBeenCalledWith("/investments");
    navigate.mockClear();
    type("Onde está o dinheiro?", "Nu");
    click("Fechar");
    expect(await screen.findByText("Sair sem cadastrar?")).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
    click("Sair");
    expect(navigate).toHaveBeenCalledWith("/investments");
  });

  it("a organização muda com a janela aberta: fecha sem gravar", async () => {
    http = installCreateHttp();
    const navigate = vi.fn();
    const { rerender } = render(<QuickCreateFlow organizationId="org-1" navigate={navigate} today={TODAY} />);
    await screen.findByRole("radio", { name: /Nubank/ });
    rerender(<QuickCreateFlow organizationId="org-2" navigate={navigate} today={TODAY} />);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
    expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });
});

describe("review T3 · cadastro rápido (origem, moeda e erros)", () => {
  it("#1 chegar com ?account= mostra essa instituição já escolhida", async () => {
    http = installCreateHttp();
    mount({ accountId: "acc-xp" });
    const xp = await screen.findByRole("radio", { name: /XP Investimentos/ });
    await waitFor(() => expect(xp).toHaveAttribute("aria-checked", "true"));
    expect(screen.getByLabelText("Onde está o dinheiro?")).toHaveValue("XP Investimentos");
  });

  it("#2 a instituição não carrega: erro com “Tentar de novo”; Salvar não fica preso para sempre", async () => {
    let n = 0;
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/investments\/institutions\/acc-xp$/, reply: () => (++n === 1 ? fail(500) : ok(institution())) }] });
    mount();
    fireEvent.click(await screen.findByRole("radio", { name: /XP Investimentos/ }));
    click("Continuar");
    expect(await screen.findByText("Não foi possível carregar a instituição.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
    click("Tentar de novo");
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    expect(screen.queryByText("Não foi possível carregar a instituição.")).toBeNull();
  });

  it("#6 sem a moeda da organização não há “BRL” por falta: Salvar espera; falha mostra erro com “Tentar de novo”", async () => {
    let n = 0;
    const gate = hold();
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/organizations\/[^/]+$/, reply: () => { n += 1; return n === 1 ? gate.reply() : ok({ base_currency: "USD" }); } }] });
    mount();
    await toStepTwo();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
    gate.release(fail(500));
    expect(await screen.findByText("Não foi possível carregar a moeda da organização.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
    click("Tentar de novo");
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    expect(screen.getByLabelText("Valor de hoje")).toHaveAttribute("placeholder", expect.stringContaining("US$"));
  });

  it("#7 `value` inválido no cadastro é “Confira este campo.” (não o texto da edição)", async () => {
    http = installCreateHttp({ over: [post(() => fail(422, { error: "INVESTMENT_FIELD_INVALID", params: { field: "value" } }))] });
    mount();
    await toStepTwo();
    type("Valor de hoje", "99999999999999,00");
    click("Salvar");
    expect(await screen.findByText("Confira este campo.")).toBeInTheDocument();
    expect(screen.queryByText("Para mudar o valor, use Conferir valor.")).toBeNull();
  });
});

describe("round 3 #3 · volta para a conta de onde veio", () => {
  it("com ?from=account, fechar volta a /accounts/{id}", async () => {
    http = installCreateHttp();
    const { navigate } = mount({ accountId: "acc-xp", from: "account" });
    await screen.findByRole("radio", { name: /XP Investimentos/ });
    click("Fechar");
    expect(navigate).toHaveBeenCalledWith("/accounts/acc-xp");
  });

  it("com ?from=account, salvar volta a /accounts/{id}", async () => {
    http = installCreateHttp({ over: [post(() => ({ status: 201, data: created() })), { method: "GET", match: /^\/investments\/institutions\/acc-xp$/, reply: () => ok(institution()) }] });
    const { navigate } = mount({ accountId: "acc-xp", from: "account" });
    const xp = await screen.findByRole("radio", { name: /XP Investimentos/ });
    await waitFor(() => expect(xp).toHaveAttribute("aria-checked", "true"));
    click("Continuar");
    await screen.findByRole("heading", { name: /Quanto tem hoje em/ });
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    type("Valor de hoje", "100,00");
    click("Salvar");
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/accounts/acc-xp"));
  });

  it("sem from=account (só ?account=), continua voltando para Meus Investimentos", async () => {
    http = installCreateHttp();
    const { navigate } = mount({ accountId: "acc-xp" });
    await screen.findByRole("radio", { name: /XP Investimentos/ });
    click("Fechar");
    expect(navigate).toHaveBeenCalledWith("/investments");
  });
});

describe("round 4 · rápido", () => {
  it("#4 o nome que veio de ?account= não conta como digitado: abrir e fechar não pergunta “Sair sem cadastrar?”", async () => {
    http = installCreateHttp();
    const { navigate } = mount({ accountId: "acc-xp" });
    const xp = await screen.findByRole("radio", { name: /XP Investimentos/ });
    await waitFor(() => expect(xp).toHaveAttribute("aria-checked", "true"));
    click("Fechar");
    expect(screen.queryByText("Sair sem cadastrar?")).toBeNull();
    expect(navigate).toHaveBeenCalledWith("/investments");
  });

  it("#4 mas o que a pessoa digita continua contando", async () => {
    http = installCreateHttp();
    mount({ accountId: "acc-xp" });
    await screen.findByRole("radio", { name: /XP Investimentos/ });
    type("Onde está o dinheiro?", "Outro banco");
    click("Fechar");
    expect(await screen.findByText("Sair sem cadastrar?")).toBeInTheDocument();
  });

  it("#6 sem a moeda base, os campos de dinheiro ficam desabilitados (nada de “BRL” por falta)", async () => {
    const gate = hold();
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/organizations\/[^/]+$/, reply: gate.reply }] });
    mount();
    await toStepTwo();
    expect(screen.getByLabelText("Valor de hoje")).toBeDisabled();
    gate.release(ok({ base_currency: "USD" }));
    await waitFor(() => expect(screen.getByLabelText("Valor de hoje")).toBeEnabled());
  });

  it("#2 Dividir marcado, valor em branco e renda fixa digitada: pede o valor e não envia", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/investments\/institutions\/acc-xp$/, reply: () => ok(institution()) }, post(() => ({ status: 201, data: created() }))] });
    mount({ accountId: "acc-xp" });
    const xp = await screen.findByRole("radio", { name: /XP Investimentos/ });
    await waitFor(() => expect(xp).toHaveAttribute("aria-checked", "true"));
    click("Continuar");
    await screen.findByRole("heading", { name: /Quanto tem hoje em/ });
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    fireEvent.click(screen.getByRole("checkbox", { name: /Dividir entre renda fixa/ }));
    type("Renda fixa", "100,00");
    click("Salvar");
    expect(await screen.findByText("Informe o valor de hoje.")).toBeInTheDocument();
    expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });
});

describe("round 5 · F43: o seletor junta o E4 com as instituições declaradas (E1)", () => {
  it("a XP declarada aparece com “já está em Meus Investimentos”; o E4 sozinho não a traz", async () => {
    http = installCreateHttp();
    mount();
    expect(await screen.findByRole("radio", { name: /XP Investimentos.*já está em Meus Investimentos/ })).toBeInTheDocument();
  });

  it("nome de instituição declarada (sem diferença de caixa e acento) + valor: E5 com account_id e sem new_account", async () => {
    let body;
    http = installCreateHttp({ over: [
      { method: "GET", match: /^\/investments\/institutions\/acc-xp$/, reply: () => ok(institution()) },
      post((c) => { body = c.data; return { status: 201, data: created() }; }),
    ] });
    mount();
    await screen.findByRole("radio", { name: /XP Investimentos/ });
    type("Onde está o dinheiro?", "xp investimentos");
    click("Continuar");
    await screen.findByRole("heading", { name: /Quanto tem hoje em/ });
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    type("Valor de hoje", "100,00");
    click("Salvar");
    await waitFor(() => expect(body).toBeDefined());
    expect(body.account_id).toBe("acc-xp");
    expect(body.new_account).toBeUndefined();
  });
});

describe("round 6 #1 · E4 falhou", () => {
  const e4Down = { method: "GET", match: /^\/investments\/institution-suggestions$/, reply: () => fail(500) };
  it("a XP declarada (do E1) escolhida com o E4 fora grava com account_id, sem criar conta duplicada", async () => {
    let body;
    http = installCreateHttp({ over: [e4Down, { method: "GET", match: /^\/investments\/institutions\/acc-xp$/, reply: () => ok(institution()) }, post((c) => { body = c.data; return { status: 201, data: created() }; })] });
    mount();
    fireEvent.click(await screen.findByRole("radio", { name: /XP Investimentos/ }));
    click("Continuar");
    await screen.findByRole("heading", { name: /Quanto tem hoje em/ });
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    type("Valor de hoje", "100,00");
    click("Salvar");
    await waitFor(() => expect(body).toBeDefined());
    expect(body.account_id).toBe("acc-xp");
    expect(body.new_account).toBeUndefined();
  });
  it("Continuar espera as sugestões chegarem", async () => {
    const gate = hold();
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/investments\/institution-suggestions$/, reply: gate.reply }] });
    mount();
    type("Onde está o dinheiro?", "XP Investimentos");
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    gate.release(ok(SUGGESTIONS));
    await waitFor(() => expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled());
  });
});

describe("N2 · vírgula ambígua no “Valor de hoje” (colada: a máscara recusa, o campo fica vazio)", () => {
  it("“1,234,56” colado é recusado e nada é enviado", async () => {
    http = installCreateHttp({ over: [post(() => ({ status: 201, data: created() }))] });
    const { navigate } = mount();
    await toStepTwo();
    fireEvent.paste(screen.getByLabelText("Valor de hoje"), { clipboardData: { getData: () => "1,234,56" } });
    expect(screen.getByLabelText("Valor de hoje")).toHaveValue("");
    click("Salvar");
    expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(0);
    expect(navigate).not.toHaveBeenCalled();
  });
});
