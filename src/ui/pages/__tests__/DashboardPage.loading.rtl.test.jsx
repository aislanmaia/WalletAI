/** @vitest-environment jsdom */

import React, { Profiler } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FinclaPageContext } from "../../routing/finclaPageContext.jsx";
import { useDashboardData } from "../../features/dashboard/useDashboardData.js";
import { clearDashboardCache } from "../../features/dashboard/dashboardCache.js";
import { widthBucket, writeHeight } from "../../features/dashboard/dashboardShape.js";
import {
  FAKE_TODAY,
  apiAccountBalance,
  apiBudgetNearLimit,
  apiCategory,
  apiSeries,
  apiTransaction,
  balanceSummary,
  dashboardApi,
  defaultSummary,
} from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * Carregamento da Visão Geral: dado que ainda não chegou NUNCA aparece como "sem dados".
 * A API é dublada pela rede (MSW) com respostas ADIADAS (promessas que o teste resolve), e um
 * `Profiler` registra a tela a CADA commit — o `act` do RTL esconderia o primeiro quadro, o log não.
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
  clearDashboardCache();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

const EMPTY_TEXT = /Nenhuma despesa categorizada|Nenhuma transação neste mês|Nenhuma despesa recorrente|Ainda sem lançamentos|Desbloqueado com a primeira/;

/** O que NÃO pode aparecer enquanto o dado não chegou. */
function violations() {
  const found = [];
  if (screen.queryByText(EMPTY_TEXT)) found.push(`vazio: ${screen.queryByText(EMPTY_TEXT).textContent}`);
  const dashes = screen.queryAllByText("—");
  if (dashes.length) found.push(`travessão x${dashes.length}`);
  return found;
}

const serve = (overrides = {}) => {
  const api = dashboardApi({
    summary: { ...defaultSummary(), total_income: 1000, total_expenses: 400, balance: 600, total_transactions: 3 },
    balanceSummary: balanceSummary(5000),
    orgBalances: {
      as_of: "2026-04-15T12:00:00",
      total: { amount: "5000", currency: "BRL" },
      accounts: [apiAccountBalance({ id: "a1", name: "Conta corrente", balance: 5000 })],
    },
    accounts: [{ id: "a1", name: "Conta corrente", type: "checking", institution: "Banco", include_in_total: true }],
    transactions: [
      apiTransaction({ id: "t1", description: "Mercado", value: 190.4, category: "Alimentação" }),
      apiTransaction({ id: "t2", description: "Ônibus", value: 38.5, category: "Transporte" }),
    ],
    categories: [
      apiCategory({ id: "c-alim", name: "Alimentação", total: 190.4 }),
      apiCategory({ id: "c-trans", name: "Transporte", total: 38.5 }),
    ],
    recurringSeries: [apiSeries({ id: "s1", description: "Aluguel", value: 1200, next_occurrence: "2026-04-20" })],
    ...overrides,
  });
  server.resetHandlers(...api.handlers);
  return api;
};

const baseProps = {
  onNav: vi.fn(),
  stateCtrl: { mounted: true, isMobile: false },
  dataMode: "live",
  organizationId: "org-load",
  declaredMonthlyIncome: 4800,
  onNewTx: vi.fn(),
};

/** Renderiza e devolve o log de violações de CADA commit. */
function renderLogged(props = {}) {
  const log = [];
  const onRender = () => log.push(violations());
  const view = render(
    <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
      <Profiler id="dash" onRender={onRender}>
        <DashboardPage {...baseProps} {...props} />
      </Profiler>
    </FinclaPageContext.Provider>,
  );
  return { view, log };
}

const settle = (ms = 60) => act(() => new Promise((r) => setTimeout(r, ms)));
const flat = (log) => log.flat();

