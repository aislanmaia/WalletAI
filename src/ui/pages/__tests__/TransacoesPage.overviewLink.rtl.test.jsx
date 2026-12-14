/** @vitest-environment jsdom */
/* Sem `{ timeout: N }` por describe: o teto agora é UM só, em `vite.config.ts`
   (45 s), com o porquê escrito lá. Os overrides locais nasceram do mesmo aperto
   — o orçamento cobre o `render`, e um `render` destes custa segundos quando a
   suíte divide o pool —, mas espalhados por arquivo viravam o contrário do que
   prometiam: passaram a REBAIXAR o teto global. */

import React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

/* Deep link da Visão Geral (fc_category + fc_from/fc_to): mocka SÓ a borda HTTP (`api/transactions`, `api/tags`) e o router.
   O hook de dados, o adapter e o estado de filtros são os REAIS — mockar o hook esconderia
   exatamente o defeito que importa (o filtro não chegar na requisição). */
let mockSearch = {};
vi.mock("@tanstack/react-router", () => ({
  /* O navigate é REAL o bastante para importar: a página tira `fc_category` da URL logo depois de
     aplicá-lo. Com `vi.fn()` o parâmetro ficava para sempre e a segunda passada (catálogo já
     carregado) consertava, em teste, o que no app não tem segunda chance. */
  useNavigate: () => (opts) => {
    if (typeof opts?.search === "function") mockSearch = opts.search(mockSearch);
  },
  useSearch: () => mockSearch,
  useRouterState: (opts) =>
    typeof opts?.select === "function"
      ? opts.select({ location: { pathname: "/transactions" } })
      : { location: { pathname: "/transactions" } },
}));

const listTransactionsMock = vi.fn();
const getSummaryMock = vi.fn();
vi.mock("../../../api/transactions", () => ({
  listTransactions: (...a) => listTransactionsMock(...a),
  getTransactionsSummary: (...a) => getSummaryMock(...a),
  getTransactionsFacets: vi.fn().mockResolvedValue({}),
}));


/* O catálogo é o REAL (hook real sobre `api/tags`): o defeito estava na corrida entre o catálogo e o
   deep link. O nome que o BACKEND guarda é a `system_key` ("leisure_entertainment"); "Lazer e
   entretenimento" é só o rótulo exibido e o servidor não o reconhece em `category=`. */
const LEISURE_ID = "b30276df-06b6-44d6-8056-1ea199dde7f4";
const TRANSPORT_ID = "6a9d1c52-1f3e-4b7a-8c2d-9e0f1a2b3c4d";
const getCategoryCatalogMock = vi.fn();
vi.mock("../../../api/tags", () => ({ getCategoryCatalog: (...a) => getCategoryCatalogMock(...a) }));
const TAG_CATALOG = { rows: [], loading: false, error: "" };
vi.mock("../../features/transactions/filters/useTransactionsTagCatalog.js", () => ({
  useTransactionsTagCatalog: () => TAG_CATALOG,
}));
vi.mock("../../../api/balanceAdjustments", () => ({ listOrgBalanceAdjustments: vi.fn().mockResolvedValue([]) }));
vi.mock("../../../api/accounts", () => ({ listAccounts: vi.fn().mockResolvedValue([]) }));

beforeAll(() => {
  globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});

import { TransacoesPage } from "../TransacoesPage.jsx";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1440 });
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 900 });
  getCategoryCatalogMock.mockResolvedValue({
    categories: [
      { id: LEISURE_ID, label: "Lazer e entretenimento", system_key: "leisure_entertainment", icon_key: "party-popper", details: [] },
      { id: TRANSPORT_ID, label: "Transporte", system_key: "transport", icon_key: "car", details: [] },
      { id: "3f1e7a90-5b2c-4d68-9a0e-7c4b1d2e8f55", label: "Saúde", system_key: "health", icon_key: "heart", details: [] },
    ],
  });
  getSummaryMock.mockResolvedValue({ total_income: 0, total_expenses: 0, total_refunds: 0, balance: 0 });
  /* Como o servidor: só devolve linhas quando o filtro de categoria é o nome/chave da tag. */
  listTransactionsMock.mockImplementation(async (q) => {
    const cats = [].concat(q.category ?? []);
    const hit = cats.length === 0 || cats.every((c) => c === "leisure_entertainment");
    return { data: [], pagination: { total: hit ? 3 : 0, page: 1, limit: 20 } };
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
  mockSearch = {};
});

function renderPage() {
  return render(
    <TransacoesPage onNav={vi.fn()} onNewTx={vi.fn()} onEditTx={vi.fn()} isMobile={false} dataMode="live"
      organizationId="org-test" transactionsRefreshToken={0} onTransactionsInvalidate={vi.fn()} />,
  );
}

/* Última consulta, depois que o catálogo assentou. */
async function settledQuery() {
  await waitFor(() => expect(getCategoryCatalogMock).toHaveBeenCalled());
  await waitFor(() => {
    const q = listTransactionsMock.mock.calls.at(-1)?.[0];
    expect(q?.category ?? q?.tag_id).toBeDefined();
  });
  await new Promise((r) => setTimeout(r, 50));
  return listTransactionsMock.mock.calls.at(-1)[0];
}

