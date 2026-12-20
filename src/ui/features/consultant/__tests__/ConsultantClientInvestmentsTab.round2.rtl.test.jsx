// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import base from "../../../../api/__fixtures__/investments/investments_portfolio_base.json";
import xp from "../../../../api/__fixtures__/investments/investments_institution_xp.json";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { fail, installHttp, ok } from "../../portfolio/model/__tests__/portfolioHttpDouble.js";
import { cdb } from "../../portfolio/detail/__tests__/detailFixtures.js";
import { positionDetail } from "../../portfolio/create/__tests__/harness.js";
import { clearPortfolioNotice } from "../../portfolio/shared/portfolioNotice.jsx";
import { ACCESS_LOST_MESSAGE } from "../../clientView/viewedAccount.js";
import { ConsultantClientInvestmentsTab, parseInvestmentsPath } from "../ConsultantClientInvestmentsTab.jsx";

const clone = (x) => JSON.parse(JSON.stringify(x));
const ORG = "org-camila";
const XP_ID = base.institutions.find((i) => i.name === "XP Investimentos").account_id;
const POS = "<id:5>";
const CDB = "CDB XP 110% do CDI";

let http;
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
beforeEach(() => clearRequestMemory());
afterEach(async () => { http?.uninstall(); http = null; clearPortfolioNotice(); clearRequestMemory(); await flush(); cleanup(); });