describe("carregando: nunca 'sem dados'", () => {
  it("com toda a API adiada, nenhum commit mostra vazio, onboarding ou travessão", async () => {
    const gate = deferred();
    serve({ gate: gate.promise });
    const { log } = renderLogged();
    await settle(400); // passa do atraso e do esqueleto visível
    expect(log.length).toBeGreaterThan(0);
    expect(flat(log)).toEqual([]);

    gate.resolve();
    await screen.findAllByTestId("recent-tx-row", {}, { timeout: 5000 });
    await screen.findAllByTestId("where-row");
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400");
    expect(flat(log)).toEqual([]);
  });

  it("organização ainda sem resposta da sessão não é 'sem organização'", () => {
    serve();
    const { view } = renderLogged({ organizationId: null, sessionSettled: false });
    expect(screen.getByTestId("dashboard-page")).toBeTruthy();
    view.unmount();
    // Sem organização (sessão já respondeu): a mesma casca de seções em esqueleto, nunca uma tela vazia à parte.
    renderLogged({ organizationId: null, sessionSettled: true });
    expect(screen.getByTestId("dashboard-page")).toBeTruthy();
    expect(screen.queryByTestId("dashboard-empty-state")).toBeNull();
    expect(screen.getByTestId("recent-transactions-skeleton")).toHaveAttribute("aria-busy", "true");
    // O "Saldo total" é pendente (esqueleto), nunca "—" nem texto de vazio.
    expect(violations()).toEqual([]);
  });

  it("a moeda base ainda não chegou: valores são esqueleto, não travessão, MESMO depois de os dados chegarem e o esqueleto cumprir 150 + 300 ms", async () => {
    const org = deferred();
    serve({ gates: { org: org.promise } });
    const { log } = renderLogged();
    await settle(400);
    // os dados já chegaram e o mínimo do esqueleto (150 + 300 ms) já passou: só a moeda segura a tela
    await settle(800);
    expect(flat(log)).toEqual([]); // nenhum "—" em nenhum commit
    expect(screen.queryByTestId("overview-saiu")).toBeNull();
    expect(screen.getByTestId("recent-transactions-skeleton")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByTestId("dashboard-headline-saldo-conta")).toHaveAttribute("aria-busy", "true");
    org.resolve();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"));
    expect(flat(log)).toEqual([]);
  }, 20000);

  it("falha nas transações vira erro NA seção, não 'Nenhuma transação'", async () => {
    serve({ transactions: null });
    const { log } = renderLogged();
    const recent = await screen.findByTestId("recent-transactions");
    await waitFor(() => expect(within(recent).getByTestId("section-error")).toBeTruthy(), { timeout: 8000 });
    expect(screen.queryByText(/Nenhuma transação neste mês/)).toBeNull();
    expect(flat(log).filter((v) => v.startsWith("vazio"))).toEqual([]);
    expect(within(recent).getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  }, 20000);

  it("falha na projeção dos próximos 14 dias vira erro NO card, sem total e sem 'R$ 0,00' (erro não é 'nada a vencer')", async () => {
    serve({ projection: null });
    const { log } = renderLogged();
    const card = await screen.findByTestId("upcoming-14-days", {}, { timeout: 8000 });
    expect(within(card).getByRole("alert")).toBeTruthy();
    expect(within(card).queryByTestId("upcoming-total")).toBeNull();
    expect(card.textContent).not.toMatch(/R\$\s*0,00/);
    expect(flat(log).filter((v) => v.startsWith("vazio"))).toEqual([]);
  }, 20000);
});

describe("hook de dados", () => {
  it("já nasce carregando (antes de qualquer efeito)", () => {
    serve({ gate: deferred().promise });
    const seen = [];
    renderHook(() => {
      const d = useDashboardData({ organizationId: "org-load", dateStart: "2026-04-01", dateEnd: "2026-04-30" });
      seen.push(d);
      return d;
    });
    expect(seen[0].isLoading).toBe(true);
    expect(seen[0].hasLoaded).toBe(false);
    expect(Object.values(seen[0].parts)).toEqual(["loading", "loading", "loading", "loading", "loading"]);
  });
});

describe("seções independentes", () => {
  it("o card principal mostra os números antes de as transações chegarem", async () => {
    const tx = deferred();
    serve({ gates: { transactions: tx.promise } });
    renderLogged();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    expect(screen.queryByTestId("recent-tx-row")).toBeNull();
    expect(screen.getByTestId("recent-transactions-skeleton")).toHaveAttribute("aria-busy", "true");
    tx.resolve();
    await screen.findAllByTestId("recent-tx-row");
    expect(screen.queryByTestId("recent-transactions-skeleton")).toBeNull();
  });
});

describe("troca de período", () => {
  it("mantém o anterior, esmaecido, com título e barra do período antigo até chegar o novo", async () => {
    serve({
      summaryByStart: {
        "2026-03-01": { ...defaultSummary(), total_income: 900, total_expenses: 2400, balance: -1500, total_transactions: 5 },
      },
    });
    renderLogged();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await screen.findAllByTestId("where-row");
    const fillBefore = screen.getByTestId("overview-income-fill").style.width;
    const headingBefore = screen.getByTestId("dashboard-headline-resultado").parentElement.previousSibling.textContent;
    expect(parseFloat(fillBefore)).toBeGreaterThan(5);
    expect(headingBefore).toMatch(/Abril até hoje/);

    // Agora o período novo demora.
    const sum = deferred();
    serve({
      gates: { summary: sum.promise },
      summaryByStart: {
        "2026-03-01": { ...defaultSummary(), total_income: 900, total_expenses: 2400, balance: -1500, total_transactions: 5 },
      },
    });
    fireEvent.click(document.querySelector('button[aria-haspopup="dialog"]'));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /Mês passado/ }));

    await waitFor(() => expect(screen.getByTestId("period-dim")).toHaveAttribute("aria-busy", "true"));
    expect(screen.getByTestId("period-dim").style.opacity).toBe("0.55");
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400");
    expect(screen.getByTestId("overview-income-fill").style.width).toBe(fillBefore);
    expect(screen.getByTestId("dashboard-headline-resultado").parentElement.previousSibling.textContent).toBe(headingBefore);
    expect(screen.getAllByTestId("where-row").length).toBe(2);

    sum.resolve();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("2.400"), { timeout: 5000 });
    expect(screen.getByTestId("period-dim")).not.toHaveAttribute("aria-busy");
    expect(screen.getByTestId("dashboard-headline-resultado").parentElement.previousSibling.textContent).toBe("Março");
  });
});

describe("voltar à tela", () => {
  it("monta de novo e os números da última visita aparecem no primeiro render, sem esqueleto", async () => {
    serve({ projection: [] });
    const { http, HttpResponse } = await import("msw");
    server.use(http.get("*/v1/budgets", () => HttpResponse.json({ budgets: [], summary: {} })));
    const first = renderLogged();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await screen.findAllByTestId("recent-tx-row");
    await settle(100);
    first.view.unmount();

    serve({ gate: deferred().promise, projection: [] }); // a atualização nunca chega
    server.use(http.get("*/v1/budgets", () => new Promise(() => {})));
    const again = renderLogged();
    // Saldo (contas), "Para onde foi" (limites) e as demais seções: nenhum esqueleto ao voltar.
    expect(screen.getByTestId("overview-account-row")).toBeTruthy();
    expect(screen.getByTestId("where-it-went")).toBeTruthy();
    expect(document.querySelector("[aria-busy='true']")).toBeNull();
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400");
    expect(screen.getAllByTestId("recent-tx-row").length).toBe(2);
    expect(screen.queryByTestId("recent-transactions-skeleton")).toBeNull();
    // Voltar não esmaece: a atualização é silenciosa.
    expect(screen.getByTestId("period-dim").style.opacity).not.toBe("0.55");
    expect(flat(again.log)).toEqual([]);
  });

  it("o cache de uma organização não aparece em outra", async () => {
    serve();
    const first = renderLogged();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await settle(100);
    first.view.unmount();
    serve({ gate: deferred().promise });
    renderLogged({ organizationId: "org-outra" });
    expect(screen.queryByTestId("overview-saiu")).toBeNull();
  });
});

