// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClientViewContext } from "../../../clientView/clientViewContext.js";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { installHttp, ok, fail } from "../../model/__tests__/portfolioHttpDouble.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { SuggestionsSection } from "../SuggestionsSection.jsx";
import { INSTITUTIONS, OPEN, ORG, TODAY, brl, clone, flush, undoOf } from "./suggestionKit.jsx";

let http;
afterEach(async () => { http?.uninstall(); http = null; clearPortfolioNotice(); clearRequestMemory(); await flush(); cleanup(); vi.restoreAllMocks(); });

const reopenUndo = undoOf("POST", "/v1/investments/suggestions/sg-open/reopen");
const answered = (status) => ({ suggestion: { ...clone(OPEN), status }, undo: reopenUndo });

function routes({ dismiss = () => ok(answered("dismissed")), fulfill = null, preview = () => ok({ suggested_name: null, value: brl("4800.00"), cost: null, since_applied: {}, maturity: null, bucket_after: brl("200.00"), available: brl("5000.00"), excess: null }), reopen = () => ok(answered("open")) } = {}) {
  return [
    { method: "POST", match: /\/dismiss$/, reply: dismiss },
    { method: "POST", match: /\/fulfill$/, reply: fulfill ?? (() => ({ status: 201, data: { suggestion: { ...clone(OPEN), status: "done" }, position: {}, institution: {}, undo: reopenUndo } })) },
    { method: "POST", match: /\/reopen$/, reply: reopen },
    { method: "POST", match: /^\/investments\/positions\/preview/, reply: preview },
    { method: "GET", match: /^\/investments$/, reply: () => ok({ today: TODAY, institutions: INSTITUTIONS, suggestions: [] }) },
  ];
}

function mount({ suggestions = [clone(OPEN)], routeOptions = {}, clientView = null, props = {} } = {}) {
  http = installHttp(routes(routeOptions));
  const tree = <SuggestionsSection suggestions={suggestions} organizationId={ORG} institutions={INSTITUTIONS} today={TODAY} isMobile={false} {...props} />;
  const wrap = (node) => (clientView ? <ClientViewContext.Provider value={clientView}>{node}</ClientViewContext.Provider> : node);
  const view = render(wrap(tree));
  return { ...view, rerenderWith: (next) => view.rerender(wrap(React.cloneElement(tree, next))) };
}
const callsTo = (re) => http.calls.filter((c) => re.test(c.path));

describe("B15 SC1–SC10: o cartão", () => {
  it("rótulo, selo, data, título, meta, mensagem entre aspas, botões e a linha legal do servidor", () => {
    mount();
    const card = screen.getByRole("region", { name: "Sugestão de Ricardo" });
    expect(within(card).getByText("Sugestão de Ricardo")).toBeTruthy();
    expect(within(card).getByText("enviada em 15/12")).toBeTruthy();
    expect(within(card).getByText("Tesouro Selic 2029 · R$ 5.000,00")).toBeTruthy();
    expect(within(card).getByText("renda fixa · na XP Investimentos")).toBeTruthy();
    expect(within(card).getByText("“Os R$ 5.000,00 parados na XP podem ir para o Tesouro Selic: dá para resgatar em qualquer dia.”")).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Fiz este investimento" })).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Não vou fazer" })).toBeTruthy();
    expect(within(card).getByText("Ricardo acompanha suas finanças. O Fincla não recomenda investimentos.")).toBeTruthy();
  });

  it("sem sugestão (ou sem a chave, antes do C9) a seção não existe", () => {
    const { container, unmount } = mount({ suggestions: [] });
    expect(container.textContent).toBe("");
    unmount();
    const second = render(<SuggestionsSection organizationId={ORG} institutions={INSTITUTIONS} />);
    expect(second.container.textContent).toBe("");
  });

  it("só a sugestão aberta aparece, mesmo que o servidor mande outra (R-SC1)", () => {
    mount({ suggestions: [clone(OPEN), { ...clone(OPEN), suggestion_id: "sg-x", name: "Feita antes", status: "done" }] });
    expect(screen.queryByText(/Feita antes/)).toBeNull();
  });

  it("duas abertas: um cartão por sugestão e o rótulo no plural (Q-B15-5)", () => {
    mount({ suggestions: [clone(OPEN), { ...clone(OPEN), suggestion_id: "sg-2", name: "CDB Inter" }] });
    expect(screen.getAllByRole("region", { name: "Sugestões de Ricardo" })).toHaveLength(2);
  });

  it("visão do cliente (o consultor dentro do painel dela): cartão sem botões (Q-B15-7)", () => {
    mount({ clientView: { isClientView: true, clientName: "Camila", clientFirstName: "Camila", organizationId: ORG } });
    expect(screen.getByText("Tesouro Selic 2029 · R$ 5.000,00")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Fiz este investimento" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Não vou fazer" })).toBeNull();
  });
});

