// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClientViewContext } from "../../../clientView/clientViewContext.js";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { installHttp, ok, fail } from "../../model/__tests__/portfolioHttpDouble.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { ConsultantSuggestionsList } from "../ConsultantSuggestionsList.jsx";
import { INSTITUTIONS, LIST, ORG, TODAY, clone, flush, undoOf } from "./suggestionKit.jsx";

let http;
afterEach(async () => { http?.uninstall(); http = null; clearPortfolioNotice(); clearRequestMemory(); await flush(); cleanup(); });

const CLIENT = { isClientView: true, clientName: "Camila Andrade", clientFirstName: "Camila", organizationId: ORG };

function install({ rows = LIST, withdraw = null, restore = null } = {}) {
  let current = clone(rows);
  http = installHttp([
    { method: "GET", match: /^\/investments\/suggestions$/, reply: () => ok(clone(current)) },
    { method: "DELETE", match: /^\/investments\/suggestions\/sg-open$/, reply: withdraw ?? (() => { current = current.filter((c) => c.suggestion_id !== "sg-open"); return ok({ suggestion_id: "sg-open", deleted: true, undo: undoOf("POST", "/v1/investments/suggestions/sg-open/restore") }); }) },
    { method: "POST", match: /^\/investments\/suggestions\/sg-open\/restore$/, reply: restore ?? (() => { current = clone(rows); return ok({ suggestion: current[0] }); }) },
    { method: "GET", match: /^\/investments$/, reply: () => ok({ today: TODAY, institutions: INSTITUTIONS, suggestions: [] }) },
    { method: "POST", match: /^\/investments\/suggestions\/preview/, reply: () => ok({ card: clone(LIST[0]), legal_line_preview: LIST[0].legal_line }) },
  ]);
  return http;
}
function mount(props = {}) {
  return render(
    <ClientViewContext.Provider value={CLIENT}>
      <ConsultantSuggestionsList organizationId={ORG} clientName="Camila Andrade" today={TODAY} narrow={false} open={false} onOpenChange={() => {}} {...props} />
    </ClientViewContext.Provider>,
  );
}
/** O cabeçalho aparece enquanto a lista carrega: espera as linhas chegarem. */
const loaded = async () => {
  await screen.findByText("Suas sugestões para a Camila");
  await waitFor(() => expect(document.querySelectorAll("[data-suggestion-row]").length).toBeGreaterThan(0));
};
const rowOf = (name, nth = 0) => screen.getAllByText(name)[nth].closest("[data-suggestion-row]");

