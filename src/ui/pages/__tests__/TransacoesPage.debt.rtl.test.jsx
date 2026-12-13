/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * Transações com dívidas (SPEC-telas B7). Os dados de resumo vêm do exemplo de contrato do backend
 * (`transactions_debt.example.json`), depois do `unwrapMoney` que `getTransactionsSummary` faz; a lista e as
 * movimentações (E24) são mockadas com os goldens da SPEC: dezembro (quitação −50.010,00, 8 linhas, soma −54.006,40)
 * e novembro (entrada +20.000,00 + Mercado −350,00, soma 19.650,00).
 */

const navigateMock = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useSearch: () => ({}),
  useRouterState: (opts) =>
    typeof opts?.select === "function"
      ? opts.select({ location: { pathname: "/transactions", search: {} } })
      : { location: { pathname: "/transactions", search: {} } },
}));

let summaryMock;
let transactionsList;
const removeTransactionMock = vi.fn().mockResolvedValue(undefined);
const defaultTransactionsData = () => ({
  isLoading: false, error: "", hasLoaded: true, summary: summaryMock, transactions: transactionsList,
  total: transactionsList.length, hasMore: false, removeTransaction: removeTransactionMock, setTransactionSettled: vi.fn(),
});
const transactionsDataMock = vi.fn(defaultTransactionsData);
vi.mock("../../features/transactions/useTransactionsData.js", () => ({
  useTransactionsData: (...args) => transactionsDataMock(...args),
}));
vi.mock("../../features/tags/useCategoryTagsData.js", () => ({
  useCategoryTagsData: () => ({ isLoading: false, categories: [] }),
}));
vi.mock("../../features/transactions/filters/useTransactionsTagCatalog.js", () => ({
  useTransactionsTagCatalog: () => ({ rows: [], loading: false, error: "" }),
}));
vi.mock("../../features/transactions/useTransactionsFacetCounts.js", () => ({
  useTransactionsFacetCounts: () => ({ counts: null, isLoading: false, total: null, buckets: null, optionCount: () => null, optionCountByLabel: () => null }),
}));
vi.mock("../../../api/balanceAdjustments", () => ({ listOrgBalanceAdjustments: vi.fn().mockResolvedValue([]) }));
vi.mock("../../../api/accounts", () => ({ listAccounts: vi.fn().mockResolvedValue([{ id: "acc-1", name: "Conta principal", currency: "BRL" }]) }));
vi.mock("../../../api/creditCards", async (importOriginal) => ({ ...(await importOriginal()), listCreditCards: vi.fn().mockResolvedValue([]) }));
vi.mock("../../features/transactions/useNarrowestFilter.js", () => ({ useNarrowestFilter: () => ({ narrowest: null }) }));
vi.mock("../../../api/transfers", () => ({ listTransfers: vi.fn().mockResolvedValue([]) }));
vi.mock("../../../api/organizations", () => ({ getOrganization: vi.fn(() => Promise.resolve({ id: "org-test", base_currency: "BRL" })) }));
const listDebtMovementsMock = vi.fn();
vi.mock("../../../api/debtMovements", () => ({ listDebtMovements: (...a) => listDebtMovementsMock(...a) }));

let sortOverride = null;
vi.mock("../../features/transactions/filters/search/sortModel.js", async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, get DEFAULT_SORT() { return sortOverride ?? original.DEFAULT_SORT; } };
});

const notifyDebtChangedMock = vi.fn();
vi.mock("../../features/debts/model/hooks/debtInvalidation.js", () => ({ notifyDebtChanged: (...a) => notifyDebtChangedMock(...a) }));

import { TransacoesPage } from "../TransacoesPage.jsx";
import fixture from "../../../api/__fixtures__/transactions_debt.example.json";
import { stampCurrency, unwrapMoney } from "../../../api/money";
import { mapApiTransactionToUi } from "../../data/transactionsAdapter.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const NB = " ";
const money = (amount) => ({ amount, currency: "BRL" });
const summaryOf = (raw) => ({ ...unwrapMoney(raw), currency: "BRL" });