describe("Tentar de novo: só a parte que falhou", () => {
  it("refaz só as transações; o resumo, o saldo e as demais seções não voltam ao esqueleto", async () => {
    const { http, HttpResponse } = await import("msw");
    const api = serve();
    let txCalls = 0;
    server.use(
      http.get("*/v1/transactions", () => {
        txCalls += 1;
        // as três tentativas automáticas falham; depois da quarta chamada (o clique) responde
        if (txCalls <= 3) return HttpResponse.json({ detail: "x" }, { status: 503 });
        return HttpResponse.json({
          data: [apiTransaction({ id: "t9", description: "Padaria", value: 12, category: "Alimentação" })],
          pagination: { page: 1, limit: 100, total: 1, has_next: false },
        });
      }),
    );
    renderLogged();
    const recent = await screen.findByTestId("recent-transactions", {}, { timeout: 15000 });
    const retry = await within(recent).findByRole("button", { name: "Tentar de novo" }, { timeout: 15000 });
    const summaryBefore = api.calls.summary;
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByText("Padaria")).toBeTruthy(), { timeout: 8000 });
    expect(api.calls.summary).toBe(summaryBefore); // o resumo NÃO foi relido
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400");
    expect(screen.queryByTestId("alerts-skeleton")).toBeNull();
    expect(screen.queryByTestId("where-it-went-skeleton")).toBeNull();
  }, 40000);
});

describe("reserva das metas atrasada", () => {
  it("o Saldo total fica em esqueleto até a reserva chegar: a divisão não entra depois e empurra o card", async () => {
    const reserved = deferred();
    serve({
      gates: { reserved: reserved.promise },
      balanceSummary: balanceSummary(5000, { consolidation: { target_currency: "BRL", rates: [], unavailable: null } }),
      reserved: {
        totals: [{ currency: "BRL", amount: 400 }],
        by_account: [{ account_id: "a1", currency: "BRL", amount: 400 }],
        by_goal: [{ goal_id: "g1", name: "Viagem", currency: "BRL", amount: 400 }],
      },
    });
    renderLogged();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await settle(500);
    const saldo = screen.getByTestId("dashboard-headline-saldo-conta");
    expect(saldo).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByTestId("overview-balance-BRL")).toBeNull();
    expect(screen.queryByTestId("goal-reserve-breakdown")).toBeNull();
    reserved.resolve();
    await screen.findByTestId("goal-reserve-breakdown");
    expect(screen.getByTestId("dashboard-headline-saldo-conta")).not.toHaveAttribute("aria-busy");
    expect(screen.getByTestId("overview-balance-BRL")).toBeTruthy();
  });
});

describe("espaço da reserva das metas no esqueleto", () => {
  it("com a altura da divisão guardada, o esqueleto reserva o mesmo espaço; ao chegar, o espaço dá lugar à divisão", async () => {
    writeHeight("org-load", `reserve:${widthBucket()}`, 90);
    const reserved = deferred();
    serve({
      gates: { reserved: reserved.promise },
      balanceSummary: balanceSummary(5000, { consolidation: { target_currency: "BRL", rates: [], unavailable: null } }),
      reserved: {
        totals: [{ currency: "BRL", amount: 400 }],
        by_account: [{ account_id: "a1", currency: "BRL", amount: 400 }],
        by_goal: [{ goal_id: "g1", name: "Viagem", currency: "BRL", amount: 400 }],
      },
    });
    renderLogged();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    const hole = screen.getByTestId("goal-reserve-placeholder");
    expect(hole.style.height).toBe("90px");
    reserved.resolve();
    await screen.findByTestId("goal-reserve-breakdown");
    expect(screen.queryByTestId("goal-reserve-placeholder")).toBeNull();
  });

  it("sem altura guardada (nunca houve divisão), não reserva espaço nenhum", async () => {
    serve({ gate: undefined });
    renderLogged();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    expect(screen.queryByTestId("goal-reserve-placeholder")).toBeNull();
  });
});

describe("altura mínima do esqueleto do card principal", () => {
  it("a sobra da altura mínima fica embaixo: as linhas da grade não esticam (senão a coluna da direita desce ao chegar o dado)", async () => {
    serve({ gate: deferred().promise });
    renderLogged();
    const card = await screen.findByTestId("dashboard-main-card", {}, { timeout: 5000 });
    expect(card.style.alignContent).toBe("start");
  });
});

/* ───────────────────────── rodada de revisão r1 ───────────────────────── */
const SUMMARY_OTHER = { ...defaultSummary(), total_income: 7000, total_expenses: 3333, balance: 3667, total_transactions: 9 };

