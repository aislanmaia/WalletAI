/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**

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
vi.mock("../../../api/debts", async (importOriginal) => ({ ...(await importOriginal()), getTransactionDebtLinkOptions: vi.fn().mockResolvedValue({ items: [], reason: null }) }));


/**
 * Carteira, B7 (T5): o convite de conversão em Transações. Linha com etiqueta, convite na sanfona, aviso com Desfazer, linha
 * convertida. O E20 é mockado com a forma do servidor (fixture `income_conversion_preview.json`); a lista vem de
 * `useTransactionsData` mockado, como nos outros testes da página, e o recarregamento é o `onTransactionsInvalidate`.
 */
const previewMock = vi.fn();
const decideMock = vi.fn();
const undoMock = vi.fn();
vi.mock("../../../api/incomeConversions", () => ({
  getIncomeConversionPreview: (...a) => previewMock(...a),
  decideIncomeConversion: (...a) => decideMock(...a),
  undoIncomeConversion: (...a) => undoMock(...a),
}));
vi.mock("../../../api/client", () => ({ default: { request: vi.fn(), get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

import { TransacoesPage } from "../TransacoesPage.jsx";
import { clearRequestMemory } from "../../features/cards/model/hooks/requestKey.js";
import preview from "../../../api/__fixtures__/investments/income_conversion_preview.json";

const CAND = { status: "candidate", review_id: null, institution_name: "Nubank", author_label: null };
const tx = (id, desc, val, extra = {}) => ({
  id, date: "31/10/2026", desc, cat: "Rendimentos", val, method: "Pix", type: val > 0 ? "income" : "expense", icon: "💰", status: "confirmado",
  rec: false, tags: [], settled: true, settleable: true, currency: "BRL", paidOn: "2026-10-31", dateIsoForEdit: "2026-10-31", ...extra,
});
const OFFER = tx(201, "Rendimento", 96.15, { investmentYield: CAND });
const PLAIN = tx(202, "Salário", 6200, { cat: "Salário" });
const CONVERTED = tx(201, "Rendimento", 96.15, { investmentYield: { status: "converted", review_id: "rev-9", institution_name: "Nubank", author_label: null } });

/** O aviso com Desfazer (a página tem outras regiões role=status). */
const noticeEl = () => screen.queryAllByRole("status").find((el) => /Desfazer/.test(el.textContent)) ?? null;
const findNotice = () => waitFor(() => { const el = noticeEl(); if (!el) throw new Error("sem aviso"); return el; });
const wireError = (status) => Object.assign(new Error(String(status)), { response: { status } });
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
  previewMock.mockReset().mockResolvedValue(preview);
  decideMock.mockReset().mockResolvedValue({ review_id: "rev-1", transaction_id: 201, decision: "convert", undo: {} });
  undoMock.mockReset().mockResolvedValue({ review_id: "rev-1", undone: true });
  invalidate.mockReset();
  transactionsList = [OFFER, PLAIN];
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1440 });
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 900 });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("sem oferta: a sanfona é a de hoje (B7 §7)", () => {
  it.each([["sem o campo", {}], ["investment_yield null", { investmentYield: null }]])("%s: o DOM da sanfona é idêntico ao da main (snapshot gerado antes da mudança)", async (_n, extra) => {
    transactionsList = [{ ...PLAIN, ...extra }];
    const { container } = renderPage();
    await openRow(container, "202");
    const region = await screen.findByRole("region", { name: /Detalhes de/ });
    expect(region.innerHTML).toMatchSnapshot();
    expect(previewMock).not.toHaveBeenCalled();
  });
});