const settlement = {
  id: "m-settle", kind: "settlement", label: "Abatimento de dívida", occurred_on: "2026-12-05",
  signed_amount: money("-50010.00"), amount: money("50010.00"), principal_amount: money("49403.17"),
  cost_amount: money("606.83"), interest_forgone: money("17434.68"),
  account: { id: "acc-1", name: "Conta principal" },
  debt: { id: "debt-car", name: "Financiamento do carro", status: "settled", product_type: "vehicle_loan" },
  description: "Quitação do Financiamento do carro", reconciled: false, reversed: false,
};
const received = {
  id: "m-in", kind: "disbursement", label: "Empréstimo recebido", occurred_on: "2026-11-05",
  signed_amount: money("20000.00"), amount: money("20000.00"), principal_amount: money("20000.00"), cost_amount: null,
  account: { id: "acc-1", name: "Conta principal" },
  debt: { id: "debt-b", name: "Empréstimo Banco B", status: "active", product_type: "personal_loan" },
  description: "Empréstimo Banco B", reconciled: false, reversed: false,
};
const tx = (id, date, desc, val, extra = {}) => ({
  id, date, desc, cat: "Financiamentos e dívidas", val, method: "Pix", type: "expense", icon: "🏠", status: "confirmado",
  rec: false, tags: [], settled: true, settleable: true, currency: "BRL", ...extra,
});
const decList = [
  tx("t1", "20/12/2026", "Apartamento", -1992, { debtLink: { debt_id: "debt-apt", debt_name: "Financiamento do apartamento", role: "installment", installment_number: 34, installments_total: 240 } }),
  tx("t2", "15/12/2026", "Mercado", -392),
  tx("t3", "12/12/2026", "Farmácia", -250),
  tx("t4", "10/12/2026", "Escola", -612.4),
  tx("t5", "08/12/2026", "Padaria", -300),
  tx("t6", "03/12/2026", "Transporte", -200),
  tx("t7", "02/12/2026", "Lazer", -250),
];
const novList = [tx("n1", "12/11/2026", "Mercado", -350)];

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-31T12:00:00"));
  localStorage.clear();
  listDebtMovementsMock.mockReset();
  navigateMock.mockReset();
  notifyDebtChangedMock.mockReset();
  sortOverride = null;
  removeTransactionMock.mockClear();
  summaryMock = summaryOf(fixture.transactions_summary_with_debt_movements);
  transactionsList = decList;
  transactionsDataMock.mockImplementation(defaultTransactionsData);
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1440 });
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 900 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const renderPage = (props = {}) =>
  render(
    <TransacoesPage onNav={vi.fn()} onNewTx={vi.fn()} onEditTx={vi.fn()} isMobile={false} dataMode="live"
      organizationId="org-test" transactionsRefreshToken={0} onTransactionsInvalidate={vi.fn()} {...props} />,
  );
const rows = (c) => c.querySelectorAll("[data-tx-row]");
const P21 = /não é (gasto|receita)/i;

describe("dezembro: quitação, sem entrada", () => {
  it("8 linhas (7 + a quitação), 4 números e soma da lista −R$ 54.006,40 vinda de list_sum", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    // E24 com o mesmo período do resumo e sem conta (nenhuma filtrada)
    expect(listDebtMovementsMock).toHaveBeenCalledWith("org-test", { dateStart: "2026-12-01", dateEnd: "2026-12-31" });
    expect(container.querySelector('[data-spec="TX3"], [data-spec="TX4"], [data-spec="TX5"]')).not.toBeNull();
    expect(container.querySelectorAll("[data-fig]").length).toBe(4);
    expect(container.textContent).toContain("Abatimento de dívida");
    expect(screen.getByTestId("transactions-list-header").textContent).toContain(`−R$${NB}54.006,40`);
    expect(container.textContent).not.toMatch(P21);
  });

  it("a soma não depende das linhas visíveis: com a lista de 5 itens o número é o mesmo", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    transactionsList = decList.slice(0, 5);
    transactionsDataMock.mockImplementation(() => ({ ...defaultTransactionsData(), hasMore: true, total: 7 }));
    renderPage();
    await waitFor(() => expect(screen.getByTestId("transactions-list-header").textContent).toContain(`−R$${NB}54.006,40`));
  });

  it("a linha da quitação: etiqueta, selo, −R$ 50.010,00 e a divisão; sem caixa de seleção nem ações rápidas", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    const row = container.querySelector('[data-tx-row="debt-movement:m-settle"]');
    expect(row.querySelector('[data-spec="TX14"]').textContent).toBe("Abatimento de dívida");
    expect(row.querySelector('[data-spec="TX13"]').textContent).toBe("Financiamento do carro · quitada");
    expect(row.textContent).toContain(`−R$${NB}50.010,00`);
    expect(row.textContent).toContain(`R$${NB}49.403,17 abateu a dívida · R$${NB}606,83 juros (gasto)`);
    expect(screen.queryByLabelText(/Selecionar Quitação/)).toBeNull();
    expect(screen.queryByLabelText(/Excluir Quitação/)).toBeNull();
  });

  it("abrir a quitação mostra o detalhe só de leitura; “Ver Financiamento do carro ›” vai para a dívida", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    await userEvent.click(container.querySelector('[data-tx-row="debt-movement:m-settle"]'));
    const detail = await screen.findByTestId("debt-movement-detail");
    expect(within(detail).getByText("Só leitura aqui; editar ou desfazer é na dívida.")).toBeTruthy();
    await userEvent.click(within(detail).getByText("Ver Financiamento do carro ›"));
    expect(navigateMock).toHaveBeenCalledWith({ to: "/debts/$debtId", params: { debtId: "debt-car" } });
  });
});