describe("cache velho depois de salvar uma transação ou trocar a moeda (r1-1)", () => {
  it("remontar depois de salvar (token novo): mostra o que tinha, mas esmaecido e com aria-busy, nunca como atual", async () => {
    serve();
    const first = renderLogged({ transactionsRefreshToken: 0 });
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await settle(100);
    first.view.unmount();

    serve({ gate: deferred().promise });
    renderLogged({ transactionsRefreshToken: 1 });
    expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400");
    const dim = screen.getByTestId("period-dim");
    expect(dim).toHaveAttribute("aria-busy", "true");
    expect(dim.style.opacity).toBe("0.55");
  });

  it("remontar sem salvar nada (mesmo token): o cache é atual, sem esmaecer", async () => {
    serve();
    const first = renderLogged({ transactionsRefreshToken: 3 });
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await settle(100);
    first.view.unmount();
    serve({ gate: deferred().promise });
    renderLogged({ transactionsRefreshToken: 3 });
    expect(screen.getByTestId("period-dim")).not.toHaveAttribute("aria-busy");
  });

  it("a moeda base mudou desde a última visita: o que está em cache fica esmaecido assim que a moeda nova chega", async () => {
    serve({ baseCurrency: "BRL" });
    const first = renderLogged();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await settle(100);
    first.view.unmount();

    serve({ baseCurrency: "USD", gates: { summary: deferred().promise } });
    renderLogged();
    // a moeda velha vale até a nova chegar; chegando e sendo outra, o dado antigo vira "recarregando"
    await waitFor(() => expect(screen.getByTestId("period-dim")).toHaveAttribute("aria-busy", "true"), { timeout: 5000 });
  });
});

describe("troca de organização sem desmontar (r1-3)", () => {
  it("o cache de uma organização nunca recebe os dados da outra", async () => {
    const { readDashboardCache } = await import("../../features/dashboard/dashboardCache.js");
    serve();
    const view = renderLogged({ organizationId: "org-a" });
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await settle(100);
    serve({ summary: SUMMARY_OTHER, gates: { summary: deferred().promise } });
    view.view.rerender(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <Profiler id="dash" onRender={() => {}}>
          <DashboardPage {...baseProps} organizationId="org-b" />
        </Profiler>
      </FinclaPageContext.Provider>,
    );
    await settle(300);
    expect(readDashboardCache("org-b", "2026-04-01", "2026-04-30")).toBeNull();
    // e nada de A aparece na tela de B enquanto o resumo de B não chega
    expect(screen.queryByTestId("overview-saiu")).toBeNull();
  });

  it("renda de B nunca é medida contra o resumo de A: nenhum commit mostra a barra com o gasto antigo", async () => {
    serve();
    const seen = [];
    const view = render(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <Profiler id="d" onRender={() => seen.push(screen.queryByTestId("overview-income-fill")?.style.width ?? null)}>
          <DashboardPage {...baseProps} organizationId="org-a" declaredMonthlyIncome={4800} />
        </Profiler>
      </FinclaPageContext.Provider>,
    );
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await settle(100);
    const antes = seen.length;
    serve({ summary: SUMMARY_OTHER, gates: { summary: deferred().promise } });
    view.rerender(
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <Profiler id="d" onRender={() => seen.push(screen.queryByTestId("overview-income-fill")?.style.width ?? null)}>
          <DashboardPage {...baseProps} organizationId="org-b" declaredMonthlyIncome={9000} />
        </Profiler>
      </FinclaPageContext.Provider>,
    );
    await settle(300);
    expect(seen.slice(antes).filter((w) => w !== null)).toEqual([]);
  });
});

describe("logout limpa o cache e as alturas (r1-3)", () => {
  it("clearDashboardCache zera dados, formato e alturas guardados", async () => {
    const { writeDashboardCache, readDashboardCache } = await import("../../features/dashboard/dashboardCache.js");
    writeDashboardCache("o1", "2026-04-01", "2026-04-30", { summary: {} });
    writeHeight("o1", "main:140", 300);
    localStorage.setItem("fincla:vg-shape:o1", "{}");
    clearDashboardCache();
    expect(readDashboardCache("o1", "2026-04-01", "2026-04-30")).toBeNull();
    expect(localStorage.getItem("fincla:vg-h:o1")).toBeNull();
    expect(localStorage.getItem("fincla:vg-shape:o1")).toBeNull();
  });

  it("resetSession (logout/token inválido) chama clearDashboardCache", async () => {
    const { writeDashboardCache, readDashboardCache } = await import("../../features/dashboard/dashboardCache.js");
    const { useSession } = await import("../../features/auth/useSession.js");
    writeDashboardCache("o1", "2026-04-01", "2026-04-30", { summary: {} });
    renderHook(() => useSession()); // sem token: o bootstrap termina em resetSession()
    await waitFor(() => expect(readDashboardCache("o1", "2026-04-01", "2026-04-30")).toBeNull());
  });
});

describe("formato guardado só com o dado pronto (r1-5)", () => {
  it("durante o carregamento e em erro nada é gravado; pronto, grava a contagem real", async () => {
    const { readShape } = await import("../../features/dashboard/dashboardShape.js");
    const tx = deferred();
    serve({ gates: { transactions: tx.promise } });
    renderLogged();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await settle(400);
    expect(readShape("org-load").recentRows).toBe(4); // padrão: nada gravado enquanto carrega
    tx.resolve();
    await screen.findAllByTestId("recent-tx-row");
    await waitFor(() => expect(readShape("org-load").recentRows).toBe(2));
  });

  it("a seção em erro não grava '0 linhas' por cima do formato bom", async () => {
    const { readShape, writeShape } = await import("../../features/dashboard/dashboardShape.js");
    writeShape("org-load", { recentRows: 4, whereRows: 4 });
    serve({ transactions: null });
    renderLogged();
    const recent = await screen.findByTestId("recent-transactions", {}, { timeout: 15000 });
    await within(recent).findByTestId("section-error", {}, { timeout: 15000 });
    expect(readShape("org-load").recentRows).toBe(4);
    expect(readShape("org-load").whereRows).toBe(4);
  }, 30000);
});

