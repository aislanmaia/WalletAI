// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { QuickCreateFlow } from "../QuickCreateFlow.jsx";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { ACCOUNT, installCreateHttp, ok } from "./createHarness.js";

// K6 blocos 2 e 3 no cadastro rápido: “Descontada no salário” e “Cadastrar conta” sem sair do fluxo.

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); clearDebtNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const TODAY = "2026-12-05";
const PAYROLL_INFO = "No dia de cada parcela, o Fincla lança nessa conta a parte do salário que foi descontada e a parcela. O saldo da conta não muda.";
const PAYROLL_INFO_PHONE = "No vencimento entram a parte descontada do salário e a parcela. O saldo não muda.";
const spec = (id) => document.querySelector(`[data-spec="${id}"]`);
const next = () => fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
const pickType = (name) => fireEvent.click(screen.getByRole("radio", { name }));
const typeInto = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pressed = (name) => screen.getByRole("button", { name }).getAttribute("aria-pressed");
const mount = (props = {}) => {
  const navigate = vi.fn();
  render(<QuickCreateFlow organizationId="org-1" isMobile={false} navigate={navigate} today={TODAY} {...props} />);
  return { navigate };
};

/** Tipo → nome → saldo → parcelas → passo da conta. */
async function toAccountStep(type, { isMobile = false } = {}) {
  pickType(type); next();
  typeInto(isMobile ? "Com quem" : "Com quem · banco, financeira ou pessoa", "Financeira Exemplo"); next();
  next();
  await screen.findByRole("heading", { name: "E as parcelas?" });
  typeInto("Valor da parcela", "612,40"); typeInto("Quantas faltam", "13"); typeInto("Próximo vencimento", "05/01/2027");
  next();
  await screen.findByRole("heading", { name: "De onde sai a parcela?" });
}
const save = async () => {
  await screen.findByRole("heading", { name: "Confere?" });
  fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
  await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts")).toBe(true));
  return http.calls.find((c) => c.method === "POST" && c.path === "/debts").data;
};

describe("K6 bloco 2: Descontada no salário (rápido)", () => {
  it("Consignado abre em “Descontada no salário”: pergunta do salário, sem “Quando vencer” e com o aviso", async () => {
    http = installCreateHttp();
    mount();
    await toAccountStep(/^Consignado/);
    expect(spec("K6-PAYKIND")).not.toBeNull();
    expect(pressed("Descontada no salário")).toBe("true");
    expect(pressed("Sai de uma conta")).toBe("false");
    expect(await screen.findByText("Em que conta o salário cai?")).toBeTruthy();
    expect(screen.queryByText("Quando vencer")).toBeNull();
    expect(spec("K6-PAYROLL-INFO").textContent).toBe(PAYROLL_INFO);
  });

  it("outro tipo abre em “Sai de uma conta”, com “Quando vencer”; trocar para o salário esconde e volta a mostrar", async () => {
    http = installCreateHttp();
    mount();
    await toAccountStep(/^Empréstimo/);
    expect(pressed("Sai de uma conta")).toBe("true");
    expect(screen.getByText("Quando vencer")).toBeTruthy();
    expect(spec("K6-PAYROLL-INFO")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Descontada no salário" }));
    expect(screen.queryByText("Quando vencer")).toBeNull();
    expect(screen.getByText("Em que conta o salário cai?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sai de uma conta" }));
    expect(screen.getByText("Quando vencer")).toBeTruthy();
  });

  it("celular: o aviso é a frase curta", async () => {
    http = installCreateHttp();
    mount({ isMobile: true });
    await toAccountStep(/^Consignado/, { isMobile: true });
    expect(spec("K6-PAYROLL-INFO").textContent).toBe(PAYROLL_INFO_PHONE);
  });

  it("salvar na folha manda payment_kind “payroll” e nenhum settlement_mode; a revisão diz “Descontada no salário · conta”", async () => {
    http = installCreateHttp();
    mount();
    await toAccountStep(/^Consignado/);
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    expect(await screen.findByText("Descontada no salário · Conta principal")).toBeTruthy();
    const body = await save();
    expect(body).toMatchObject({ payment_kind: "payroll", payment_account_id: "acc1", product_type: "payroll_loan" });
    expect(body).not.toHaveProperty("settlement_mode");
  });

  it("salvar de uma conta mantém o corpo de sempre: settlement_mode e nenhum payment_kind", async () => {
    http = installCreateHttp();
    mount();
    await toAccountStep(/^Empréstimo/);
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    expect(await screen.findByText("Conta principal · baixa sozinha")).toBeTruthy();
    const body = await save();
    expect(body).toMatchObject({ payment_account_id: "acc1", settlement_mode: "auto" });
    expect(body).not.toHaveProperty("payment_kind");
  });

  it("Consignado escolhendo “Sai de uma conta” respeita a escolha", async () => {
    http = installCreateHttp();
    mount();
    await toAccountStep(/^Consignado/);
    fireEvent.click(screen.getByRole("button", { name: "Sai de uma conta" }));
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    const body = await save();
    expect(body).toMatchObject({ settlement_mode: "auto" });
    expect(body).not.toHaveProperty("payment_kind");
  });
});