describe("novembro: empréstimo recebido", () => {
  beforeEach(() => {
    vi.setSystemTime(new Date("2026-11-30T12:00:00"));
    summaryMock = summaryOf(fixture.transactions_summary_with_debt_received);
    transactionsList = novList;
  });

  it("2 linhas, 4 números com Empréstimo recebido +R$ 20.000,00 e soma +R$ 19.650,00", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [received] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(2));
    expect(listDebtMovementsMock).toHaveBeenCalledWith("org-test", { dateStart: "2026-11-01", dateEnd: "2026-11-30" });
    const recebido = container.querySelector('[data-fig="recebido"]');
    expect(recebido.textContent).toContain("Empréstimo recebido");
    expect(recebido.textContent).toContain(`+R$${NB}20.000,00`);
    expect(container.querySelector('[data-fig="abatimento"]')).toBeNull();
    expect(screen.getByTestId("transactions-list-header").textContent).toContain(`+R$${NB}19.650,00`);
    const row = container.querySelector('[data-tx-row="debt-movement:m-in"]');
    expect(row.querySelector('[data-spec="TX14"]').textContent).toBe("Empréstimo recebido");
    expect(row.textContent).not.toMatch(P21);
  });
});

describe("troca de organização com resposta atrasada", () => {
  it("a movimentação da organização antiga não aparece na nova", async () => {
    let resolveOld;
    listDebtMovementsMock.mockImplementation((org) =>
      org === "org-old" ? new Promise((r) => { resolveOld = r; }) : Promise.resolve({ items: [] }));
    const { container, rerender } = renderPage({ organizationId: "org-old" });
    await waitFor(() => expect(listDebtMovementsMock).toHaveBeenCalledWith("org-old", expect.anything()));
    rerender(
      <TransacoesPage onNav={vi.fn()} onNewTx={vi.fn()} onEditTx={vi.fn()} isMobile={false} dataMode="live"
        organizationId="org-new" transactionsRefreshToken={0} onTransactionsInvalidate={vi.fn()} />,
    );
    await waitFor(() => expect(listDebtMovementsMock).toHaveBeenCalledWith("org-new", expect.anything()));
    resolveOld({ items: [settlement] });
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector('[data-tx-row="debt-movement:m-settle"]')).toBeNull();
    expect(rows(container).length).toBe(7);
  });
});

describe("mês sem dívida: igual a hoje", () => {
  beforeEach(() => {
    summaryMock = { total_income: 0, total_expenses: 5869.87, total_refunds: 0, balance: -5869.87, currency: "BRL", debt_movements: null };
    transactionsList = decList.slice(1);
  });

  it("não chama E24, não tem etiqueta nem abatimento, e a soma é o saldo", async () => {
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(6));
    expect(listDebtMovementsMock).not.toHaveBeenCalled();
    expect(container.querySelector('[data-spec="TX14"]')).toBeNull();
    expect(container.querySelector("[data-layout]")).toBeNull();
    expect(container.textContent).not.toContain("Abatimento de dívida");
    expect(screen.getByTestId("transactions-list-header").textContent).toContain(`−R$${NB}5.869,87`);
  });

  it("com filtro que zera debt_movements a linha de custo vem como gasto comum, sem selo de movimentação", async () => {
    transactionsList = [tx("c1", "05/12/2026", "Juros · Quitação · Financiamento do carro", -606.83,
      { debtLink: { debt_id: "debt-car", debt_name: "Financiamento do carro", role: "movement_cost", installment_number: null, installments_total: 48 } })];
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(1));
    expect(container.querySelector("[data-spec]")?.getAttribute("data-spec")).not.toBe("TX13");
    expect(container.querySelector('[data-spec="TX12"]')).toBeNull();
    expect(container.querySelector('[data-spec="TX14"]')).toBeNull();
    expect(container.textContent).toContain(`−R$${NB}606,83`);
  });
});