describe("'Para onde foi' não fica em esqueleto eterno (r1-6)", () => {
  it("categorias falham e as transações falham e voltam: Para onde foi mostra erro, não esqueleto", async () => {
    const { http, HttpResponse } = await import("msw");
    serve();
    let tx = 0;
    server.use(
      http.get("*/v1/analytics/by-category", () => HttpResponse.json({ detail: "x" }, { status: 503 })),
      http.get("*/v1/transactions", () => {
        tx += 1;
        if (tx <= 3) return HttpResponse.json({ detail: "x" }, { status: 503 });
        return HttpResponse.json({ data: [], pagination: { page: 1, limit: 100, total: 0, has_next: false } });
      }),
    );
    renderLogged();
    const recent = await screen.findByTestId("recent-transactions", {}, { timeout: 15000 });
    const retry = await within(recent).findByRole("button", { name: "Tentar de novo" }, { timeout: 15000 });
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByTestId("recent-transactions")).toBeTruthy(), { timeout: 8000 });
    const where = await screen.findByTestId("where-it-went", {}, { timeout: 15000 });
    await within(where).findByTestId("section-error", {}, { timeout: 15000 });
    expect(screen.queryByTestId("where-it-went-skeleton")).toBeNull();
  }, 60000);
});

describe("Próximos 14 dias: esqueleto e grade (r1-4)", () => {
  it("com o formato guardado (havia itens), a grade já reserva a coluna do card e o esqueleto ocupa o lugar dele", async () => {
    const { writeShape } = await import("../../features/dashboard/dashboardShape.js");
    writeShape("org-load", { upcomingRows: 2 });
    const proj = deferred();
    serve({ projection: [{ series_id: "s1", description: "Aluguel", type: "expense", date: "2026-04-20", value: 1200 }] });
    const { http, HttpResponse } = await import("msw");
    server.use(http.get("*/v1/recurring-series/projection", async () => { await proj.promise; return HttpResponse.json({ items: [{ series_id: "s1", description: "Aluguel", type: "expense", date: "2026-04-20", value: 1200 }] }); }));
    renderLogged();
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    expect(document.querySelector("[data-dash-cell='upcoming']")).toBeTruthy(); // o lugar já está reservado
    expect(screen.getByTestId("upcoming-14-days-skeleton")).toHaveAttribute("aria-busy", "true");
    proj.resolve();
    await screen.findByTestId("upcoming-14-days");
    expect(screen.queryByTestId("upcoming-14-days-skeleton")).toBeNull();
  });

  it("sem formato guardado (nunca houve itens), nada é reservado: uma coluna e nenhum esqueleto", async () => {
    const { writeShape } = await import("../../features/dashboard/dashboardShape.js");
    writeShape("org-load", { upcomingRows: 0 });
    serve({ gate: deferred().promise, projection: [] });
    renderLogged();
    await settle(400);
    expect(screen.queryByTestId("upcoming-14-days-skeleton")).toBeNull();
    expect(document.querySelector("[data-dash-cell='upcoming']")).toBeNull(); // sem itens guardados nada é reservado
  });
});


describe("uma entrada por contêiner (r1-12)", () => {
  it("as linhas de 'Últimas transações' não ganham fade uma a uma: o contêiner entra, as linhas não", async () => {
    serve();
    renderLogged();
    const rows = await screen.findAllByTestId("recent-tx-row", {}, { timeout: 5000 });
    await settle(600);
    for (const r of rows) expect(r.className).not.toContain("fincla-data-in");
  });
});

/* ───────────────────── rodada de revisão: falso-verdes do cético ───────────────────── */
const retryIn = (card) => within(card).getByRole("button", { name: "Tentar de novo" });
/** A seção que tem o título: sobe do título até o primeiro ancestral que contém o erro da seção. */
const cardOf = (title) => {
  let el = screen.getByText(title);
  while (el && !el.querySelector("[data-testid='section-error']")) el = el.parentElement;
  if (!el) throw new Error(`sem erro de seção em "${title}"`);
  return el;
};
const noneBusy = () => document.querySelectorAll("[aria-busy='true']").length;

describe("erros viram erro na seção (cético M10, M11)", () => {
  it("categorias que falham: 'Para onde foi' mostra erro com 'Tentar de novo', nunca 'Nenhuma despesa categorizada'", async () => {
    serve({ categories: null });
    const { log } = renderLogged();
    const where = await screen.findByTestId("where-it-went", {}, { timeout: 15000 });
    await within(where).findByTestId("section-error", {}, { timeout: 15000 });
    expect(retryIn(where)).toBeTruthy();
    expect(screen.queryByText(/Nenhuma despesa categorizada/)).toBeNull();
    expect(flat(log).filter((v) => v.startsWith("vazio"))).toEqual([]);
  }, 30000);

  it("saldo que falha (contas e resumo fora do ar): o Saldo total mostra erro com 'Tentar de novo' — sem R$ 0,00 e sem esqueleto eterno — e o retry refaz só o saldo", async () => {
    const api = serve({ orgBalances: null, balanceSummary: null });
    renderLogged();
    const saldo = await screen.findByTestId("dashboard-headline-saldo-conta", {}, { timeout: 15000 });
    await within(saldo).findByTestId("section-error", {}, { timeout: 15000 });
    expect(saldo).not.toHaveAttribute("aria-busy");
    expect(saldo.textContent).not.toMatch(/R\$\s*0,00/);
    const summaryBefore = api.calls.summary;
    const txBefore = api.calls.transactions;
    const balBefore = api.calls.balance;
    api.state.balanceSummary = balanceSummary(5000);
    fireEvent.click(retryIn(saldo));
    await waitFor(() => expect(api.calls.balance).toBeGreaterThan(balBefore), { timeout: 8000 });
    expect(api.calls.summary).toBe(summaryBefore);
    expect(api.calls.transactions).toBe(txBefore);
  }, 40000);
});