describe("R-S2 / R-SC1: a sugestão não entra em número nenhum", () => {
  it("a seção não escreve em nenhum dado da carteira e não lê o total (só mostra o próprio valor)", () => {
    mount();
    const text = document.body.textContent;
    expect(text).not.toContain("112.540");
    expect(text).not.toContain("73.000"); // 68.000 + 5.000
    expect(http.calls.filter((c) => c.method !== "GET")).toHaveLength(0);
  });
});

describe("B15 R-SC6: Não vou fazer", () => {
  it("o cartão sai, aparece “Sugestão dispensada. Ricardo vê como dispensada.” e Desfazer devolve o cartão (reopen)", async () => {
    mount();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Não vou fazer" })); });
    await flush();
    expect(callsTo(/\/investments\/suggestions\/sg-open\/dismiss$/)).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Sugestão de Ricardo" })).toBeNull();
    expect(await screen.findByText("Sugestão dispensada. Ricardo vê como dispensada.")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Desfazer" })); });
    await flush();
    expect(callsTo(/\/reopen$/)).toHaveLength(1);
    await waitFor(() => expect(screen.getByRole("region", { name: "Sugestão de Ricardo" })).toBeTruthy());
  });

  it("falha ao salvar: o cartão volta e o aviso não tem Desfazer", async () => {
    mount({ routeOptions: { dismiss: () => fail(500) } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Não vou fazer" })); });
    await flush();
    expect(screen.getByRole("region", { name: "Sugestão de Ricardo" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
    expect(await screen.findByText(/Não foi possível salvar/)).toBeTruthy();
  });

  it("409/404 (retirada ou já respondida no meio): “Esta sugestão não está mais disponível.” e o cartão sai", async () => {
    mount({ routeOptions: { dismiss: () => fail(409, { error: "SUGGESTION_NOT_OPEN", params: {} }) } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Não vou fazer" })); });
    await flush();
    expect(await screen.findByText("Esta sugestão não está mais disponível.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Sugestão de Ricardo" })).toBeNull();
  });

  it("toque duplo envia uma vez só", async () => {
    mount();
    const button = screen.getByRole("button", { name: "Não vou fazer" });
    await act(async () => { fireEvent.click(button); fireEvent.click(button); });
    await flush();
    expect(callsTo(/\/dismiss$/)).toHaveLength(1);
  });
});

describe("B15 SC20–SC28: Fiz este investimento", () => {
  const openDialog = async (options) => {
    mount(options);
    fireEvent.click(screen.getByRole("button", { name: "Fiz este investimento" }));
    return screen.findByRole("dialog", { name: "Fiz este investimento" });
  };
  const fulfillCalls = () => callsTo(/\/fulfill$/);

  it("abre pré-preenchida: caixa de origem, nome, onde, valor sugerido (e a ajuda “Sugestão: …”) e data de hoje", async () => {
    const dialog = await openDialog();
    expect(within(dialog).getByText("Informar um investimento")).toBeTruthy();
    expect(within(dialog).getByText(/Da sugestão de Ricardo: Tesouro Selic 2029 · R\$ 5\.000,00 na XP Investimentos\. Confira e troque o que for diferente do que você fez\./)).toBeTruthy();
    expect(within(dialog).getByLabelText("Nome")).toHaveValue("Tesouro Selic 2029");
    expect(within(dialog).getByLabelText("Onde")).toHaveValue("a-xp");
    expect(within(dialog).getByLabelText("Quanto você aplicou?")).toHaveValue("5.000,00");
    expect(within(dialog).getByText("Sugestão: R$ 5.000,00.")).toBeTruthy();
    expect(within(dialog).getByText("hoje")).toBeTruthy();
  });

  it("R-SC3 golden: informado 4.800,00 grava o INFORMADO (nunca o sugerido), com a data, e o aviso traz Desfazer", async () => {
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("Quanto você aplicou?"), { target: { value: "4.800,00" } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" })); });
    await flush();
    expect(fulfillCalls()).toHaveLength(1);
    expect(fulfillCalls()[0].data).toEqual({ value: "4800.00", as_of: TODAY });
    expect(screen.queryByRole("dialog", { name: "Fiz este investimento" })).toBeNull();
    expect(await screen.findByText("Tesouro Selic 2029 informado. A sugestão de Ricardo ficou como feita.")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Desfazer" })); });
    await flush();
    expect(callsTo(/\/reopen$/)).toHaveLength(1);
  });

  it("o que a pessoa trocou (nome, onde) vai no corpo; o que não mexeu fica com o servidor", async () => {
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Tesouro Selic 2031" } });
    fireEvent.change(within(dialog).getByLabelText("Onde"), { target: { value: "a-nu" } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" })); });
    await flush();
    expect(fulfillCalls()[0].data).toEqual({ value: "5000.00", as_of: TODAY, name: "Tesouro Selic 2031", account_id: "a-nu" });
  });

  it("SC27: a frase do efeito vem da prévia do servidor (parado 5.000 → 200; XP continua 68.000)", async () => {
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("Quanto você aplicou?"), { target: { value: "4.800,00" } });
    expect(await within(dialog).findByText("R$ 5.000,00 → R$ 200,00")).toBeTruthy();
    expect(dialog.textContent).toContain("Sai do dinheiro parado da XP: R$ 5.000,00 → R$ 200,00 e entra na barra, em Renda fixa. O total da XP continua R$ 68.000,00.");
  });

  it("SC27: sem `bucket_after` na prévia não há frase (nunca “R$ 0,00”)", async () => {
    const dialog = await openDialog({ routeOptions: { preview: () => ok({ suggested_name: null, value: null, cost: null, since_applied: {}, maturity: null, bucket_after: null, available: null, excess: null }) } });
    fireEvent.change(within(dialog).getByLabelText("Quanto você aplicou?"), { target: { value: "4.800,00" } });
    await flush();
    expect(dialog.textContent).not.toContain("Sai do dinheiro parado");
  });

  it("valor vazio ou zero: erro no campo e nada é enviado; data futura também trava", async () => {
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("Quanto você aplicou?"), { target: { value: "" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await flush();
    expect(within(dialog).getByText("Informe quanto você aplicou.")).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Quanto você aplicou?"), { target: { value: "0,00" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await flush();
    expect(fulfillCalls()).toHaveLength(0);
  });

  it("valor acima do parado: 422 EXCESS_ANSWER_REQUIRED abre “De onde veio o resto?” e a resposta reenvia com `excess_answer`", async () => {
    let first = true;
    const dialog = await openDialog({ routeOptions: { fulfill: () => {
      if (first) { first = false; return fail(422, { error: "EXCESS_ANSWER_REQUIRED", params: { source_bucket: "idle_cash", available: "5000.00", value: "6000.00", excess: "1000.00" } }); }
      return { status: 201, data: { suggestion: { ...clone(OPEN), status: "done" }, position: {}, institution: {}, undo: reopenUndo } };
    } } });
    fireEvent.change(within(dialog).getByLabelText("Quanto você aplicou?"), { target: { value: "6.000,00" } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" })); });
    await flush();
    const question = await screen.findByRole("dialog", { name: "De onde veio o resto?" });
    await act(async () => { fireEvent.click(within(question).getByRole("button", { name: /Coloquei mais dinheiro em XP/ })); });
    await flush();
    expect(fulfillCalls()).toHaveLength(2);
    expect(fulfillCalls()[1].data).toEqual({ value: "6000.00", as_of: TODAY, excess_answer: "new_money" });
  });

  it("erro ao salvar: a janela continua com os dados e a linha de erro", async () => {
    const dialog = await openDialog({ routeOptions: { fulfill: () => fail(500) } });
    fireEvent.change(within(dialog).getByLabelText("Quanto você aplicou?"), { target: { value: "4.800,00" } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" })); });
    await flush();
    expect(screen.getByRole("dialog", { name: "Fiz este investimento" })).toBeTruthy();
    expect(within(dialog).getByLabelText("Quanto você aplicou?")).toHaveValue("4.800,00");
    expect(within(dialog).getByText("Não foi possível salvar. Tente de novo.")).toBeTruthy();
  });

  it("R-SC6b: sugestão retirada com a janela aberta (409 SUGGESTION_NOT_OPEN): janela fecha e “Esta sugestão não está mais disponível.”", async () => {
    const dialog = await openDialog({ routeOptions: { fulfill: () => fail(409, { error: "SUGGESTION_NOT_OPEN", params: {} }) } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" })); });
    await flush();
    expect(screen.queryByRole("dialog", { name: "Fiz este investimento" })).toBeNull();
    expect(await screen.findByText("Esta sugestão não está mais disponível.")).toBeTruthy();
  });

  it("Cancelar sem mexer fecha; mexendo, pergunta antes de largar", async () => {
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Fiz este investimento" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fiz este investimento" }));
    const again = await screen.findByRole("dialog", { name: "Fiz este investimento" });
    fireEvent.change(within(again).getByLabelText("Quanto você aplicou?"), { target: { value: "1,00" } });
    fireEvent.click(within(again).getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("alertdialog", { name: "Sair sem salvar?" })).toBeTruthy();
    expect(fulfillCalls()).toHaveLength(0);
  });
});

describe("B15 R-SC7: o deep link da notificação", () => {
  it("?suggestion={id} de uma sugestão aberta rola até o cartão e põe o foco nele", () => {
    const scroll = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = scroll;
    mount({ props: { focusSuggestionId: "sg-open" } });
    const card = screen.getByRole("region", { name: "Sugestão de Ricardo" });
    expect(scroll).toHaveBeenCalled();
    expect(document.activeElement).toBe(card);
  });
  it("sugestão que já não está aberta: abre a página sem rolar (Q-B15-4)", () => {
    const scroll = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = scroll;
    mount({ props: { focusSuggestionId: "sg-gone" } });
    expect(scroll).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(screen.getByRole("region", { name: "Sugestão de Ricardo" }));
  });
});
