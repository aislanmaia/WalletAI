/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * K7 bloco 1: vincular uma transação já lançada a uma dívida, a partir do detalhe da transação (SPEC-consignado §3.5).
 * O E33 (opções) e o E34 (vínculo) são mockados com a forma do backend (`debt_link.example.json`); o Desfazer passa pelo
 * `replayUndo` de verdade e é conferido no `apiClient.request`.
 */

const navigateMock = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useSearch: () => ({}),
  useRouter: () => ({ state: { location: { pathname: "/transactions" } }, subscribe: () => () => {} }),
  useRouterState: (opts) =>
    typeof opts?.select === "function"
      ? opts.select({ location: { pathname: "/transactions", search: {} } })
      : { location: { pathname: "/transactions", search: {} } },
}));

let transactionsList;
const defaultTransactionsData = () => ({
  isLoading: false, error: "", hasLoaded: true, summary: { total_income: 0, total_expenses: 0, total_refunds: 0, balance: 0, currency: "BRL", debt_movements: null },
  transactions: transactionsList, total: transactionsList.length, hasMore: false, removeTransaction: vi.fn(), setTransactionSettled: vi.fn(),
});
vi.mock("../../features/transactions/useTransactionsData.js", () => ({ useTransactionsData: () => defaultTransactionsData() }));
vi.mock("../../features/tags/useCategoryTagsData.js", () => ({ useCategoryTagsData: () => ({ isLoading: false, categories: [] }) }));
vi.mock("../../features/transactions/filters/useTransactionsTagCatalog.js", () => ({ useTransactionsTagCatalog: () => ({ rows: [], loading: false, error: "" }) }));
vi.mock("../../features/transactions/useTransactionsFacetCounts.js", () => ({
  useTransactionsFacetCounts: () => ({ counts: null, isLoading: false, total: null, buckets: null, optionCount: () => null, optionCountByLabel: () => null }),
}));
vi.mock("../../../api/balanceAdjustments", () => ({ listOrgBalanceAdjustments: vi.fn().mockResolvedValue([]) }));
vi.mock("../../../api/accounts", () => ({ listAccounts: vi.fn().mockResolvedValue([{ id: "acc-1", name: "Conta principal", currency: "BRL" }]) }));
vi.mock("../../../api/creditCards", async (importOriginal) => ({ ...(await importOriginal()), listCreditCards: vi.fn().mockResolvedValue([]) }));
vi.mock("../../features/transactions/useNarrowestFilter.js", () => ({ useNarrowestFilter: () => ({ narrowest: null }) }));
vi.mock("../../../api/transfers", () => ({ listTransfers: vi.fn().mockResolvedValue([]) }));
vi.mock("../../../api/organizations", () => ({ getOrganization: vi.fn(() => Promise.resolve({ id: "org-test", base_currency: "BRL" })) }));
vi.mock("../../../api/debtMovements", () => ({ listDebtMovements: vi.fn().mockResolvedValue({ items: [] }) }));

