/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { categoryRow, money } from "../../../test/fakeOverviewApi.js";
import { APRIL_TODAY as FAKE_TODAY, periodApi, txItem } from "../../../test/fakeOverviewScreenB.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * "Para onde foi" e "Últimas transações" da Visão Geral, com a API dublada por MSW
 * (hook de dados e página de verdade). Prende VALOR e ORDEM. O servidor entrega as linhas já ordenadas (maior para menor),
 * com a fatia (`share_percent`) e o limite do orçamento de cada uma (`budget`, só no mês corrente); a tela escreve o que veio.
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

/** As categorias do mês, JÁ na ordem do servidor (maior para menor), com a fatia que ele calculou. */
const CATEGORIES = [
  categoryRow({ tagId: "c-alim", name: "Alimentação", amount: 333.1, color: "#10B981", share: 65 }),
  categoryRow({ tagId: "c-lazer", name: "Lazer e entretenimento", amount: 86, color: "#F59E0B", share: 17 }),
  categoryRow({ tagId: "c-saude", name: "Saúde", amount: 54.8, color: "#7C3AED", share: 11 }),
  categoryRow({ tagId: "c-trans", name: "Transporte", amount: 38.5, color: "#2563EB", share: 8 }),
];
const totalOf = (rows) => money(rows.reduce((sum, r) => sum + Number(r.amount?.amount ?? 0), 0));

/** O orçamento de uma linha, no formato do servidor (só vem na linha de quem tem orçamento ativo no mês corrente). */
const withBudget = (row, limit) => ({ ...row, budget: { budget_id: `b-${row.tag_id}`, limit: money(limit) } });

/**
 * @param {object} [o]
 * @param {Array} [o.categories]   `spending_by_category.rows`
 * @param {Array} [o.recent]       `recent_transactions.items`
 * @param {object} [o.sectionErrors]
 */
function serve({ categories = [], recent = [], total, budgetsApply = true, over = {}, ...options } = {}) {
  const api = periodApi({
    ...options,
    over: (q) => ({
      spending_by_category: { rows: categories, total: total === undefined ? totalOf(categories) : total, total_by_currency: null, budgets_apply: budgetsApply },
      recent_transactions: { items: recent },
      ...(typeof over === "function" ? over(q) : over),
    }),
  });
  server.resetHandlers(...api.handlers);
  return api;
}

function storePeriod(presetId) {
  localStorage.setItem(
    "fincla.dashboard.period.v1",
    JSON.stringify({ version: 1, orgs: { "org-rtl": { presetId, customStart: "2026-04-01", customEnd: "2026-04-30" } } }),
  );
}

const props = {
  onNav: vi.fn(),
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-rtl",
  onNewTx: vi.fn(),
};

async function renderDash(extra = {}) {
  render(<DashboardPage {...props} {...extra} />);
  await screen.findByTestId("where-it-went");
}
const MOBILE = { stateCtrl: { mounted: true, isMobile: true } };

const norm = (el) => el.textContent.replace(/\s+/g, " ").trim();
const rowTexts = (root) => within(root).getAllByTestId("where-row").map(norm);

