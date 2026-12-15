/** @vitest-environment jsdom */
import React, { useSyncExternalStore } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/* `fc_category` (e o período vindo do link) FICAM na URL enquanto o filtro está ativo: recarregar ou colar o endereço
   reproduz a mesma lista (decisão do Owner, QA4 OBS-02). Router mínimo mas REAL no que importa: o navigate grava e a
   página relê (useSyncExternalStore). Hook de dados, adapter e estado de filtros são os reais; só a borda HTTP é dublê. */
const router = {
  search: {},
  calls: [],
  listeners: new Set(),
  set(next) { this.search = next; this.listeners.forEach((l) => l()); },
};
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => (opts) => {
    router.calls.push(opts);
    if (typeof opts?.search === "function") router.set(opts.search(router.search));
  },
  useSearch: () => useSyncExternalStore((l) => { router.listeners.add(l); return () => router.listeners.delete(l); }, () => router.search),
  useRouterState: (opts) => (typeof opts?.select === "function" ? opts.select({ location: { pathname: "/transactions" } }) : { location: { pathname: "/transactions" } }),
}));

const listTransactionsMock = vi.fn();
vi.mock("../../../api/transactions", () => ({
  listTransactions: (...a) => listTransactionsMock(...a),
  getTransactionsSummary: vi.fn().mockResolvedValue({ total_income: 0, total_expenses: 0, total_refunds: 0, balance: 0 }),
  getTransactionsFacets: vi.fn().mockResolvedValue({}),
}));
const LEISURE_ID = "b30276df-06b6-44d6-8056-1ea199dde7f4";
const TRANSPORT_ID = "6a9d1c52-1f3e-4b7a-8c2d-9e0f1a2b3c4d";
const getCategoryCatalogMock = vi.fn();
vi.mock("../../../api/tags", () => ({ getCategoryCatalog: (...a) => getCategoryCatalogMock(...a) }));
vi.mock("../../features/transactions/filters/useTransactionsTagCatalog.js", () => ({ useTransactionsTagCatalog: () => ({ rows: [], loading: false, error: "" }) }));
vi.mock("../../../api/balanceAdjustments", () => ({ listOrgBalanceAdjustments: vi.fn().mockResolvedValue([]) }));
const ACC_A = "11111111-1111-4111-8111-111111111111";
const ACC_B = "22222222-2222-4222-8222-222222222222";
const listAccountsMock = vi.fn();
vi.mock("../../../api/accounts", () => ({ listAccounts: (...a) => listAccountsMock(...a) }));

beforeAll(() => { globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} }; });

import { TransacoesPage } from "../TransacoesPage.jsx";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const CATALOG = { categories: [
  { id: LEISURE_ID, label: "Lazer e entretenimento", system_key: "leisure_entertainment", icon_key: "party-popper", details: [] },
  { id: TRANSPORT_ID, label: "Transporte", system_key: "transport", icon_key: "car", details: [] },
  // Uma terceira: escolher TODAS as categorias do catálogo equivale a "sem filtro" para a API.
  { id: "3f1e7a90-5b2c-4d68-9a0e-7c4b1d2e8f55", label: "Saúde", system_key: "health", icon_key: "heart", details: [] },
] };

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1440 });
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 900 });
  getCategoryCatalogMock.mockResolvedValue(CATALOG);
  listAccountsMock.mockResolvedValue([
    { id: ACC_A, name: "Conta A", type: "checking", is_active: true, currency: "BRL" },
    { id: ACC_B, name: "Conta B", type: "checking", is_active: true, currency: "BRL" },
  ]);
  listTransactionsMock.mockResolvedValue({ data: [], pagination: { total: 0, page: 1, limit: 20 } });
});
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); router.search = {}; router.calls = []; });

const renderPage = () => render(
  <TransacoesPage onNav={vi.fn()} onNewTx={vi.fn()} onEditTx={vi.fn()} isMobile={false} dataMode="live" organizationId="org-test" transactionsRefreshToken={0} onTransactionsInvalidate={vi.fn()} />,
);
const lastQuery = () => listTransactionsMock.mock.calls.at(-1)?.[0];
const settle = () => new Promise((r) => setTimeout(r, 120));
const PERIOD = { fc_from: "2026-11-01", fc_to: "2026-11-30" };

