/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * #268 — filtro "Conta" em Transações: só com 2+ contas ativas, recorta lista E
 * resumo, chega pela URL (`fc_account`, vindo de Minhas Contas), e com UMA conta
 * filtrada a lista mostra também as transferências dela, fora dos totais.
 */

let routerSearch = {};
/** Total do período sem os outros filtros (o "de N" do cabeçalho). */
let facetTotalMock = null;
/** Histograma da faixa de valor (por moeda) devolvido pelas facetas. */
let facetBucketsMock = null;
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useSearch: () => routerSearch,
  useRouterState: (opts) =>
    typeof opts?.select === "function"
      ? opts.select({ location: { pathname: "/transactions", search: routerSearch } })
      : { location: { pathname: "/transactions", search: routerSearch } },
}));

const baseTransactions = [
  { id: "tx-1", date: "10/11/2026", desc: "Mercado", cat: "Alimentação", val: -100, method: "Pix",
    type: "expense", icon: "🍽", status: "confirmado", rec: false, tags: [], settled: true, settleable: true },
  { id: "tx-2", date: "02/11/2026", desc: "Padaria", cat: "Alimentação", val: -20, method: "Pix",
    type: "expense", icon: "🍞", status: "confirmado", rec: false, tags: [], settled: true, settleable: true },
];
let summaryMock;
let transactionsList;
const defaultTransactionsData = () => ({
  isLoading: false, error: "", hasLoaded: true,
  summary: summaryMock,
  transactions: transactionsList,
  total: 2, hasMore: false, removeTransaction: vi.fn(), setTransactionSettled: vi.fn(),
});
const transactionsDataMock = vi.fn(defaultTransactionsData);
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
  useTransactionsFacetCounts: () => ({ counts: null, isLoading: false, total: facetTotalMock, buckets: facetBucketsMock, optionCount: () => null, optionCountByLabel: () => null, binaryCount: () => null }),
}));
vi.mock("../../../api/balanceAdjustments", () => ({ listOrgBalanceAdjustments: vi.fn().mockResolvedValue([]) }));
const listAccountsMock = vi.fn();
vi.mock("../../../api/accounts", () => ({ listAccounts: (...args) => listAccountsMock(...args) }));
const listTransfersMock = vi.fn();
const exportMock = vi.fn();
vi.mock("../../../api/transactions", async (importOriginal) => ({
  ...(await importOriginal()),
  exportTransactions: (...args) => exportMock(...args),
}));
vi.mock("../../features/export/saveBlob.js", () => ({ saveBlob: vi.fn() }));
const listCreditCardsMock = vi.fn();
vi.mock("../../../api/creditCards", async (importOriginal) => ({
  ...(await importOriginal()),
  listCreditCards: (...args) => listCreditCardsMock(...args),
}));
const narrowestMock = vi.fn(() => ({ narrowest: null }));
vi.mock("../../features/transactions/useNarrowestFilter.js", () => ({
  useNarrowestFilter: (...args) => narrowestMock(...args),
}));
vi.mock("../../../api/transfers", () => ({ listTransfers: (...args) => listTransfersMock(...args) }));
let orgBaseCurrency = "BRL";
vi.mock("../../../api/organizations", () => ({
  getOrganization: vi.fn(() => Promise.resolve({ id: "org-test", base_currency: orgBaseCurrency })),
}));

import { TransacoesPage, computePageSize } from "../TransacoesPage.jsx";
import { readListPrefs, rowCost } from "../../features/transactions/listPrefs.js";

/**
 * O campo de valor é mascarado (F53): os dígitos entram pelos centavos. `moneyKeys` traduz o valor que o teste
 * quer ("1,500", "52.40", "10") nas teclas que a pessoa digitaria para chegar nele ("150000", "5240", "1000").
 */
const moneyKeys = (text) => {
  const digits = String(text).replace(/\D/g, "");
  const decimals = /[.,](\d{1,2})$/.exec(String(text));
  if (!decimals) return `${digits}00`;
  return decimals[1].length === 1 ? `${digits}0` : digits;
};
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const ACC_A = "aaaaaaaa-0000-4000-8000-000000000001";
const ACC_B = "bbbbbbbb-0000-4000-8000-000000000002";
const ACC_EUR = "eeeeeeee-0000-4000-8000-000000000003";
const CARDS = [
  { id: 5, description: "Nubank Roxinho", brand: "Mastercard", last4: "1234", color: null },
  { id: 7, description: "Itaú Azul", brand: "Visa", last4: "9876", color: null },
];
const TWO_ACCOUNTS = [
  { id: ACC_A, name: "Conta A Itaú", currency: "BRL" },
  { id: ACC_B, name: "Conta B Nubank", currency: "BRL" },
];