describe("parcela de dívida", () => {
  beforeEach(() => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
  });

  it("selo na linha; excluir pede a confirmação da parcela e confirma pela exclusão de sempre", async () => {
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    expect(container.querySelector('[data-tx-row="t1"] [data-spec="TX12"]').textContent).toBe("Financiamento do apartamento · 34/240");
    await userEvent.click(screen.getByLabelText("Excluir Apartamento"));
    const dialog = await screen.findByTestId("debt-installment-delete-confirm");
    expect(dialog.textContent).toContain(
      "Esta é a parcela 34/240 de Financiamento do apartamento. Excluir tira o pagamento da dívida: ela volta a ficar a pagar. Dá para desfazer.");
    await userEvent.click(within(dialog).getByRole("button", { name: /Excluir/ }));
    await waitFor(() => expect(removeTransactionMock).toHaveBeenCalledWith("t1"));
    // a dívida é avisada para refazer a leitura (a parcela volta a “a confirmar”)
    await waitFor(() => expect(notifyDebtChangedMock).toHaveBeenCalledWith("org-test", "debt-apt"));
  });

  it("excluir uma transação comum não avisa nenhuma dívida", async () => {
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    await userEvent.click(screen.getByLabelText("Excluir Mercado"));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /Excluir/ }));
    await waitFor(() => expect(removeTransactionMock).toHaveBeenCalledWith("t2"));
    expect(notifyDebtChangedMock).not.toHaveBeenCalled();
  });

  it("excluir uma transação comum continua com a confirmação de sempre", async () => {
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    await userEvent.click(screen.getByLabelText("Excluir Mercado"));
    expect(screen.queryByTestId("debt-installment-delete-confirm")).toBeNull();
    expect(await screen.findByText("Excluir esta transação?")).toBeTruthy();
  });
});

describe("caminho real do adaptador (debt_link do fio → linha)", () => {
  /* Nada de debtLink escrito à mão: a linha sai do exemplo de contrato pelo mesmo caminho de `listTransactions`. */
  const realRow = () => mapApiTransactionToUi(unwrapMoney(stampCurrency(fixture.transaction_with_debt_link, "value")));

  it("o selo e a confirmação de exclusão da parcela aparecem a partir do debt_link do fio", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [] });
    const row = realRow();
    transactionsList = [row];
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(1));
    expect(container.querySelector('[data-spec="TX12"]').textContent).toBe("Financiamento do carro · 13/48");
    await userEvent.click(screen.getByLabelText(`Excluir ${row.desc}`));
    const dialog = await screen.findByTestId("debt-installment-delete-confirm");
    expect(dialog.textContent).toContain(
      "Esta é a parcela 13/48 de Financiamento do carro. Excluir tira o pagamento da dívida: ela volta a ficar a pagar. Dá para desfazer.");
    await userEvent.click(within(dialog).getByRole("button", { name: /Excluir/ }));
    await waitFor(() => expect(notifyDebtChangedMock).toHaveBeenCalledWith(
      "org-test", fixture.transaction_with_debt_link.debt_link.debt_id));
  });
});

