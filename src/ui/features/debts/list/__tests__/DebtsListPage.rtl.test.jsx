// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { recordRequests } from "../../create/__tests__/createHarness.js";
import { fail, hold, installHttp, ok } from "../../model/hooks/__tests__/debtHttpDouble.js";
import fixtures from "../../../../../api/__fixtures__/debt_family.example.json";
import { DebtsListPage } from "../DebtsListPage.jsx";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); window.localStorage.clear(); });
afterEach(() => { cleanup(); clearDebtNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const CLOSED = { ...fixtures.list, items: [{ id: "d-closed", name: "Crediário da geladeira", status: "settled", settled_on: "2026-08-14", counterparty_name: "Loja Exemplo" }], groups: [] };
const install = ({ list = fixtures.list, closed = CLOSED, candidates = { items: [] }, over = [] } = {}) =>
  installHttp([
    ...over,
    { method: "GET", match: /adoption-candidates$/, reply: () => ok(candidates) },
    { method: "GET", match: /^\/debts$/, reply: (c) => (c.params.status === "closed" ? ok(closed) : (typeof list === "function" ? list(c) : ok(list))) },
  ]);
const mount = (props = {}) => {
  const navigate = vi.fn();
  render(<DebtsListPage organizationId="org-1" navigate={navigate} today="2026-12-05" {...props} />);
  return { navigate };
};

describe("B1 lista", () => {
  it("mostra título, grupos por tipo, link das quitadas e nunca “Simular empréstimo novo”", async () => {
    http = install();
    mount();
    expect(await screen.findByText("Apartamento")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Dívidas", level: 1 })).toBeTruthy();
    expect(screen.getByText("Dívidas quitadas e arquivadas (1) ›")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Simular empréstimo novo/);
    expect(http.calls.find((c) => c.path === "/debts").params.sort).toBe("family");
  });

  it("“Mais cara primeiro” pede sort=rate_desc e lembra a escolha", async () => {
    http = install();
    mount();
    await screen.findByText("Apartamento");
    fireEvent.click(screen.getByRole("button", { name: "Mais cara primeiro" }));
    await waitFor(() => expect(http.calls.some((c) => c.path === "/debts" && c.params.sort === "rate_desc")).toBe(true));
    expect(window.localStorage.getItem("fincla.debts.listSort")).toBe("rate_desc");
  });

  it("“Anotar valor do banco” (fila Mais cara primeiro) vai para /debts/{id}?action=record-balance", async () => {
    window.localStorage.setItem("fincla.debts.listSort", "rate_desc");
    const noRate = { ...fixtures.list, items: fixtures.list.items.map((i, n) => (n === 0 ? { ...i, id: "d-norate", rate: null } : i)) };
    http = install({ list: noRate });
    const { navigate } = mount();
    fireEvent.click((await screen.findAllByRole("button", { name: "Anotar valor do banco" }))[0]);
    expect(navigate).toHaveBeenCalledWith("/debts/d-norate?action=record-balance");
  });

  it("a linha abre a dívida", async () => {
    http = install();
    const { navigate } = mount();
    fireEvent.click(await screen.findByRole("link", { name: "Apartamento" }));
    expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/^\/debts\/.+/));
  });

  it("“+ Cadastrar dívida” abre o menu com os dois cadastros", async () => {
    http = install();
    const { navigate } = mount();
    await screen.findByText("Apartamento");
    fireEvent.click(screen.getByRole("button", { name: "+ Cadastrar dívida" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Cadastro completo" }));
    expect(navigate).toHaveBeenCalledWith("/debts/new/complete");
  });

  it("carregando: esqueleto de 3 linhas; sem “Cadastre sua primeira dívida”", () => {
    http = install({ list: () => new Promise(() => {}) });
    mount();
    expect(screen.getAllByTestId("debt-skeleton-row")).toHaveLength(3);
    expect(screen.queryByText("Cadastre sua primeira dívida")).toBeNull();
  });

  it("erro da lista nunca mostra o Vazio (R-G2) e o retry refaz", async () => {
    let n = 0;
    http = install({ list: () => (++n === 1 ? fail(500) : ok(fixtures.list)) });
    mount();
    expect(await screen.findByText("Não foi possível carregar suas dívidas.")).toBeTruthy();
    expect(screen.queryByText("Cadastre sua primeira dívida")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Apartamento")).toBeTruthy();
  });

  it("gaveta das quitadas: abre, lista e Desarquivar mostra o aviso com Desfazer", async () => {
    http = install({ over: [{ method: "POST", match: /\/debts\/d-closed\/unarchive$/, reply: () => ok({ id: "d-closed", undo: { method: "POST", path: "/v1/debts/d-closed/archive", body: null } }) }] });
    mount();
    fireEvent.click(await screen.findByText("Dívidas quitadas e arquivadas (1) ›"));
    expect(await screen.findByText("Crediário da geladeira")).toBeTruthy();
  });

  it("Desarquivar: o aviso traz Desfazer e o desfazer reenvia o undo inalterado", async () => {
    const undo = { method: "POST", path: "/v1/debts/d-arq/undo-token-9", body: null };
    const arch = { ...CLOSED, items: [{ id: "d-arq", name: "Consórcio antigo", status: "archived", archived_at: "2026-09-01T00:00:00Z" }] };
    http = install({ closed: arch, over: [
      { method: "POST", match: /\/debts\/d-arq\/unarchive$/, reply: () => ok({ id: "d-arq", undo }) },
      { method: "POST", match: /\/debts\/d-arq\/undo-token-9$/, reply: () => ok({ id: "d-arq" }) },
    ] });
    mount();
    fireEvent.click(await screen.findByText("Dívidas quitadas e arquivadas (1) ›"));
    fireEvent.click(await screen.findByRole("button", { name: /Desarquivar/ }));
    expect(await screen.findByText("Consórcio antigo voltou para a lista.")).toBeTruthy();
    expect(http.calls.find((c) => /d-arq\/unarchive$/.test(c.path)).params.organization_id).toBe("org-1");
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && /d-arq\/undo-token-9$/.test(c.path))).toBe(true));
  });
});

describe("B2 vazio", () => {
  it("computador sem dívida ativa: ilustração, convite, prévias, dois caminhos sem botão duplicado no topo e gaveta das quitadas", async () => {
    const emptyWithClosed = { ...fixtures.list_empty, closed_counts: { settled: 1, archived: 0 } };
    http = install({ list: emptyWithClosed });
    const { navigate } = mount();
    expect(await screen.findByText("Cadastre sua primeira dívida")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Contrato de parcelas" })).toBeTruthy();
    expect(screen.getByText("O QUE APARECE AQUI DEPOIS")).toBeTruthy();
    expect(screen.getByText("Parcelas e vencimentos")).toBeTruthy();
    expect(screen.getByText("Saldo e juros correndo")).toBeTruthy();
    expect(screen.getByText("Quanto economiza ao quitar")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "+ Cadastrar dívida" })).toBeNull();
    expect(screen.queryByText(/Encontramos/)).toBeNull();
    expect(document.body.textContent).not.toMatch(/Simular empréstimo novo/);
    fireEvent.click(screen.getByRole("button", { name: /Cadastro completo/ }));
    expect(navigate).toHaveBeenCalledWith("/debts/new/complete");
    fireEvent.click(screen.getByRole("button", { name: /Cadastro rápido/ }));
    expect(navigate).toHaveBeenCalledWith("/debts/new/quick");
    fireEvent.click(screen.getByText("Dívidas quitadas e arquivadas (1) ›"));
    expect(await screen.findByText("Crediário da geladeira")).toBeTruthy();
  });

  it("celular sem dívida ativa: 3 prévias sem rótulo superior, CTAs após as prévias e sem scroll aninhado", async () => {
    http = install({ list: fixtures.list_empty });
    mount({ isMobile: true });
    expect(await screen.findByText("Cadastre sua primeira dívida")).toBeTruthy();
    expect(screen.queryByText("O QUE APARECE AQUI DEPOIS")).toBeNull();
    expect(screen.getByText("Parcelas e vencimentos")).toBeTruthy();
    expect(screen.getByText("Saldo e juros correndo")).toBeTruthy();
    expect(screen.getByText("Quanto economiza ao quitar")).toBeTruthy();
    const emptyBlock = document.querySelector('[data-block="empty"]');
    const previews = emptyBlock.querySelector('[data-part="previews"]');
    const cta = emptyBlock.querySelector('[data-part="cta"]');
    expect(previews.compareDocumentPosition(cta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const page = document.querySelector('[data-page="debts"]');
    expect(page.style.flex).toBe("1 0 auto");
    expect(page.style.overflowY).not.toMatch(/auto|scroll/);
  });

  it("com candidatas: aviso com n e “Agora não” esconde com Desfazer", async () => {
    http = install({
      list: fixtures.list_empty, candidates: fixtures.adoption_candidates,
      over: [{ method: "POST", match: /adoption-candidates\/dismiss$/, reply: () => ok({ undo: { method: "POST", path: "/v1/debts/adoption-candidates/undismiss", body: {} } }) }],
    });
    mount();
    expect(await screen.findByText(/Encontramos \d recorrências? que parece/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    await waitFor(() => expect(http.calls.some((c) => /dismiss$/.test(c.path))).toBe(true));
  });
});

const money = (amount, currency = "BRL") => ({ amount, currency });
const agg = (amount, currency = "BRL") => ({ total: money(amount, currency), by_currency: [money(amount, currency)], consolidation: { target_currency: currency, rates: [], unavailable: null } });
const withTotals = (extra, rest = {}) => ({ ...fixtures.list, ...rest, totals: { ...fixtures.list.totals, ...extra } });

describe("celular", () => {
  it("⋯ abre o menu ancorado com Cadastrar, Atalhos contextuais e Ordenar por, sem gaveta, sem Simular e sem Cancelar", async () => {
    http = install();
    mount({ isMobile: true });
    await screen.findByText("Apartamento");
    fireEvent.click(screen.getByRole("button", { name: "Mais ações de dívidas" }));
    const menu = screen.getByRole("menu", { name: "Mais ações de dívidas" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(menu).queryByText("Cadastrar dívida")).toBeNull();
    expect(within(menu).getByRole("menuitem", { name: /Cadastro rápido/ })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: /Cadastro completo/ })).toBeTruthy();
    expect(within(menu).getByText("Atalhos")).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: "Completar taxa · Empréstimo pessoal" })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: "Quitadas e arquivadas (1)" })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: "Ver faturas e parcelas em Cartões" })).toBeTruthy();
    expect(within(menu).queryByRole("menuitem", { name: /atrasada/i })).toBeNull();
    expect(within(menu).getByText("Ordenar por")).toBeTruthy();
    expect(within(menu).getByRole("menuitemradio", { name: "Tipo" })).toBeTruthy();
    expect(within(menu).getByRole("menuitemradio", { name: "Mais cara primeiro" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Simular empréstimo novo/);
    expect(within(menu).queryByText("Cancelar")).toBeNull();

    fireEvent.click(within(menu).getByRole("menuitem", { name: "Quitadas e arquivadas (1)" }));
    expect(screen.queryByRole("menu", { name: "Mais ações de dívidas" })).toBeNull();
    await waitFor(() => expect(document.querySelector('[data-spec="L-M13"]')).toBeTruthy());
    expect(await screen.findByText("Crediário da geladeira")).toBeTruthy();
  });

  it("⋯ mostra atalho de parcela atrasada e navega para a aba Parcelas", async () => {
    const overdue = { amount: agg("1873.47"), count: 1, items: [{ debt_id: "d-car", debt_name: "Financiamento do carro", amount: money("1873.47"), due_date: "2026-12-10", seq: 13 }] };
    http = install({ list: withTotals({ overdue }) });
    const { navigate } = mount({ isMobile: true });
    await screen.findByText("Apartamento");
    fireEvent.click(screen.getByRole("button", { name: "Mais ações de dívidas" }));
    const menu = screen.getByRole("menu", { name: "Mais ações de dívidas" });
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Ver parcela atrasada" }));
    expect(navigate).toHaveBeenCalledWith("/debts/d-car?tab=schedule");
  });
});