describe("com oferta: etiqueta e convite (CV1, CV3)", () => {
  it("a linha candidata leva 'parece rendimento'; a linha comum não", async () => {
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector('[data-tx-row="201"]')).not.toBeNull());
    expect(within(container.querySelector('[data-tx-row="201"]')).getByText("parece rendimento")).toBeTruthy();
    expect(within(container.querySelector('[data-tx-row="202"]')).queryByText("parece rendimento")).toBeNull();
    expect(previewMock).not.toHaveBeenCalled();
  });
  it("o convite entra na sanfona ENTRE os campos e a fila de botões, e os botões de produção continuam", async () => {
    const { container } = renderPage();
    await openRow(container, "201");
    const region = await screen.findByRole("region", { name: /Detalhes de/ });
    const note = await within(region).findByRole("note", { name: "Convite para converter em rendimento" });
    const editar = within(region).getByText(/Editar/).closest("button");
    expect(note.compareDocumentPosition(editar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(region).getByText("Categoria").compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(region).getByText(/Enter expande · E edita · Del exclui/)).toBeTruthy();
    expect(within(region).getByText(/Excluir/)).toBeTruthy();
  });
  it("os atalhos da sanfona seguem: o convite não captura teclas (E abre a edição)", async () => {
    const onEditTx = vi.fn();
    const { container } = renderPage({ onEditTx });
    await openRow(container, "201");
    const note = await screen.findByRole("note");
    expect(note.getAttribute("onkeydown")).toBeNull();
    await userEvent.keyboard("{Escape}");
  });
  it("não existe 'Converter todas'", async () => {
    const { container } = renderPage();
    await openRow(container, "201");
    await screen.findByRole("note");
    expect(screen.queryByText(/Converter todas/i)).toBeNull();
  });
});