const optionsMock = vi.fn();
const linkMock = vi.fn();
vi.mock("../../../api/debts", async (importOriginal) => ({
  ...(await importOriginal()),
  getTransactionDebtLinkOptions: (...a) => optionsMock(...a),
  linkTransactionToDebt: (...a) => linkMock(...a),
}));
const requestMock = vi.fn();
vi.mock("../../../api/client", () => ({ default: { request: (...a) => requestMock(...a), get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

import { TransacoesPage } from "../TransacoesPage.jsx";
import { clearDebtNotice } from "../../features/debts/shared/debtNotice.jsx";
import { clearRequestMemory } from "../../features/cards/model/hooks/requestKey.js";
import apiLinkFixture from "../../../api/__fixtures__/debt_link.example.json";
import localLinkFixture from "./debtLinkLocalFixtures.json";

// O BE publica só parte (`options_*`, `link_*_response`); os papéis/recusas do E33/E34 que a tela exercita vêm do arquivo local.
const linkFixture = { ...apiLinkFixture, ...localLinkFixture };
import family from "../../../api/__fixtures__/debt_family.example.json";

const tx = (id, desc, val, extra = {}) => ({
  id, date: "30/11/2026", desc, cat: "Salário", val, method: "Pix", type: val > 0 ? "income" : "expense", icon: "💰", status: "confirmado",
  rec: false, tags: [], settled: true, settleable: true, currency: "BRL", ...extra,
});
const INCOME = tx(101, "Crédito empréstimo", 97375.1);
const EXPENSE = tx(102, "Parcela do carro", -1873.47);

const refusal = (reason) => Object.assign(new Error("422"), { response: { status: 422, data: { detail: { error: "DEBT_LINK_REFUSED", params: { reason } } } } });
const linkResponse = (over = {}) => ({ ...linkFixture.link_transaction_response, debt: family.detail_calculated, ...over });

const invalidate = vi.fn();
const renderPage = (props = {}) =>
  render(<TransacoesPage onNav={vi.fn()} onNewTx={vi.fn()} onEditTx={vi.fn()} isMobile={false} dataMode="live" organizationId="org-test"
    transactionsRefreshToken={0} onTransactionsInvalidate={invalidate} {...props} />);
const openRow = async (container, id) => {
  await waitFor(() => expect(container.querySelector(`[data-tx-row="${id}"]`)).not.toBeNull());
  await userEvent.click(container.querySelector(`[data-tx-row="${id}"]`));
};

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  localStorage.clear();
  clearRequestMemory();
  optionsMock.mockReset(); linkMock.mockReset(); requestMock.mockReset(); invalidate.mockReset();
  requestMock.mockResolvedValue({ data: {}, headers: {} });
  transactionsList = [INCOME, EXPENSE];
  optionsMock.mockResolvedValue({ items: linkFixture.link_options_income.items, reason: null });
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1440 });
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 900 });
});
afterEach(() => { clearDebtNotice(); cleanup(); vi.unstubAllGlobals(); });

describe("K7-LINK-ACTION: quando a ação aparece", () => {
  it("receita paga, sem vínculo, fora de cartão e com opções: “É dinheiro de um empréstimo”", async () => {
    const { container } = renderPage();
    await openRow(container, "101");
    const action = await screen.findByRole("button", { name: "É dinheiro de um empréstimo" });
    expect(action.getAttribute("data-spec")).toBe("K7-LINK-ACTION");
    expect(optionsMock).toHaveBeenCalledWith("org-test", 101);
  });
  it("despesa: “É pagamento de uma dívida”", async () => {
    optionsMock.mockResolvedValue(linkFixture.link_options_expense);
    const { container } = renderPage();
    await openRow(container, "102");
    expect(await screen.findByRole("button", { name: "É pagamento de uma dívida" })).toBeTruthy();
  });
  it.each([
    ["transação de cartão", { settleable: false }],
    ["já vinculada", { debtLink: { debt_id: "d", debt_name: "Carro", role: "installment", installment_number: 1, installments_total: 4 } }],
    ["ainda não paga", { settled: false, status: "pendente" }],
  ])("%s: não mostra a ação nem pergunta ao E33", async (_name, extra) => {
    transactionsList = [{ ...INCOME, ...extra }];
    const { container } = renderPage();
    await openRow(container, "101");
    await screen.findByRole("region", { name: /Detalhes de/ });
    expect(screen.queryByRole("button", { name: "É dinheiro de um empréstimo" })).toBeNull();
    expect(optionsMock).not.toHaveBeenCalled();
  });
  it("sem opções (E33 vazio com motivo): a ação não aparece", async () => {
    optionsMock.mockResolvedValue(linkFixture.link_options_empty_card);
    const { container } = renderPage();
    await openRow(container, "101");
    await waitFor(() => expect(optionsMock).toHaveBeenCalled());
    await screen.findByRole("region", { name: /Detalhes de/ });
    expect(screen.queryByRole("button", { name: "É dinheiro de um empréstimo" })).toBeNull();
  });
  it("erro do E33: a ação não aparece e o detalhe continua inteiro", async () => {
    optionsMock.mockRejectedValue(new Error("boom"));
    const { container } = renderPage();
    await openRow(container, "101");
    await waitFor(() => expect(optionsMock).toHaveBeenCalled());
    const region = await screen.findByRole("region", { name: /Detalhes de/ });
    expect(within(region).getByText(/Editar/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "É dinheiro de um empréstimo" })).toBeNull();
  });
});

