/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { http, HttpResponse } from "msw";
import { DashboardPage } from "../DashboardPage.jsx";
import { FAKE_TODAY, apiCategory, dashboardApi } from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * Grade da Visão Geral por largura da ÁREA DE CONTEÚDO (medida no elemento), com a API dublada por MSW.
 * Prende ORDEM, colunas e a mesma lista de blocos em toda largura.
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
let contentWidth = 1200;
const observers = [];
const realClientWidth = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth");

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
  Object.defineProperty(Element.prototype, "clientWidth", {
    configurable: true,
    get() {
      return this.dataset?.testid === "dashboard-page" ? contentWidth : 0;
    },
  });
  globalThis.ResizeObserver = class {
    constructor(cb) { this.cb = cb; observers.push(this); }
    observe() {}
    disconnect() {}
  };
});
afterAll(() => {
  server.close();
  Object.defineProperty(Element.prototype, "clientWidth", realClientWidth);
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FAKE_TODAY);
  localStorage.clear();
  observers.length = 0;
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const props = {
  onNav: vi.fn(),
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-rtl",
  onNewTx: vi.fn(),
};

const proj = (series_id, date, description, amount) => ({
  series_id, date, value: { amount, currency: "BRL" }, type: "expense", description, category: "casa",
});
const WITH_UPCOMING = [proj("aluguel", "2026-04-17", "Aluguel", "1800.00")];
let api;

function serve(projection = WITH_UPCOMING, extra = {}) {
  api = dashboardApi({ categories: [apiCategory({ id: "c1", name: "Alimentação", total: 100, color: "#10B981" })], projection, ...extra });
  server.resetHandlers(
    http.get("*/v1/budgets", () => HttpResponse.json({ budgets: [], summary: {} })),
    ...api.handlers,
  );
}

const INV = <div data-testid="slot-inv">FAT</div>;

/** Espera o card de próximos 14 dias (com conteúdo) ou o fim da leitura da projeção (vazia). */
async function renderAt(width, extra = {}, projection = WITH_UPCOMING, apiExtra = {}) {
  contentWidth = width;
  serve(projection, apiExtra);
  render(<DashboardPage {...props} {...extra} />);
  await screen.findByTestId("where-it-went");
  if (projection && projection.length > 0 && !("upcoming" in (extra.slots ?? {}))) await screen.findByTestId("upcoming-14-days");
  else {
    await waitFor(() => expect(api.calls.projection).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 120));
  }
  return screen.getByTestId("dashboard-page");
}
const cellKeys = () => [...document.querySelectorAll("[data-dash-cell]")].map((e) => e.getAttribute("data-dash-cell"));
const col = (k) => document.querySelector(`[data-dash-cell=${k}]`).style.gridColumn;
const WITH_INV = { slots: { invoices: INV } };