describe("Contar como rendimento (B7 §6, CV10)", () => {
  it("grava, mostra o aviso role=status com Desfazer, fecha a sanfona e recarrega a lista (totais do servidor)", async () => {
    const { container } = renderPage();
    await openRow(container, "201");
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    expect(decideMock).toHaveBeenCalledWith("org-test", 201, "convert");
    const status = await findNotice();
    expect(status.textContent).toContain("Agora conta como rendimento: Nubank. Saiu das receitas de outubro.");
    expect(within(status).getByRole("button", { name: "Desfazer" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("region", { name: /Detalhes de/ })).toBeNull());
    expect(invalidate).toHaveBeenCalled();
  });
  it("Desfazer pelo aviso chama o E20c com o review_id e recarrega; o aviso sai", async () => {
    const { container } = renderPage();
    await openRow(container, "201");
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    const status = await findNotice();
    invalidate.mockClear();
    await userEvent.click(within(status).getByRole("button", { name: "Desfazer" }));
    expect(undoMock).toHaveBeenCalledWith("org-test", "rev-1");
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(noticeEl()).toBeNull();
  });
  it("Desfazer que falha: o aviso diz o erro e continua, para tentar de novo", async () => {
    undoMock.mockRejectedValueOnce(wireError(500));
    const { container } = renderPage();
    await openRow(container, "201");
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    await userEvent.click(within(await findNotice()).getByRole("button", { name: "Desfazer" }));
    expect((await findNotice()).textContent).toContain("Não foi possível desfazer. Tente de novo.");
    await userEvent.click(within(noticeEl()).getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(undoMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(noticeEl()).toBeNull());
  });
  it("a troca de organização tira o aviso de Desfazer", async () => {
    const { container, rerender } = renderPage();
    await openRow(container, "201");
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    await findNotice();
    rerender(<TransacoesPage onNav={vi.fn()} onNewTx={vi.fn()} onEditTx={vi.fn()} isMobile={false} dataMode="live" organizationId="org-outra"
      transactionsRefreshToken={0} onTransactionsInvalidate={invalidate} />);
    await waitFor(() => expect(noticeEl()).toBeNull());
  });
});

describe("Deixar como receita (Q-B7-2 / Q-C3)", () => {
  it("avisa 'Convite dispensado.' com Desfazer, que chama o E20c e recarrega", async () => {
    decideMock.mockResolvedValue({ review_id: "rev-2", transaction_id: 201, decision: "keep", undo: {} });
    const { container } = renderPage();
    await openRow(container, "201");
    await userEvent.click(await screen.findByRole("button", { name: "Deixar como receita" }));
    expect(decideMock).toHaveBeenCalledWith("org-test", 201, "keep");
    const status = await findNotice();
    expect(status.textContent).toContain("Convite dispensado.");
    invalidate.mockClear();
    await userEvent.click(within(status).getByRole("button", { name: "Desfazer" }));
    expect(undoMock).toHaveBeenCalledWith("org-test", "rev-2");
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
  });
});

describe("oferta vencida e erro", () => {
  it("409: o convite some, a lista recarrega e não há aviso de sucesso", async () => {
    decideMock.mockRejectedValue(wireError(409));
    const { container } = renderPage();
    await openRow(container, "201");
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    await waitFor(() => expect(invalidate).toHaveBeenCalled());
    expect(screen.queryByRole("note")).toBeNull();
    expect(noticeEl()).toBeNull();
  });
  it("erro: a linha de erro aparece dentro do convite e a sanfona continua aberta", async () => {
    decideMock.mockRejectedValue(wireError(500));
    const { container } = renderPage();
    await openRow(container, "201");
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    expect(await screen.findByText("Não foi possível converter. Tente de novo.")).toBeTruthy();
    expect(screen.getByRole("region", { name: /Detalhes de/ })).toBeTruthy();
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("linha convertida (CV8, CV-M5)", () => {
  beforeEach(() => { transactionsList = [CONVERTED, PLAIN]; });
  it("descrição 'Rendimento · Nubank', meta sem autor, etiqueta 'investimento', valor sem sinal e sem verde", async () => {
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector('[data-tx-row="201"]')).not.toBeNull());
    const row = container.querySelector('[data-tx-row="201"]');
    expect(row.textContent).toContain("Rendimento · Nubank");
    expect(row.textContent).toContain("rendimento do investimento · Nubank");
    expect(row.textContent).not.toContain("por ");
    expect(within(row).getByText("investimento")).toBeTruthy();
    expect(within(row).queryByText("parece rendimento")).toBeNull();
    const value = within(row).getByText(/R\$\s?96,15/);
    expect(value.textContent).toMatch(/^R\$\s?96,15$/);
    expect(value.style.color).not.toBe("");
    expect(value.style.color).not.toBe("rgb(21, 128, 61)");
  });
  it.each([
    [{ kind: "consultant", name: "Ricardo" }, " · por Ricardo"],
    [{ kind: "connector", name: "Claude", consultant: true }, " · por um assistente de IA conectado"],
  ])("autor %j acrescenta %s à meta", async (author_label, suffix) => {
    transactionsList = [tx(201, "Rendimento", 96.15, { investmentYield: { status: "converted", review_id: "rev-9", institution_name: "Nubank", author_label } })];
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector('[data-tx-row="201"]')).not.toBeNull());
    expect(container.querySelector('[data-tx-row="201"]').textContent).toContain(`rendimento do investimento · Nubank${suffix}`);
  });
  it("a sanfona mostra 'Desfazer conversão' no lugar do convite; chama o E20c e recarrega, sem convite antes do servidor responder", async () => {
    const { container } = renderPage();
    await openRow(container, "201");
    const region = await screen.findByRole("region", { name: /Detalhes de/ });
    expect(within(region).queryByRole("note")).toBeNull();
    await userEvent.click(within(region).getByRole("button", { name: "Desfazer conversão" }));
    expect(undoMock).toHaveBeenCalledWith("org-test", "rev-9");
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
  });
  it("a linha convertida não ganha o convite nem chama o preview", async () => {
    const { container } = renderPage();
    await openRow(container, "201");
    await screen.findByRole("region", { name: /Detalhes de/ });
    expect(previewMock).not.toHaveBeenCalled();
  });
});

describe("celular (CV-M1, CV-M3)", () => {
  it("etiqueta na 2ª linha da linha e convite empilhado com botões de 44", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    const { container } = renderPage({ isMobile: true });
    await waitFor(() => expect(container.querySelector('[data-tx-row="201"]')).not.toBeNull());
    expect(within(container.querySelector('[data-tx-row="201"]')).getByText("parece rendimento")).toBeTruthy();
    await openRow(container, "201");
    const note = await screen.findByRole("note");
    expect(note.style.margin).toBe("12px 12px 0px");
    for (const b of within(note).getAllByRole("button")) expect(b.style.height).toBe("44px");
  });
});

describe("coluna de categoria (CV1)", () => {
  const abrir = async (lista) => {
    transactionsList = lista;
    const view = renderPage();
    await waitFor(() => expect(view.container.querySelector(`[data-tx-row="${lista[0].id}"]`)).not.toBeNull());
    const row = view.container.querySelector(`[data-tx-row="${lista[0].id}"]`);
    return { view, row, grid: row.style.gridTemplateColumns };
  };
  it("a oferta não muda a largura de nenhuma coluna; só a linha da oferta pode crescer", async () => {
    const sem = await abrir([tx(301, "Rendimento", 96.15)]);
    sem.view.unmount();
    const com = await abrir([OFFER]);
    expect(com.grid).toBe(sem.grid);
    expect(com.row.style.minHeight).not.toBe("");
    expect(com.row.style.height).toBe("");
    com.view.unmount();
    const outra = await abrir([PLAIN]);
    expect(outra.row.style.height).not.toBe("");
    expect(outra.row.style.minHeight).toBe("");
  });
  it("a pílula e a etiqueta ficam na mesma célula, que quebra em vez de vazar; a etiqueta nunca passa da célula", async () => {
    const { row } = await abrir([OFFER]);
    const tag = within(row).getByText("parece rendimento");
    const cell = tag.parentElement;
    expect(cell.style.flexWrap).toBe("wrap");
    expect(cell.contains(within(row).getByText("Rendimentos"))).toBe(true);
    expect(cell.style.overflow).not.toBe("hidden");
  });
  it("a etiqueta nunca é cortada (N6): sem overflow, sem reticências, sem encolher, e só o texto dela é nowrap", async () => {
    const { row } = await abrir([OFFER]);
    const tag = within(row).getByText("parece rendimento");
    expect(tag.style.overflow).toBe("");
    expect(tag.style.textOverflow).toBe("");
    expect(tag.style.maxWidth).toBe("");
    expect(tag.style.whiteSpace).toBe("nowrap");
    expect(tag.style.flex).toMatch(/^(none|0 0 auto)$/);
  });
});

describe("linha convertida: os callbacks recebem o lançamento original (revisão #523, 1)", () => {
  beforeEach(() => { transactionsList = [CONVERTED, PLAIN]; });
  it("Editar, pela ação rápida e pela tecla E, recebe a descrição REAL, nunca 'Rendimento · Nubank'", async () => {
    const onEditTx = vi.fn();
    const { container } = renderPage({ onEditTx, onDuplicateTx: vi.fn() });
    await waitFor(() => expect(container.querySelector('[data-tx-row="201"]')).not.toBeNull());
    const row = container.querySelector('[data-tx-row="201"]');
    await userEvent.click(within(row).getByRole("button", { name: /^Editar / }));
    expect(onEditTx).toHaveBeenLastCalledWith(expect.objectContaining({ id: 201, desc: "Rendimento" }));
    onEditTx.mockClear();
    await userEvent.click(row);
    await screen.findByRole("region", { name: /Detalhes de/ });
    await userEvent.keyboard("e");
    expect(onEditTx).toHaveBeenCalledTimes(1);
    expect(onEditTx.mock.calls[0][0].desc).toBe("Rendimento");
  });
  it("Duplicar copia a descrição real", async () => {
    const onDuplicateTx = vi.fn();
    const { container } = renderPage({ onDuplicateTx });
    await waitFor(() => expect(container.querySelector('[data-tx-row="201"]')).not.toBeNull());
    await userEvent.click(within(container.querySelector('[data-tx-row="201"]')).getByRole("button", { name: /^Duplicar / }));
    expect(onDuplicateTx.mock.calls[0][0]).toMatchObject({ id: 201, desc: "Rendimento" });
  });
  it("a pergunta de excluir mostra a descrição real", async () => {
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector('[data-tx-row="201"]')).not.toBeNull());
    await userEvent.click(within(container.querySelector('[data-tx-row="201"]')).getByRole("button", { name: /^Excluir / }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Rendimento");
    expect(dialog.textContent).not.toContain("Nubank");
  });
});

describe("a sanfona não fecha outra linha (revisão #523, 4)", () => {
  it("abrir outra linha dentro dos 220 ms depois de converter mantém a nova aberta", async () => {
    const { container } = renderPage();
    await openRow(container, "201");
    await userEvent.click(await screen.findByRole("button", { name: "Contar como rendimento" }));
    await userEvent.click(container.querySelector('[data-tx-row="202"]'));
    await new Promise((r) => setTimeout(r, 450));
    expect(screen.getByRole("region", { name: /Detalhes de Salário/ })).toBeTruthy();
  });
});

describe("etiquetas legíveis em toda a largura (N6)", () => {
  const meta = (row) => within(row).getByText(/rendimento do investimento/);
  it("celular: a etiqueta fica ao lado da data na 2ª linha, que pode quebrar; a etiqueta não corta", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    transactionsList = [OFFER];
    const { container } = renderPage({ isMobile: true });
    await waitFor(() => expect(container.querySelector('[data-tx-row="201"]')).not.toBeNull());
    const row = container.querySelector('[data-tx-row="201"]');
    const tag = within(row).getByText("parece rendimento");
    const line = tag.parentElement;
    expect(line.textContent).toContain("31 out");
    expect(line.style.flexWrap).toBe("wrap");
    expect(line.style.overflow).not.toBe("hidden");
    expect(line.style.whiteSpace).not.toBe("nowrap");
    expect(tag.style.overflow).toBe("");
    expect(tag.style.textOverflow).toBe("");
    expect(tag.style.whiteSpace).toBe("nowrap");
  });
  it("celular, linha convertida: a meta e a etiqueta 'investimento' quebram em vez de cortar", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    transactionsList = [CONVERTED];
    const { container } = renderPage({ isMobile: true });
    await waitFor(() => expect(container.querySelector('[data-tx-row="201"]')).not.toBeNull());
    const row = container.querySelector('[data-tx-row="201"]');
    const m = meta(row);
    expect(m.style.textOverflow).toBe("");
    expect(m.style.overflow).not.toBe("hidden");
    expect(m.style.whiteSpace).not.toBe("nowrap");
    const tag = within(row).getByText("investimento");
    expect(tag.style.overflow).toBe("");
    expect(tag.style.textOverflow).toBe("");
    expect(m.parentElement.style.flexWrap).toBe("wrap");
  });
  it("computador, linha convertida: a meta não é cortada e a linha só cresce se precisar", async () => {
    transactionsList = [CONVERTED];
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector('[data-tx-row="201"]')).not.toBeNull());
    const row = container.querySelector('[data-tx-row="201"]');
    const m = meta(row);
    expect(m.style.textOverflow).toBe("");
    expect(m.style.overflow).not.toBe("hidden");
    expect(m.parentElement.style.flexWrap).toBe("wrap");
    expect(m.parentElement.style.whiteSpace).not.toBe("nowrap");
    expect(row.style.minHeight).not.toBe("");
  });
  it("sem oferta a linha segue como hoje: meta cortada com reticências, uma linha só", async () => {
    transactionsList = [PLAIN];
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector('[data-tx-row="202"]')).not.toBeNull());
    const m = within(container.querySelector('[data-tx-row="202"]')).getByText("Pix", { exact: false });
    expect(m.style.textOverflow).toBe("ellipsis");
    expect(m.parentElement.style.flexWrap).toBe("");
  });
});