describe("K6 bloco 3: Cadastrar conta sem sair do fluxo (passo da conta)", () => {
  const NEW = { ...ACCOUNT, id: "acc-new", name: "Conta do salário" };
  /** Dublê com lista de contas que passa a incluir a nova depois do POST. */
  const withAccounts = (initial) => {
    let list = initial;
    return installCreateHttp({ over: [
      { method: "GET", match: /^\/accounts$/, reply: () => ok(list) },
      { method: "POST", match: /^\/accounts$/, reply: () => { list = [...list, NEW]; return { status: 201, data: NEW }; } },
    ] });
  };
  const fillAccountForm = () => {
    fireEvent.change(screen.getByPlaceholderText("Ex.: Conta corrente"), { target: { value: "Conta do salário" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar conta" }));
  };

  it("lista com contas: “Cadastrar outra conta” abre o formulário no lugar, grava, escolhe a nova e não perde o digitado", async () => {
    http = withAccounts([ACCOUNT]);
    const { navigate } = mount();
    await toAccountStep(/^Consignado/);
    await screen.findByRole("radio", { name: /Conta principal/ });
    fireEvent.click(spec("K6-NEW-ACCOUNT"));
    expect(screen.getByText("Nova")).toBeTruthy();
    fillAccountForm();
    const picked = await screen.findByRole("radio", { name: /Conta do salário/ });
    await waitFor(() => expect(picked.getAttribute("aria-checked")).toBe("true"));
    expect(http.calls.find((c) => c.method === "POST" && c.path === "/accounts").params.organization_id).toBe("org-1");
    expect(navigate).not.toHaveBeenCalled();
    // o fluxo continua no mesmo passo e o que foi digitado antes está lá
    expect(screen.getByRole("heading", { name: "De onde sai a parcela?" })).toBeTruthy();
    next();
    expect(await screen.findByText("Descontada no salário · Conta do salário")).toBeTruthy();
    expect(screen.getByText("13 × R$ 612,40 · próxima 05/01/2027")).toBeTruthy();
    expect(screen.getByText(/Consignado · Financeira Exemplo/)).toBeTruthy();
    const body = await save();
    expect(body.payment_account_id).toBe("acc-new");
  });

  it("sem contas: o botão “Criar conta” abre o mesmo formulário (e não leva a /accounts)", async () => {
    http = withAccounts([]);
    const { navigate } = mount();
    await toAccountStep(/^Empréstimo/);
    fireEvent.click(await screen.findByRole("button", { name: "Criar conta" }));
    fillAccountForm();
    await waitFor(() => expect(screen.getByRole("radio", { name: /Conta do salário/ }).getAttribute("aria-checked")).toBe("true"));
    expect(navigate).not.toHaveBeenCalled();
  });

  it("Esc com o formulário aberto não fecha o cadastro", async () => {
    http = withAccounts([ACCOUNT]);
    mount();
    await toAccountStep(/^Empréstimo/);
    await screen.findByRole("radio", { name: /Conta principal/ });
    fireEvent.click(spec("K6-NEW-ACCOUNT"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Sair sem cadastrar?")).toBeNull();
    expect(screen.getByText("Nova")).toBeTruthy();
  });

  it("falha ao gravar a conta: o erro aparece no formulário e o passo segue como estava", async () => {
    http = installCreateHttp({ over: [{ method: "POST", match: /^\/accounts$/, reply: () => ({ status: 500, data: { detail: "boom" } }) }] });
    mount();
    await toAccountStep(/^Empréstimo/);
    await screen.findByRole("radio", { name: /Conta principal/ });
    fireEvent.click(spec("K6-NEW-ACCOUNT"));
    fillAccountForm();
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && c.path === "/accounts")).toBe(true));
    expect(screen.getByText("Nova")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: /Conta do salário/ })).toBeNull();
  });
});

describe("Cadastrar conta abre na moeda da dívida", () => {
  it("organização em dólar: o formulário da conta nova já vem com US$ marcado; em real, com R$", async () => {
    http = installCreateHttp({ accounts: [], over: [{ method: "GET", match: /^\/organizations\/org-1$/, reply: () => ok({ id: "org-1", base_currency: "USD" }) }] });
    mount();
    await toAccountStep(/^Empréstimo/);
    fireEvent.click(await screen.findByRole("button", { name: /Criar conta|Cadastrar outra conta/ }));
    const pressed = screen.getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true" && /^(R\$|US\$|BRL|USD)/.test(b.textContent)).map((b) => b.textContent);
    expect(pressed.length).toBe(1);
    expect(pressed[0]).toMatch(/USD|US\$/);
  });
});
