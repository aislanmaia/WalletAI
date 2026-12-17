/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { categoryRow, money } from "../../../test/fakeOverviewApi.js";
import { APRIL_TODAY as FAKE_TODAY, periodApi } from "../../../test/fakeOverviewScreenB.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * "Para onde foi": cada categoria com id é um link para os Lançamentos, já com a categoria e o período
 * aplicado na Visão Geral (o que o seletor mostra). API dublada por MSW.
 */
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  CartesianGrid: () => null,
  ComposedChart: ({ children }) => <div>{children}</div>,
  Line: () => null,
  ReferenceLine: () => null,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FAKE_TODAY);
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

// Na ordem do servidor (maior para menor), com a fatia dele; a linha "sem categoria" não tem id.
const CATEGORIES = [
  categoryRow({ tagId: "c-alim", name: "Alimentação", amount: 333.1, share: 72.55 }),
  categoryRow({ tagId: "c-lazer", name: "Lazer e entretenimento", amount: 86, share: 18.73 }),
  categoryRow({ tagId: null, name: null, amount: 40, share: 8.71 }),
];

function serve({ categories }) {
  const api = periodApi({
    over: { spending_by_category: { rows: categories, total: money(459.1), total_by_currency: null } },
  });
  server.resetHandlers(...api.handlers);
}

function storePeriod(presetId) {
  localStorage.setItem("fincla.dashboard.period.v1", JSON.stringify({ version: 1, orgs: { "org-rtl": { presetId, customStart: "2026-04-01", customEnd: "2026-04-30" } } }));
}

async function renderDash(onNav, mobile = false) {
  render(<DashboardPage onNav={onNav} stateCtrl={{ mounted: true, isMobile: mobile }} dataMode="live" organizationId="org-rtl" onNewTx={vi.fn()} />);
  const card = await screen.findByTestId("where-it-went");
  await waitFor(() => expect(within(card).getAllByTestId("where-row")).toHaveLength(3));
  return card;
}

const linkOf = (root, name) => within(root).getAllByTestId("where-row").find((r) => r.textContent.startsWith(name));

describe("Para onde foi: categorias clicáveis", () => {
  it("clique no card vai para os Lançamentos com a categoria e o mês aplicado (este mês)", async () => {
    serve({ categories: CATEGORIES });
    const onNav = vi.fn();
    const card = await renderDash(onNav);
    const row = linkOf(card, "Alimentação");
    expect(row.tagName).toBe("A");
    expect(row).toHaveAttribute("href", "/transactions?fc_category=c-alim&fc_from=2026-04-01&fc_to=2026-04-30");
    expect(row).toHaveAttribute("aria-label", "Alimentação, R$ 333,10, 73% — ver lançamentos em abril de 2026");
    // clique normal: o app navega (onNav) e o navegador NÃO segue o href (preventDefault → fireEvent devolve false)
    expect(fireEvent.click(row)).toBe(false);
    expect(onNav).toHaveBeenCalledTimes(1);
    expect(onNav).toHaveBeenCalledWith("transactions", { filterCat: "c-alim", txFrom: "2026-04-01", txTo: "2026-04-30" });
  });

  it("em 'Mês passado' o período do link é março", async () => {
    storePeriod("mes_passado");
    serve({ categories: CATEGORIES });
    const onNav = vi.fn();
    const card = await renderDash(onNav);
    const row = linkOf(card, "Lazer");
    expect(row).toHaveAttribute("href", "/transactions?fc_category=c-lazer&fc_from=2026-03-01&fc_to=2026-03-31");
    fireEvent.click(row);
    expect(onNav).toHaveBeenCalledWith("transactions", { filterCat: "c-lazer", txFrom: "2026-03-01", txTo: "2026-03-31" });
  });

  it("clique com Ctrl/Cmd não navega pelo app (o navegador abre a nova aba)", async () => {
    serve({ categories: CATEGORIES });
    const onNav = vi.fn();
    const card = await renderDash(onNav);
    // sem preventDefault: o navegador abre a nova aba pelo href
    expect(fireEvent.click(linkOf(card, "Alimentação"), { ctrlKey: true })).toBe(true);
    expect(onNav).not.toHaveBeenCalled();
  });

  it("linha sem categoria (sem id) não é link e não navega", async () => {
    serve({ categories: CATEGORIES });
    const onNav = vi.fn();
    const card = await renderDash(onNav);
    const row = linkOf(card, "Sem categoria");
    expect(row.tagName).not.toBe("A");
    expect(within(row).queryByRole("link")).toBeNull();
    fireEvent.click(row);
    expect(onNav).not.toHaveBeenCalled();
  });

  it("no detalhe a linha também é link com o mesmo período, e a gaveta fecha ao navegar", async () => {
    storePeriod("mes_passado");
    serve({ categories: CATEGORIES });
    const onNav = vi.fn();
    const card = await renderDash(onNav);
    fireEvent.click(within(card).getByRole("button", { name: "Detalhes" }));
    const drawer = await screen.findByTestId("where-details-backdrop");
    const rows = within(drawer).getAllByTestId("where-row");
    expect(rows.map((r) => r.tagName)).toEqual(["A", "A", "DIV"]);
    fireEvent.click(rows[0]);
    expect(onNav).toHaveBeenCalledWith("transactions", { filterCat: "c-alim", txFrom: "2026-03-01", txTo: "2026-03-31" });
    await waitFor(() => expect(screen.queryByTestId("where-details-backdrop")).toBeNull());
  });
});