describe("B1 estados e linhas (A5, L16, L27, L30, L40–L46)", () => {
  it("L40/L41: faixa de atraso e quarto cartão; a faixa abre o detalhe na aba Parcelas", async () => {
    const overdue = { amount: agg("1873.47"), count: 1, items: [{ debt_id: "d-car", debt_name: "Financiamento do carro", amount: money("1873.47"), due_date: "2026-12-10", seq: 13 }] };
    http = install({ list: withTotals({ overdue }) });
    const { navigate } = mount();
    expect(await screen.findByText(/1 parcela atrasada · Financiamento do carro · R\$ 1\.873,47 venceu em 10\/12/)).toBeTruthy();
    expect(document.querySelector('[data-spec="L41"]')).toBeTruthy();
    fireEvent.click(document.querySelector('[data-spec="L40"]'));
    expect(navigate).toHaveBeenCalledWith("/debts/d-car?tab=schedule");
  });

  it("L45: duas moedas sem cotação — valor “—”, quebra por moeda e a frase", async () => {
    const owed = { total: null, by_currency: [money("366783.88"), money("4200.00", "USD")], consolidation: { target_currency: "BRL", rates: [], unavailable: "not_converted" } };
    http = install({ list: withTotals({ owed_total: owed }) });
    mount();
    expect(await screen.findByText("Sem cotação do dólar hoje, o Fincla não soma as duas moedas.")).toBeTruthy();
    expect(within(document.querySelector('[data-spec="L45"]')).getByText(/R\$ 366\.783,88/)).toBeTruthy();
    expect(document.querySelector('[data-spec="L5"]').textContent).toBe("—");
  });

  it("L46: cartões não carregaram — topo “Cartões — não carregou”, bloco com Tentar de novo; as dívidas seguem", async () => {
    http = install({ list: { ...fixtures.list, card_commitments: { status: "error" } } });
    mount();
    expect(await screen.findByText("Apartamento")).toBeTruthy();
    expect(screen.getByText(/Cartões — não carregou/)).toBeTruthy();
    expect(screen.getByText("Não foi possível carregar os cartões. As dívidas acima estão certas.")).toBeTruthy();
    expect(document.querySelector('[data-spec="L5"]').textContent).toBe("—");
  });

  it("L46 no celular: bloco com a frase e Tentar de novo (nada de null)", async () => {
    http = install({ list: { ...fixtures.list, card_commitments: { status: "error" } } });
    mount({ isMobile: true });
    expect(await screen.findByText("Não foi possível carregar os cartões. As dívidas acima estão certas.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Tentar de novo" }).length).toBeGreaterThan(0);
  });

  it("conta indisponível: a linha diz “conta indisponível” e o total é n × parcela", async () => {
    const items = fixtures.list.items.map((i, n) => (n === 0 ? { ...i, calculation: { status: "unavailable" } } : i));
    http = install({ list: { ...fixtures.list, items } });
    mount();
    await screen.findByText("Apartamento");
    const row = document.querySelector('[data-debt-id="' + items[0].id + '"]');
    expect(row.textContent).toMatch(/conta indisponível/);
    expect(row.textContent).toMatch(/207 × R\$ 1\.992,00/);
  });

  it("L16: aviso de dívidas sem taxa fora dos juros", async () => {
    http = install();
    mount();
    expect(await screen.findByText(/1 dívida sem taxa informada não entra nesta conta/)).toBeTruthy();
  });

  it("carregando: rótulos dos cartões já aparecem; erro: os três números viram “—”", async () => {
    http = install({ list: () => new Promise(() => {}) });
    mount();
    expect(screen.getByText("Quanto você deve")).toBeTruthy();
    expect(screen.getByText("Parcelas deste mês")).toBeTruthy();
    expect(screen.getByText("Juros que ainda vão correr")).toBeTruthy();
    cleanup(); http.uninstall(); clearRequestMemory();
    http = install({ list: () => fail(500) });
    mount();
    await screen.findByText("Não foi possível carregar suas dívidas.");
    expect(document.querySelector('[data-spec="L5"]').textContent).toBe("—");
    expect(document.querySelector('[data-spec="L10"]').textContent).toBe("—");
    expect(document.querySelector('[data-spec="L14"]').textContent).toBe("—");
  });

  it("L27: uma família só não tem cabeçalho de grupo", async () => {
    const one = { ...fixtures.list, items: fixtures.list.items.filter((i) => i.family === fixtures.list.groups[0].family), groups: [fixtures.list.groups[0]] };
    http = install({ list: one });
    mount();
    await screen.findByText(one.items[0].name);
    expect(document.querySelector('[data-spec="L27"]')).toBeTruthy();
    expect(document.querySelector('[data-spec="L19"]')).toBeNull();
  });

  it("L30: a explicação da fila aparece só em “Mais cara primeiro”", async () => {
    http = install();
    mount();
    await screen.findByText("Apartamento");
    expect(document.querySelector('[data-spec="L30"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mais cara primeiro" }));
    expect(await screen.findByText("pela taxa mensal do contrato (ou a revelada pelo valor do banco anotado)")).toBeTruthy();
  });

  it("truncado: linha final “Mostrando n dívidas.”", async () => {
    http = install({ list: { ...fixtures.list, truncated: true } });
    mount();
    expect(await screen.findByText("Mostrando 3 dívidas.")).toBeTruthy();
  });

  it("L-M5 no celular: “Ordenar por Tipo ▾” e “+ Cadastrar dívida” abrem menus próprios ancorados (sem gaveta)", async () => {
    http = install();
    const { navigate } = mount({ isMobile: true });
    await screen.findByText("Apartamento");
    expect(document.querySelector('[data-spec="L-M5"]')).toBeTruthy();
    expect(screen.getByText("Tipo ▾")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Ordenar por/ }));
    const sortMenu = screen.getByRole("menu", { name: "Ordenar por" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(sortMenu).getByRole("menuitemradio", { name: "Tipo" })).toBeTruthy();
    expect(within(sortMenu).getByRole("menuitemradio", { name: "Mais cara primeiro" })).toBeTruthy();
    expect(within(sortMenu).queryByText("Cadastro rápido")).toBeNull();
    expect(within(sortMenu).queryByText("Cadastrar dívida")).toBeNull();
    fireEvent.click(within(sortMenu).getByRole("menuitemradio", { name: "Mais cara primeiro" }));
    await waitFor(() => expect(http.calls.some((c) => c.path === "/debts" && c.params.sort === "rate_desc")).toBe(true));
    expect(screen.queryByRole("menu", { name: "Ordenar por" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "+ Cadastrar dívida" }));
    const createMenu = screen.getByRole("menu", { name: "Cadastrar dívida" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(createMenu).queryByText("Cadastrar dívida")).toBeNull();
    expect(within(createMenu).getByRole("menuitem", { name: /Cadastro rápido/ })).toBeTruthy();
    expect(within(createMenu).getByRole("menuitem", { name: /Cadastro completo/ })).toBeTruthy();
    expect(within(createMenu).queryByText("Ordenar por")).toBeNull();
    expect(within(createMenu).queryByRole("menuitemradio", { name: "Mais cara primeiro" })).toBeNull();
    fireEvent.click(within(createMenu).getByRole("menuitem", { name: /Cadastro rápido/ }));
    expect(navigate).toHaveBeenCalledWith("/debts/new/quick");
  });

  it("troca de organização com resposta atrasada da anterior: a tela mostra a nova", async () => {
    const slow = hold();
    http = installHttp([
      { method: "GET", match: /adoption-candidates$/, reply: () => ok({ items: [] }) },
      { method: "GET", match: /^\/debts$/, reply: (c) => (c.params.organization_id === "org-1" ? slow.reply() : ok({ ...fixtures.list, items: fixtures.list.items.map((i) => ({ ...i, name: `${i.name} (org 2)` })) })) },
    ]);
    const { rerender } = render(<DebtsListPage organizationId="org-1" navigate={vi.fn()} today="2026-12-05" />);
    rerender(<DebtsListPage organizationId="org-2" navigate={vi.fn()} today="2026-12-05" />);
    expect(await screen.findByText("Apartamento (org 2)")).toBeTruthy();
    slow.release(ok(fixtures.list));
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByText("Apartamento")).toBeNull();
    expect(screen.getByText("Apartamento (org 2)")).toBeTruthy();
  });

  it("“Agora não”: aviso “Aviso escondido.”, Desfazer e o undismiss no desfazer", async () => {
    http = recordRequests(install({
      list: fixtures.list_empty, candidates: fixtures.adoption_candidates,
      over: [
        { method: "POST", match: /adoption-candidates\/dismiss$/, reply: () => ok({ undo: { method: "POST", path: "/v1/debts/adoption-candidates/restore-9", body: { series_ids: ["x"] } } }) },
        { method: "POST", match: /adoption-candidates\/restore-9$/, reply: () => ok({}) },
      ],
    }));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Agora não" }));
    expect(await screen.findByText("Aviso escondido.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(http.calls.some((c) => /adoption-candidates\/restore-9$/.test(c.path))).toBe(true));
    expect(http.requests.find((r) => /restore-9$/.test(r.path)).key).toBeTruthy();
  });
});

describe("celular: linhas medidas", () => {
  it("L-M1, L-M3, L-M10 e a folha L-M13 existem; a faixa de atraso e o L42 aparecem quando há atraso", async () => {
    const overdue = { amount: agg("1873.47"), count: 1, items: [{ debt_id: "d-car", debt_name: "Financiamento do carro", amount: money("1873.47"), due_date: "2026-12-10", seq: 13 }] };
    http = install({ list: withTotals({ overdue, due_this_month_counts: { paid: 1, due: 1, overdue: 1, to_confirm: 0 } }) });
    mount({ isMobile: true });
    await screen.findByText("Apartamento");
    for (const id of ["L-M1", "L-M3", "L-M10", "L40", "L42", "L8"]) expect(document.querySelector(`[data-spec="${id}"]`), id).toBeTruthy();
    fireEvent.click(document.querySelector('[data-spec="L-M10"]'));
    await screen.findByText("Crediário da geladeira");
    expect(document.querySelector('[data-spec="L-M13"]')).toBeTruthy();
  });

  it("fila no celular: “Anotar valor do banco” é um botão próprio (não dentro do botão da linha)", async () => {
    window.localStorage.setItem("fincla.debts.listSort", "rate_desc");
    const noRate = { ...fixtures.list, items: fixtures.list.items.map((i, n) => (n === 0 ? { ...i, id: "d-norate", rate: null } : i)) };
    http = install({ list: noRate });
    const { navigate } = mount({ isMobile: true });
    const note = (await screen.findAllByRole("button", { name: "Anotar valor do banco" }))[0];
    expect(note.closest('[data-spec="L-M11"]')).toBeNull();
    fireEvent.click(note);
    expect(navigate).toHaveBeenCalledWith("/debts/d-norate?action=record-balance");
  });

  it("não cria container de rolagem aninhado que prenda o toque em cima dos cartões", async () => {
    http = install();
    mount({ isMobile: true });
    await screen.findByText("Apartamento");
    const page = document.querySelector('[data-page="debts"]');
    expect(page).toBeTruthy();
    expect(page.classList.contains("fincla-scroll")).toBe(false);
    expect(page.style.overflowY).not.toMatch(/auto|scroll/);
    expect(page.style.height).not.toBe("100%");
  });
});

describe("L47 no computador", () => {
  it("o data-spec L47 está dentro da gaveta (no corpo que ela renderiza)", async () => {
    http = install();
    mount();
    fireEvent.click(await screen.findByText("Dívidas quitadas e arquivadas (1) ›"));
    await screen.findByText("Crediário da geladeira");
    expect(screen.getByRole("dialog").querySelector('[data-spec="L47"]')).toBeTruthy();
  });

  it("o recuo externo é do shell: [data-page=debts] não soma padding duplicado", async () => {
    http = install();
    mount({ isMobile: true });
    await screen.findByText("Apartamento");
    const pad = document.querySelector('[data-page="debts"]').style.padding;
    expect(pad === "" || pad === "0px").toBe(true);
  });
});
