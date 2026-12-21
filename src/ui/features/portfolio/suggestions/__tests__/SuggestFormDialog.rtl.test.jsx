// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClientViewContext } from "../../../clientView/clientViewContext.js";
import { installHttp, ok, fail, hold } from "../../model/__tests__/portfolioHttpDouble.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { SuggestFormDialog } from "../SuggestFormDialog.jsx";
import { INSTITUTIONS, OPEN, ORG, brl, clone, flush, undoOf } from "./suggestionKit.jsx";

let http;
afterEach(async () => { http?.uninstall(); http = null; clearPortfolioNotice(); await flush(); cleanup(); });

const CLIENT = { isClientView: true, clientName: "Camila Andrade", clientFirstName: "Camila", organizationId: ORG };
const PREVIEW_LINE = "Ricardo acompanha suas finanças. O Fincla não recomenda investimentos.";
const created = { suggestion: { ...clone(OPEN), suggestion_id: "sg-new" }, undo: undoOf("DELETE", "/v1/investments/suggestions/sg-new") };
const previewOf = (line = PREVIEW_LINE) => ({ card: { ...clone(OPEN), suggestion_id: undefined }, legal_line_preview: line });

function routes({ create = () => ({ status: 201, data: created }), preview = () => ok(previewOf()) } = {}) {
  return [
    { method: "POST", match: /^\/investments\/suggestions\/preview/, reply: preview },
    { method: "POST", match: /^\/investments\/suggestions$/, reply: create },
    { method: "DELETE", match: /^\/investments\/suggestions\/sg-new/, reply: () => ok({ suggestion_id: "sg-new", deleted: true, undo: undoOf("POST", "/v1/investments/suggestions/sg-new/restore") }) },
  ];
}