describe("<TransacoesPage> — fc_category fica na URL enquanto o filtro está ativo", () => {
  it("o link aplicado NÃO é tirado da URL (com o período junto) e a lista sai filtrada", async () => {
    router.search = { fc_category: LEISURE_ID, ...PERIOD };
    renderPage();
    await waitFor(() => expect(lastQuery()?.category).toEqual(["leisure_entertainment"]));
    await settle();
    expect(router.search).toEqual({ fc_category: LEISURE_ID, ...PERIOD });
  });

  it("recarregar (montar de novo com a mesma URL) reproduz o mesmo filtro e o mesmo período", async () => {
    router.search = { fc_category: LEISURE_ID, ...PERIOD };
    const first = renderPage();
    await waitFor(() => expect(lastQuery()?.category).toEqual(["leisure_entertainment"]));
    await settle();
    first.unmount();
    listTransactionsMock.mockClear();
    renderPage();
    await waitFor(() => expect(lastQuery()?.category).toEqual(["leisure_entertainment"]));
    expect(lastQuery()).toMatchObject({ date_start: "2026-11-01", date_end: "2026-11-30" });
    for (const [q] of listTransactionsMock.mock.calls) expect(q.category ?? q.tag_id).toBeDefined(); // BUG-03: nunca sem filtro
  });

  it("link pelo NOME vira o id na URL (endereço estável) sem perder o filtro", async () => {
    router.search = { fc_category: "Lazer e entretenimento", ...PERIOD };
    renderPage();
    await waitFor(() => expect(router.search.fc_category).toBe(LEISURE_ID));
    expect(lastQuery().category).toEqual(["leisure_entertainment"]);
  });

  it("várias categorias no link ficam juntas na URL", async () => {
    router.search = { fc_category: `${LEISURE_ID},${TRANSPORT_ID}`, ...PERIOD };
    renderPage();
    await waitFor(() => expect([...(lastQuery()?.category ?? [])].sort()).toEqual(["leisure_entertainment", "transport"]));
    await settle();
    expect(router.search.fc_category).toBe(`${LEISURE_ID},${TRANSPORT_ID}`);
  });

  it("remover o chip da categoria tira fc_category da URL (replace) e mantém o período", async () => {
    router.search = { fc_category: LEISURE_ID, ...PERIOD };
    renderPage();
    await waitFor(() => expect(lastQuery()?.category).toEqual(["leisure_entertainment"]));
    await settle();
    fireEvent.click((await screen.findAllByRole("button", { name: /^Remover filtro Categoria/ }))[0]);
    await waitFor(() => expect(router.search.fc_category).toBeUndefined());
    expect(router.search).toEqual(PERIOD);
    // sem push: só replace
    expect(router.calls.every((c) => c.replace === true)).toBe(true);
  });

  it("sem fc_category no link, a URL não ganha o parâmetro", async () => {
    router.search = { ...PERIOD };
    renderPage();
    await waitFor(() => expect(listTransactionsMock).toHaveBeenCalled());
    await settle();
    expect(router.search).toEqual(PERIOD);
  });
});

describe("<TransacoesPage> — o período do link acompanha o que a pessoa escolhe", () => {
  it("remover o chip do período tira fc_from/fc_to da URL e mantém a categoria", async () => {
    router.search = { fc_category: LEISURE_ID, ...PERIOD };
    renderPage();
    await waitFor(() => expect(lastQuery()?.category).toEqual(["leisure_entertainment"]));
    await settle();
    fireEvent.click((await screen.findAllByRole("button", { name: /^Remover filtro Per/ }))[0]);
    await waitFor(() => expect(router.search).toEqual({ fc_category: LEISURE_ID }));
  });

  it("período vindo de fora do link (sem fc_from) não ganha parâmetros na URL", async () => {
    router.search = { fc_category: LEISURE_ID };
    renderPage();
    await waitFor(() => expect(lastQuery()?.category).toEqual(["leisure_entertainment"]));
    await settle();
    expect(router.search).toEqual({ fc_category: LEISURE_ID });
  });
});

const settled = async () => { await waitFor(() => expect(listTransactionsMock).toHaveBeenCalled()); await settle(); };