beforeEach(() => {
  facetTotalMock = null;
  facetBucketsMock = null;
  // `mockImplementation` de um teste sobrevive ao `clearAllMocks`: volta ao padrão.
  transactionsDataMock.mockImplementation(defaultTransactionsData);
  transactionsList = baseTransactions;
  routerSearch = {};
  orgBaseCurrency = "BRL";
  localStorage.clear();
  summaryMock = { total_income: 0, total_expenses: 120, total_refunds: 0, balance: -120, currency: "BRL" };
  listAccountsMock.mockResolvedValue(TWO_ACCOUNTS);
  listTransfersMock.mockResolvedValue([]);
  listCreditCardsMock.mockResolvedValue(CARDS);
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1440 });
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 900 });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderPage = (props = {}) =>
  render(
    <TransacoesPage onNav={vi.fn()} onNewTx={vi.fn()} onEditTx={vi.fn()} isMobile={false} dataMode="live"
      organizationId="org-test" transactionsRefreshToken={0} onTransactionsInvalidate={vi.fn()} {...props} />,
  );

const lastFilters = () => transactionsDataMock.mock.calls.at(-1)[0].filters;

async function openFilters() {
  const btn = screen.queryAllByRole("button", { name: /^(Abrir |Fechar )?Filtros/i })[0];
  if (btn && btn.getAttribute("aria-expanded") !== "true") await userEvent.click(btn);
}