describe("'Tentar de novo' refaz só a parte da seção (cético M16–M19)", () => {
  it("Próximos 14 dias: o retry do card não relê o resumo, as transações nem as categorias, e nenhuma outra seção volta ao esqueleto", async () => {
    const api = serve({ projection: null });
    renderLogged();
    const card = await screen.findByTestId("upcoming-14-days", {}, { timeout: 15000 });
    await screen.findByTestId("recent-tx-row", {}, { timeout: 15000 }).catch(() => {});
    await settle(600);
    const before = { s: api.calls.summary, t: api.calls.transactions, c: api.calls.byCategory, b: api.calls.balance, r: api.calls.recurring };
    api.state.projection = [{ series_id: "s1", description: "Aluguel", type: "expense", date: "2026-04-20", value: 1200 }];
    fireEvent.click(retryIn(card));
    expect(noneBusy() - document.querySelectorAll("[data-testid='upcoming-14-days-skeleton'][aria-busy='true']").length).toBe(0);
    await waitFor(() => expect(screen.getByText("Aluguel")).toBeTruthy(), { timeout: 8000 });
    expect({ s: api.calls.summary, t: api.calls.transactions, c: api.calls.byCategory, b: api.calls.balance, r: api.calls.recurring }).toEqual(before);
  }, 40000);

  it("Ritmo: o retry refaz só as transações (resumo, categorias, saldo e recorrências intactos) e nada mais volta a carregar", async () => {
    const { http, HttpResponse } = await import("msw");
    const api = serve();
    let tx = 0;
    server.use(
      http.get("*/v1/transactions", () => {
        api.calls.transactions += 1;
        tx += 1;
        if (tx <= 3) return HttpResponse.json({ detail: "x" }, { status: 503 });
        return HttpResponse.json({ data: [], pagination: { page: 1, limit: 100, total: 0, has_next: false } });
      }),
    );
    renderLogged();
    await screen.findByText("Ritmo de gastos", {}, { timeout: 15000 });
    const rhythm = (await waitFor(() => { const c = cardOf("Ritmo de gastos"); within(c).getByTestId("section-error"); return c; }, { timeout: 20000 }));
    await settle(600);
    const before = { s: api.calls.summary, c: api.calls.byCategory, b: api.calls.balance, r: api.calls.recurring };
    fireEvent.click(retryIn(rhythm));
    // só as transações (e o que delas depende) voltam a carregar: o saldo e o card principal não
    expect(screen.getByTestId("dashboard-headline-saldo-conta")).not.toHaveAttribute("aria-busy");
    await waitFor(() => expect(tx).toBeGreaterThan(3), { timeout: 8000 });
    await settle(200);
    expect({ s: api.calls.summary, c: api.calls.byCategory, b: api.calls.balance, r: api.calls.recurring }).toEqual(before);
  }, 60000);

  it("Para onde foi: com as categorias falhando sozinhas, o retry refaz só as categorias", async () => {
    const { http, HttpResponse } = await import("msw");
    const api = serve();
    let cat = 0;
    server.use(
      http.get("*/v1/analytics/by-category", () => {
        api.calls.byCategory += 1;
        cat += 1;
        if (cat <= 3) return HttpResponse.json({ detail: "x" }, { status: 503 });
        return HttpResponse.json({ categories: [{ tag_id: "c1", tag_name: "Alimentação", tag_label: "Alimentação", tag_color: "#10B981", total: 190.4 }] });
      }),
    );
    renderLogged();
    const where = await screen.findByTestId("where-it-went", {}, { timeout: 15000 });
    await within(where).findByTestId("section-error", {}, { timeout: 20000 });
    await settle(600);
    const before = { s: api.calls.summary, t: api.calls.transactions, b: api.calls.balance, r: api.calls.recurring };
    fireEvent.click(retryIn(where));
    expect(screen.getByTestId("recent-transactions")).not.toHaveAttribute("aria-busy"); // as outras partes não voltam a carregar
    expect(screen.getByTestId("dashboard-headline-saldo-conta")).not.toHaveAttribute("aria-busy");
    await waitFor(() => expect(screen.getAllByTestId("where-row").length).toBeGreaterThan(0), { timeout: 10000 });
    expect({ s: api.calls.summary, t: api.calls.transactions, b: api.calls.balance, r: api.calls.recurring }).toEqual(before);
  }, 60000);
});

