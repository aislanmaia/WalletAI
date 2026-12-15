/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * Celular (#378, final-topo-celular 4): com o shell do celular, a seleção vai para o topo
 * ("Cancelar · N selecionados · Concluir") e as ações ocupam o lugar da barra de baixo.
 */
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useSearch: () => ({}),
  useRouterState: (opts) =>
    typeof opts?.select === "function"
      ? opts.select({ location: { pathname: "/transactions", search: {} } })
      : { location: { pathname: "/transactions", search: {} } },
}));

vi.mock("../../../api/client", async () => {
  const actual = await vi.importActual("../../../api/client");
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});

let rows;
let summaryCurrency;
let orgBase;
const transactionsDataMock = vi.fn(() => ({
  isLoading: false, error: "", hasLoaded: true,
  summary: { total_income: 0, total_expenses: 0, total_refunds: 0, balance: 0, currency: summaryCurrency },
  transactions: rows, total: rows.length, hasMore: false, removeTransaction: vi.fn(), setTransactionSettled: vi.fn(),
}));
vi.mock("../../features/transactions/useTransactionsData.js", () => ({
  useTransactionsData: (...args) => transactionsDataMock(...args),
}));
vi.mock("../../features/tags/useCategoryTagsData.js", () => ({
  useCategoryTagsData: () => ({ isLoading: false, categories: [{ id: "cat-alim", labelPt: "Alimentação", color: "#059669" }] }),
}));
vi.mock("../../features/transactions/filters/useTransactionsTagCatalog.js", () => ({
  useTransactionsTagCatalog: () => ({ rows: [], loading: false, error: "" }),
}));
vi.mock("../../features/transactions/useTransactionsFacetCounts.js", () => ({
  useTransactionsFacetCounts: () => ({ counts: null, isLoading: false, total: null, buckets: null, optionCount: () => null, optionCountByLabel: () => null, binaryCount: () => null }),
}));
vi.mock("../../../api/balanceAdjustments", () => ({ listOrgBalanceAdjustments: vi.fn().mockResolvedValue([]) }));
const listAccountsMock = vi.fn();
vi.mock("../../../api/accounts", () => ({ listAccounts: (...args) => listAccountsMock(...args) }));

import apiClient from "../../../api/client";
import { TransacoesPage } from "../TransacoesPage.jsx";
import { MobileTopBar } from "../../layouts/MobileTopBar.jsx";
import { BottomTabBar } from "../../layouts/BottomTabBar.jsx";
import { MobileChromeContext, useMobileChromeStore } from "../../layouts/mobileChrome.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const ACC_A = "aaaaaaaa-0000-4000-8000-000000000001";
const ACC_B = "bbbbbbbb-0000-4000-8000-000000000002";
const ACC_W = "cccccccc-0000-4000-8000-000000000003";
const ACCOUNTS = [
  { id: ACC_A, name: "Conta A Itaú", currency: "BRL" },
  { id: ACC_B, name: "Conta B Nubank", currency: "BRL" },
  { id: ACC_W, name: "Wise", currency: "USD" },
];

const row = (id, desc, val, extra = {}) => ({
  id, desc, cat: "Alimentação", categoryTagId: "cat-alim", val, method: "Pix", paymentMethodKey: "pix", type: val > 0 ? "income" : "expense",
  icon: "🍽", status: "confirmado", rec: false, tags: [], detailTagIds: [], date: "10/11/2026", dateIsoForEdit: "2026-11-10",
  settled: true, settleable: true, accountId: ACC_A, currency: "BRL", seriesId: null, ...extra,
});