describe("<TransacoesPage> — fc_type, fc_status e fc_account seguem a mesma regra de fc_category", () => {
  it("o link aplicado fica na URL e filtra a lista", async () => {
    router.search = { fc_type: "expense", fc_status: "paid", fc_account: ACC_B, ...PERIOD };
    renderPage();
    await settled();
    expect(router.search).toEqual({ fc_type: "expense", fc_status: "paid", fc_account: ACC_B, ...PERIOD });
    expect(lastQuery()).toMatchObject({ type: "expense", settled: true });
  });

  it("remover o chip de Tipo tira fc_type da URL e recarregar NÃO reaplica o tipo", async () => {
    router.search = { fc_type: "expense", ...PERIOD };
    const first = renderPage();
    await settled();
    fireEvent.click((await screen.findAllByRole("button", { name: /^Remover filtro Tipo/ }))[0]);
    await waitFor(() => expect(router.search.fc_type).toBeUndefined());
    expect(router.search).toEqual(PERIOD);
    expect(router.calls.every((c) => c.replace === true)).toBe(true);
    first.unmount();
    listTransactionsMock.mockClear();
    renderPage();
    await settled();
    expect(lastQuery().type).toBeUndefined();
  });

  it("remover o chip de Situação tira fc_status da URL", async () => {
    router.search = { fc_status: "to_pay", ...PERIOD };
    renderPage();
    await settled();
    fireEvent.click((await screen.findAllByRole("button", { name: /^Remover filtro Situa/ }))[0]);
    await waitFor(() => expect(router.search.fc_status).toBeUndefined());
  });

  it("'Limpar filtros' tira TODOS os fc_* do link (categoria, tipo, situação, conta, período)", async () => {
    router.search = { fc_category: LEISURE_ID, fc_type: "income", fc_status: "paid", fc_account: ACC_A, other: "keep", ...PERIOD };
    renderPage();
    await settled();
    fireEvent.click((await screen.findAllByRole("button", { name: "Limpar filtros" }))[0]);
    await waitFor(() => expect(router.search).toEqual({ other: "keep" }));
  });
});

describe("<TransacoesPage> — fc_category com UM id que não existe mais no catálogo", () => {
  it("não aplica o id cru: lista sem filtro de categoria e o parâmetro sai da URL", async () => {
    const gone = "9b1c2d3e-0000-4000-8000-00000000dead";
    router.search = { fc_category: gone, ...PERIOD };
    renderPage();
    await waitFor(() => expect(router.search.fc_category).toBeUndefined());
    await settle();
    for (const [q] of listTransactionsMock.mock.calls) {
      expect(q.category).toBeUndefined();
      expect(q.tag_id).toBeUndefined();
    }
    expect(router.search).toEqual(PERIOD);
  });
});

describe("<TransacoesPage> — período vindo do link não sobrescreve o período padrão salvo", () => {
  it("remover o chip do período (modo link) mantém o padrão salvo do usuário", async () => {
    const { writeTransactionsPeriodToStorage, getTransactionsPeriodBootstrap } = await import("../../features/transactions/transactionsPeriodStorage.js");
    writeTransactionsPeriodToStorage("org-test", { period: "3m", customFrom: "", customTo: "" });
    router.search = { ...PERIOD };
    renderPage();
    await settled();
    fireEvent.click((await screen.findAllByRole("button", { name: /^Remover filtro Per/ }))[0]);
    await waitFor(() => expect(router.search.fc_from).toBeUndefined());
    await settle();
    expect(getTransactionsPeriodBootstrap("org-test").period).toBe("3m");
  });

  it("sem link, remover o chip do período continua salvando como padrão (como antes)", async () => {
    const { writeTransactionsPeriodToStorage, getTransactionsPeriodBootstrap } = await import("../../features/transactions/transactionsPeriodStorage.js");
    writeTransactionsPeriodToStorage("org-test", { period: "3m", customFrom: "", customTo: "" });
    router.search = {};
    renderPage();
    await settled();
    fireEvent.click((await screen.findAllByRole("button", { name: /^Remover filtro Per/ }))[0]);
    await waitFor(() => expect(getTransactionsPeriodBootstrap("org-test").period).toBe("mes"));
  });
});