describe("150 ms e 300 ms na TELA, em todas as seções (cético M26–M28)", () => {
  /** Quantos blocos cinza estão VISÍVEIS (fase 'skeleton'), por seção. */
  const visibleSkel = () => ({
    main: document.querySelectorAll("[data-testid='dashboard-main-card'] .fincla-skel[data-phase='skeleton']").length,
    recent: document.querySelectorAll("[data-testid='recent-transactions-skeleton'] .fincla-skel[data-phase='skeleton']").length,
    where: document.querySelectorAll("[data-testid='where-it-went-skeleton'] .fincla-skel[data-phase='skeleton']").length,
    rhythm: document.querySelectorAll("[data-testid='rhythm-skeleton'] .fincla-skel[data-phase='skeleton']").length,
  });
  const blank = () => ({
    main: document.querySelectorAll("[data-testid='dashboard-main-card'] .fincla-skel[data-phase='blank']").length,
    recent: document.querySelectorAll("[data-testid='recent-transactions-skeleton'] .fincla-skel[data-phase='blank']").length,
  });

  it("tudo 'blank' logo após montar (nada cinza antes de 150 ms); chegando o dado, o cinza some (os 300 ms mínimos estão nos testes de relógio falso)", async () => {
    const gate = deferred();
    serve({ gate: gate.promise });
    renderLogged();
    // O dado é liberado cedo (aos ~60 ms): chega depois de o cinza aparecer (150 ms) e antes de 450 ms — a janela em que
    // só o mínimo de 300 ms segura o esqueleto.
    setTimeout(() => gate.resolve(), 60);
    // Logo depois da montagem (os timers de 150 ms ainda nem rodaram): tudo em 'blank', nada cinza visível.
    expect(visibleSkel()).toEqual({ main: 0, recent: 0, where: 0, rhythm: 0 });
    expect(blank().main).toBeGreaterThan(0);
    expect(blank().recent).toBeGreaterThan(0);
    await settle(1200);
    await settle(900);
    expect(visibleSkel()).toEqual({ main: 0, recent: 0, where: 0, rhythm: 0 });
  }, 20000);
});

describe("isolamento entre organizações: TODOS os valores (cético M29, M31)", () => {
  it("depois de visitar A, a B (tudo adiado) não mostra conta, moeda, limite, reserva nem sinal da A", async () => {
    const { http, HttpResponse } = await import("msw");
    serve({
      baseCurrency: "BRL",
      accounts: [{ id: "a1", name: "Banco Zeta", type: "checking", institution: "Zeta", include_in_total: true }],
      orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "5000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a1", name: "Banco Zeta", balance: 5000 })] },
      transactions: [apiTransaction({ id: "tz", description: "Padaria Zeta", value: 12, category: "Alimentação" })],
      reserved: { totals: [{ currency: "BRL", amount: 400 }], by_account: [{ account_id: "a1", currency: "BRL", amount: 400 }], by_goal: [{ goal_id: "g1", name: "Viagem Zeta", currency: "BRL", amount: 400 }] },
      balanceSummary: balanceSummary(5000, { consolidation: { target_currency: "BRL", rates: [], unavailable: null } }),
    });
    server.use(http.get("*/v1/budgets", () => HttpResponse.json({ budgets: [{ id: "b1", tag_id: "c-alim", amount: 500, currency: "BRL", is_active: true, period_type: "monthly" }], summary: {} })));
    const a = renderLogged({ organizationId: "org-a" });
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await screen.findByTestId("goal-reserve-breakdown", {}, { timeout: 5000 });
    await settle(300);
    a.view.unmount();

    serve({ baseCurrency: "USD", gate: deferred().promise });
    server.use(http.get("*/v1/budgets", () => new Promise(() => {})));
    renderLogged({ organizationId: "org-b" });
    await settle(300);
    expect(screen.queryByTestId("overview-account-row")).toBeNull();
    expect(screen.queryByTestId("overview-balance-BRL")).toBeNull();
    expect(screen.queryByTestId("goal-reserve-breakdown")).toBeNull();
    expect(screen.queryByTestId("goal-reserve-placeholder")).toBeNull();
    expect(screen.queryByTestId("overview-saiu")).toBeNull();
    expect(screen.queryByTestId("alerts-card")).toBeNull();
    expect(document.body.textContent).not.toMatch(/R\$|Banco Zeta|Viagem Zeta|Padaria Zeta/);
  }, 20000);

  it("a MESMA instância trocando de organização: nenhum commit mostra valor, conta ou lançamento da anterior", async () => {
    serve({
      accounts: [{ id: "a1", name: "Banco Zeta", type: "checking", institution: "Zeta", include_in_total: true }],
      orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "5000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a1", name: "Banco Zeta", balance: 5000 })] },
      transactions: [apiTransaction({ id: "tz", description: "Padaria Zeta", value: 12, category: "Alimentação" })],
    });
    const texts = [];
    const spy = () => texts.push(document.body.textContent);
    const tree = (org) => (
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <Profiler id="d" onRender={spy}>
          <DashboardPage {...baseProps} organizationId={org} />
        </Profiler>
      </FinclaPageContext.Provider>
    );
    const view = render(tree("org-a"));
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await screen.findAllByTestId("recent-tx-row");
    await screen.findAllByTestId("where-row");
    await settle(300);
    const antes = texts.length;
    serve({ summary: SUMMARY_OTHER, gate: deferred().promise });
    view.rerender(tree("org-b"));
    await settle(400);
    const depois = texts.slice(antes).join("\n");
    for (const velho of ["Padaria Zeta", "Banco Zeta", "400,00"]) {
      expect(depois).not.toContain(velho);
    }
  }, 20000);
});

describe("altura guardada aplicada na tela (cético M34, M35)", () => {
  it("'Últimas transações' e 'Para onde foi' usam a altura guardada como minHeight do esqueleto", async () => {
    writeHeight("org-load", `recent:${widthBucket()}`, 420);
    writeHeight("org-load", `where:${widthBucket()}`, 380);
    serve({ gate: deferred().promise });
    renderLogged();
    await settle(100);
    expect(screen.getByTestId("recent-transactions-skeleton").style.minHeight).toBe("420px");
    expect(screen.getByTestId("where-it-went-skeleton").style.minHeight).toBe("380px");
  });
});