describe("Para onde foi", () => {
  it("escreve valor e fatia do mês por categoria, do maior para o menor, e o total no topo", async () => {
    serve({ categories: CATEGORIES });
    await renderDash();
    const card = screen.getByTestId("where-it-went");
    await waitFor(() => expect(within(card).getAllByTestId("where-row")).toHaveLength(4));
    expect(rowTexts(card)).toEqual([
      "Alimentação R$ 333,10 · 65%",
      "Lazer e entretenimento R$ 86,00 · 17%",
      "Saúde R$ 54,80 · 11%",
      "Transporte R$ 38,50 · 8%",
    ]);
    expect(norm(within(card).getByTestId("where-total"))).toBe("R$ 512,40 no mês");
    expect(within(card).getByText("Para onde foi")).toBeInTheDocument();
    expect(within(card).queryByText("referência")).toBeNull();
    expect(within(card).queryByText("acima")).toBeNull();
  });

  it("mostra 'R$ x de R$ limite' só na categoria com orçamento; as outras não ganham limite", async () => {
    // O servidor só põe o limite na linha de quem tem orçamento ATIVO (o orçamento inativo de Saúde não vem).
    serve({ categories: [withBudget(CATEGORIES[0], 500), ...CATEGORIES.slice(1)] });
    await renderDash();
    const card = screen.getByTestId("where-it-went");
    await waitFor(() => expect(rowTexts(card)[0]).toBe("Alimentação R$ 333,10 de R$ 500,00"));
    expect(rowTexts(card).slice(1)).toEqual([
      "Lazer e entretenimento R$ 86,00 · 17%",
      "Saúde R$ 54,80 · 11%",
      "Transporte R$ 38,50 · 8%",
    ]);
  });

  it("com o orçamento fora do ar, segue sem limite (nada inventado)", async () => {
    // Os orçamentos falharam no servidor: a seção vem com erro e as linhas chegam sem limite.
    serve({ categories: CATEGORIES, sectionErrors: { budgets: "piece_failed" } });
    await renderDash();
    const card = screen.getByTestId("where-it-went");
    await waitFor(() => expect(rowTexts(card)).toHaveLength(4));
    expect(rowTexts(card)[0]).toBe("Alimentação R$ 333,10 · 65%");
    expect(card.textContent).not.toMatch(/ de R\$/);
  });

  it("período passado com orçamento: sem limite (o limite é do mês corrente)", async () => {
    storePeriod("mes_passado");
    // Fora do mês corrente o servidor não aplica orçamento (`budgets_apply: false`): as linhas chegam sem limite.
    serve({ categories: CATEGORIES, budgetsApply: false });
    await renderDash();
    const card = screen.getByTestId("where-it-went");
    await waitFor(() => expect(rowTexts(card)).toHaveLength(4));
    expect(rowTexts(card)[0]).toBe("Alimentação R$ 333,10 · 65%");
    expect(card.textContent).not.toMatch(/ de R\$/);
  });

  it("categoria sem valor: travessão, e sem total nem % (ausência não vira zero)", async () => {
    // Moradia sem número (cotação que falta): o servidor manda `amount: null`, sem fatia, e o total do bloco `null`.
    serve({
      categories: [
        categoryRow({ tagId: "c-alim", name: "Alimentação", amount: 100 }),
        { ...categoryRow({ tagId: "c-x", name: "Moradia", amount: 0 }), amount: null },
      ],
      total: null,
    });
    await renderDash();
    const card = screen.getByTestId("where-it-went");
    await waitFor(() => expect(within(card).getAllByTestId("where-row")).toHaveLength(2));
    expect(rowTexts(card)).toContain("Moradia —");
    expect(within(card).queryByTestId("where-total")).toBeNull();
    expect(card.textContent).not.toContain("%");
  });

  it("moedas misturadas sem cotação: sem soma, sem % e sem limite", async () => {
    // Uma categoria com gasto em R$ e em US$ e sem cotação: o servidor manda as duas partes (`by_currency`), sem soma, sem fatia
    // e sem limite (um orçamento em R$ não se compara a dois dinheiros).
    serve({
      categories: [{ ...categoryRow({ tagId: "c-alim", name: "Alimentação", amount: 0 }), amount: null, by_currency: [money(190.4), money(225.6, "USD")], share_percent: null, budget: null }],
      total: null,
    });
    await renderDash();
    const card = screen.getByTestId("where-it-went");
    await waitFor(() => expect(within(card).getAllByTestId("where-row")).toHaveLength(1));
    expect(within(card).queryByTestId("where-total")).toBeNull();
    expect(card.textContent).not.toContain("%");
    expect(card.textContent).not.toMatch(/ de R\$/);
    expect(card.textContent).toContain("US$");
  });

  it("F-33: no celular cada categoria é a mesma linha do computador (valor com centavos e fatia), sem barra empilhada nem grade", async () => {
    serve({ categories: CATEGORIES });
    await renderDash(MOBILE);
    const card = screen.getByTestId("where-it-went");
    await waitFor(() => expect(within(card).getAllByTestId("where-row")).toHaveLength(4));
    expect(rowTexts(card)).toEqual([
      "Alimentação R$ 333,10 · 65%",
      "Lazer e entretenimento R$ 86,00 · 17%",
      "Saúde R$ 54,80 · 11%",
      "Transporte R$ 38,50 · 8%",
    ]);
    expect(within(card).queryByTestId("where-stack")).toBeNull();
    expect(within(card).queryByTestId("where-chips")).toBeNull();
    expect(norm(within(card).getByTestId("where-total"))).toBe("R$ 512,40 no mês");
    expect(within(card).getByTestId("where-header")).toContainElement(within(card).getByRole("button", { name: "Detalhes" }));

    fireEvent.click(within(card).getByRole("button", { name: "Detalhes" }));
    expect(await screen.findByTestId("where-details-backdrop")).toBeInTheDocument();
    expect(screen.getAllByTestId("where-row")).toHaveLength(8); // 4 no card + 4 na folha
  });

  it("'Detalhes' fica no cabeçalho, ao lado do total", async () => {
    serve({ categories: CATEGORIES });
    await renderDash();
    const card = screen.getByTestId("where-it-went");
    await waitFor(() => expect(within(card).getAllByTestId("where-row")).toHaveLength(4));
    expect(within(card).getByTestId("where-header")).toContainElement(within(card).getByRole("button", { name: "Detalhes" }));
  });

  it("'Detalhes' abre a lista completa; o card mostra só as 5 maiores", async () => {
    const many = [
      ...CATEGORIES,
      categoryRow({ tagId: "c-7", name: "Moradia", amount: 30, share: 5 }),
      categoryRow({ tagId: "c-8", name: "Educação", amount: 20, share: 3 }),
      categoryRow({ tagId: "c-9", name: "Viagens", amount: 10, share: 2 }),
    ];
    serve({ categories: many });
    await renderDash();
    const card = screen.getByTestId("where-it-went");
    await waitFor(() => expect(within(card).getAllByTestId("where-row")).toHaveLength(5));
    expect(within(card).queryByText("Viagens")).toBeNull();

    fireEvent.click(within(card).getByRole("button", { name: /Detalhes/ }));
    const drawer = await screen.findByTestId("where-details-backdrop");
    const names = within(drawer).getAllByTestId("where-row").map((r) => norm(r).split(" R$")[0]);
    expect(names).toEqual(["Alimentação", "Lazer e entretenimento", "Saúde", "Transporte", "Moradia", "Educação", "Viagens"]);
  });
});