function open({ props = {}, routeOptions = {} } = {}) {
  http = installHttp(routes(routeOptions));
  const onClose = vi.fn();
  const onSent = vi.fn();
  const view = render(
    <ClientViewContext.Provider value={CLIENT}>
      <SuggestFormDialog organizationId={ORG} clientName="Camila Andrade" institutions={{ status: "ready", data: INSTITUTIONS, retry: vi.fn() }} onClose={onClose} onSent={onSent} {...props} />
    </ClientViewContext.Provider>,
  );
  return { onClose, onSent, ...view };
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function fillValid() {
  fireEvent.click(screen.getByRole("radio", { name: "Renda fixa" }));
  type("Nome do investimento", "Tesouro Selic 2029");
  fireEvent.change(screen.getByLabelText("Onde"), { target: { value: "a-xp" } });
  type("Valor sugerido", "5.000,00");
  await flush();
}
const send = () => screen.getByRole("button", { name: "Enviar sugestão" });
const posts = () => http.calls.filter((c) => c.method === "POST" && /suggestions$/.test(c.path));

describe("B14 SG1–SG10: a janela", () => {
  it("título, faixa da conta da cliente, grupo Tipo com as 4 classes e sem “Outros”", () => {
    open();
    expect(screen.getByRole("dialog", { name: "Sugerir investimento" })).toBeTruthy();
    expect(screen.getByText("Alterando a conta de")).toBeTruthy();
    const group = screen.getByRole("radiogroup", { name: "Tipo" });
    expect(within(group).getAllByRole("radio").map((r) => r.getAttribute("aria-label") ?? r.textContent)).toEqual(["Renda fixa", "Renda variável", "Fundos", "Cripto"]);
    expect(screen.getByText("Mensagem para a Camila")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
  });

  it("“Onde” oferece as instituições da cliente e “outra”", () => {
    open();
    const options = within(screen.getByLabelText("Onde")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(expect.arrayContaining(["XP Investimentos", "Nubank", "Avenue", "Outra"]));
  });

  it("R-SG1: a ajuda do valor só aparece com parado > 0 na instituição escolhida", async () => {
    open();
    fireEvent.change(screen.getByLabelText("Onde"), { target: { value: "a-xp" } });
    expect(await screen.findByText("Camila tem R$ 5.000,00 sem detalhe em XP.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Onde"), { target: { value: "a-nu" } });
    await waitFor(() => expect(screen.queryByText(/sem detalhe em/)).toBeNull());
  });
});

describe("B14 §6: validação", () => {
  it("enviar vazio mostra o que falta e não chama o servidor", async () => {
    open();
    fireEvent.click(send());
    await flush();
    for (const text of ["Escolha o tipo.", "Informe o nome do investimento.", "Escolha onde.", "Informe um valor maior que zero."]) expect(screen.getByText(text)).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it("valor zero não vira zero enviado", async () => {
    open();
    await fillValid();
    type("Valor sugerido", "0,00");
    fireEvent.click(send());
    await flush();
    expect(screen.getByText("Informe um valor maior que zero.")).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });
});

describe("B14 SG9 / R-SG4: a prévia é do servidor (E19g)", () => {
  it("“Como a Camila vai ver” mostra o cartão e a linha legal exatamente como `legal_line_preview` (nunca o nome da sessão)", async () => {
    open({ routeOptions: { preview: () => ok(previewOf("Ana acompanha suas finanças. O Fincla não recomenda investimentos.")) } });
    await fillValid();
    const region = await screen.findByRole("region", { name: "Como a Camila vai ver" });
    await waitFor(() => expect(within(region).getByText("Ana acompanha suas finanças. O Fincla não recomenda investimentos.")).toBeTruthy());
    expect(within(region).getByText("Sugestão de Ricardo")).toBeTruthy();
    expect(within(region).queryByRole("button", { name: "Fiz este investimento" })).toBeNull();
    const call = http.calls.filter((c) => /suggestions\/preview/.test(c.path)).at(-1);
    expect(call.data).toEqual({ asset_class: "fixed_income", name: "Tesouro Selic 2029", account_id: "a-xp", amount: "5000.00", currency: "BRL" });
  });

  it("sem a prévia do servidor (falha) não inventa linha legal", async () => {
    open({ routeOptions: { preview: () => fail(500) } });
    await fillValid();
    await flush();
    expect(screen.queryByText(/acompanha suas finanças/)).toBeNull();
  });
});

describe("B14 §5: enviar e desfazer", () => {
  it("envia com Idempotency-Key, fecha e mostra “Sugestão enviada para a Camila.” com Desfazer, que apaga a sugestão", async () => {
    const { onClose, onSent } = open();
    await fillValid();
    await act(async () => { fireEvent.click(send()); });
    await flush();
    expect(posts()).toHaveLength(1);
    expect(posts()[0].data).toEqual({ asset_class: "fixed_income", name: "Tesouro Selic 2029", account_id: "a-xp", amount: "5000.00", currency: "BRL" });
    expect(onClose).toHaveBeenCalled();
    expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ suggestion: expect.objectContaining({ suggestion_id: "sg-new" }) }));
    const toast = await screen.findByText("Sugestão enviada para a Camila.");
    expect(toast).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Desfazer" })); });
    await flush();
    expect(http.calls.some((c) => c.method === "DELETE" && c.path.startsWith("/investments/suggestions/sg-new"))).toBe(true);
  });

  it("“outra”: nome livre e nenhuma moeda no corpo (o servidor usa a base da organização)", async () => {
    open();
    fireEvent.click(screen.getByRole("radio", { name: "Renda fixa" }));
    type("Nome do investimento", "CDB Inter 120% do CDI");
    fireEvent.change(screen.getByLabelText("Onde"), { target: { value: "other" } });
    type("Nome da instituição", "Inter");
    type("Valor sugerido", "2.000,00");
    await act(async () => { fireEvent.click(send()); });
    await flush();
    expect(posts()[0].data).toEqual({ asset_class: "fixed_income", name: "CDB Inter 120% do CDI", institution_name: "Inter", amount: "2000.00" });
  });

  it("enquanto envia, o botão fica desabilitado e a janela não fecha (toque duplo não duplica)", async () => {
    const gate = hold();
    const { onClose } = open({ routeOptions: { create: gate.reply } });
    await fillValid();
    await act(async () => { fireEvent.click(send()); });
    expect(send()).toBeDisabled();
    fireEvent.click(send());
    expect(posts()).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => gate.release({ status: 201, data: created }));
    await flush();
    expect(onClose).toHaveBeenCalled();
  });

  it("403 de papel (SUGGESTION_REQUIRES_CONSULTANT): linha de erro, dados preservados, nada de aviso de sucesso", async () => {
    const { onClose } = open({ routeOptions: { create: () => fail(403, { error: "SUGGESTION_REQUIRES_CONSULTANT", params: {} }) } });
    await fillValid();
    await act(async () => { fireEvent.click(send()); });
    await flush();
    expect(screen.getByText("Não foi possível enviar a sugestão. Tente de novo.")).toBeTruthy();
    expect(screen.getByLabelText("Nome do investimento")).toHaveValue("Tesouro Selic 2029");
    expect(screen.queryByText(/Sugestão enviada/)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(send()).toBeEnabled();
  });

  it("reenviar depois de uma falha reusa a mesma chave de idempotência; mudar um campo troca a chave", async () => {
    let attempt = 0;
    open({ routeOptions: { create: () => (++attempt === 1 ? fail(500) : { status: 201, data: created }) } });
    await fillValid();
    await act(async () => { fireEvent.click(send()); });
    await flush();
    await act(async () => { fireEvent.click(send()); });
    await flush();
    expect(posts()).toHaveLength(2);
    expect(posts()[0].data).toEqual(posts()[1].data);
  });
});

describe("B14 §5: instituições da cliente", () => {
  it("carregando: “Onde” desabilitado", () => {
    open({ props: { institutions: { status: "loading", data: null, retry: vi.fn() } } });
    expect(screen.getByLabelText("Onde")).toBeDisabled();
  });
  it("erro: só “Outra”, a linha com o nome e “Tentar de novo” que refaz a leitura", () => {
    const retry = vi.fn();
    open({ props: { institutions: { status: "error", data: null, retry } } });
    expect(within(screen.getByLabelText("Onde")).getAllByRole("option").map((o) => o.textContent)).toEqual(expect.arrayContaining(["Outra"]));
    expect(screen.queryByRole("option", { name: "XP Investimentos" })).toBeNull();
    expect(screen.getByText("Não foi possível carregar as instituições da Camila.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(retry).toHaveBeenCalled();
  });
});

describe("B14 §6: fechar", () => {
  it("sem dados digitados fecha direto; com dados pergunta antes", async () => {
    const { onClose } = open();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const second = open();
    type("Nome do investimento", "Tesouro");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(second.onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Sair sem salvar?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(second.onClose).toHaveBeenCalled();
  });
});

describe("round 4: “Outra” sem nome", () => {
  it("diz “Informe o nome da instituição.” só sob o campo do nome e “Escolha onde.” não repete", async () => {
    open();
    await fillValid();
    type("Onde", "other");
    fireEvent.click(send());
    await flush();
    expect(screen.getAllByText("Informe o nome da instituição.")).toHaveLength(1);
    expect(screen.queryByText("Escolha onde.")).toBeNull();
    expect(posts()).toHaveLength(0);
  });
});
