/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import overviewFixture from "../../../api/__fixtures__/investments/accounts_overview.json";
import { clearRequestMemory } from "../../features/cards/model/hooks/requestKey.js";
import { installHttp, ok, fail } from "../../features/portfolio/model/__tests__/portfolioHttpDouble.js";
import { buildOverview } from "./accountsOverviewBuilder.js";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal()),
  useRouter: () => ({ navigate, subscribe: () => () => {}, state: { location: { search: {} } } }),
}));
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

import { AccountsPage } from "../AccountsPage.jsx";

const ORG = "org-1";
const ACCOUNT_LIST = [
  { id: "<id:3>", name: "Conta principal", type: "checking" },
  { id: "<id:8>", name: "Reserva de emergência", type: "savings" },
  { id: "<id:4>", name: "XP Investimentos", type: "investment" },
].map((a) => ({ ...a, organization_id: ORG, currency: "BRL", is_active: true, include_in_total: a.type !== "investment", initial_balance: { amount: "0", currency: "BRL" } }));

let http;
let overviewReply;
beforeEach(() => {
  clearRequestMemory();
  overviewReply = () => ok(overviewFixture);
  http = installHttp([
    { match: /^\/accounts\/overview/, reply: (c) => overviewReply(c) },
    { match: /^\/accounts$/, reply: () => ok(ACCOUNT_LIST) },
    { match: /^\/balances/, reply: () => ok({ as_of: "2026-12-15T09:00:00", total: { amount: "0", currency: "BRL" }, consolidation: { target_currency: "BRL", rates: [], unavailable: null }, accounts: ACCOUNT_LIST.map((a) => ({ account_id: a.id, name: a.name, type: a.type, include_in_total: a.include_in_total, balance: { amount: "1.00", currency: "BRL" }, initial_balance: a.initial_balance })) }) },
  ]);
});
afterEach(() => { cleanup(); http.uninstall(); navigate.mockReset(); });

const render_ = (props = {}) => render(<AccountsPage organizationId={ORG} dataMode="live" {...props} />);

describe("B3 · conteúdo (E21 do contrato)", () => {
  it("cartões de resumo, 'O que mudou' e as duas seções de contas", async () => {
    const { container } = render_();
    expect(await screen.findByLabelText("Saldo disponível")).toHaveTextContent("39.448,67");
    expect(screen.getByLabelText("Investido")).toBeInTheDocument();
    expect(screen.getByLabelText("O que mudou")).toBeInTheDocument();
    expect(container.textContent).toContain("No saldo disponível · 3 contas");
    expect(container.textContent).toContain("Investido · 5 contas");
    expect(container.querySelectorAll("[data-variant='cash']").length).toBe(3);
    expect(container.querySelectorAll("[data-variant='institution']").length).toBe(5);
  });

  it("R-G1/D11: o valor estimado da instituição leva a etiqueta 'estimado'", async () => {
    render_();
    const xp = await screen.findByRole("button", { name: /^XP Investimentos, / });
    expect(within(xp).getByText("estimado")).toBeInTheDocument();
    expect(xp.textContent).toContain("68.000,00");
  });

  it("P15: conta fora do saldo disponível fica na grade, avisada, e fora da soma", async () => {
    overviewReply = () => ok(buildOverview({ cash: [
      { id: "c1", name: "Conta A", balance: "100.00" },
      { id: "c2", name: "Poupança velha", balance: "900.00", outside: true, stable: true },
    ] }));
    const { container } = render_();
    const card = await screen.findByRole("button", { name: /^Poupança velha, / });
    expect(card.textContent).toContain("fora do saldo disponível");
    // P15: sem selo de variação (nem "sem mudança em …").
    expect(card.querySelector("[data-change]")).toBeNull();
    expect(card.textContent).not.toMatch(/sem mudança|null/);
    expect(screen.getByLabelText("Saldo disponível")).toHaveTextContent("100,00");
    expect(screen.getByLabelText("Saldo disponível")).not.toHaveTextContent("1.000,00");
    expect(container.textContent).toContain("No saldo disponível · 1 conta");
  });

  it("R-G2: sem cotação o total é '—' (nunca R$ 0,00) e as contas seguem certas", async () => {
    overviewReply = () => ok(buildOverview({ cash: [
      { id: "c1", name: "Conta BRL", balance: "1000.00" },
      { id: "c2", name: "Conta EUR", balance: "100.00", currency: "EUR" },
    ], total: null, unavailable: "sem cotação EUR→BRL" }));
    render_();
    const card = await screen.findByLabelText("Saldo disponível");
    expect(card).toHaveTextContent("—");
    expect(card).not.toHaveTextContent("R$ 0,00");
    expect(card).toHaveTextContent("Não deu para somar as moedas agora");
    expect(screen.getByRole("button", { name: /^Conta EUR, / }).textContent).toMatch(/€|EUR/);
  });

  it("a lente 'ver em' pede o total na outra moeda e não grava nada", async () => {
    overviewReply = () => ok(buildOverview({ cash: [{ id: "c1", name: "Conta BRL", balance: "1000.00" }, { id: "c2", name: "Conta EUR", balance: "100.00", currency: "EUR" }], rates: [{ base: "EUR", quote: "BRL", rate: "5.9419", quoted_on: "2026-09-09" }] }));
    render_();
    await userEvent.selectOptions(await screen.findByLabelText("Ver o total em"), "EUR");
    await waitFor(() => expect(http.calls.some((c) => /accounts\/overview/.test(c.path) && c.params.target_currency === "EUR")).toBe(true));
    expect(Object.keys(window.localStorage)).toHaveLength(0);
  });

  it("F36-7: trocar o 'ver em' mantém a tela e o foco no seletor enquanto lê (sem esqueleto)", async () => {
    const multi = (c) => buildOverview({ cash: [{ id: "c1", name: "Conta BRL", balance: "1000.00" }, { id: "c2", name: "Conta EUR", balance: "100.00", currency: "EUR" }], rates: [{ base: "EUR", quote: "BRL", rate: "5.9419", quoted_on: "2026-09-09" }] });
    let release;
    overviewReply = (c) => (c.params.target_currency === "EUR" ? new Promise((resolve) => { release = () => resolve(ok(multi(c))); }) : ok(multi(c)));
    const { container } = render_();
    const select = await screen.findByLabelText("Ver o total em");
    select.focus();
    await userEvent.selectOptions(select, "EUR");
    await waitFor(() => expect(http.calls.some((c) => c.params.target_currency === "EUR")).toBe(true));
    expect(container.querySelectorAll(".fincla-skel").length).toBe(0);
    expect(screen.getByLabelText("Ver o total em")).toBe(select);
    expect(document.activeElement).toBe(select);
    expect(screen.getByLabelText("Saldo disponível")).toBeInTheDocument();
    release();
    await waitFor(() => expect(screen.getByLabelText("Ver o total em")).toBe(select));
  });

  it("tocar numa instituição abre o detalhe dela", async () => {
    render_();
    await userEvent.click(await screen.findByRole("button", { name: /^XP Investimentos, / }));
    expect(navigate).toHaveBeenCalledWith({ to: "/accounts/%3Cid%3A4%3E" });
  });
});