describe("<TransacoesPage> — filtro Conta (#268)", () => {
  it("com 2+ contas, fc_account (vindo de Minhas Contas) recorta lista e resumo: accountIds chega ao hook", async () => {
    routerSearch = { fc_account: ACC_B };
    renderPage();
    await waitFor(() => expect(listAccountsMock).toHaveBeenCalled());
    await waitFor(() => expect(lastFilters().accountIds).toEqual([ACC_B]));
  });

  it("com 2+ contas, a faceta Conta aparece no painel e selecionar uma conta recorta", async () => {
    renderPage();
    await waitFor(() => expect(listAccountsMock).toHaveBeenCalled());
    await openFilters();
    await userEvent.click(await screen.findByRole("button", { name: /^Conta\b/ }));
    const group = await screen.findByRole("group", { name: "Contas" });
    await userEvent.click(within(group).getByRole("button", { name: /Conta A Itaú/ }));
    await waitFor(() => expect(lastFilters().accountIds).toEqual([ACC_A]));
  });

  it("com UMA conta, a faceta não aparece e um fc_account vindo da URL não tem efeito", async () => {
    listAccountsMock.mockResolvedValue([TWO_ACCOUNTS[0]]);
    routerSearch = { fc_account: ACC_A };
    renderPage();
    await waitFor(() => expect(listAccountsMock).toHaveBeenCalled());
    await waitFor(() => expect(lastFilters().accountIds).toBeUndefined());
    await openFilters();
    expect(screen.queryByRole("button", { name: /^Conta\b/ })).toBeNull();
  });

  it("UMA conta filtrada: transferências viram linhas próprias, na moeda da conta, fora dos totais", async () => {
    routerSearch = { fc_account: ACC_B, fc_from: "2026-11-01", fc_to: "2026-11-30" };
    listTransfersMock.mockResolvedValue([
      { id: "t-out", from_account_id: ACC_B, to_account_id: ACC_A, amount: 300, to_amount: 300, from_currency: "BRL", to_currency: "BRL", date: "2026-11-05T12:00:00" },
      { id: "t-in", from_account_id: ACC_A, to_account_id: ACC_B, amount: 50, to_amount: 50, from_currency: "BRL", to_currency: "BRL", date: "2026-11-08T12:00:00" },
      { id: "t-old", from_account_id: ACC_B, to_account_id: ACC_A, amount: 999, to_amount: 999, from_currency: "BRL", to_currency: "BRL", date: "2026-09-01T12:00:00" },
    ]);
    renderPage();
    expect((await screen.findAllByText("Transferência para Conta A Itaú")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Transferência de Conta A Itaú").length).toBeGreaterThan(0);
    expect(listTransfersMock).toHaveBeenCalledWith("org-test", ACC_B);
    // Fora do período escolhido, não entra.
    expect(screen.queryByText(/999,00/)).toBeNull();
    // Totais: os do servidor (R$ 120,00 de despesas), sem as transferências.
    expect(screen.getAllByText(/120,00/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/420,00/)).toBeNull();
  });

  it("transferência no extrato: tocar mostra o detalhe, sem editar/excluir", async () => {
    routerSearch = { fc_account: ACC_B, fc_from: "2026-11-01", fc_to: "2026-11-30" };
    listTransfersMock.mockResolvedValue([
      { id: "t-out", from_account_id: ACC_B, to_account_id: ACC_A, amount: 300, to_amount: 300, from_currency: "BRL", to_currency: "BRL", date: "2026-11-05T12:00:00" },
    ]);
    const onEditTx = vi.fn();
    renderPage({ onEditTx });
    await userEvent.click((await screen.findAllByText("Transferência para Conta A Itaú"))[0]);
    const detail = await screen.findByTestId("transfer-detail");
    expect(detail).toHaveTextContent("não entra em receitas nem despesas");
    expect(screen.queryByRole("button", { name: /^Editar$/ })).toBeNull();
  });

  it("sem filtro de conta, nenhuma transferência na lista", async () => {
    listTransfersMock.mockResolvedValue([
      { id: "t-out", from_account_id: ACC_B, to_account_id: ACC_A, amount: 300, to_amount: 300, from_currency: "BRL", to_currency: "BRL", date: "2026-11-05T12:00:00" },
    ]);
    renderPage();
    await screen.findAllByText("Mercado");
    expect(listTransfersMock).not.toHaveBeenCalled();
    expect(screen.queryByText(/Transferência para/)).toBeNull();
  });

  it("resumo de uma conta em euro sai em €, não em R$", async () => {
    listAccountsMock.mockResolvedValue([...TWO_ACCOUNTS, { id: ACC_EUR, name: "Conta Euro", currency: "EUR" }]);
    routerSearch = { fc_account: ACC_EUR };
    summaryMock = { total_income: 0, total_expenses: 80, total_refunds: 0, balance: -80, currency: "EUR" };
    renderPage();
    await waitFor(() => expect(screen.getAllByText(/€\s?80,00/).length).toBeGreaterThan(0));
    expect(screen.queryByText(/R\$\s?80,00/)).toBeNull();
  });

  it("avisa o App da conta do recorte (UMA conta) — '+ Transação' nasce nela", async () => {
    routerSearch = { fc_account: ACC_B };
    const onAccountScopeChange = vi.fn();
    renderPage({ onAccountScopeChange });
    await waitFor(() => expect(onAccountScopeChange).toHaveBeenLastCalledWith(ACC_B));
  });

  const TRANSFERS = [
    { id: "t-out", from_account_id: ACC_B, to_account_id: ACC_A, amount: 300, to_amount: 300, from_currency: "BRL", to_currency: "BRL", date: "2026-11-05T12:00:00" },
    { id: "t-in", from_account_id: ACC_A, to_account_id: ACC_B, amount: 50, to_amount: 50, from_currency: "BRL", to_currency: "BRL", date: "2026-11-08T12:00:00" },
  ];

  it("sinal da transferência pelo valor: recebida '+', enviada '−', com rótulo acessível próprio", async () => {
    routerSearch = { fc_account: ACC_B, fc_from: "2026-11-01", fc_to: "2026-11-30" };
    listTransfersMock.mockResolvedValue(TRANSFERS);
    renderPage();
    const recebida = await screen.findByRole("button", { name: /Transferência de Conta A Itaú, transferência recebida de/ });
    expect(recebida).toHaveTextContent(/\+\s?R\$\s?50,00/);
    const enviada = screen.getByRole("button", { name: /Transferência para Conta A Itaú, transferência enviada de/ });
    expect(enviada).toHaveTextContent(/−\s?R\$\s?300,00/);
    expect(screen.queryByRole("button", { name: /Transferência.*despesa/ })).toBeNull();
  });

  it("transferências não roubam lugar das transações na janela carregada (sem mais páginas)", async () => {
    const pageSize = computePageSize(window.innerHeight - 240, rowCost(readListPrefs().density, false, readListPrefs().grouped));
    transactionsList = Array.from({ length: pageSize }, (_, i) => ({
      id: `tx-${i}`, date: `${String(28 - Math.floor(i / 4)).padStart(2, "0")}/11/2026`, desc: `Lançamento ${i}`,
      cat: "Alimentação", val: -10, method: "Pix", type: "expense", icon: "🍽", status: "confirmado", rec: false,
      tags: [], settled: true, settleable: true,
    }));
    routerSearch = { fc_account: ACC_B, fc_from: "2026-11-01", fc_to: "2026-11-30" };
    listTransfersMock.mockResolvedValue([
      { ...TRANSFERS[0], date: "2026-11-27T12:00:00" },
      { ...TRANSFERS[1], date: "2026-11-26T12:00:00" },
    ]);
    renderPage();
    await screen.findAllByText("Transferência para Conta A Itaú");
    // A ÚLTIMA transação da janela continua na tela.
    expect(screen.getAllByText(`Lançamento ${pageSize - 1}`).length).toBeGreaterThan(0);
  });

  it("ordenação que não é por data: sem transferências, com o aviso", async () => {
    routerSearch = { fc_account: ACC_B, fc_from: "2026-11-01", fc_to: "2026-11-30" };
    listTransfersMock.mockResolvedValue(TRANSFERS);
    renderPage();
    await screen.findAllByText("Transferência para Conta A Itaú");
    await openFilters();
    await userEvent.click(screen.getByRole("button", { name: /Ordenar transações: Data ↓/i }));
    await userEvent.click(screen.getByRole("button", { name: /Ordenar por Valor/i }));
    expect(await screen.findByTestId("transfers-sort-note")).toHaveTextContent("Transferências aparecem na ordenação por data.");
    expect(screen.queryByText("Transferência para Conta A Itaú")).toBeNull();
  });

  it("o cabeçalho conta as transferências à parte e a lista com só transferências não é 'vazia'", async () => {
    transactionsList = [];
    summaryMock = { total_income: 0, total_expenses: 0, total_refunds: 0, balance: 0, currency: "BRL" };
    transactionsDataMock.mockImplementation(() => ({
      isLoading: false, error: "", hasLoaded: true, summary: summaryMock, transactions: [], total: 0, hasMore: false,
      removeTransaction: vi.fn(), setTransactionSettled: vi.fn(),
    }));
    routerSearch = { fc_account: ACC_B, fc_from: "2026-11-01", fc_to: "2026-11-30" };
    listTransfersMock.mockResolvedValue(TRANSFERS);
    renderPage();
    expect(await screen.findByTestId("list-header-transfers")).toHaveTextContent("2 transferências");
    expect(screen.getAllByText("Transferência para Conta A Itaú").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Nenhuma transação/i)).toBeNull();
  });

  it("subtotal do dia ignora transferências", async () => {
    transactionsList = [{ id: "tx-d", date: "05/11/2026", desc: "Almoço", cat: "Alimentação", val: -40, method: "Pix",
      type: "expense", icon: "🍽", status: "confirmado", rec: false, tags: [], settled: true, settleable: true }];
    routerSearch = { fc_account: ACC_B, fc_from: "2026-11-01", fc_to: "2026-11-30" };
    listTransfersMock.mockResolvedValue([TRANSFERS[0]]); // −300 no mesmo dia 05/11
    localStorage.setItem("fincla:transactions:list-prefs", JSON.stringify({ grouped: true }));
    renderPage();
    await screen.findAllByText("Transferência para Conta A Itaú");
    expect(screen.getAllByText(/−\s?R\$\s?40,00/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/−\s?R\$\s?340,00/)).toBeNull();
  });

  it("muda a busca e volta: as transferências da conta não são rebuscadas (cache por conta + token)", async () => {
    routerSearch = { fc_account: ACC_B, fc_from: "2026-11-01", fc_to: "2026-11-30" };
    listTransfersMock.mockResolvedValue(TRANSFERS);
    renderPage();
    await screen.findAllByText("Transferência para Conta A Itaú");
    expect(listTransfersMock).toHaveBeenCalledTimes(1);
    const busca = screen.getAllByLabelText("Buscar transações")[0];
    await userEvent.type(busca, "x");
    await waitFor(() => expect(screen.queryByText("Transferência para Conta A Itaú")).toBeNull());
    await userEvent.clear(busca);
    await screen.findAllByText("Transferência para Conta A Itaú");
    expect(listTransfersMock).toHaveBeenCalledTimes(1);
  });

  it("com UMA conta, a seleção de conta sai do estado: lista vazia não oferece 'Limpar filtros' por um filtro invisível", async () => {
    listAccountsMock.mockResolvedValue([TWO_ACCOUNTS[0]]);
    transactionsDataMock.mockImplementation(() => ({
      isLoading: false, error: "", hasLoaded: true, summary: { ...summaryMock, total_expenses: 0, balance: 0 },
      transactions: [], total: 0, hasMore: false, removeTransaction: vi.fn(), setTransactionSettled: vi.fn(),
    }));
    routerSearch = { fc_account: ACC_A };
    renderPage();
    await waitFor(() => expect(listAccountsMock).toHaveBeenCalled());
    // Quando a lista de contas chega (uma só), a seleção sai do estado.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Limpar filtros" })).toBeNull());
    expect(screen.getByRole("button", { name: "+ Nova transação" })).toBeInTheDocument();
  });

  it("exportar CSV com conta filtrada vai ao export de Transações com account_id", async () => {
    routerSearch = { fc_account: ACC_B };
    exportMock.mockResolvedValue({ blob: new Blob(["x"]), fileName: "transacoes-2026-11-15.csv" });
    renderPage();
    await waitFor(() => expect(lastFilters().accountIds).toEqual([ACC_B]));
    await userEvent.click(screen.getByRole("button", { name: "Exportar" }));
    await userEvent.click(await screen.findByRole("button", { name: "Exportar PDF" }));
    await waitFor(() => expect(exportMock).toHaveBeenCalled());
    expect(exportMock.mock.calls[0][0].account_id).toEqual([ACC_B]);
  });

  it("lista vazia sob filtro de conta: 'conta' entra nos candidatos do filtro mais restritivo", async () => {
    transactionsDataMock.mockImplementation(() => ({
      isLoading: false, error: "", hasLoaded: true, summary: { ...summaryMock, total_expenses: 0, balance: 0 },
      transactions: [], total: 0, hasMore: false, removeTransaction: vi.fn(), setTransactionSettled: vi.fn(),
    }));
    routerSearch = { fc_account: ACC_B, fc_type: "income" };
    renderPage();
    await waitFor(() => {
      const byKey = narrowestMock.mock.calls.at(-1)[0].filtersByKey;
      expect(byKey).toHaveProperty("conta");
      expect(byKey.conta.accountIds).toBeUndefined();
      // Os outros candidatos mantêm o recorte de conta.
      expect(byKey.tipo.accountIds).toEqual([ACC_B]);
    });
  });

  it("desfazer nomeia a conta (chips/undo recebem o mapa de contas)", async () => {
    renderPage();
    await waitFor(() => expect(listAccountsMock).toHaveBeenCalled());
    await openFilters();
    await userEvent.click(await screen.findByRole("button", { name: /^Conta\b/ }));
    const group = await screen.findByRole("group", { name: "Contas" });
    await userEvent.click(within(group).getByRole("button", { name: /Conta A Itaú/ }));
    await waitFor(() => expect(document.body.innerHTML).toMatch(/Desfazer[^"]*Conta A Itaú/));
  });

  it("com conta filtrada, o cabeçalho não mostra o 'de N' da organização: '1 transação · 1 transferência'", async () => {
    facetTotalMock = 8;
    transactionsList = [baseTransactions[0]];
    transactionsDataMock.mockImplementation(() => ({ ...defaultTransactionsData(), total: 1 }));
    routerSearch = { fc_account: ACC_B, fc_from: "2026-11-01", fc_to: "2026-11-30" };
    listTransfersMock.mockResolvedValue([TRANSFERS[1]]);
    renderPage();
    const header = (await screen.findByTestId("list-header-transfers")).parentElement;
    expect(header).toHaveTextContent("transação · 1 transferência");
    expect(header).not.toHaveTextContent(/de\s*8/);
  });

  it("chip da conta filtrada à vista; o ✕ tira o filtro de conta", async () => {
    routerSearch = { fc_account: ACC_B };
    renderPage();
    const chips = await screen.findByTestId("account-filter-chips");
    expect(chips).toHaveTextContent("Conta B Nubank");
    await waitFor(() => expect(lastFilters().accountIds).toEqual([ACC_B]));
    await userEvent.click(within(chips).getByRole("button", { name: "Remover filtro de conta Conta B Nubank" }));
    await waitFor(() => expect(lastFilters().accountIds).toBeUndefined());
    expect(screen.queryByTestId("account-filter-chips")).toBeNull();
  });

  describe("faixa de valor lida na moeda base (#284)", () => {
    async function typeMin(text) {
      renderPage();
      await waitFor(() => expect(listAccountsMock).toHaveBeenCalled());
      await openFilters();
      await userEvent.click(await screen.findByRole("button", { name: /^Valor\b/ }));
      await userEvent.type(await screen.findByRole("textbox", { name: "Valor mínimo" }), moneyKeys(text));
    }

    it("organização em US$: '1,500' chega ao hook como 1500", async () => {
      orgBaseCurrency = "USD";
      await typeMin("1,500");
      await waitFor(() => expect(lastFilters().valueMin).toBe(1500));
    });

    it("organização em R$ recortada numa conta em US$: '52.40' (sem sair do campo) é 52,40 na consulta E no painel", async () => {
      const ACC_USD = "dddddddd-0000-4000-8000-000000000004";
      listAccountsMock.mockResolvedValue([...TWO_ACCOUNTS, { id: ACC_USD, name: "Wise USD", currency: "USD" }]);
      routerSearch = { fc_account: ACC_USD };
      await typeMin("52.40");
      await waitFor(() => expect(lastFilters().valueMin).toBe(52.4));
      // O painel lê na mesma moeda: o campo mostra US$, não o "R$" da base.
      expect(screen.getByRole("textbox", { name: "Valor mínimo" }).parentElement).toHaveTextContent("US$");
    });

    it("organização em R$: '1,5' continua 1,5", async () => {
      await typeMin("1,5");
      await waitFor(() => expect(lastFilters().valueMin).toBe(1.5));
    });

    it("moeda escolhida no painel viaja com a faixa como valueCurrency (#289)", async () => {
      facetBucketsMock = [
        { from: 0, to: 49.99, count: 2, currency: "BRL" },
        { from: 0, to: 49.99, count: 1, currency: "USD" },
      ];
      renderPage();
      await waitFor(() => expect(listAccountsMock).toHaveBeenCalled());
      await openFilters();
      await userEvent.click(await screen.findByRole("button", { name: /^Valor\b/ }));
      await userEvent.click(await screen.findByRole("tab", { name: /USD|US\$/ }));
      await userEvent.type(await screen.findByRole("textbox", { name: "Valor mínimo" }), moneyKeys("1,500"));
      await waitFor(() => expect(lastFilters().valueMin).toBe(1500));
      expect(lastFilters().valueCurrency).toBe("USD");
    });

    it("histograma com duas moedas, faixa digitada SEM clicar aba: restringe à moeda da aba ativa (#289)", async () => {
      facetBucketsMock = [
        { from: 0, to: 49.99, count: 2, currency: "BRL" },
        { from: 0, to: 49.99, count: 1, currency: "USD" },
      ];
      await typeMin("100");
      await waitFor(() => expect(lastFilters().valueMin).toBe(100));
      // Organização em R$: a aba ativa (e a leitura dos campos) é BRL.
      expect(lastFilters().valueCurrency).toBe("BRL");
      // E o painel mostra a mesma aba ativa.
      expect(screen.getByRole("tab", { name: /BRL|R\$/ })).toHaveAttribute("aria-selected", "true");
    });

    it("contas em duas moedas, sem histograma ainda: a faixa vai com a moeda de leitura", async () => {
      listAccountsMock.mockResolvedValue([...TWO_ACCOUNTS, { id: ACC_EUR, name: "Conta EUR", currency: "EUR" }]);
      await typeMin("100");
      await waitFor(() => expect(lastFilters().valueMin).toBe(100));
      await waitFor(() => expect(lastFilters().valueCurrency).toBe("BRL"));
    });

    it("histograma com duas moedas mas SEM faixa: nenhuma moeda viaja (ela filtraria linhas sozinha)", async () => {
      facetBucketsMock = [
        { from: 0, to: 49.99, count: 2, currency: "BRL" },
        { from: 0, to: 49.99, count: 1, currency: "USD" },
      ];
      renderPage();
      await waitFor(() => expect(listAccountsMock).toHaveBeenCalled());
      await openFilters();
      await userEvent.click(await screen.findByRole("button", { name: /^Valor\b/ }));
      await screen.findByRole("tab", { name: /USD|US\$/ });
      expect(lastFilters()).not.toHaveProperty("valueCurrency");
    });

    /* #315 — o chip da faixa dizia "R$" em qualquer moeda: a moeda do rótulo é a
       mesma em que a faixa é lida e aplicada. */
    const valueChipText = () => document.body.textContent ?? "";

    it("chip da faixa: organização em US$ diz US$, nunca R$ (#315)", async () => {
      orgBaseCurrency = "USD";
      await typeMin("1,500");
      await waitFor(() => expect(lastFilters().valueMin).toBe(1500));
      await waitFor(() => expect(valueChipText()).toContain("≥ US$ 1,500"));
      expect(valueChipText()).not.toMatch(/[≥≤] R\$/);
    });

    it("chip da faixa: recorte numa conta em US$ diz US$ mesmo com a base em R$ (#315)", async () => {
      const ACC_USD = "dddddddd-0000-4000-8000-000000000004";
      listAccountsMock.mockResolvedValue([...TWO_ACCOUNTS, { id: ACC_USD, name: "Wise USD", currency: "USD" }]);
      routerSearch = { fc_account: ACC_USD };
      await typeMin("52.40");
      await waitFor(() => expect(valueChipText()).toContain("≥ US$ 52.40"));
    });

    it("chip da faixa: organização em R$ continua \"≥ R$ 10\" (#315)", async () => {
      await typeMin("10");
      await waitFor(() => expect(valueChipText()).toContain("≥ R$ 10"));
    });

    it("sem moeda escolhida, nenhuma valueCurrency viaja (organização em R$ segue igual)", async () => {
      await typeMin("10");
      await waitFor(() => expect(lastFilters().valueMin).toBe(10));
      expect(lastFilters()).not.toHaveProperty("valueCurrency");
    });
  });

  /* #315 (Owner): na tela de Transações o símbolo segue a MOEDA DA CONTA. A linha
     já sai na dela; o chip da faixa sai na moeda em que a API aplica a faixa
     (`value_currency` = a das contas do recorte quando são todas de uma moeda; com
     contas de moedas diferentes, a base); os totais do resumo saem na moeda que o
     servidor declara (`summary.currency`); o subtotal do dia, por moeda das linhas. */
  describe("moeda da conta no recorte (#315)", () => {
    const ACC_USD = "dddddddd-0000-4000-8000-000000000004";
    const ACC_USD2 = "dddddddd-0000-4000-8000-000000000005";
    const usdRow = (id, val) => ({ id, date: "10/11/2026", desc: `Compra ${id}`, cat: "Alimentação", val, method: "Pix",
      type: "expense", icon: "🍽", status: "confirmado", rec: false, tags: [], settled: true, settleable: true, currency: "USD" });
    const body = () => document.body.textContent ?? "";
    async function typeMinIn(text) {
      await waitFor(() => expect(listAccountsMock).toHaveBeenCalled());
      await openFilters();
      await userEvent.click(await screen.findByRole("button", { name: /^Valor\b/ }));
      await userEvent.type(await screen.findByRole("textbox", { name: "Valor mínimo" }), moneyKeys(text));
    }

    it("conta em US$: chip, totais e subtotal do dia em US$, nenhum R$", async () => {
      listAccountsMock.mockResolvedValue([...TWO_ACCOUNTS, { id: ACC_USD, name: "Wise USD", currency: "USD" }]);
      routerSearch = { fc_account: ACC_USD };
      transactionsList = [usdRow("u1", -100), usdRow("u2", -20)];
      // Recorte numa conta só: o servidor responde o resumo na moeda dela.
      summaryMock = { total_income: 0, total_expenses: 999, total_refunds: 0, balance: -999, currency: "USD" };
      localStorage.setItem("fincla:transactions:list-prefs", JSON.stringify({ grouped: true }));
      renderPage();
      await typeMinIn("10");
      await waitFor(() => expect(body()).toContain("≥ US$ 10"));
      expect(body()).toMatch(/−US\$\s999,00/); // resultado do resumo
      expect(body()).toMatch(/−US\$\s120,00/); // subtotal do dia
      expect(body()).not.toMatch(/R\$/);
    });

    it("duas contas em US$ numa organização em R$: a faixa é lida e aplicada em US$", async () => {
      listAccountsMock.mockResolvedValue([...TWO_ACCOUNTS,
        { id: ACC_USD, name: "Wise USD", currency: "USD" }, { id: ACC_USD2, name: "Nomad USD", currency: "USD" }]);
      routerSearch = { fc_account: `${ACC_USD},${ACC_USD2}` };
      renderPage();
      await typeMinIn("1,500");
      await waitFor(() => expect(lastFilters().valueMin).toBe(1500));
      expect(lastFilters().valueCurrency).toBe("USD");
      expect(body()).toContain("≥ US$ 1,500");
    });

    it("conta em R$: chip e totais em R$, como sempre", async () => {
      routerSearch = { fc_account: ACC_B };
      renderPage();
      await typeMinIn("10");
      await waitFor(() => expect(body()).toContain("≥ R$ 10"));
      expect(body()).toMatch(/−R\$\s120,00/);
    });

    it("contas de moedas diferentes: a faixa restringe na base (value_currency) e o chip diz a base", async () => {
      listAccountsMock.mockResolvedValue([...TWO_ACCOUNTS, { id: ACC_USD, name: "Wise USD", currency: "USD" }]);
      routerSearch = { fc_account: `${ACC_B},${ACC_USD}` };
      renderPage();
      await typeMinIn("10");
      await waitFor(() => expect(lastFilters().valueCurrency).toBe("BRL"));
      expect(body()).toContain("≥ R$ 10");
    });

    it("sem recorte, dia com linhas em moedas diferentes: subtotal por moeda, nunca somado", async () => {
      listAccountsMock.mockResolvedValue([...TWO_ACCOUNTS, { id: ACC_USD, name: "Wise USD", currency: "USD" }]);
      transactionsList = [usdRow("u1", -100), { ...usdRow("b1", -40), currency: "BRL" }];
      localStorage.setItem("fincla:transactions:list-prefs", JSON.stringify({ grouped: true }));
      renderPage();
      await waitFor(() => expect(body()).toMatch(/−US\$\s100,00 · −R\$\s40,00/));
      expect(body()).not.toMatch(/140,00/);
    });
  });

  describe("filtro Cartão chega à API (#280)", () => {
    async function pickCards(...labels) {
      renderPage();
      await waitFor(() => expect(listCreditCardsMock).toHaveBeenCalled());
      await openFilters();
      await userEvent.click(await screen.findByRole("button", { name: /^Cartão\b/ }));
      for (const label of labels) await userEvent.click(await screen.findByRole("button", { name: label }));
    }

    it("um cartão: o id numérico da API vai no filtro", async () => {
      await pickCards("Nubank Roxinho");
      await waitFor(() => expect(lastFilters().creditCardIds).toEqual(["5"]));
    });

    it("dois cartões: os dois vão (OU na API)", async () => {
      await pickCards("Nubank Roxinho", "Itaú Azul");
      await waitFor(() => expect(lastFilters().creditCardIds).toEqual(["5", "7"]));
    });

    it("exportar CSV com cartões filtrados vai ao export de Transações com credit_card_id", async () => {
      exportMock.mockResolvedValue({ blob: new Blob(["x"]), fileName: "transacoes-2026-11-15.csv" });
      await pickCards("Nubank Roxinho", "Itaú Azul");
      await waitFor(() => expect(lastFilters().creditCardIds).toEqual(["5", "7"]));
      await userEvent.click(screen.getByRole("button", { name: "Exportar" }));
      await userEvent.click(await screen.findByRole("button", { name: "Exportar PDF" }));
      await waitFor(() => expect(exportMock).toHaveBeenCalled());
      expect(exportMock.mock.calls[0][0].credit_card_id).toEqual([5, 7]);
    });

    it("cartão apagado em outra aba: o 404 relê os cartões e o id velho sai da seleção", async () => {
      await pickCards("Nubank Roxinho", "Itaú Azul");
      await waitFor(() => expect(lastFilters().creditCardIds).toEqual(["5", "7"]));
      // O cartão 7 foi apagado: a API recusa o filtro e a lista de cartões já não o tem.
      listCreditCardsMock.mockResolvedValue([CARDS[0]]);
      transactionsDataMock.mockImplementation(() => ({
        ...defaultTransactionsData(),
        error: "Cartão não encontrado.", errorCode: "CREDIT_CARD_NOT_FOUND", hasLoaded: false, transactions: [],
      }));
      // Qualquer render novo entrega o erro à página.
      await userEvent.click(screen.getByRole("button", { name: "Nubank Roxinho" }));
      await userEvent.click(screen.getByRole("button", { name: "Nubank Roxinho" }));
      await waitFor(() => expect(listCreditCardsMock).toHaveBeenCalledTimes(2));
      transactionsDataMock.mockImplementation(defaultTransactionsData);
      await waitFor(() => expect(lastFilters().creditCardIds).toEqual(["5"]));
      // O próprio estado larga o id: o chip não conta um cartão que não existe mais.
      await waitFor(() => expect(screen.queryByText(/2 cartões/)).toBeNull());
      expect(screen.getAllByText(/Nubank Roxinho/).length).toBeGreaterThan(0);
    });
  });
});