describe("contagem do cabeçalho (inclui as movimentações)", () => {
  it("dezembro: 7 transações + 1 movimentação = 8 transações, também no celular", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    const { container, unmount } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    expect(screen.getByTestId("transactions-list-header").textContent).toMatch(/^8transações/);
    unmount();
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    const phone = renderPage({ isMobile: true });
    await waitFor(() => expect(phone.container.querySelector('[data-spec="TX11"]')).not.toBeNull());
    await waitFor(() => expect(screen.getByTestId("transactions-list-header").textContent).toMatch(/^8transações/));
  });
  it("TX22: a movimentação sem conta não aparece e não entra na contagem (count do resumo = 2, linhas = 1)", async () => {
    summaryMock.debt_movements = { ...summaryMock.debt_movements, count: 2 };
    listDebtMovementsMock.mockResolvedValue({ items: [settlement, { ...received, id: "m-noacc", account: null }] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    expect(container.querySelector('[data-tx-row="debt-movement:m-noacc"]')).toBeNull();
    expect(screen.getByTestId("transactions-list-header").textContent).toMatch(/^8transações/);
  });
  it("novembro: 1 transação + 1 movimentação = 2 transações", async () => {
    vi.setSystemTime(new Date("2026-11-30T12:00:00"));
    summaryMock = summaryOf(fixture.transactions_summary_with_debt_received);
    transactionsList = novList;
    listDebtMovementsMock.mockResolvedValue({ items: [received] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(2));
    expect(screen.getByTestId("transactions-list-header").textContent).toMatch(/^2transações/);
  });
});

describe("faixa de números na sua própria linha", () => {
  it("com 4 números o espaço da faixa ocupa a linha toda (sem largura máxima nem recuo à direita)", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    const slot = screen.getByTestId("transactions-stats-slot");
    expect(slot.style.flex).toBe("1 1 100%");
    expect(slot.style.maxWidth).toBe("");
    // o título e a faixa são irmãos na linha do título, e a faixa quebra para baixo (flex-wrap + 100%)
    const row = screen.getByTestId("transactions-title-row");
    expect(row.style.flexWrap).toBe("wrap");
    expect(slot.parentElement).toBe(row);
  });
  it("mês sem dívida: o espaço de sempre (420 px, até 900)", async () => {
    summaryMock = { total_income: 0, total_expenses: 5869.87, total_refunds: 0, balance: -5869.87, currency: "BRL", debt_movements: null };
    transactionsList = decList.slice(1);
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(6));
    const slot = screen.getByTestId("transactions-stats-slot");
    expect(slot.style.flex).toBe("1 1 420px");
    expect(slot.style.maxWidth).toBe("900px");
  });
});

describe("duas moedas: total nulo mas detalhe por moeda", () => {
  it("as figuras ficam à vista como “—”; a soma da lista nula esconde a soma de sempre", async () => {
    summaryMock = {
      ...summaryOf(fixture.transactions_summary_with_debt_movements),
    };
    summaryMock.debt_movements = {
      paydown: null, received: null, count: 1, list_sum: null,
      paydown_by_currency: [{ amount: "49403.17", currency: "BRL" }, { amount: "1000.00", currency: "USD" }],
      received_by_currency: [{ amount: "20000.00", currency: "BRL" }, { amount: "500.00", currency: "USD" }],
      list_sum_by_currency: [],
    };
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    const values = (n) => container.querySelector(`[data-fig="${n}"] [data-spec="TX2"]`).textContent;
    expect(values("abatimento")).toBe("—");
    expect(values("recebido")).toBe("—");
    expect(container.querySelector('[data-fig="abatimento"]').textContent).not.toMatch(/0,00/);
  });
  it("celular: o cartão mantém as duas linhas como “—”", async () => {
    summaryMock = summaryOf(fixture.transactions_summary_with_debt_movements);
    summaryMock.debt_movements = {
      paydown: null, received: null, count: 1, list_sum: null,
      paydown_by_currency: [{ amount: "1.00", currency: "BRL" }, { amount: "1.00", currency: "USD" }],
      received_by_currency: [{ amount: "2.00", currency: "BRL" }, { amount: "2.00", currency: "USD" }],
      list_sum_by_currency: [],
    };
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    const { container } = renderPage({ isMobile: true });
    await waitFor(() => expect(container.querySelector('[data-spec="TX24"]')).not.toBeNull());
    expect(container.querySelector('[data-spec="TX24"]').textContent).toBe("Abatimento de dívida—");
    expect(container.querySelector('[data-spec="TX27"]').textContent).toBe("Empréstimo recebido—");
  });
});

describe("ordenação fora da data", () => {
  it("avisa que as movimentações aparecem na ordenação por data, e não as mistura", async () => {
    sortOverride = [{ field: "amount", dir: "desc" }];
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(7));
    expect(screen.getByTestId("debt-movements-sort-note").textContent).toBe("Movimentações de dívida aparecem na ordenação por data.");
    expect(container.querySelector('[data-tx-row="debt-movement:m-settle"]')).toBeNull();
  });
  it("na ordenação por data o aviso não existe", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    expect(screen.queryByTestId("debt-movements-sort-note")).toBeNull();
  });
});