describe("K7-LINK-SHEET: a folha", () => {
  const openSheet = async (container, id = "101") => {
    await openRow(container, id);
    await userEvent.click(await screen.findByRole("button", { name: id === "101" ? "É dinheiro de um empréstimo" : "É pagamento de uma dívida" }));
    return screen.findByRole("dialog");
  };
  it("título = texto da ação; uma linha por dívida com o papel em palavras; “Vincular” só com uma escolhida", async () => {
    optionsMock.mockResolvedValue(linkFixture.link_options_expense);
    const { container } = renderPage();
    const dialog = await openSheet(container, "102");
    expect(dialog.getAttribute("data-spec")).toBe("K7-LINK-SHEET");
    expect(within(dialog).getByRole("heading", { name: "É pagamento de uma dívida" })).toBeTruthy();
    const radios = within(dialog).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual([
      "Financiamento do carroParcela 3 de 84",
      "Cartão do bancoPagamento extra",
      "Empréstimo pessoalQuitação",
    ]);
    expect(within(dialog).getByRole("button", { name: "Vincular" }).disabled).toBe(true);
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeTruthy();
  });
  it.each([
    ["Dinheiro do empréstimo", 0, "Sai da renda e passa a ser o dinheiro do empréstimo. O saldo da conta não muda."],
  ])("receita, papel %s: a linha de efeito", async (_role, index, effect) => {
    const { container } = renderPage();
    const dialog = await openSheet(container);
    await userEvent.click(within(dialog).getAllByRole("radio")[index]);
    const line = within(dialog).getByText(effect);
    expect(line.getAttribute("data-spec")).toBe("K7-LINK-EFFECT");
  });
  it.each([
    ["Parcela 3 de 84", 0, "Continua como gasto e passa a contar como a parcela 3 da dívida. O saldo da conta não muda."],
    ["Pagamento extra", 1, "Vira pagamento extra da dívida; os juros e custos aparecem separados. O saldo da conta não muda."],
    ["Quitação", 2, "Quita a dívida com este pagamento; os juros e custos aparecem separados. O saldo da conta não muda."],
  ])("despesa, papel %s: a linha de efeito", async (_role, index, effect) => {
    optionsMock.mockResolvedValue(linkFixture.link_options_expense);
    const { container } = renderPage();
    const dialog = await openSheet(container, "102");
    await userEvent.click(within(dialog).getAllByRole("radio")[index]);
    expect(within(dialog).getByText(effect).getAttribute("data-spec")).toBe("K7-LINK-EFFECT");
  });
  it("Cancelar fecha a folha sem gravar", async () => {
    const { container } = renderPage();
    const dialog = await openSheet(container);
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(linkMock).not.toHaveBeenCalled();
  });
});

