// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import base from "../../../../api/__fixtures__/investments/investments_portfolio_base.json";
import xp from "../../../../api/__fixtures__/investments/investments_institution_xp.json";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { fail, hold, installHttp, ok } from "../../portfolio/model/__tests__/portfolioHttpDouble.js";
import { clearPortfolioNotice } from "../../portfolio/shared/portfolioNotice.jsx";
import { ACCESS_LOST_MESSAGE } from "../../clientView/viewedAccount.js";
import { ConsultantClientInvestmentsTab } from "../ConsultantClientInvestmentsTab.jsx";

const clone = (x) => JSON.parse(JSON.stringify(x));
const ORG = "org-camila";
const RICARDO = { kind: "consultant", name: "Ricardo" };
const CONNECTOR = { kind: "connector", name: null, consultant: false };
const EMPTY = { ...clone(base), state: "empty", totals: null, totals_estimated_part: [], last_month: null, month_in_progress: null, year: null, new_money_year: null, classes_by_currency: [], alerts: { active: [], snoozed: { count: 0, next_return_on: null, items: [] } }, detail_invite: null, institutions: [], institution_count: 0 };

function portfolio() {
  const data = clone(base);
  const byName = (n) => data.institutions.find((i) => i.name === n);
  byName("XP Investimentos").last_check.author_label = RICARDO;
  byName("Nubank").last_check.author_label = CONNECTOR;
  return data;
}

let http;
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
beforeEach(() => clearRequestMemory());
afterEach(async () => { http?.uninstall(); http = null; clearPortfolioNotice(); clearRequestMemory(); await flush(); cleanup(); });

const e1 = (reply) => ({ method: "GET", match: /^\/investments$/, reply: typeof reply === "function" ? reply : () => ok(reply) });
const mount = (props = {}) => render(<ConsultantClientInvestmentsTab organizationId={ORG} clientName="Camila Andrade" today="2026-12-15" {...props} />);