describe("falha na leitura das movimentações (E24)", () => {
  it("mostra o aviso na lista; “Tentar de novo” refaz a chamada e, vindo a resposta, a linha aparece", async () => {
    listDebtMovementsMock.mockRejectedValueOnce(new Error("boom")).mockResolvedValue({ items: [settlement] });
    const { container } = renderPage();
    const alert = await screen.findByTestId("debt-movements-error");
    expect(alert.textContent).toContain("Não foi possível carregar as movimentações de dívida.");
    expect(rows(container).length).toBe(7);
    await userEvent.click(within(alert).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(rows(container).length).toBe(8));
    expect(screen.queryByTestId("debt-movements-error")).toBeNull();
    expect(listDebtMovementsMock).toHaveBeenCalledTimes(2);
  });
  it("só chama E24 com as duas datas do período", async () => {
    // período sem fim (ex.: personalizado incompleto) → nenhuma chamada
    localStorage.clear();
    listDebtMovementsMock.mockResolvedValue({ items: [] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBeGreaterThan(0));
    for (const [, query] of listDebtMovementsMock.mock.calls) {
      expect(query.dateStart).toBeTruthy();
      expect(query.dateEnd).toBeTruthy();
    }
  });
});

describe("detalhe da transação (parcela e custo)", () => {
  it("parcela: o painel mostra o selo como link para a dívida", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    await userEvent.click(container.querySelector('[data-tx-row="t1"]'));
    // dois selos: o da linha e o do painel (campo “Dívida”)
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Ver Financiamento do apartamento · 34/240" }).length).toBe(2));
    await userEvent.click(screen.getAllByRole("button", { name: "Ver Financiamento do apartamento · 34/240" })[1]);
    expect(navigateMock).toHaveBeenCalledWith({ to: "/debts/$debtId", params: { debtId: "debt-apt" } });
  });
  it("custo de movimentação: o painel mostra “Ver {dívida} ›”", async () => {
    summaryMock = { total_income: 0, total_expenses: 606.83, total_refunds: 0, balance: -606.83, currency: "BRL", debt_movements: null };
    transactionsList = [tx("c1", "05/12/2026", "Juros · Quitação · Financiamento do carro", -606.83,
      { debtLink: { debt_id: "debt-car", debt_name: "Financiamento do carro", role: "movement_cost", installment_number: null, installments_total: 48 } })];
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(1));
    await userEvent.click(container.querySelector('[data-tx-row="c1"]'));
    await userEvent.click(await screen.findByText("Ver Financiamento do carro ›"));
    expect(navigateMock).toHaveBeenCalledWith({ to: "/debts/$debtId", params: { debtId: "debt-car" } });
  });
});

describe("cabeçalho da lista (TX10, TX11)", () => {
  it("computador: a soma tem data-spec TX10 e vem de list_sum", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    const { container } = renderPage();
    await waitFor(() => expect(rows(container).length).toBe(8));
    expect(screen.getByTestId("transactions-list-header").querySelector('[data-spec="TX10"]').textContent).toContain(`−R$${NB}54.006,40`);
  });

  it("celular: o ⌄ da soma (TX11) abre a folha de resumo de sempre quando o cartão está aberto", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    const { container } = renderPage({ isMobile: true });
    await waitFor(() => expect(container.querySelector('[data-spec="TX11"]')).not.toBeNull());
    expect(container.querySelector('[data-spec="TX11"]').textContent).toContain(`−R$${NB}54.006,40`);
  });
});

describe("celular: folha da movimentação", () => {
  it("o título aparece uma vez só (na folha), sem h2 vazio", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    const { container } = renderPage({ isMobile: true });
    await waitFor(() => expect(rows(container).length).toBe(8));
    await userEvent.click(container.querySelector('[data-tx-row="debt-movement:m-settle"]'));
    const dialog = await screen.findByRole("dialog");
    const headings = [...dialog.querySelectorAll("h2")];
    expect(headings.every((h) => h.textContent.trim() !== "")).toBe(true);
    expect(within(dialog).getAllByText("Quitação do Financiamento do carro").length).toBe(1);
  });
});

describe("celular", () => {
  it("o cartão de resumo mostra o mês e a linha de abatimento", async () => {
    listDebtMovementsMock.mockResolvedValue({ items: [settlement] });
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    const { container } = renderPage({ isMobile: true });
    await waitFor(() => expect(container.querySelector('[data-spec="TX23"]')).not.toBeNull());
    expect(container.querySelector('[data-spec="TX23"]').textContent).toContain("Resultado de dezembro");
    expect(container.querySelector('[data-spec="TX24"]').textContent).toBe(`Abatimento de dívida−R$${NB}49.403,17`);
    expect(container.querySelector('[data-spec="TX23"]').textContent).not.toMatch(P21);
  });
});