const RGB_INK_GHOST = "rgb(100, 110, 124)"; // #646E7C
const RGB_GRAY_LIGHT = "rgb(243, 244, 246)"; // #F3F4F6

describe("Últimas transações", () => {
  it.each([
    ["computador", false, { section: "8px 0px 4px", head: "12px 22px 8px", title: "16px", row: "12px 22px", avatar: "34px", radius: "10px", initial: "13px", gap: "12px" }],
    ["celular", true, { section: "6px 0px", head: "10px 18px 6px", title: "15px", row: "10px 18px", avatar: "32px", radius: "9px", initial: "12px", gap: "12px" }],
  ])("medidas da prancha no %s", async (_n, mobile, m) => {
    serve({ recent: [txItem({ id: "t1", description: "Farmácia", value: 54.8, date: "2026-04-10", category: "Saúde" })] });
    render(<DashboardPage {...props} stateCtrl={{ mounted: true, isMobile: mobile }} />);
    const card = await screen.findByTestId("recent-transactions");
    const row = (await within(card).findAllByTestId("recent-tx-row"))[0];
    expect(card.style.padding).toBe(m.section);
    const head = within(card).getByTestId("recent-tx-header");
    expect(head.style.padding).toBe(m.head);
    expect(head.style.borderBottom).toBe("");
    expect(within(head).getByRole("heading", { name: "Últimas transações" }).style.fontSize).toBe(m.title);
    expect(row.style.padding).toBe(m.row);
    expect(row.style.gap).toBe(m.gap);
    expect(row.style.borderTop).toBe(`1px solid ${RGB_GRAY_LIGHT}`);
    const badge = within(row).getByTestId("recent-tx-badge");
    expect(badge.style.width).toBe(m.avatar);
    expect(badge.style.height).toBe(m.avatar);
    expect(badge.style.borderRadius).toBe(m.radius);
    expect(badge.style.fontSize).toBe(m.initial);
    expect(badge.style.fontWeight).toBe("700");
    expect(within(row).getByTestId("recent-tx-desc").style.fontSize).toBe("14px");
    expect(within(row).getByTestId("recent-tx-desc").style.fontWeight).toBe("600");
    expect(within(row).getByTestId("recent-tx-meta").style.fontSize).toBe("12px");
    expect(within(row).getByTestId("recent-tx-meta").style.color).toBe(RGB_INK_GHOST);
    expect(within(row).getByTestId("recent-tx-amount").style.fontSize).toBe("14px");
    expect(within(row).getByTestId("recent-tx-amount").style.fontWeight).toBe("600");
  });

  it.each(["America/Sao_Paulo", "UTC"])("a data não anda um dia com o fuso %s (data pura e data e hora sem fuso, como a API manda)", async (tz) => {
    const before = process.env.TZ;
    process.env.TZ = tz;
    try {
      serve({
        recent: [
          txItem({ id: "t1", description: "Pura", value: 10, date: "2026-04-10", category: "Saúde" }),
          txItem({ id: "t2", description: "Naive", value: 20, date: "2026-04-09T00:00:00", category: "Saúde" }),
          txItem({ id: "t3", description: "Noite", value: 30, date: "2026-04-08T23:30:00", category: "Saúde" }),
        ],
      });
      render(<DashboardPage {...props} />);
      const card = await screen.findByTestId("recent-transactions");
      await waitFor(() => expect(within(card).getAllByTestId("recent-tx-row")).toHaveLength(3));
      expect(within(card).getAllByTestId("recent-tx-meta").map(norm)).toEqual(["Saúde · 10 abr", "Saúde · 9 abr", "Saúde · 8 abr"]);
    } finally {
      if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
    }
  });

  it("F-34: mostra 4 linhas, na ordem da API, com a data por extenso curto ('10 abr')", async () => {
    // O corte em 4 é do servidor: a tela pede `recent_limit=4` e escreve o que veio (a 5ª, "Cinema", nem chega).
    const api = serve({
      recent: [
        txItem({ id: "t1", description: "Farmácia", value: 54.8, date: "2026-04-10", category: "Saúde" }),
        txItem({ id: "t2", description: "Padaria", value: 23.8, date: "2026-04-09", category: "Alimentação" }),
        txItem({ id: "t3", description: "Bar", value: 86, date: "2026-04-08", category: "Lazer" }),
        txItem({ id: "t4", description: "Uber", value: 38.5, date: "2026-04-02", category: "Transporte" }),
      ],
    });
    render(<DashboardPage {...props} />);
    const card = await screen.findByTestId("recent-transactions");
    await waitFor(() => expect(within(card).getAllByTestId("recent-tx-row")).toHaveLength(4));
    const rows = within(card).getAllByTestId("recent-tx-row").map(norm);
    expect(rows).toEqual([
      "SFarmácia Saúde · 10 abr−R$ 54,80",
      "APadaria Alimentação · 9 abr−R$ 23,80",
      "LBar Lazer · 8 abr−R$ 86,00",
      "TUber Transporte · 2 abr−R$ 38,50",
    ]);
    expect(card.textContent).not.toContain("Cinema");
    expect(api.calls.overview[0].recent_limit).toBe("4");
  });

  it("o ícone tem a MESMA cor da linha da categoria em 'Para onde foi'", async () => {
    serve({
      categories: [
        categoryRow({ tagId: "c-saude", name: "Saúde", amount: 54.8, color: "#7C3AED", share: 70 }),
        categoryRow({ tagId: "c-alim", name: "Alimentação", amount: 23.8, color: "#10B981", share: 30 }),
      ],
      recent: [
        txItem({ id: "t1", description: "Farmácia", value: 54.8, category: "Saúde", color: "#7C3AED" }),
        txItem({ id: "t2", description: "Padaria", value: 23.8, category: "Alimentação", color: "#10B981" }),
      ],
    });
    render(<DashboardPage {...props} />);
    const card = await screen.findByTestId("recent-transactions");
    await waitFor(() => expect(within(card).getAllByTestId("recent-tx-badge")).toHaveLength(2));
    const where = await screen.findByTestId("where-it-went");
    await waitFor(() => expect(within(where).getAllByTestId("where-row")).toHaveLength(2));
    for (const [i, cat] of [[0, "Saúde"], [1, "Alimentação"]]) {
      const badge = within(card).getAllByTestId("recent-tx-badge")[i];
      const row = within(where).getAllByTestId("where-row").find((r) => norm(r).startsWith(cat));
      const fill = within(row).getByTestId("where-bar");
      expect(badge.style.color).toBe(fill.style.background);
    }
  });

  it("lista na ordem da API, com a cor e a inicial da categoria no lugar do ícone", async () => {
    serve({
      recent: [
        txItem({ id: "t1", description: "Farmácia", value: 54.8, date: "2026-04-10", category: "Saúde" }),
        txItem({ id: "t2", description: "Padaria", value: 23.8, date: "2026-04-09", category: "Alimentação" }),
        txItem({ id: "t3", description: "Salário", value: 1000, type: "income", date: "2026-04-08", category: "Salário" }),
      ],
    });
    render(<DashboardPage {...props} />);
    const card = await screen.findByTestId("recent-transactions");
    await waitFor(() => expect(within(card).getAllByTestId("recent-tx-row")).toHaveLength(3));
    const rows = within(card).getAllByTestId("recent-tx-row");
    expect(rows.map((r) => within(r).getByText(/^(Farmácia|Padaria|Salário)$/).textContent.trim())).toEqual([
      "Farmácia",
      "Padaria",
      "Salário",
    ]);
    expect(rows.map((r) => within(r).getByTestId("recent-tx-badge").textContent)).toEqual(["S", "A", "S"]);
    // cor da categoria de verdade (mesma resolução da lista de categorias), nunca emoji
    const saude = within(rows[0]).getByTestId("recent-tx-badge");
    const alim = within(rows[1]).getByTestId("recent-tx-badge");
    expect(saude.style.color).not.toBe("");
    expect(saude.style.color).not.toBe(alim.style.color);
    for (const emoji of ["🧾", "💳", "⚡", "💸"]) expect(card.textContent).not.toContain(emoji);
    expect(norm(rows[0])).toContain("Saúde");
    expect(norm(rows[0])).toContain("R$ 54,80");
  });
});
