/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import overviewFixture from "../../../api/__fixtures__/investments/accounts_overview.json";
import institutionFixture from "../../../api/__fixtures__/investments/investments_institution_xp.json";
import monthEndFixture from "../../../api/__fixtures__/investments/accounts_month_end_balances.json";
import monthSummaryFixture from "../../../api/__fixtures__/investments/accounts_month_summary.json";
import { clearRequestMemory } from "../../features/cards/model/hooks/requestKey.js";
import { installHttp, ok, fail } from "../../features/portfolio/model/__tests__/portfolioHttpDouble.js";

const navigate = vi.fn();
let search = {};
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal()),
  useRouter: () => ({ navigate, subscribe: () => () => {}, state: { location: { search } } }),
}));
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
let role = "owner";
vi.mock("../../features/clientView/clientViewContext.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useClientView: () => ({ ...actual.useClientView(), role }) };
});

import { AccountDetailPage } from "../AccountDetailPage.jsx";

const ORG = "org-1";
const CASH = "<id:3>";
const XP = "<id:4>";
const ACCOUNTS = [
  { id: CASH, name: "Conta principal", type: "checking" },
  { id: "<id:8>", name: "Reserva de emergência", type: "savings" },
  { id: XP, name: "XP Investimentos", type: "investment" },
].map((a) => ({ ...a, organization_id: ORG, currency: "BRL", is_active: true, include_in_total: a.type !== "investment", initial_balance: { amount: "0", currency: "BRL" } }));