describe("cada cache isolado por organização, valor a valor (cético M29)", () => {
  const CASES = [
    ["org", "moeda base da A (R$)", /R\$/],
    ["accounts", "conta da A", /Banco Zeta/],
    ["reserved", "reserva da A", /Viagem Zeta/],
    ["alerts", "aviso da A", /Lazer Zeta/],
    ["none", "controle: nada adiado", /Banco Zeta|Viagem Zeta|Lazer Zeta/],
  ];
  it.each(CASES)("B com '%s' adiado: nada da A aparece (%s)", async (gateName, _label, forbidden) => {
    const { http, HttpResponse } = await import("msw");
    const baseA = {
      baseCurrency: "BRL",
      accounts: [{ id: "a1", name: "Banco Zeta", type: "checking", institution: "Zeta", include_in_total: true }],
      orgBalances: { as_of: "2026-04-15T12:00:00", total: { amount: "5000", currency: "BRL" }, accounts: [apiAccountBalance({ id: "a1", name: "Banco Zeta", balance: 5000 })] },
      balanceSummary: balanceSummary(5000, { consolidation: { target_currency: "BRL", rates: [], unavailable: null } }),
      reserved: { totals: [{ currency: "BRL", amount: 400 }], by_account: [{ account_id: "a1", currency: "BRL", amount: 400 }], by_goal: [{ goal_id: "g1", name: "Viagem Zeta", currency: "BRL", amount: 400 }] },
      alerts: [apiBudgetNearLimit({ name: "Lazer Zeta", usage: 86 })],
    };
    serve(baseA);
    const a = renderLogged({ organizationId: "org-a" });
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await screen.findByTestId("goal-reserve-breakdown", {}, { timeout: 5000 });
    await screen.findByTestId("alerts-card", {}, { timeout: 5000 });
    await settle(400);
    a.view.unmount();

    // B: só uma leitura adiada; todo o resto responde logo, em USD e sem nada em comum com a A
    serve({ baseCurrency: "USD", gates: gateName === "none" ? {} : { [gateName]: deferred().promise }, balanceSummary: balanceSummary(1, { consolidation: { target_currency: "USD", rates: [], unavailable: null } }), reserved: null, alerts: [] });
    renderLogged({ organizationId: "org-b" });
    // O que a B responde já chegou e o mínimo do esqueleto passou: se a tela mostra algo da A, é vazamento do cache.
    if (gateName === "org") await settle(1500);
    else {
      await waitFor(() => expect(screen.getByTestId("overview-saiu")).toBeTruthy(), { timeout: 10000 });
      await settle(800);
    }
    expect(document.body.textContent).not.toMatch(forbidden);
  }, 30000);
});

describe("hook de dados: troca de organização sem desmontar (cético M31)", () => {
  it("no primeiro render com a organização nova nada da anterior (resumo, transações, partes prontas) passa adiante", async () => {
    serve();
    const seen = [];
    const { rerender } = renderHook(
      (p) => {
        const d = useDashboardData(p);
        seen.push({ org: p.organizationId, summary: d.summary, tx: d.transactions.length, parts: { ...d.parts } });
        return d;
      },
      { initialProps: { organizationId: "org-a", dateStart: "2026-04-01", dateEnd: "2026-04-30" } },
    );
    await waitFor(() => expect(seen.some((x) => x.org === "org-a" && x.summary)).toBe(true), { timeout: 5000 });
    await settle(200);
    serve({ summary: SUMMARY_OTHER, gate: deferred().promise });
    const mark = seen.length;
    rerender({ organizationId: "org-b", dateStart: "2026-04-01", dateEnd: "2026-04-30" });
    await settle(200);
    const after = seen.slice(mark).filter((x) => x.org === "org-b");
    expect(after.length).toBeGreaterThan(0);
    for (const x of after) {
      expect(x.summary).toBeNull();
      expect(x.tx).toBe(0);
      expect(Object.values(x.parts).every((v) => v === "loading")).toBe(true);
    }
  });
});

describe("troca de organização na mesma instância (pacote 12)", () => {
  it("A → B com resposta lenta: em NENHUM render de B aparece número ou texto de A", async () => {
    serve();
    const tree = (org) => (
      <FinclaPageContext.Provider value={{ pages: {}, user: { first_name: "Rafael" } }}>
        <DashboardPage {...baseProps} organizationId={org} />
      </FinclaPageContext.Provider>
    );
    const view = render(tree("org-a"));
    await waitFor(() => expect(screen.getByTestId("overview-saiu")).toHaveTextContent("400"), { timeout: 5000 });
    await settle(200);
    const saiuA = screen.getByTestId("overview-saiu").textContent;
    expect(saiuA).toMatch(/\d/);
    const seen = [];
    const obs = new MutationObserver(() => seen.push(document.body.textContent));
    obs.observe(document.body, { subtree: true, childList: true, characterData: true });
    serve({ summary: SUMMARY_OTHER, gate: deferred().promise });
    view.rerender(tree("org-b"));
    seen.push(document.body.textContent);
    await settle(300);
    seen.push(document.body.textContent);
    obs.disconnect();
    expect(screen.queryByTestId("overview-saiu")).toBeNull();
    expect(seen.filter((t) => t.includes(saiuA))).toEqual([]);
  }, 20000);
});