describe("B13 §5: estados da aba", () => {
  it("carregando: ações visíveis e desabilitadas, Visto em, esqueleto; nunca o vazio", async () => {
    const gate = hold();
    http = installHttp([e1(gate.reply)]);
    mount();
    expect(screen.getByRole("button", { name: "+ Informar um investimento" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Conferir valores do mês" })).toBeDisabled();
    expect(screen.getByText("Visto em 15/12/2026 · não muda com o período")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Carregando investimentos" })).toBeInTheDocument();
    expect(screen.queryByText(/ainda não informou/)).toBeNull();
    gate.release(ok(portfolio()));
    await screen.findByText("XP Investimentos");
  });

  it("sucesso: números da carteira da cliente, lidos com a organização DELA", async () => {
    http = installHttp([e1(portfolio())]);
    mount();
    await screen.findByText("XP Investimentos");
    expect(http.calls.filter((c) => c.path === "/investments").every((c) => c.params.organization_id === ORG)).toBe(true);
    const invested = document.querySelector("[data-spec='AI5']");
    expect(invested.textContent).toContain("R$ 112.540,00");
    expect(invested.textContent).toContain("R$ 103.100,95");
    expect(invested.textContent).toContain("US$ 1.741,20");
    expect(document.querySelector("[data-spec='AI6']").textContent).toContain("Rendeu em novembro");
    expect(document.querySelector("[data-spec='AI6']").textContent).toContain("1.038,03");
    expect(document.querySelector("[data-spec='AI7']").textContent).toContain("—");
    expect(screen.getByText("Por instituição")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Rendeu em novembro" })).toBeInTheDocument();
  });

  it("avisos aparecem ANTES dos números", async () => {
    http = installHttp([e1(portfolio())]);
    mount();
    await screen.findByText("XP Investimentos");
    const alerts = document.querySelector("[data-spec='AI8']");
    const numbers = document.querySelector("[data-spec='AI4']");
    expect(alerts.textContent).toContain("CDB XP 110% do CDI");
    expect(alerts.compareDocumentPosition(numbers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("autoria na coluna Conferido: consultor e conector sim; a própria cliente (null) nada", async () => {
    http = installHttp([e1(portfolio())]);
    mount();
    await screen.findByText("XP Investimentos");
    const row = (id) => document.querySelector(`[data-institution-row='${id}']`);
    const byName = (n) => base.institutions.find((i) => i.name === n).account_id;
    expect(row(byName("XP Investimentos")).textContent).toContain("conferido por Ricardo");
    expect(row(byName("Nubank")).textContent).toContain("conferido por um assistente de IA conectado");
    expect(row(byName("Brasilprev")).textContent).not.toContain("conferido por");
    expect(row(byName("Brasilprev")).textContent).not.toMatch(/\bpor\b/);
  });

  it("vazio: “Camila ainda não informou investimentos” e as ações continuam", async () => {
    http = installHttp([e1(EMPTY)]);
    mount();
    expect(await screen.findByText("Camila ainda não informou investimentos")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Informar um investimento" })).toBeEnabled();
  });

  it("erro: texto em 3ª pessoa, “Tentar de novo” refaz só a carteira", async () => {
    let n = 0;
    http = installHttp([e1(() => (++n === 1 ? fail(500) : ok(portfolio())))]);
    mount();
    expect(await screen.findByText("Não foi possível carregar os investimentos de Camila.")).toBeInTheDocument();
    expect(screen.queryByText(/ainda não informou/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await screen.findByText("XP Investimentos");
  });

  it("round 4: erro e vínculo revogado deixam “Sugerir investimento” desabilitado; com a carteira lida, habilitado", async () => {
    http = installHttp([e1(() => fail(500))]);
    const first = mount();
    await screen.findByText("Não foi possível carregar os investimentos de Camila.");
    expect(screen.getByRole("button", { name: "Sugerir investimento" })).toBeDisabled();
    first.unmount();
    http.uninstall();
    http = installHttp([e1(() => fail(403, { error: "ACCESS_DENIED", params: {} }))]);
    mount();
    await screen.findByText(ACCESS_LOST_MESSAGE);
    expect(screen.getByRole("button", { name: "Sugerir investimento" })).toBeDisabled();
  });

  it("vínculo revogado (403): a mensagem de produção, sem Tentar de novo, sem dado", async () => {
    http = installHttp([e1(() => fail(403, { error: "ACCESS_DENIED", params: {} }))]);
    mount();
    expect(await screen.findByText(ACCESS_LOST_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(screen.queryByText("XP Investimentos")).toBeNull();
  });

  it("sem cotação: Investido “—” com o total por moeda", async () => {
    const data = portfolio();
    data.totals = { ...data.totals, total: null, consolidation: { target_currency: "BRL", rates: [], unavailable: "quote_unavailable" } };
    http = installHttp([e1(data)]);
    mount();
    await screen.findByText("XP Investimentos");
    const invested = document.querySelector("[data-spec='AI5']");
    expect(invested.textContent).toContain("—");
    expect(invested.textContent).not.toContain("R$ 112.540,00");
    expect(invested.textContent).toContain("R$ 103.100,95");
  });
});

describe("isolamento: troca de cliente", () => {
  it("o cliente B nunca mostra a carteira do A, nem enquanto carrega", async () => {
    const gate = hold();
    const other = clone(portfolio());
    other.institutions = other.institutions.filter((i) => i.name === "Avenue");
    other.institution_count = 1;
    http = installHttp([e1((call) => (call.params.organization_id === ORG ? ok(portfolio()) : gate.reply()))]);
    const view = mount();
    await screen.findByText("XP Investimentos");
    view.rerender(<ConsultantClientInvestmentsTab organizationId="org-bruno" clientName="Bruno Lima" today="2026-12-15" />);
    await flush();
    expect(document.querySelector("[data-institution-row]")).toBeNull();
    expect(screen.queryByText("Brasilprev")).toBeNull();
    expect(screen.getByRole("status", { name: "Carregando investimentos" })).toBeInTheDocument();
    gate.release(ok(other));
    await waitFor(() => expect(document.querySelectorAll("[data-institution-row]")).toHaveLength(1));
    expect(screen.queryByText("XP Investimentos")).toBeNull();
    expect(http.calls.some((c) => c.path === "/investments" && c.params.organization_id === "org-bruno")).toBe(true);
  });

  it("o detalhe aberto do A fecha ao trocar para B", async () => {
    http = installHttp([e1(portfolio()), { method: "GET", match: /^\/investments\/institutions\//, reply: () => ok(xp) }]);
    const view = mount();
    fireEvent.click(await screen.findByText("XP Investimentos"));
    await screen.findByText("Conferências");
    view.rerender(<ConsultantClientInvestmentsTab organizationId="org-bruno" clientName="Bruno Lima" today="2026-12-15" />);
    await flush();
    expect(screen.queryByText("Conferências")).toBeNull();
    expect(document.querySelector("[data-page='consultant-institution']")).toBeNull();
  });
});

describe("celular", () => {
  it("ações “+ Informar” e “Conferir valores”, sem “Sugerir investimento” na barra do topo; meta com autoria", async () => {
    http = installHttp([e1(portfolio())]);
    mount({ narrow: true, onSuggest: () => {} });
    await screen.findByText("XP Investimentos");
    expect(screen.getByRole("button", { name: "+ Informar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Conferir valores" })).toBeInTheDocument();
    // T10: no celular o botão fica na seção “Suas sugestões” (AI12), nunca na barra de ações do topo.
    const actions = document.querySelector("[data-page='consultant-investments']").firstElementChild;
    expect(within(actions).queryByRole("button", { name: "Sugerir investimento" })).toBeNull();
    const xpRow = document.querySelector(`[data-institution-row='${base.institutions.find((i) => i.name === "XP Investimentos").account_id}']`);
    expect(xpRow.textContent).toContain("conferido em 30/11 · por Ricardo");
  });
});

describe("gravação pelo consultor", () => {
  const XP_ID = base.institutions.find((i) => i.name === "XP Investimentos").account_id;
  const draft = { today: "2026-12-15", client_first_name: "Camila", rows: [{ account_id: XP_ID, name: "XP Investimentos", short_name: "XP", currency: "BRL", last_check: { checked_on: "2026-11-30", value: { amount: "67000.00", currency: "BRL" } }, stale: false, stale_alert: null, question_since: "2026-11-30", prefill: null, pending_answers: [] }] };
  const preview = { rows: [{ account_id: XP_ID, complete: true, gain: { amount: "384.20", currency: "BRL" }, percent: "0.57", reason: null, warnings: [] }], complete_count: 1, total_count: 1, gain_by_currency: [], value_of_complete_by_currency: [] };

  it("Conferir valor abre com a faixa e a voz do consultor; salvar grava e a linha sai “conferido por Ricardo”", async () => {
    let saved = false;
    http = installHttp([
      e1(() => { const d = portfolio(); if (saved) d.institutions.find((i) => i.name === "XP Investimentos").last_check.author_label = RICARDO; else d.institutions.find((i) => i.name === "XP Investimentos").last_check.author_label = null; return ok(d); }),
      { method: "GET", match: /^\/investments\/institutions\//, reply: () => ok(xp) },
      { method: "GET", match: /^\/investments\/checks\/draft/, reply: () => ok(draft) },
      { method: "POST", match: /^\/investments\/checks\/preview/, reply: () => ok(preview) },
      { method: "POST", match: /^\/investments\/checks$/, reply: () => { saved = true; return { status: 201, data: { batch_id: "b-1", saved_count: 1, checks: [{ check_id: "c-1", account_id: XP_ID }], institutions: [], totals: {}, undo: { method: "POST", path: "/v1/investments/checks/batches/b-1/undo", body: null } } }; } },
    ]);
    mount();
    const xpRowBefore = await screen.findByText("XP Investimentos");
    expect(xpRowBefore.closest("[data-institution-row]").textContent).not.toContain("conferido por");
    fireEvent.click(xpRowBefore);
    await screen.findByText("Conferências");
    fireEvent.click(screen.getAllByRole("button", { name: "Conferir valor" })[0]);
    const value = await screen.findByLabelText("Valor de hoje");
    expect(screen.getByTestId("client-account-strip").textContent).toContain("Alterando a conta de Camila Andrade");
    expect(screen.getByText(/Camila colocou ou tirou dinheiro daqui desde 30\/11\?/)).toBeInTheDocument();
    fireEvent.change(value, { target: { value: "68.384,20" } });
    fireEvent.click(await screen.findByRole("button", { name: /^(Não mexeu)$/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(saved).toBe(true));
    const post = http.calls.filter((c) => c.method === "POST" && /checks$/.test(c.path)).at(-1);
    expect(post.params.organization_id).toBe(ORG);
    expect(JSON.stringify(post.data)).not.toMatch(/author|recorded_by/);
    await waitFor(() => expect(screen.queryByLabelText("Valor de hoje")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /Investimentos/ }));
    await waitFor(() => expect(within(screen.getByText("XP Investimentos").closest("[data-institution-row]")).getByText("conferido por Ricardo")).toBeInTheDocument());
  });

  it("toda janela que grava leva a faixa: cadastro rápido e conferência do lote", async () => {
    http = installHttp([e1(portfolio()), { method: "GET", match: /^\/investments\/institution-suggestions/, reply: () => ok([]) }, { method: "GET", match: /^\/investments\/checks\/draft/, reply: () => ok({ ...draft, rows: draft.rows }) }]);
    mount();
    await screen.findByText("XP Investimentos");
    fireEvent.click(screen.getByRole("button", { name: "+ Informar um investimento" }));
    await waitFor(() => expect(screen.getAllByTestId("client-account-strip").length).toBeGreaterThan(0));
    expect(screen.getAllByTestId("client-account-strip")[0].textContent).toContain("Alterando a conta de Camila Andrade");
    cleanup();
    mount();
    await screen.findByText("XP Investimentos");
    fireEvent.click(screen.getByRole("button", { name: "Conferir valores do mês" }));
    await waitFor(() => expect(screen.getAllByTestId("client-account-strip").length).toBeGreaterThan(0));
  });
});