describe("grade da Visão Geral", () => {
  it.each([
    [390, "one"], [680, "one"], [959, "one"], [960, "two"], [1164, "two"], [1535, "two"], [1536, "wide"], [1700, "wide"], [2300, "wide"],
  ])("área de %ipx => faixa %s", async (w, band) => {
    const root = await renderAt(w);
    expect(root.getAttribute("data-layout")).toBe(band);
  });

  it("a lista de blocos é a mesma em toda largura", async () => {
    const lists = [];
    for (const w of [390, 1164, 1700]) {
      await renderAt(w, WITH_INV);
      lists.push(cellKeys().sort());
      cleanup();
    }
    expect(lists[0]).toEqual(["invoices", "recent", "rhythm", "upcoming", "where"]);
    expect(lists[1]).toEqual(lists[0]);
    expect(lists[2]).toEqual(lists[0]);
  });

  it("390: ordem visual da prancha do celular (faturas, para onde foi, transações, ritmo, próximos)", async () => {
    await renderAt(390, WITH_INV);
    const visual = [...document.querySelectorAll("[data-dash-cell]")]
      .sort((x, y) => Number(x.style.order) - Number(y.style.order))
      .map((e) => e.dataset.dashCell);
    expect(visual).toEqual(["invoices", "where", "recent", "rhythm", "upcoming"]);
  });

  it("a estrutura de nós é a mesma em toda faixa (colunas principal e lateral sempre presentes, mesmas células)", async () => {
    const shapes = [];
    for (const w of [390, 1164, 1700]) {
      const root = await renderAt(w, WITH_INV);
      const col = (n) => [...root.querySelector(`[data-dash-col=${n}]`).querySelectorAll("[data-dash-cell]")].map((e) => e.dataset.dashCell);
      shapes.push([col("main"), col("side")]);
      cleanup();
    }
    expect(shapes[0]).toEqual([["rhythm", "recent"], ["where", "invoices", "upcoming"]]);
    expect(shapes[1]).toEqual(shapes[0]);
    expect(shapes[2]).toEqual(shapes[0]);
  });

  const CARD2 = { id: 8, description: "Loja", brand: "Master", last4: "1111", currency: "BRL" };
  const FAT2 = {
    7: { "2026-04": { month: "2026-04", due_date: "2026-04-20", closing_date: "2026-04-10", status: "closed", total_amount: { amount: "10.00", currency: "BRL" } } },
    8: { "2026-04": { month: "2026-04", due_date: "2026-04-22", closing_date: "2026-04-12", status: "closed", total_amount: { amount: "20.00", currency: "BRL" } } },
  };
  const MANY = ["17", "18", "19", "20", "21"].map((d) => proj(`s${d}`, `2026-04-${d}`, `Conta ${d}`, "10.00"));
  const resize = async (w) => {
    contentWidth = w;
    await act(async () => observers.forEach((o) => o.cb([])));
  };

  it("trocar de faixa não remonta os cards: detalhes de 'Para onde foi', 'Ver mais' dos próximos e a fatura selecionada continuam como estavam", async () => {
    const root = await renderAt(1164, {}, MANY, { cards: [CARD, CARD2], closedInvoices: FAT2 });
    await screen.findByTestId("invoices-card");
    const where = screen.getByTestId("where-it-went");
    const upcoming = screen.getByTestId("upcoming-14-days");
    const invoices = screen.getByTestId("invoices-card");
    fireEvent.click(await within(where).findByRole("button", { name: "Detalhes" }));
    await screen.findByTestId("where-details-backdrop");
    fireEvent.click(within(upcoming).getByRole("button", { name: /Ver mais/ }));
    expect(within(upcoming).getAllByTestId("upcoming-row")).toHaveLength(5);
    fireEvent.click(within(invoices).getAllByRole("tab")[1]);
    expect(within(invoices).getAllByRole("tab")[1]).toHaveAttribute("aria-selected", "true");

    for (const [w, band] of [[1700, "wide"], [900, "one"], [1164, "two"]]) {
      await resize(w);
      expect(root.getAttribute("data-layout")).toBe(band);
      expect(screen.getByTestId("where-it-went")).toBe(where);
      expect(screen.getByTestId("upcoming-14-days")).toBe(upcoming);
      expect(screen.getByTestId("invoices-card")).toBe(invoices);
      expect(screen.getByTestId("where-details-backdrop")).toBeInTheDocument();
      expect(within(upcoming).getAllByTestId("upcoming-row")).toHaveLength(5);
      expect(within(invoices).getAllByRole("tab")[1]).toHaveAttribute("aria-selected", "true");
    }
  });

  it("duas colunas: principal (ritmo, transações) e lateral (para onde foi, faturas, próximos), nessa ordem", async () => {
    const root = await renderAt(1164, WITH_INV);
    const keys = (c) => [...c.querySelectorAll("[data-dash-cell]")].map((e) => e.getAttribute("data-dash-cell"));
    expect(keys(root.querySelector("[data-dash-col=main]"))).toEqual(["rhythm", "recent"]);
    expect(keys(root.querySelector("[data-dash-col=side]"))).toEqual(["where", "invoices", "upcoming"]);
    expect(root.querySelector("[data-dash-grid]").style.gridTemplateColumns).toBe("minmax(0, 2fr) minmax(320px, 1fr)");
  });

  it("telas largas, tudo com conteúdo: ritmo 8 + para onde foi 4 em cima; transações 5 + faturas 4 + próximos 3 embaixo", async () => {
    await renderAt(1700, WITH_INV);
    expect([col("rhythm"), col("where"), col("recent"), col("invoices"), col("upcoming")]).toEqual(["1 / 9", "9 / 13", "1 / 6", "6 / 10", "10 / 13"]);
    const rows = (k) => document.querySelector(`[data-dash-cell=${k}]`).style.gridRow;
    expect([rows("rhythm"), rows("where"), rows("recent"), rows("invoices"), rows("upcoming")]).toEqual(["1", "1", "2", "2", "2"]);
  });

  it("projeção vazia + sem faturas (API vazia): o card de faturas fica (sem cartão), os próximos não; 7 + 5 em larga e where + invoices em duas colunas", async () => {
    await renderAt(1700, {}, [], { invoices: {} });
    await screen.findByTestId("invoices-no-card");
    expect(cellKeys()).toEqual(["rhythm", "recent", "where", "invoices"]);
    expect([col("recent"), col("invoices")]).toEqual(["1 / 8", "8 / 13"]);
    expect(screen.queryByTestId("upcoming-14-days")).toBeNull();
    cleanup();
    const root = await renderAt(1164, {}, [], { invoices: {} });
    await screen.findByTestId("invoices-no-card");
    const side = root.querySelector("[data-dash-col=side]");
    expect([...side.querySelectorAll("[data-dash-cell]")].map((e) => e.dataset.dashCell)).toEqual(["where", "invoices"]);
    expect(root.querySelectorAll("[data-dash-cell]:empty")).toHaveLength(0);
  });

  const CARD = { id: 7, description: "Principal", brand: "Visa", last4: "4821", currency: "BRL" };
  const FATURA = { 7: { "2026-04": { month: "2026-04", due_date: "2026-04-20", closing_date: "2026-04-10", status: "closed", total_amount: { amount: "10.00", currency: "BRL" } } } };

  it("API com faturas e com próximos: as cinco células, 5+4+3 embaixo (sem slot, pelo hasContent de cada card)", async () => {
    await renderAt(1700, {}, WITH_UPCOMING, { cards: [CARD], closedInvoices: FATURA });
    await screen.findByTestId("invoices-slot");
    expect(cellKeys()).toEqual(["rhythm", "recent", "where", "invoices", "upcoming"]);
    expect([col("recent"), col("invoices"), col("upcoming")]).toEqual(["1 / 6", "6 / 10", "10 / 13"]);
  });

  it("API sem cartões e sem próximos: só o card de faturas (sem cartão) além do básico; nenhuma célula de próximos", async () => {
    await renderAt(1700, {}, [], { cards: [] });
    await screen.findByTestId("invoices-no-card");
    expect(cellKeys()).toEqual(["rhythm", "recent", "where", "invoices"]);
    expect(col("recent")).toBe("1 / 8");
    cleanup();
    const root = await renderAt(1164, {}, [], { cards: [] });
    await screen.findByTestId("invoices-no-card");
    expect([...root.querySelector("[data-dash-col=side]").querySelectorAll("[data-dash-cell]")].map((e) => e.dataset.dashCell)).toEqual(["where", "invoices"]);
  });

  it("API só com faturas (projeção vazia): transações 7 + faturas 5; em duas colunas a lateral empilha onde foi + faturas", async () => {
    await renderAt(1700, {}, [], { cards: [CARD], closedInvoices: FATURA });
    await screen.findByTestId("invoices-slot");
    expect([col("recent"), col("invoices")]).toEqual(["1 / 8", "8 / 13"]);
    cleanup();
    const root = await renderAt(1164, {}, [], { cards: [CARD], closedInvoices: FATURA });
    await screen.findByTestId("invoices-slot");
    expect([...root.querySelector("[data-dash-col=side]").querySelectorAll("[data-dash-cell]")].map((e) => e.dataset.dashCell)).toEqual(["where", "invoices"]);
  });

  it("larga: só faturas com conteúdo (projeção vazia) => transações 7 + faturas 5", async () => {
    await renderAt(1700, WITH_INV, []);
    expect([col("recent"), col("invoices")]).toEqual(["1 / 8", "8 / 13"]);
  });

  it("larga: próximos com conteúdo e faturas sem cartão (o card fica) => transações 5 + faturas 4 + próximos 3", async () => {
    await renderAt(1700, {});
    await screen.findByTestId("invoices-no-card");
    expect([col("recent"), col("invoices"), col("upcoming")]).toEqual(["1 / 6", "6 / 10", "10 / 13"]);
  });

  it("a faixa muda quando a área de conteúdo muda, sem mudar a janela", async () => {
    const root = await renderAt(1500);
    expect(root.getAttribute("data-layout")).toBe("two");
    contentWidth = 1560;
    await act(async () => observers.forEach((o) => o.cb([])));
    expect(root.getAttribute("data-layout")).toBe("wide");
    contentWidth = 900;
    await act(async () => observers.forEach((o) => o.cb([])));
    expect(root.getAttribute("data-layout")).toBe("one");
  });

  it("slots: o de faturas entra na grade; slot de próximos explícito vence o card e null o tira", async () => {
    await renderAt(1164, { slots: { invoices: INV, upcoming: <div data-testid="slot-up">PROX</div> } });
    expect(document.querySelector("[data-dash-cell=invoices]")).toContainElement(screen.getByTestId("slot-inv"));
    expect(document.querySelector("[data-dash-cell=upcoming]")).toContainElement(screen.getByTestId("slot-up"));
    expect(screen.queryByTestId("upcoming-14-days")).toBeNull();
    cleanup();
    await renderAt(1164, { slots: { upcoming: null } });
    expect(cellKeys()).not.toContain("upcoming");
  });

  it("o app ocupa a largura toda: sem max-width nem margem automática", async () => {
    const root = await renderAt(2300);
    expect(root.style.maxWidth).toBe("");
    expect(root.style.margin).toBe("");
  });

  it("títulos das seções: 16px, peso 600, 'Ritmo de gastos' sem G maiúsculo (F-29)", async () => {
    await renderAt(1164);
    for (const t of ["Ritmo de gastos", "Para onde foi", "Últimas transações", "Próximos 14 dias"]) {
      const el = screen.getByText(t);
      expect([t, el.style.fontSize, el.style.fontWeight]).toEqual([t, "16px", "600"]);
    }
    expect(screen.queryByText("Ritmo de Gastos")).toBeNull();
  });

  it("cabeçalho de 'Para onde foi' não quebra palavra: título, total e 'de R$ limite' ficam inteiros (F-32)", async () => {
    await renderAt(1164);
    expect(screen.getByText("Para onde foi").style.whiteSpace).toBe("nowrap");
    expect(screen.getByTestId("where-total").style.whiteSpace).toBe("nowrap");
    expect(screen.getByTestId("where-header").style.flexWrap).toBe("wrap");
    const row = (await screen.findAllByTestId("where-row"))[0];
    expect(row.querySelector("b").parentElement.style.whiteSpace).toBe("nowrap");
  });

});