describe("Para onde foi: a gaveta e a folha seguem o padrão dos Avisos", () => {
  it("computador: casco de Nova transação, 460 px, com o subtítulo", async () => {
    serve({ categories: CATEGORIES });
    const card = await renderDash(vi.fn());
    fireEvent.click(within(card).getByRole("button", { name: "Detalhes" }));
    const drawer = await screen.findByTestId("where-details");
    expect(drawer.style.borderLeft).toContain("1px solid");
    expect(drawer.style.borderRadius).toBe("");
    expect(drawer.style.boxShadow).toBe("0 8px 32px rgba(0,0,0,0.35)");
    expect(within(drawer).getByText("Toque numa categoria para ver os lançamentos")).toBeInTheDocument();
    expect(screen.getByTestId("where-details-header").style.borderBottom).toContain("1px solid");
  });

  it("celular: mesma folha de cantos de 24 px e ✕ cinza dos Avisos, com o mesmo subtítulo", async () => {
    serve({ categories: CATEGORIES });
    const card = await renderDash(vi.fn(), true);
    fireEvent.click(within(card).getByRole("button", { name: "Detalhes" }));
    const sheet = await screen.findByTestId("where-details-backdrop");
    expect(screen.getByText("Toque numa categoria para ver os lançamentos")).toBeInTheDocument();
    const dialog = within(sheet.parentElement).getByRole("dialog");
    expect(dialog.style.borderRadius).toBe("24px 24px 0 0");
    const close = within(dialog).getByRole("button", { name: "Fechar" });
    // visual 30×30 (7 + 16 + 7, raio 9), toque 44×44
    expect(close.style.width).toBe("44px");
    expect(close.style.height).toBe("44px");
    expect(close.firstElementChild.style.borderRadius).toBe("9px");
    expect(close.firstElementChild.style.padding).toBe("7px");
  });

  it("celular: ao abrir o detalhe o foco entra na folha e o Tab não sai dela", async () => {
    // jsdom não calcula layout: sem isto o laço do Tab não enxerga nenhum controle
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetParent");
    Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return this.parentNode; } });
    try {
      serve({ categories: CATEGORIES });
      const card = await renderDash(vi.fn(), true);
      fireEvent.click(within(card).getByRole("button", { name: "Detalhes" }));
      const backdrop = await screen.findByTestId("where-details-backdrop");
      const dialog = within(backdrop.parentElement).getByRole("dialog");
      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
      const focusables = [...dialog.querySelectorAll("a[href], button")];
      const last = focusables[focusables.length - 1];
      last.focus();
      fireEvent.keyDown(last, { key: "Tab" });
      expect(document.activeElement).toBe(focusables[0]);
      expect(dialog.contains(document.activeElement)).toBe(true);
    } finally {
      if (desc) Object.defineProperty(HTMLElement.prototype, "offsetParent", desc); else delete HTMLElement.prototype.offsetParent;
    }
  });
});