let http;
let replies;
const routes = () => [
  { match: /^\/accounts\/overview/, reply: () => replies.overview() },
  { match: /\/accounts\/[^/]+\/month-end-balances/, reply: (c) => replies.monthEnd(c) },
  { match: /\/accounts\/[^/]+\/month-summary/, reply: () => replies.monthSummary() },
  { match: /^\/investments\/institutions\//, reply: (c) => replies.institution(c) },
  { match: /^\/transactions/, reply: () => ok({ data: [], pagination: { has_next: false, total: 0 } }) },
  { match: /^\/transfers/, reply: () => ok([]) },
  { match: /^\/accounts$/, reply: () => ok(ACCOUNTS) },
  { match: /^\/balances/, reply: () => ok({ as_of: "2026-12-15T09:00:00", total: { amount: "0", currency: "BRL" }, consolidation: { target_currency: "BRL", rates: [], unavailable: null }, accounts: ACCOUNTS.map((a) => ({ account_id: a.id, name: a.name, type: a.type, include_in_total: a.include_in_total, balance: { amount: "100.00", currency: "BRL" }, initial_balance: a.initial_balance })) }) },
  { match: /^\/statement-imports/, reply: () => ok([]) },
];

beforeEach(() => {
  clearRequestMemory();
  search = {};
  role = "owner";
  replies = {
    overview: () => ok(overviewFixture),
    monthEnd: () => ok(monthEndFixture),
    monthSummary: () => ok(monthSummaryFixture),
    institution: () => ok(institutionFixture),
  };
  http = installHttp(routes());
});
afterEach(() => { cleanup(); http.uninstall(); navigate.mockReset(); });

const page = (accountId) => <AccountDetailPage organizationId={ORG} accountId={accountId} />;

describe("B4 · conta de dinheiro", () => {
  it("mostra nome, tipo, saldo, variação, meta, gráfico e o resumo do mês", async () => {
    render(page(CASH));
    expect(await screen.findByRole("heading", { level: 1, name: "Conta principal" })).toBeInTheDocument();
    expect(screen.getByText("corrente")).toBeInTheDocument();
    expect(screen.getByText(/30\.678,67/)).toBeInTheDocument();
    expect(screen.getByText(/−R\$\s?1\.000,00 em dezembro/)).toBeInTheDocument();
    expect(await screen.findByText("Saldo no fim de cada mês")).toBeInTheDocument();
    expect(await screen.findByText(/Dezembro · 1 lançamento/)).toBeInTheDocument();
    // E22b: o servidor já somou entradas e saídas; a tela só mostra.
    expect(screen.getByText(/saídas/).textContent).toContain("1.000,00");
    expect(await screen.findByRole("button", { name: "⇄ Transferir" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Nova transação" })).toBeInTheDocument();
  });

  it("o ⋯ do dinheiro: Editar, Ajustar saldo, Importar extrato (quem concilia) e Desativar", async () => {
    render(page(CASH));
    await screen.findByRole("heading", { level: 1, name: "Conta principal" });
    await userEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["Editar", "Ajustar saldo", "Importar extrato", "Desativar"]);
  });

  it("quem não pode conciliar não vê Importar extrato", async () => {
    role = "viewer";
    render(page(CASH));
    await screen.findByRole("heading", { level: 1, name: "Conta principal" });
    await userEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    expect(screen.queryByRole("menuitem", { name: "Importar extrato" })).toBeNull();
  });

  it("trocar para 12 meses refaz só o gráfico (a conta e os lançamentos ficam)", async () => {
    render(page(CASH));
    await screen.findByText("Saldo no fim de cada mês");
    await userEvent.click(screen.getByRole("button", { name: "12 meses" }));
    await waitFor(() => expect(http.calls.some((c) => /month-end-balances/.test(c.path) && String(c.params.months) === "12")).toBe(true));
    expect(screen.getByRole("heading", { level: 1, name: "Conta principal" })).toBeInTheDocument();
    expect(http.count(/month-summary/)).toBe(1);
  });

  it("erro dos lançamentos é do bloco: o resto fica e 'Tentar de novo' refaz só ele", async () => {
    let fails = true;
    replies.monthSummary = () => (fails ? fail(500) : ok(monthSummaryFixture));
    render(page(CASH));
    const alert = await screen.findByText("Não foi possível carregar os lançamentos.");
    expect(screen.getByText(/30\.678,67/)).toBeInTheDocument();
    expect(screen.getByText("Saldo no fim de cada mês")).toBeInTheDocument();
    fails = false;
    await userEvent.click(within(alert.closest("[data-state='block-error']")).getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText(/Dezembro · 1 lançamento/)).toBeInTheDocument();
  });

  it("erro do gráfico é do bloco", async () => {
    replies.monthEnd = () => fail(500);
    render(page(CASH));
    expect(await screen.findByText("Não foi possível carregar o gráfico.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Conta principal" })).toBeInTheDocument();
  });

  it("'Ver em Transações' abre as transações desta conta no mês", async () => {
    render(page(CASH));
    await userEvent.click(await screen.findByRole("button", { name: "Ver em Transações ›" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/transactions", search: { fc_account: CASH, fc_from: "2026-12-01", fc_to: "2026-12-31" } });
  });
});

describe("B4 · instituição da carteira", () => {
  it("cabeçalho: valor estimado, rendeu do mês, acumulado e meta", async () => {
    render(page(XP));
    expect(await screen.findByRole("heading", { level: 1, name: "XP Investimentos" })).toBeInTheDocument();
    expect(screen.getByText("investimento")).toBeInTheDocument();
    expect(screen.getAllByText(/68\.000,00/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("estimado").length).toBeGreaterThan(0);
    expect(screen.getByText(/rendeu \+R\$\s?838,78 em novembro/)).toBeInTheDocument();
    expect(await screen.findByText(/Rendeu desde/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Informar um investimento" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Conferir valor" }).length).toBeGreaterThan(0);
  });

  it("o ⋯ da instituição: só Editar e Desativar", async () => {
    render(page(XP));
    await screen.findByRole("heading", { level: 1, name: "XP Investimentos" });
    await userEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Editar", "Desativar"]);
  });

  it("investimentos: maior valor primeiro, vencimento em 25 dias e o dinheiro parado por último", async () => {
    render(page(XP));
    const list = (await screen.findByText(/Investimentos · 4/)).closest("section");
    expect(within(list).getByText("vence em 25 dias")).toBeInTheDocument();
    const rows = list.querySelectorAll("[data-holding-kind]");
    expect(rows[0].textContent).toContain("CDB XP 110% do CDI");
    expect(rows[rows.length - 1].getAttribute("data-holding-kind")).toBe("bucket");
    expect(within(list).getByText("O que tem aqui?")).toBeInTheDocument();
  });

  it("conferências: mês pendente primeiro, rendeu do servidor e 'sem dados para calcular' na primeira", async () => {
    render(page(XP));
    const table = (await screen.findByText("Conferências")).closest("section");
    const rows = [...table.querySelectorAll("[data-check-kind]")];
    expect(rows[0].getAttribute("data-check-kind")).toBe("pending");
    expect(rows[0].textContent).toContain("ainda não conferido");
    expect(rows[0].textContent).toContain("entrou R$");
    expect(within(table).getByText(/colocou R\$\s?3\.000,00/)).toBeInTheDocument();
    expect(within(table).getByText(/\+R\$\s?838,78/)).toBeInTheDocument();
    expect(rows[rows.length - 1].textContent).toContain("primeira conferência");
    expect(rows[rows.length - 1].textContent).toContain("sem dados para calcular");
  });

  it("trocar o período do gráfico pede E2 de novo e mantém as listas", async () => {
    render(page(XP));
    await screen.findByText(/Investimentos · 4/);
    await userEvent.click(screen.getByRole("button", { name: "6 meses" }));
    await waitFor(() => expect(http.calls.some((c) => /institutions/.test(c.path) && c.params.chart_range === "6m")).toBe(true));
    expect(screen.getByText(/Investimentos · 4/)).toBeInTheDocument();
  });

  it("erro da leitura da instituição vira erro de cada bloco, com o cabeçalho de pé", async () => {
    replies.institution = () => fail(500);
    render(page(XP));
    expect(await screen.findByText("Não foi possível carregar os investimentos.")).toBeInTheDocument();
    expect(screen.getByText("Não foi possível carregar as conferências.")).toBeInTheDocument();
    expect(screen.getByText("Não foi possível carregar o gráfico.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "XP Investimentos" })).toBeInTheDocument();
  });

  it("'Informar um investimento' abre o cadastro com a instituição", async () => {
    render(page(XP));
    await userEvent.click(await screen.findByRole("button", { name: "+ Informar um investimento" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/investments/new/quick", search: { institution: XP } });
  });
});

describe("B4 · página", () => {
  it("conta que não está na organização: 'Conta não encontrada'", async () => {
    render(page("<id:999>"));
    expect(await screen.findByText("Conta não encontrada")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Voltar para Minhas Contas" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/accounts" });
  });

  it("E2 404 também vira 'Conta não encontrada'", async () => {
    replies.institution = () => fail(404, { code: "INSTITUTION_NOT_FOUND" });
    render(page(XP));
    expect(await screen.findByText("Conta não encontrada")).toBeInTheDocument();
  });

  it("falha de E21: erro com 'Tentar de novo'", async () => {
    replies.overview = () => fail(500);
    render(page(CASH));
    expect(await screen.findByText("Não foi possível carregar a conta.")).toBeInTheDocument();
  });

  it("carregando: o cabeçalho é esqueleto, não texto", async () => {
    replies.overview = () => new Promise(() => {});
    const { container } = render(page(CASH));
    expect(container.querySelector("[data-state='header-loading']")).not.toBeNull();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("‹ voltar: Minhas Contas por padrão; Meus Investimentos quando veio de lá", async () => {
    const first = render(page(CASH));
    await userEvent.click(await screen.findByRole("button", { name: "Minhas Contas" }));
    expect(navigate).toHaveBeenLastCalledWith({ to: "/accounts" });
    first.unmount();
    search = { from: "investments" };
    render(page(XP));
    await userEvent.click(await screen.findByRole("button", { name: "Meus Investimentos" }));
    expect(navigate).toHaveBeenLastCalledWith({ to: "/investments" });
  });
});