let quotation;
let putImpl;
beforeEach(() => {
  localStorage.clear();
  summaryCurrency = "BRL";
  orgBase = "BRL";
  rows = [row(101, "Jantar em Nova York", -287.15), row(102, "Mercado", -40)];
  listAccountsMock.mockResolvedValue(ACCOUNTS);
  quotation = () => Promise.resolve({ data: { base: "USD", quote: "BRL", rate: "5.4914", quoted_on: "2026-11-04" } });
  putImpl = (url, body) => Promise.resolve({ data: { id: Number(url.split("/").pop()), ...body } });
  apiClient.get.mockImplementation((url) => {
    if (url === "/organizations/org-test") return Promise.resolve({ data: { id: "org-test", base_currency: orgBase } });
    if (url === "/quotations/USD/BRL") return quotation();
    if (url === "/quotations/EUR/USD") return Promise.resolve({ data: { base: "EUR", quote: "USD", rate: "1.0753", quoted_on: "2026-11-04" } });
    if (url === "/quotations/BRL/USD") return Promise.resolve({ data: { base: "BRL", quote: "USD", rate: "0.1821", quoted_on: "2026-11-04" } });
    return Promise.resolve({ data: [] });
  });
  apiClient.put.mockImplementation((url, body) => putImpl(url, body));
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1440 });
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 900 });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function Shell({ children }) {
  const chrome = useMobileChromeStore();
  return (
    <MobileChromeContext.Provider value={chrome.api}>
      <MobileTopBar config={{ kind: "main", title: "Transações" }} scrollEl={chrome.scroller ?? null} selection={chrome.selection} menuActions={chrome.menu} />
      {children}
      <BottomTabBar page="transactions" onNav={vi.fn()} onNew={vi.fn()} selectionActions={chrome.selection?.actions} />
    </MobileChromeContext.Provider>
  );
}

const renderMobile = () =>
  render(
    <Shell>
      <TransacoesPage onNav={vi.fn()} onNewTx={vi.fn()} onEditTx={vi.fn()} isMobile dataMode="live"
        organizationId="org-test" transactionsRefreshToken={0} onTransactionsInvalidate={vi.fn()} />
    </Shell>,
  );

describe("<TransacoesPage> no celular — título grande e a rolagem da LISTA", () => {
  it("a barra compacta fica escondida no topo (o título grande é o da página) e aparece quando a LISTA rola", async () => {
    renderMobile();
    const list = await screen.findByTestId("transactions-list-scroll");
    const bar = screen.getByTestId("mobile-top-bar");
    expect(bar).toHaveAttribute("data-compact", "false");
    Object.defineProperty(list, "scrollTop", { value: 120, writable: true, configurable: true });
    act(() => { list.dispatchEvent(new Event("scroll")); });
    expect(bar).toHaveAttribute("data-compact", "true");
    expect(within(bar).getByText("Transações")).toBeInTheDocument();
  });
});

