// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { installHttp, ok, fail } from "../../model/__tests__/portfolioHttpDouble.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { SuggestionDoneDialog } from "../SuggestionDoneDialog.jsx";
import { DISMISSED, INSTITUTIONS, ORG, TODAY, brl, clone, flush, undoOf } from "./suggestionKit.jsx";

let http;
afterEach(async () => { http?.uninstall(); http = null; clearPortfolioNotice(); clearRequestMemory(); await flush(); cleanup(); });

// A sugestão do CDB Inter: nome livre (“Inter”), sem conta; a cliente ainda não tem a Inter.
const FREE = { ...clone(DISMISSED), status: "open", suggestion_id: "sg-inter" };
const INTER = { account_id: "a-in", name: "Inter", short_name: "Inter", currency: "BRL", idle_cash: null, value: brl("900.00") };
const fulfilled = { status: 201, data: { suggestion: { ...clone(FREE), status: "done" }, position: {}, institution: {}, undo: undoOf("POST", "/v1/investments/suggestions/sg-inter/reopen") } };

async function open({ today = TODAY, accounts = [], institutions = INSTITUTIONS, createAccount = () => ({ status: 201, data: { id: "a-new", name: "Inter", type: "investment", currency: "BRL" } }), fulfill = () => fulfilled, remove = () => ok({}), reopen = () => ok({}) } = {}) {
  http = installHttp([
    { method: "GET", match: /^\/accounts$/, reply: () => (typeof accounts === "function" ? accounts() : ok(accounts)) },
    { method: "POST", match: /^\/accounts$/, reply: createAccount },
    { method: "DELETE", match: /^\/accounts\//, reply: remove },
    { method: "POST", match: /\/fulfill$/, reply: fulfill },
    { method: "POST", match: /\/reopen$/, reply: reopen },
    { method: "POST", match: /^\/investments\/positions\/preview/, reply: () => ok({ bucket_after: null }) },
  ]);
  const onClose = vi.fn();
  const view = render(<SuggestionDoneDialog organizationId={ORG} card={FREE} institutions={institutions} today={today} onClose={onClose} />);
  await flush();
  return { onClose, rerender: (next) => view.rerender(<SuggestionDoneDialog organizationId={ORG} card={FREE} institutions={institutions} today={next} onClose={onClose} />), dialog: screen.getByRole("dialog", { name: "Fiz este investimento" }) };
}
const accountCalls = () => http.calls.filter((c) => c.method === "POST" && c.path === "/accounts");
const fulfillCalls = () => http.calls.filter((c) => /\/fulfill$/.test(c.path));
const save = async (dialog) => { await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" })); }); await flush(); };
const deleteCalls = () => http.calls.filter((c) => c.method === "DELETE" && /^\/accounts\//.test(c.path));
const pickCreate = (dialog) => fireEvent.change(within(dialog).getByLabelText("Onde"), { target: { value: within(dialog).getByRole("option", { name: CREATE_LABEL }).value } });
const CREATE_LABEL = "Criar a conta Inter";

describe("Q-B14-2 (a): “Onde” vazio com a opção de criar a conta", () => {
  it("começa vazio e oferece “Criar a conta Inter” (o nome livre da sugestão)", async () => {
    const { dialog } = await open();
    expect(within(dialog).getByLabelText("Onde")).toHaveValue("");
    expect(within(dialog).getByRole("option", { name: CREATE_LABEL })).toBeTruthy();
  });

  it("criar: cria a conta de investimento (accounts API, sem saldo) e só então grava “Fiz” com o `account_id` novo", async () => {
    const { dialog, onClose } = await open();
    fireEvent.change(within(dialog).getByLabelText("Onde"), { target: { value: within(dialog).getByRole("option", { name: CREATE_LABEL }).value } });
    fireEvent.change(within(dialog).getByLabelText("Quanto você aplicou?"), { target: { value: "1.900,00" } });
    await save(dialog);
    expect(accountCalls()).toHaveLength(1);
    expect(accountCalls()[0].data).toEqual({ name: "Inter", type: "investment", currency: "BRL" });
    expect(accountCalls()[0].params.organization_id).toBe(ORG);
    expect(fulfillCalls()).toHaveLength(1);
    expect(fulfillCalls()[0].data).toEqual({ value: "1900.00", as_of: TODAY, account_id: "a-new" });
    expect(onClose).toHaveBeenCalled();
  });

  it("a conta não foi criada (erro): nada é gravado, o erro aparece no campo “Onde” e o formulário continua", async () => {
    const { dialog, onClose } = await open({ createAccount: () => fail(500) });
    fireEvent.change(within(dialog).getByLabelText("Onde"), { target: { value: within(dialog).getByRole("option", { name: CREATE_LABEL }).value } });
    await save(dialog);
    expect(fulfillCalls()).toHaveLength(0);
    expect(within(dialog).getByText("Não foi possível criar a conta Inter. Tente de novo.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeEnabled();
  });

  it("falhou e a pessoa tenta de novo: cria uma vez com sucesso e grava com a conta nova", async () => {
    let attempt = 0;
    const { dialog } = await open({ createAccount: () => (++attempt === 1 ? fail(500) : { status: 201, data: { id: "a-new", name: "Inter", type: "investment", currency: "BRL" } }) });
    fireEvent.change(within(dialog).getByLabelText("Onde"), { target: { value: within(dialog).getByRole("option", { name: CREATE_LABEL }).value } });
    await save(dialog);
    expect(fulfillCalls()).toHaveLength(0);
    await save(dialog);
    expect(accountCalls()).toHaveLength(2);
    expect(fulfillCalls()).toHaveLength(1);
    expect(fulfillCalls()[0].data.account_id).toBe("a-new");
  });

  it("a conta foi criada mas “Fiz” falhou: tentar de novo reusa a conta, nunca cria outra", async () => {
    let attempt = 0;
    const { dialog } = await open({ fulfill: () => (++attempt === 1 ? fail(500) : fulfilled) });
    fireEvent.change(within(dialog).getByLabelText("Onde"), { target: { value: within(dialog).getByRole("option", { name: CREATE_LABEL }).value } });
    await save(dialog);
    expect(within(dialog).getByText("Não foi possível salvar. Tente de novo.")).toBeTruthy();
    await save(dialog);
    expect(accountCalls()).toHaveLength(1);
    expect(fulfillCalls()).toHaveLength(2);
    expect(fulfillCalls()[1].data.account_id).toBe("a-new");
  });

  it("escolher uma instituição que a cliente já tem: grava com ela e não cria conta", async () => {
    const { dialog } = await open();
    fireEvent.change(within(dialog).getByLabelText("Onde"), { target: { value: "a-nu" } });
    await save(dialog);
    expect(accountCalls()).toHaveLength(0);
    expect(fulfillCalls()[0].data.account_id).toBe("a-nu");
  });

  it("o nome livre já é uma instituição declarada: vem escolhida, sem opção de criar, e nunca cria duplicada", async () => {
    const { dialog } = await open({ institutions: [...INSTITUTIONS, INTER] });
    expect(within(dialog).getByLabelText("Onde")).toHaveValue("a-in");
    expect(within(dialog).queryByRole("option", { name: CREATE_LABEL })).toBeNull();
    await save(dialog);
    expect(accountCalls()).toHaveLength(0);
    expect(fulfillCalls()[0].data.account_id).toBe("a-in");
  });

  it("sem escolher nada: “Informe onde está o dinheiro.” e nenhuma chamada", async () => {
    const { dialog } = await open();
    await save(dialog);
    expect(within(dialog).getByText("Informe onde está o dinheiro.")).toBeTruthy();
    expect(accountCalls()).toHaveLength(0);
    expect(fulfillCalls()).toHaveLength(0);
  });
});

const acct = (over) => ({ id: "ac-1", name: "Inter", type: "investment", currency: "BRL", is_active: true, initial_balance: { amount: "0", currency: "BRL" }, ...over });

describe("conta de investimento que a cliente já tem mas não declarou (round 3)", () => {
  it("uma conta de investimento com o nome livre: vem escolhida, sem opção de criar, grava com ela e nunca cria duplicada", async () => {
    const { dialog } = await open({ accounts: [acct({ id: "ac-inter", name: "ínter" })] });
    expect(within(dialog).getByLabelText("Onde")).toHaveValue("ac-inter");
    expect(within(dialog).queryByRole("option", { name: CREATE_LABEL })).toBeNull();
    await save(dialog);
    expect(accountCalls()).toHaveLength(0);
    expect(fulfillCalls()[0].data.account_id).toBe("ac-inter");
  });

  it("conta cripto com o nome livre também conta", async () => {
    const { dialog } = await open({ accounts: [acct({ id: "ac-cr", type: "crypto" })] });
    expect(within(dialog).getByLabelText("Onde")).toHaveValue("ac-cr");
    expect(within(dialog).queryByRole("option", { name: CREATE_LABEL })).toBeNull();
  });

  it("conta corrente chamada Inter NÃO conta: continua oferecendo criar", async () => {
    const { dialog } = await open({ accounts: [acct({ id: "ac-cc", type: "checking" })] });
    expect(within(dialog).getByLabelText("Onde")).toHaveValue("");
    expect(within(dialog).getByRole("option", { name: CREATE_LABEL })).toBeTruthy();
  });

  it("conta de investimento inativa não conta", async () => {
    const { dialog } = await open({ accounts: [acct({ is_active: false })] });
    expect(within(dialog).getByRole("option", { name: CREATE_LABEL })).toBeTruthy();
  });

  it("a consulta das contas falhou: não dá para verificar, a opção de criar continua", async () => {
    const { dialog } = await open({ accounts: () => fail(500) });
    expect(within(dialog).getByRole("option", { name: CREATE_LABEL })).toBeTruthy();
  });
});

describe("round 4: a conta criada não fica para trás quando o “Fiz” não acontece", () => {
  it("a sugestão foi retirada (409): a conta criada por esta janela é apagada", async () => {
    const { dialog, onClose } = await open({ fulfill: () => fail(409, { error: "SUGGESTION_NOT_OPEN", params: {} }) });
    pickCreate(dialog);
    await save(dialog);
    expect(onClose).toHaveBeenCalled();
    expect(deleteCalls()).toHaveLength(1);
    expect(deleteCalls()[0].path).toBe("/accounts/a-new");
    expect(deleteCalls()[0].params.organization_id).toBe(ORG);
  });

  it("a sugestão não existe mais (404): a conta criada é apagada", async () => {
    const { dialog } = await open({ fulfill: () => fail(404) });
    pickCreate(dialog);
    await save(dialog);
    expect(deleteCalls().map((c) => c.path)).toEqual(["/accounts/a-new"]);
  });

  it("erro no “Fiz” e a pessoa cancela e sai: a conta criada é apagada; “Continuar editando” não apaga", async () => {
    const { dialog, onClose } = await open({ fulfill: () => fail(500) });
    pickCreate(dialog);
    await save(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
    await flush();
    expect(deleteCalls()).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sair" })); });
    await flush();
    expect(onClose).toHaveBeenCalled();
    expect(deleteCalls().map((c) => c.path)).toEqual(["/accounts/a-new"]);
  });

  it("deu certo: a conta criada fica", async () => {
    const { dialog } = await open();
    pickCreate(dialog);
    await save(dialog);
    expect(fulfillCalls()).toHaveLength(1);
    expect(deleteCalls()).toHaveLength(0);
  });

  it("erro e depois deu certo na nova tentativa: a conta fica", async () => {
    let attempt = 0;
    const { dialog } = await open({ fulfill: () => (++attempt === 1 ? fail(500) : fulfilled) });
    pickCreate(dialog);
    await save(dialog);
    await save(dialog);
    expect(deleteCalls()).toHaveLength(0);
  });

  it("a conta que a cliente já tinha (escolhida ou pré-escolhida) nunca é apagada, mesmo com o “Fiz” falhando", async () => {
    const { dialog } = await open({ accounts: [acct({ id: "ac-inter" })], fulfill: () => fail(409, { error: "SUGGESTION_NOT_OPEN", params: {} }) });
    await save(dialog);
    expect(fulfillCalls()).toHaveLength(1);
    expect(deleteCalls()).toHaveLength(0);
  });

  it("apagar falhou: nada de alarme na tela", async () => {
    const { dialog, onClose } = await open({ fulfill: () => fail(409, { error: "SUGGESTION_NOT_OPEN", params: {} }), remove: () => fail(500) });
    pickCreate(dialog);
    await save(dialog);
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("round 4: data obrigatória e hoje que chega tarde", () => {
  it("sem `today` (leitura ainda não voltou) e sem data: “Informe a data.”, nada é criado nem gravado", async () => {
    const { dialog } = await open({ today: null });
    pickCreate(dialog);
    await save(dialog);
    expect(within(dialog).getByText("Informe a data.")).toBeTruthy();
    expect(accountCalls()).toHaveLength(0);
    expect(fulfillCalls()).toHaveLength(0);
  });

  it("`today` chega depois da abertura: a data da janela passa a ser hoje e o “Fiz” grava com ela", async () => {
    const { dialog, rerender } = await open({ today: null, accounts: [acct({ id: "ac-inter" })] });
    rerender(TODAY);
    await flush();
    expect(within(dialog).queryByText("Informe a data.")).toBeNull();
    await save(dialog);
    expect(fulfillCalls()[0].data.as_of).toBe(TODAY);
  });
});

describe("round 4: a pergunta do excesso diz o nome da instituição", () => {
  const excess = () => fail(422, { error: "EXCESS_ANSWER_REQUIRED", params: { source_bucket: "idle_cash", available: "0.00", value: "900.00", excess: "900.00" } });
  it("conta que a cliente já tinha, sem declaração: usa o nome da conta, nunca “esta instituição”", async () => {
    const { dialog } = await open({ accounts: [acct({ id: "ac-inter" })], fulfill: excess });
    await save(dialog);
    const question = await screen.findByRole("dialog", { name: "De onde veio o resto?" });
    expect(question.textContent).toContain("Inter");
    expect(question.textContent).not.toContain("esta instituição");
  });

  it("conta criada agora: usa o nome criado", async () => {
    const { dialog } = await open({ fulfill: excess });
    pickCreate(dialog);
    await save(dialog);
    const question = await screen.findByRole("dialog", { name: "De onde veio o resto?" });
    expect(question.textContent).not.toContain("esta instituição");
    expect(question.textContent).toContain("Inter");
  });
});

describe("round 6 (N5): Desfazer devolve o estado de antes, inclusive a conta que este “Fiz” criou", () => {
  const undo = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Desfazer" })); }); await flush(); };

  it("criou a conta e gravou: Desfazer reabre a sugestão e depois desativa a conta criada", async () => {
    const { dialog } = await open();
    pickCreate(dialog);
    await save(dialog);
    expect(deleteCalls()).toHaveLength(0);
    await undo();
    const paths = http.calls.filter((c) => /\/reopen$/.test(c.path) || (c.method === "DELETE" && /^\/accounts\//.test(c.path))).map((c) => c.path);
    expect(paths).toEqual(["/investments/suggestions/sg-inter/reopen", "/accounts/a-new"]);
  });

  it("o servidor recusa o Desfazer: a conta criada fica (nada foi desfeito)", async () => {
    const { dialog } = await open({ reopen: () => fail(409, { error: "SUGGESTION_NOT_OPEN", params: {} }) });
    pickCreate(dialog);
    await save(dialog);
    await undo();
    expect(deleteCalls()).toHaveLength(0);
  });

  it("Desfazer cujo apagar da conta falha: sem alarme, a sugestão já foi reaberta", async () => {
    const { dialog } = await open({ remove: () => fail(500) });
    pickCreate(dialog);
    await save(dialog);
    await undo();
    expect(screen.queryByText("Não foi possível salvar. Tente de novo.")).toBeNull();
  });

  it("conta que a cliente já tinha: Desfazer reabre e nunca apaga conta nenhuma", async () => {
    const { dialog } = await open({ accounts: [acct({ id: "ac-inter" })] });
    await save(dialog);
    await undo();
    expect(http.calls.some((c) => /\/reopen$/.test(c.path))).toBe(true);
    expect(deleteCalls()).toHaveLength(0);
  });
});