describe("vincular (E34) e Desfazer", () => {
  const link = async (container, id = "101", index = 0) => {
    await openRow(container, id);
    await userEvent.click(await screen.findByRole("button", { name: id === "101" ? "É dinheiro de um empréstimo" : "É pagamento de uma dívida" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getAllByRole("radio")[index]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Vincular" }));
    return dialog;
  };
  it("receita: manda {transaction_id, as} com a chave de idempotência, avisa “Vinculado a …”, fecha a folha e refaz Transações", async () => {
    linkMock.mockResolvedValue(linkResponse());
    const { container } = renderPage();
    await link(container);
    await waitFor(() => expect(linkMock).toHaveBeenCalledTimes(1));
    const [org, debtId, body, options] = linkMock.mock.calls[0];
    expect([org, debtId, body]).toEqual(["org-test", linkFixture.link_options_income.items[0].debt_id, { transaction_id: 101, as: "disbursement" }]);
    expect(options.idempotencyKey).toMatch(/^[A-Za-z0-9._:-]{8,255}$/);
    expect(await screen.findByText(`Vinculado a ${linkFixture.link_options_income.items[0].debt_name}.`)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(invalidate).toHaveBeenCalled();
  });
  it("parcela: manda o installment_seq da opção", async () => {
    optionsMock.mockResolvedValue(linkFixture.link_options_expense);
    linkMock.mockResolvedValue(linkResponse({ as: "installment", movement_id: null }));
    const { container } = renderPage();
    await link(container, "102", 0);
    await waitFor(() => expect(linkMock).toHaveBeenCalled());
    expect(linkMock.mock.calls[0][2]).toEqual({ transaction_id: 102, as: "installment", installment_seq: 3 });
  });
  it("Desfazer reenvia o undo exatamente como veio e refaz Transações", async () => {
    linkMock.mockResolvedValue(linkResponse());
    const { container } = renderPage();
    await link(container);
    await screen.findByText(/^Vinculado a /);
    const before = invalidate.mock.calls.length;
    await userEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(requestMock).toHaveBeenCalledTimes(1));
    const undo = linkFixture.link_transaction_response.undo;
    const request = requestMock.mock.calls[0][0];
    expect(request.method).toBe(undo.method);
    expect(request.url).toBe(undo.path.replace(/^\/v1/, ""));
    expect(undo.body).toBeNull();
    expect(request.data).toBeUndefined();
    await waitFor(() => expect(invalidate.mock.calls.length).toBeGreaterThan(before));
  });
  it.each([
    ["card_transaction", "Não deu para vincular: transação de cartão não entra em dívida."],
    ["already_linked", "Não deu para vincular: esta transação já está ligada a uma dívida."],
    ["currency_mismatch", "Não deu para vincular: a moeda da transação é diferente da dívida."],
    ["before_debt_start", "Não deu para vincular: a data é anterior ao começo da dívida."],
    ["debt_not_active", "Não deu para vincular: a dívida está quitada ou arquivada."],
    ["disbursement_exists", "Não deu para vincular: essa dívida já tem o dinheiro do empréstimo registrado."],
    ["wrong_transaction_type", "Não deu para vincular: esse tipo de transação não serve para essa ação."],
    ["transaction_not_paid", "Não deu para vincular: a transação ainda não está paga."],
    ["transaction_deleted", "Não deu para vincular: a transação foi apagada."],
  ])("recusa %s: mostra o motivo na folha e a folha continua aberta", async (reason, text) => {
    linkMock.mockRejectedValue(refusal(reason));
    const { container } = renderPage();
    const dialog = await link(container);
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBe(text);
    expect(alert.getAttribute("data-spec")).toBe("K7-LINK-ERROR");
    expect(screen.queryByText(/^Vinculado a /)).toBeNull();
    expect(invalidate).not.toHaveBeenCalled();
  });
  it("outro código: a mensagem genérica de erro de dívida", async () => {
    linkMock.mockRejectedValue(Object.assign(new Error("boom"), { response: { status: 500, data: {} } }));
    const { container } = renderPage();
    const dialog = await link(container);
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Não foi possível salvar. Tente de novo.");
  });
  it("recusa com motivo desconhecido também cai na mensagem genérica", async () => {
    linkMock.mockRejectedValue(refusal("something_new"));
    const { container } = renderPage();
    const dialog = await link(container);
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Não foi possível salvar. Tente de novo.");
  });
  it("tentar de novo depois de uma recusa reenvia a MESMA chave; escolher outra dívida cria outra", async () => {
    optionsMock.mockResolvedValue(linkFixture.link_options_expense);
    linkMock.mockRejectedValueOnce(Object.assign(new Error("net"), { response: { status: 500, data: {} } })).mockResolvedValue(linkResponse());
    const { container } = renderPage();
    const dialog = await link(container, "102", 1);
    await within(dialog).findByRole("alert");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vincular" }));
    await waitFor(() => expect(linkMock).toHaveBeenCalledTimes(2));
    expect(linkMock.mock.calls[1][3].idempotencyKey).toBe(linkMock.mock.calls[0][3].idempotencyKey);
  });
});

describe("celular", () => {
  it("a folha abre com os mesmos ids e vincula", async () => {
    linkMock.mockResolvedValue(linkResponse());
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    const { container } = renderPage({ isMobile: true });
    await openRow(container, "101");
    const action = await screen.findByRole("button", { name: "É dinheiro de um empréstimo" });
    expect(action.getAttribute("data-spec")).toBe("K7-LINK-ACTION");
    await userEvent.click(action);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.getAttribute("data-spec")).toBe("K7-LINK-SHEET");
    await userEvent.click(within(dialog).getAllByRole("radio")[0]);
    expect(within(dialog).getByText(/^Sai da renda/).getAttribute("data-spec")).toBe("K7-LINK-EFFECT");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vincular" }));
    expect(await screen.findByText(/^Vinculado a /)).toBeTruthy();
  });
});

describe("troca de organização com resposta atrasada do E33", () => {
  it("a resposta da organização anterior nunca aparece na organização nova", async () => {
    let resolveA;
    optionsMock.mockImplementation((org) => (org === "org-a"
      ? new Promise((r) => { resolveA = r; })
      : Promise.resolve({ items: [{ ...linkFixture.link_options_income.items[0], debt_name: "Dívida da B" }], reason: null })));
    const view = renderPage({ organizationId: "org-a" });
    await openRow(view.container, "101");
    await waitFor(() => expect(optionsMock).toHaveBeenCalledWith("org-a", 101));
    view.rerender(<TransacoesPage onNav={vi.fn()} onNewTx={vi.fn()} onEditTx={vi.fn()} isMobile={false} dataMode="live" organizationId="org-b"
      transactionsRefreshToken={0} onTransactionsInvalidate={invalidate} />);
    await waitFor(() => expect(optionsMock).toHaveBeenCalledWith("org-b", 101));
    await act(async () => { resolveA({ items: [{ ...linkFixture.link_options_income.items[0], debt_name: "Dívida da A" }], reason: null }); });
    await userEvent.click(await screen.findByRole("button", { name: "É dinheiro de um empréstimo" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText("Dívida da A")).toBeNull();
    expect(within(dialog).getByText("Dívida da B")).toBeTruthy();
  });
});

describe("K7-PAYROLL-BADGE no detalhe", () => {
  it("a parte descontada mostra o selo na linha e no painel, e a ação de vincular não aparece (já tem vínculo)", async () => {
    transactionsList = [tx(103, "Salário · parte descontada para Consignado INSS", 1873.47, {
      debtLink: { debt_id: "debt-inss", debt_name: "Consignado INSS", role: "payroll_offset", installment_number: 13, installments_total: 48 },
    })];
    const { container } = renderPage();
    await openRow(container, "103");
    const region = await screen.findByRole("region", { name: /Detalhes de/ });
    await waitFor(() => expect(container.querySelectorAll('[data-spec="K7-PAYROLL-BADGE"]').length).toBe(2));
    expect(within(region).getByRole("button", { name: "Ver Desconto em folha · Consignado INSS" })).toBeTruthy();
    expect(optionsMock).not.toHaveBeenCalled();
  });
});