describe("<TransacoesPage> no celular — a linha do título sai com a rolagem e o ⋯ passa para a barra", () => {
  const scrollList = (list, top) => {
    Object.defineProperty(list, "scrollTop", { value: top, writable: true, configurable: true });
    act(() => { list.dispatchEvent(new Event("scroll")); });
  };

  it("a linha do título sobe junto com a lista (1 px por px), até sumir por baixo da barra", async () => {
    renderMobile();
    const list = await screen.findByTestId("transactions-list-scroll");
    const row = screen.getByTestId("transactions-title-row");
    scrollList(list, 20);
    expect(row.style.transform).toBe("translateY(-20px)");
    expect(row.style.marginBottom).toBe("-11px");
    scrollList(list, 300);
    // 56 px = 16 de respiro + 40 da linha: sai da tela por inteiro; 11 px de margem negativa tiram o vão sob a barra (45 px)
    expect(row.style.transform).toBe("translateY(-56px)");
    expect(row.style.marginBottom).toBe("-11px");
    scrollList(list, 5);
    expect(row.style.marginBottom).toBe("-5px");
    scrollList(list, 0);
    expect(row.style.transform).toBe("translateY(0px)");
    expect(row.style.marginBottom).toBe("0px");
  });

  // Revisão de conjunto, achado 8: virar o aparelho para ≥768 não pode deixar o título subindo nem somar um 2º ouvinte na volta.
  it("ao deixar de ser celular o ouvinte de rolagem sai e o título volta ao lugar; na volta entra UM só", async () => {
    const wrap = (isMobile) => (
      <Shell>
        <TransacoesPage onNav={vi.fn()} onNewTx={vi.fn()} onEditTx={vi.fn()} isMobile={isMobile} dataMode="live"
          organizationId="org-test" transactionsRefreshToken={0} onTransactionsInvalidate={vi.fn()} />
      </Shell>
    );
    const view = render(wrap(true));
    const list = await screen.findByTestId("transactions-list-scroll");
    const net = { value: 0 };
    const add = vi.spyOn(list, "addEventListener").mockImplementation(function (type, ...rest) { if (type === "scroll") net.value += 1; return EventTarget.prototype.addEventListener.call(this, type, ...rest); });
    const remove = vi.spyOn(list, "removeEventListener").mockImplementation(function (type, ...rest) { if (type === "scroll") net.value -= 1; return EventTarget.prototype.removeEventListener.call(this, type, ...rest); });
    const row = screen.getByTestId("transactions-title-row");
    scrollList(list, 50);
    expect(row.style.transform).toBe("translateY(-50px)");
    view.rerender(wrap(false));
    expect(net.value).toBe(-1); // o ouvinte que estava ligado saiu e nenhum entrou
    expect(screen.getByTestId("transactions-title-row").style.transform).toBe("");
    scrollList(screen.getByTestId("transactions-list-scroll"), 80);
    expect(screen.getByTestId("transactions-title-row").style.transform).toBe("");
    // Na volta ao celular entra um ouvinte só (o saldo fecha em 0 = o da montagem) e o título volta a subir 1 px por px.
    view.rerender(wrap(true));
    expect(net.value).toBe(0);
    scrollList(screen.getByTestId("transactions-list-scroll"), 30);
    expect(screen.getByTestId("transactions-title-row").style.transform).toBe("translateY(-30px)");
    add.mockRestore();
    remove.mockRestore();
  });

  it("com a barra compacta visível, o ⋯ dela leva as ações da página (Agrupar, Exportar) e elas funcionam", async () => {
    const user = userEvent.setup();
    renderMobile();
    const list = await screen.findByTestId("transactions-list-scroll");
    scrollList(list, 120);
    const bar = screen.getByTestId("mobile-top-bar");
    expect(bar).toHaveAttribute("data-compact", "true");
    await user.click(within(bar).getByRole("button", { name: "Mais ações" }));
    // O menu abre em portal (AnchoredMenu, 30/11): fora da barra, então os itens se procuram na tela.
    const menu = screen.getByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Agrupar por data", "Exportar"]);
    await user.click(within(menu).getByRole("menuitem", { name: "Agrupar por data" }));
    expect(JSON.parse(localStorage.getItem("fincla:transactions:list-prefs"))).toMatchObject({ grouped: true });
  });
});

describe("<TransacoesPage> no celular — seleção no topo e na barra de baixo", () => {
  it("marcar uma linha põe 'N selecionados' no topo, troca a barra de baixo pelas ações e esconde a barra da página", async () => {
    const user = userEvent.setup();
    renderMobile();
    expect(screen.getByRole("navigation", { name: "Navegação principal" })).toBeInTheDocument();
    await user.click(await screen.findByRole("checkbox", { name: "Selecionar Mercado" }));
    await user.click(screen.getByRole("checkbox", { name: "Selecionar Jantar em Nova York" }));
    expect(within(screen.getByTestId("mobile-top-bar")).getByText("2 selecionados")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Navegação principal" })).toBeNull();
    const actions = within(screen.getByTestId("selection-actions")).getAllByRole("button").map((b) => b.textContent);
    expect(actions).toEqual(["Mover para conta…", "Exportar seleção"]);
    expect(screen.queryByTestId("bulk-selection-bar")).toBeNull();
  });

  it("Cancelar limpa a seleção e a barra de baixo volta", async () => {
    const user = userEvent.setup();
    renderMobile();
    await user.click(await screen.findByRole("checkbox", { name: "Selecionar Mercado" }));
    await user.click(within(screen.getByTestId("mobile-top-bar")).getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("checkbox", { name: "Selecionar Mercado" })).not.toBeChecked();
    expect(screen.getByRole("navigation", { name: "Navegação principal" })).toBeInTheDocument();
    expect(screen.queryByTestId("selection-actions")).toBeNull();
  });
});