describe("B13 AI12–AI15: a lista do consultor", () => {
  it("cabeçalho com o nome da cliente e o botão; linhas na ordem abertas primeiro (Q-B13-6)", async () => {
    install({ rows: [...clone(LIST)].reverse() });
    mount();
    await loaded();
    expect(screen.getByText("Suas sugestões para a Camila")).toBeTruthy();
    expect(screen.getByText("ficam fora do total e do quanto rendeu até a Camila dizer que fez")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sugerir investimento" })).toBeTruthy();
    const rows = Array.from(document.querySelectorAll("[data-suggestion-row]")).map((r) => r.getAttribute("data-suggestion-row"));
    expect(rows).toEqual(["sg-open", "sg-done", "sg-dismissed"]);
  });

  it("os três textos de situação (R-AI8, golden R-S10) e as etiquetas aberta/feita/dispensada", async () => {
    install();
    mount();
    await loaded();
    expect(within(rowOf("Tesouro Selic 2029", 0)).getByText("enviada em 15/12 · Camila ainda não respondeu")).toBeTruthy();
    expect(within(rowOf("Tesouro Selic 2029", 0)).getByText("aberta")).toBeTruthy();
    expect(within(rowOf("Tesouro Selic 2029", 1)).getByText("a Camila informou R$ 4.800,00 em 15/12")).toBeTruthy();
    expect(within(rowOf("Tesouro Selic 2029", 1)).getByText("feita")).toBeTruthy();
    expect(within(rowOf("CDB Inter 120% do CDI")).getByText("enviada em 01/12 · dispensada em 08/12")).toBeTruthy();
    expect(within(rowOf("CDB Inter 120% do CDI")).getByText("dispensada")).toBeTruthy();
    expect(within(rowOf("CDB Inter 120% do CDI")).getByText("na Inter")).toBeTruthy();
    expect(within(rowOf("Tesouro Selic 2029", 0)).getByText("na XP Investimentos")).toBeTruthy();
  });

  it("a feita mostra o valor sugerido na coluna (R$ 5.000,00) e o informado só no texto (4.800,00)", async () => {
    install();
    mount();
    await loaded();
    const done = rowOf("Tesouro Selic 2029", 1);
    expect(within(done).getAllByText("R$ 5.000,00")).toHaveLength(1);
    expect(done.textContent).toContain("R$ 4.800,00");
  });

  it("R-S2: nenhum total é lido ou mostrado (a lista é de valores sugeridos, sem soma)", async () => {
    install();
    mount();
    await loaded();
    expect(document.body.textContent).not.toMatch(/R\$ 7\.000,00/); // 5.000 + 2.000 não é somado
  });

  it("“Retirar sugestão” só na linha aberta; nenhum botão de editar", async () => {
    install();
    mount();
    await loaded();
    expect(screen.getAllByRole("button", { name: "Retirar sugestão" })).toHaveLength(1);
    expect(within(rowOf("Tesouro Selic 2029", 0)).getByRole("button", { name: "Retirar sugestão" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /editar/i })).toBeNull();
  });

  it("sem sugestões: só o cabeçalho com o botão", async () => {
    install({ rows: [] });
    mount();
    expect(await screen.findByText("Suas sugestões para a Camila")).toBeTruthy();
    expect(document.querySelectorAll("[data-suggestion-row]")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Sugerir investimento" })).toBeTruthy();
  });

  it("erro só da lista: “Não foi possível carregar as sugestões.” + Tentar de novo refaz só as sugestões", async () => {
    let calls = 0;
    http = installHttp([
      { method: "GET", match: /^\/investments\/suggestions$/, reply: () => (++calls === 1 ? fail(500) : ok(clone(LIST))) },
      { method: "GET", match: /^\/investments$/, reply: () => ok({ today: TODAY, institutions: INSTITUTIONS, suggestions: [] }) },
    ]);
    mount();
    expect(await screen.findByText("Não foi possível carregar as sugestões.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sugerir investimento" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("enviada em 15/12 · Camila ainda não respondeu")).toBeTruthy();
    expect(http.count(/^\/investments$/)).toBe(1);
  });

  it("resposta que não é uma lista (rota desconhecida devolvendo outro corpo): vira o erro da lista, a aba não cai", async () => {
    http = installHttp([
      { method: "GET", match: /^\/investments\/suggestions$/, reply: () => ok({ today: TODAY, institutions: INSTITUTIONS }) },
      { method: "GET", match: /^\/investments$/, reply: () => ok({ today: TODAY, institutions: INSTITUTIONS, suggestions: [] }) },
    ]);
    mount();
    expect(await screen.findByText("Não foi possível carregar as sugestões.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sugerir investimento" })).toBeTruthy();
  });

  it("cada leitura pede a organização da cliente (nunca outra)", async () => {
    install();
    mount();
    await loaded();
    expect(http.calls.filter((c) => /suggestions$/.test(c.path)).every((c) => c.params.organization_id === ORG && c.params.status === "all")).toBe(true);
  });
});

describe("P14: Retirar sugestão depois da janela do Desfazer", () => {
  it("retira (DELETE), a linha sai e o aviso “Sugestão retirada.” tem Desfazer, que chama o restore e devolve a linha", async () => {
    install();
    mount();
    await loaded();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Retirar sugestão" })); });
    await flush();
    expect(http.calls.some((c) => c.method === "DELETE" && c.path === "/investments/suggestions/sg-open")).toBe(true);
    await waitFor(() => expect(document.querySelector("[data-suggestion-row='sg-open']")).toBeNull());
    expect(await screen.findByText("Sugestão retirada.")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Desfazer" })); });
    await flush();
    expect(http.calls.some((c) => c.method === "POST" && c.path === "/investments/suggestions/sg-open/restore")).toBe(true);
    await waitFor(() => expect(document.querySelector("[data-suggestion-row='sg-open']")).toBeTruthy());
  });

  it("409 SUGGESTION_NOT_OPEN (a cliente respondeu no meio): “Esta sugestão já mudou. A lista foi atualizada.” e a lista é relida", async () => {
    install({ withdraw: () => fail(409, { error: "SUGGESTION_NOT_OPEN", params: {} }) });
    mount();
    await loaded();
    const before = http.count(/^\/investments\/suggestions$/);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Retirar sugestão" })); });
    await flush();
    expect(await screen.findByText("Esta sugestão já mudou. A lista foi atualizada.")).toBeTruthy();
    await waitFor(() => expect(http.count(/^\/investments\/suggestions$/)).toBeGreaterThan(before));
  });

  it("403 de papel ao retirar: a linha fica e o aviso é de falha, sem Desfazer", async () => {
    install({ withdraw: () => fail(403, { error: "SUGGESTION_ACTION_NOT_ALLOWED", params: {} }) });
    mount();
    await loaded();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Retirar sugestão" })); });
    await flush();
    expect(document.querySelector("[data-suggestion-row='sg-open']")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
    expect(await screen.findByText(/Não foi possível/)).toBeTruthy();
  });
});

describe("B14: o botão abre o formulário", () => {
  it("“Sugerir investimento” do cabeçalho pede para abrir; `open` mostra a janela com as instituições lidas da cliente", async () => {
    install();
    const onOpenChange = vi.fn();
    const view = mount({ onOpenChange });
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: "Sugerir investimento" }));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    view.rerender(
      <ClientViewContext.Provider value={CLIENT}>
        <ConsultantSuggestionsList organizationId={ORG} clientName="Camila Andrade" today={TODAY} narrow={false} open onOpenChange={onOpenChange} />
      </ClientViewContext.Provider>,
    );
    const dialog = await screen.findByRole("dialog", { name: "Sugerir investimento" });
    await waitFor(() => expect(within(dialog).getByRole("option", { name: "XP Investimentos" })).toBeTruthy());
  });
});