describe("<TransacoesPage> — 'Ver lançamentos' da Visão Geral (BUG-01)", () => {
  const period = { fc_from: "2026-11-01", fc_to: "2026-11-28" };

  it("ação do topo (categoria pelo NOME exibido): pede o nome que o backend guarda, no período", async () => {
    mockSearch = { fc_category: "Lazer e entretenimento", ...period };
    renderPage();
    const q = await settledQuery();
    expect(q.category).toEqual(["leisure_entertainment"]);
    expect(q.tag_id).toBeUndefined();
    expect(q).toMatchObject({ date_start: "2026-11-01", date_end: "2026-11-28" });
  });

  it("detalhe do aviso (categoria pelo ID): pede o nome que o backend guarda, no período", async () => {
    mockSearch = { fc_category: LEISURE_ID, ...period };
    renderPage();
    const q = await settledQuery();
    expect(q.category).toEqual(["leisure_entertainment"]);
    expect(q.tag_id).toBeUndefined();
    expect(q).toMatchObject({ date_start: "2026-11-01", date_end: "2026-11-28" });
  });

  it("várias categorias no link (ids separados por vírgula): o filtro múltiplo leva todas à consulta", async () => {
    mockSearch = { fc_category: `${LEISURE_ID},${TRANSPORT_ID}`, ...period };
    renderPage();
    const q = await settledQuery();
    expect([...q.category].sort()).toEqual(["leisure_entertainment", "transport"]);
    expect(q).toMatchObject({ date_start: "2026-11-01", date_end: "2026-11-28" });
  });

  it("várias categorias: parte que não está no catálogo é descartada (nada cru vai para o filtro)", async () => {
    mockSearch = { fc_category: `${LEISURE_ID},9b1c2d3e-0000-4000-8000-00000000dead`, ...period };
    renderPage();
    const q = await settledQuery();
    expect(q.category).toEqual(["leisure_entertainment"]);
    expect(q.tag_id).toBeUndefined();
  });

  it("nome único COM vírgula não é separado: segue o caminho antigo por nome", async () => {
    mockSearch = { fc_category: "Casa, mercado e feira", ...period };
    renderPage();
    const q = await settledQuery();
    expect([].concat(q.category ?? q.tag_id)).toEqual(["Casa, mercado e feira"]);
  });

  it("só separa por vírgula quando TODAS as partes são ids: id + nome fica como um valor só", async () => {
    mockSearch = { fc_category: `${LEISURE_ID},Transporte`, ...period };
    renderPage();
    const q = await settledQuery();
    expect([].concat(q.category ?? [], q.tag_id ?? [])).toEqual([`${LEISURE_ID},Transporte`]);
  });

  it("várias categorias e NENHUMA no catálogo: o link é ignorado, sem filtro de categoria, e a URL é limpa", async () => {
    mockSearch = { fc_category: "9b1c2d3e-0000-4000-8000-00000000dead,9b1c2d3e-0000-4000-8000-00000000beef", ...period };
    renderPage();
    await waitFor(() => expect(getCategoryCatalogMock).toHaveBeenCalled());
    await waitFor(() => expect(mockSearch.fc_category).toBeUndefined());
    await new Promise((r) => setTimeout(r, 100));
    const q = listTransactionsMock.mock.calls.at(-1)[0];
    expect(q.category).toBeUndefined();
    expect(q.tag_id).toBeUndefined();
  });
});

/* QA4 BUG-03: o link profundo chegava a pedir (e mostrar) a lista SEM o filtro enquanto o catálogo
   carregava — o chip já aplicado e "19 transações" do mês inteiro por baixo. A 1ª consulta tem de
   sair já com a categoria; até lá a tela mostra o carregando, nunca a lista sem filtro. */
describe("<TransacoesPage> — categoria do link: nunca a lista sem filtro sob o chip (QA4 BUG-03)", () => {
  const period = { fc_from: "2026-11-01", fc_to: "2026-11-30" };

  it("com o catálogo ainda carregando, nenhuma consulta de lista sai; todas as que saem levam a categoria", async () => {
    let release;
    const catalog = new Promise((resolve) => {
      release = () => resolve({ categories: [{ id: LEISURE_ID, label: "Lazer e entretenimento", system_key: "leisure_entertainment", icon_key: "party-popper", details: [] },
        { id: TRANSPORT_ID, label: "Transporte", system_key: "transport", icon_key: "car", details: [] }] });
    });
    getCategoryCatalogMock.mockImplementation(() => catalog);
    mockSearch = { fc_category: LEISURE_ID, ...period };
    renderPage();
    await waitFor(() => expect(getCategoryCatalogMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 150));
    expect(listTransactionsMock).not.toHaveBeenCalled();
    release();
    await settledQuery();
    for (const [q] of listTransactionsMock.mock.calls) expect(q.category ?? q.tag_id).toBeDefined();
  });
});