describe("B3 · estados (§5)", () => {
  it("carregando: esqueletos no lugar dos cartões, sem número inventado", () => {
    overviewReply = () => new Promise(() => {});
    const { container } = render_();
    expect(container.querySelectorAll(".fincla-skel").length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("Saldo disponível")).toBeNull();
  });

  it("erro: mensagem e 'Tentar de novo' refaz a leitura", async () => {
    let failing = true;
    overviewReply = () => (failing ? fail(500) : ok(overviewFixture));
    render_();
    expect(await screen.findByText("Não foi possível carregar suas contas.")).toBeInTheDocument();
    failing = false;
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByLabelText("Saldo disponível")).toBeInTheDocument();
    expect(http.count(/accounts\/overview/)).toBe(2);
  });

  it("vazio: convite para criar a primeira conta", async () => {
    overviewReply = () => ok(buildOverview({ cash: [], institutions: [] }));
    render_();
    expect(await screen.findByText("Nenhuma conta ainda")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Criar primeira conta" })).toBeInTheDocument();
  });

  it("troca de organização: nenhuma janela aberta atravessa para a outra", async () => {
    const { rerender } = render_();
    await userEvent.click(await screen.findByRole("button", { name: "+ Nova conta" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    rerender(<AccountsPage organizationId="org-2" dataMode="live" />);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("recarga por transactionsRefreshToken: relê E21 e mantém a tela até chegar", async () => {
    const { rerender } = render_({ transactionsRefreshToken: 0 });
    await screen.findByLabelText("Saldo disponível");
    const before = http.count(/accounts\/overview/);
    rerender(<AccountsPage organizationId={ORG} dataMode="live" transactionsRefreshToken={1} />);
    await waitFor(() => expect(http.count(/accounts\/overview/)).toBe(before + 1));
    expect(screen.getByLabelText("Saldo disponível")).toBeInTheDocument();
  });

  it("'Transferir' só aparece com duas contas ou mais", async () => {
    render_();
    expect(await screen.findByRole("button", { name: "⇄ Transferir" })).toBeInTheDocument();
  });
});