const e1 = (data = clone(base)) => ({ method: "GET", match: /^\/investments$/, reply: () => ok(data) });
const inst = { method: "GET", match: /^\/investments\/institutions\//, reply: () => ok(xp) };
const detail = { method: "GET", match: /^\/investments\/positions\/[^/]+$/, reply: (c) => ok(positionDetail({ account_id: XP_ID, position_id: decodeURIComponent(c.path.split("/").pop()) })) };
const suggestions = { method: "GET", match: /^\/investments\/institution-suggestions/, reply: () => ok([]) };
const org = { method: "GET", match: /^\/organizations\/[^/]+$/, reply: () => ok({ base_currency: "BRL" }) };
const mount = (props = {}) => render(<ConsultantClientInvestmentsTab organizationId={ORG} clientName="Camila Andrade" today="2026-12-15" {...props} />);

async function openPosition() {
  fireEvent.click(await screen.findByText("XP Investimentos"));
  fireEvent.click(await screen.findByText(CDB));
}

describe("1. Editar abre o formulário preenchido", () => {
  it("Editar na posição pré-preenche e salvar faz PATCH, nunca POST", async () => {
    let body;
    http = installHttp([e1(), inst, detail, suggestions, org, { method: "PATCH", match: /^\/investments\/positions\//, reply: (c) => { body = c.data; return ok({ position: positionDetail({ name: "CDB novo", position_id: POS }), undo: null }); } }]);
    mount();
    await openPosition();
    fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
    const name = await screen.findByLabelText("Nome");
    expect(name).toHaveValue(CDB);
    fireEvent.change(name, { target: { value: "CDB novo" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(body).toEqual({ name: "CDB novo" }));
    expect(http.calls.some((c) => c.method === "POST" && /positions|institutions/.test(c.path))).toBe(false);
  });

  it("parseInvestmentsPath junta o search ao caminho", () => {
    expect(parseInvestmentsPath("/investments/new/complete", { edit: "p1" })).toMatchObject({ view: "create", mode: "complete", editId: "p1" });
  });
});

describe("2. celular: voltar e cancelar dentro da aba", () => {
  const top = () => screen.getByTestId("consultant-tab-top");

  it("conferência do lote: Voltar e Cancelar levam à lista", async () => {
    http = installHttp([e1(), { method: "GET", match: /^\/investments\/checks\/draft/, reply: () => ok({ today: "2026-12-15", client_first_name: "Camila", rows: [{ account_id: XP_ID, name: "XP Investimentos", short_name: "XP", currency: "BRL", last_check: null, stale: false, stale_alert: null, question_since: null, prefill: null, pending_answers: [] }] }) }]);
    mount({ narrow: true });
    await screen.findByText("XP Investimentos");
    fireEvent.click(screen.getByRole("button", { name: "Conferir valores" }));
    await screen.findByTestId("consultant-tab-top");
    expect(within(top()).getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
    fireEvent.click(within(top()).getByRole("button", { name: "Cancelar" }));
    await screen.findByText("Por instituição");
    expect(screen.queryByTestId("consultant-tab-top")).toBeNull();
  });

  it("posição: voltar, Editar e Excluir no topo da aba", async () => {
    http = installHttp([e1(), inst, detail, suggestions, org]);
    mount({ narrow: true });
    await openPosition();
    await screen.findByTestId("consultant-tab-top");
    const bar = within(top());
    expect(top().textContent).toContain("‹");
    expect(bar.getByRole("button", { name: "Excluir" })).toBeInTheDocument();
    fireEvent.click(bar.getByRole("button", { name: "Editar" }));
    expect(await screen.findByLabelText("Nome")).toHaveValue(CDB);
  });

  it("cadastro: Cancelar no topo fecha", async () => {
    http = installHttp([e1(), suggestions, org]);
    mount({ narrow: true });
    await screen.findByText("XP Investimentos");
    fireEvent.click(screen.getByRole("button", { name: "+ Informar" }));
    await screen.findByTestId("consultant-tab-top");
    fireEvent.click(within(top()).getByRole("button", { name: "Cancelar" }));
    await screen.findByText("Por instituição");
  });
});

describe("4. + Informar um investimento no detalhe da instituição", () => {
  it("abre o cadastro rápido com a instituição, não o “O que tem aqui?”", async () => {
    http = installHttp([e1(), { ...inst, reply: () => ok({ ...clone(xp), positions: [] }) }, suggestions, org]);
    mount();
    fireEvent.click(await screen.findByText("XP Investimentos"));
    fireEvent.click(await screen.findByRole("button", { name: /Informar um investimento/ }));
    await waitFor(() => expect(document.querySelector("[data-page='investment-create']")).not.toBeNull());
    expect(document.querySelector("[data-page='investment-create']").getAttribute("data-mode")).toBe("quick");
    expect(document.querySelector("[data-page='idle-declaration']")).toBeNull();
  });

  it("parse: quick com account e from", () => {
    expect(parseInvestmentsPath(`/investments/new/quick?account=${XP_ID}&from=account`)).toMatchObject({ view: "create", mode: "quick", accountId: XP_ID, from: "account" });
  });
});

describe("5. caminho desconhecido", () => {
  it("não vira “lista” em silêncio", () => {
    expect(parseInvestmentsPath("/profile/account")).toBeNull();
  });
});

describe("6. escrita desabilitada sem acesso ou com erro", () => {
  it("403: + Informar, Conferir e Sugerir desabilitados", async () => {
    http = installHttp([{ method: "GET", match: /^\/investments$/, reply: () => fail(403, { error: "FORBIDDEN", params: {} }) }]);
    mount({ onSuggest: () => {} });
    await screen.findByText(ACCESS_LOST_MESSAGE);
    for (const n of ["+ Informar um investimento", "Conferir valores do mês", "Sugerir investimento"]) expect(screen.getByRole("button", { name: n })).toBeDisabled();
  });
  it("erro: desabilitados também", async () => {
    http = installHttp([{ method: "GET", match: /^\/investments$/, reply: () => fail(500) }]);
    mount({ onSuggest: () => {} });
    await screen.findByText(/Não foi possível carregar os investimentos/);
    for (const n of ["+ Informar um investimento", "Conferir valores do mês", "Sugerir investimento"]) expect(screen.getByRole("button", { name: n })).toBeDisabled();
  });
});

describe("7 e 8. textos dos números", () => {
  it("mês em andamento tem rótulo; ano sem resposta não termina em dois-pontos", async () => {
    const data = clone(base);
    data.month_in_progress = { month: "2026-12" };
    http = installHttp([e1(data)]);
    mount();
    await screen.findByText("XP Investimentos");
    const month = document.querySelector("[data-spec='AI6']");
    expect(month.querySelector("span").textContent.trim()).not.toBe("");
    const yearCard = document.querySelector("[data-spec='AI7']");
    expect(yearCard.textContent).not.toMatch(/:\s*$/);
    expect(yearCard.textContent).toMatch(/Camila colocou ou tirou dinheiro\?/);
  });
});

describe("round 3: link “o que avisar ›”", () => {
  it("a aba do consultor não mostra o link (Perfil é da cliente)", async () => {
    const withNotice = { method: "GET", match: /^\/investments\/positions\/[^/]+$/, reply: (c) => ok({ ...clone(cdb()), position_id: decodeURIComponent(c.path.split("/").pop()) }) };
    http = installHttp([e1(), inst, withNotice, suggestions, org]);
    mount();
    await openPosition();
    await screen.findByText(/aviso enviado em 10\/12/);
    expect(screen.queryByRole("button", { name: "o que avisar ›" })).toBeNull();
  });
});

describe("round 4", () => {
  it("N7: no celular, cadastro rápido e Editar mostram a faixa “Alterando a conta de”", async () => {
    http = installHttp([e1(), inst, detail, suggestions, org]);
    mount({ narrow: true });
    await screen.findByText("XP Investimentos");
    fireEvent.click(screen.getByRole("button", { name: "+ Informar" }));
    await screen.findByTestId("create-flow");
    expect(screen.getByTestId("client-account-strip").textContent).toContain("Alterando a conta de Camila Andrade");
    fireEvent.click(within(screen.getByTestId("consultant-tab-top")).getByRole("button", { name: "Cancelar" }));
    await openPosition();
    await screen.findByTestId("consultant-tab-top");
    fireEvent.click(within(screen.getByTestId("consultant-tab-top")).getByRole("button", { name: "Editar" }));
    await screen.findByLabelText("Nome");
    expect(screen.getByTestId("client-account-strip").textContent).toContain("Alterando a conta de Camila Andrade");
  });

  it("N8: o cadastro/edição digitado avisa o relatório (cópia do próprio fluxo); vazio não", async () => {
    http = installHttp([e1(), suggestions, org]);
    const calls = [];
    mount({ narrow: true, onDirtyChange: (dirty, copy) => calls.push([dirty, copy?.title ?? null]) });
    await screen.findByText("XP Investimentos");
    fireEvent.click(screen.getByRole("button", { name: "+ Informar" }));
    const field = await screen.findByLabelText("Instituição");
    expect(calls.filter(([d]) => d)).toHaveLength(0);
    fireEvent.change(field, { target: { value: "Nubank" } });
    await waitFor(() => expect(calls.at(-1)).toEqual([true, "Sair sem cadastrar?"]));
    fireEvent.click(within(screen.getByTestId("consultant-tab-top")).getByRole("button", { name: "Cancelar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
    await waitFor(() => expect(calls.at(-1)[0]).toBe(false));
  });

  it("O4: na voz do consultor a sugestão diz “nas contas de {Nome}”", async () => {
    http = installHttp([e1(), org, { method: "GET", match: /^\/investments\/institution-suggestions/, reply: () => ok([{ source: "account", account_id: "acc-xp", name: "XP Investimentos", kind_hint: "bank_or_broker", hint: "already_in_accounts" }]) }]);
    mount({ narrow: true });
    await screen.findByText("XP Investimentos");
    fireEvent.click(screen.getByRole("button", { name: "+ Informar" }));
    expect(await screen.findByRole("radio", { name: /aparece nas contas de Camila/ })).toBeInTheDocument();
    expect(screen.queryByText(/nas suas contas/)).toBeNull();
  });
});
