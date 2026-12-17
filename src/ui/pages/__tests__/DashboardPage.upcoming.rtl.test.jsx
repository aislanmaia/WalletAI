/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { money } from "../../../test/fakeOverviewApi.js";
import { APRIL_TODAY as FAKE_TODAY, periodApi, upcomingItem } from "../../../test/fakeOverviewScreenB.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Card "Próximos 14 dias" (#375): as ocorrências da projeção de recorrências na janela
 * [hoje, hoje + 14 dias], por data. API dublada por MSW; hook e tela são os de produção.
 * Relógio em 15/04/2026: a janela vai até 29/04 (a borda é inclusiva, 14 dias depois de hoje).
 *
 * A janela, o filtro de despesas e o total por moeda são do servidor (`upcoming_recurring`, pedido com `upcoming_days=14`):
 * a tela escreve as linhas que vêm. Os testes alimentam o que o servidor devolve para cada caso e provam o que a pessoa vê.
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
let api;

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(deviceAheadOfOrg(FAKE_TODAY));
  localStorage.clear();
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

/** `projection` = as linhas de `upcoming_recurring.items` (`null` = a seção falhou). O total por moeda é o que o servidor soma. */
function serve(projection, { today = "2026-04-15", ...extra } = {}) {
  const items = projection ?? [];
  const totals = new Map();
  for (const i of items) totals.set(i.amount.currency, (totals.get(i.amount.currency) ?? 0) + Number(i.amount.amount));
  api = periodApi({
    today,
    ...(projection === null ? { sectionErrors: { upcoming_recurring: "piece_failed" } } : {}),
    over: { upcoming_recurring: { items, total_by_currency: [...totals.entries()].map(([c, v]) => money(v, c)) } },
    ...extra,
  });
  server.resetHandlers(...api.handlers);
}

/** Uma próxima ocorrência no formato do servidor. */
const item = (series_id, date, description, amount, over = {}) => upcomingItem({ id: series_id, date, description, value: Number(amount), currency: over.currency ?? "BRL" });

async function renderDash(isMobile = false) {
  render(
    <DashboardPage
      onNav={vi.fn()}
      stateCtrl={{ mounted: true, isMobile }}
      dataMode="live"
      organizationId="org-upcoming"
      onNewTx={vi.fn()}
    />,
  );
  await waitFor(() => expect(screen.getByTestId("overview-entrou").textContent).not.toBe("—"));
}

const card = () => screen.findByTestId("upcoming-14-days");
const rowsOf = (el) => within(el).getAllByTestId("upcoming-row").map((r) => r.textContent.replace(/\s+/g, " ").trim());

// Cenário 12 do protótipo, deslocado para o relógio dos testes: série semanal (feira) aparece em todas as datas.
const SEMANAL = [
  item("feira", "2026-04-17", "Feira", "120.00"),
  item("faxina", "2026-04-19", "Faxina", "150.00"),
  item("academia", "2026-04-20", "Academia", "99.90"),
  item("feira", "2026-04-24", "Feira", "120.00"),
];

describe("DashboardPage — Próximos 14 dias (#375)", () => {
  it("lista a série semanal em todas as datas, por data, e o total soma a janela inteira (F-38)", async () => {
    serve(SEMANAL);
    await renderDash();
    const el = await card();
    expect(within(el).getByRole("heading", { name: "Próximos 14 dias" })).toBeInTheDocument();
    expect(within(el).getByTestId("upcoming-total")).toHaveTextContent("R$ 489,90");
    // Desktop: até 3 itens; o quarto fica atrás do "Ver mais 1".
    expect(rowsOf(el)).toEqual(["17abrFeiraR$ 120,00", "19abrFaxinaR$ 150,00", "20abrAcademiaR$ 99,90"]);
    fireEvent.click(within(el).getByRole("button", { name: "Ver mais 1" }));
    expect(rowsOf(el)).toEqual([
      "17abrFeiraR$ 120,00",
      "19abrFaxinaR$ 150,00",
      "20abrAcademiaR$ 99,90",
      "24abrFeiraR$ 120,00",
    ]);
    expect(within(el).getByTestId("upcoming-total")).toHaveTextContent("R$ 489,90");
  });

  it("no celular mostra 2 itens com a data em uma linha, e 'Ver mais 2' abre o resto", async () => {
    serve(SEMANAL);
    await renderDash(true);
    const el = await card();
    expect(rowsOf(el)).toEqual(["17 abrFeiraR$ 120,00", "19 abrFaxinaR$ 150,00"]);
    fireEvent.click(within(el).getByRole("button", { name: "Ver mais 2" }));
    expect(rowsOf(el)).toEqual(["17 abrFeiraR$ 120,00", "19 abrFaxinaR$ 150,00", "20 abrAcademiaR$ 99,90", "24 abrFeiraR$ 120,00"]);
    expect(within(el).getByRole("button", { name: "Ver recorrências" })).toBeInTheDocument();
  });

  it("até 3 itens no desktop: sem 'Ver mais', o rodapé é 'Ver recorrências' e leva à tela de recorrências", async () => {
    serve(SEMANAL.slice(0, 3));
    const onNav = vi.fn();
    render(<DashboardPage onNav={onNav} stateCtrl={{ mounted: true, isMobile: false }} dataMode="live" organizationId="org-upcoming" onNewTx={vi.fn()} />);
    const el = await card();
    expect(within(el).queryByRole("button", { name: /Ver mais/ })).toBeNull();
    fireEvent.click(within(el).getByRole("button", { name: "Ver recorrências" }));
    expect(onNav).toHaveBeenCalledWith("recurring");
  });

  it("sem nenhuma ocorrência na janela o card some, sem espaço nem 'Total R$ 0,00' (F-37)", async () => {
    serve([]);
    await renderDash();
    expect(api.calls.overview[0].upcoming_days).toBe("14");
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("upcoming-14-days")).toBeNull();
    expect(screen.queryByText("Próximos 14 dias")).toBeNull();
    expect(screen.queryByText(/Próximos Débitos/)).toBeNull();
    expect(screen.queryByText(/Nenhuma despesa recorrente/)).toBeNull();
    expect(screen.queryByText("+ Adicionar recorrência")).toBeNull();
  });

  // O corte da janela (30/04 fica de fora) é do servidor: a tela pede `upcoming_days=14` e escreve o que vem.
  it("a janela é de 14 dias: pede 14 dias e escreve a ocorrência da borda (29/04)", async () => {
    serve([item("a", "2026-04-29", "Na borda", "10.00")]);
    await renderDash();
    const el = await card();
    expect(api.calls.overview[0].upcoming_days).toBe("14");
    expect(rowsOf(el)).toEqual(["29abrNa bordaR$ 10,00"]);
    expect(within(el).getByTestId("upcoming-total")).toHaveTextContent("R$ 10,00");
  });

  // A receita recorrente (Salário) nem chega: o servidor só manda despesas em `upcoming_recurring`.
  it("só despesas entram: o card escreve as despesas que vieram e soma só elas", async () => {
    serve([item("i", "2026-04-20", "Internet", "119.90")]);
    await renderDash();
    const el = await card();
    expect(rowsOf(el)).toEqual(["20abrInternetR$ 119,90"]);
    expect(within(el).getByTestId("upcoming-total")).toHaveTextContent("R$ 119,90");
    expect(el).not.toHaveTextContent("Salário");
  });

  it("duas moedas: o total sai por moeda, cada linha na própria moeda, nada de soma misturada", async () => {
    serve([
      item("n", "2026-04-18", "Netflix", "20.00", { currency: "USD" }),
      item("i", "2026-04-20", "Internet", "100.00"),
    ]);
    await renderDash();
    const el = await card();
    expect(within(el).getByTestId("upcoming-total").textContent.replace(/\s/g, " ")).toBe("R$ 100,00 + US$ 20,00");
    expect(rowsOf(el)[0].replace(/\s/g, " ")).toBe("18abrNetflixUS$ 20,00");
  });


  // A janela começar AMANHÃ (a de hoje fica de fora) é do servidor (`upcoming_recurring.from`): a tela escreve a lista que vem.
  it("a janela começa amanhã: a primeira linha é a de amanhã e o total a soma", async () => {
    serve([item("a", "2026-04-16", "Amanhã", "10.00")]);
    await renderDash();
    const el = await card();
    expect(rowsOf(el)).toEqual(["16abrAmanhãR$ 10,00"]);
    expect(within(el).getByTestId("upcoming-total")).toHaveTextContent("R$ 10,00");
  });

  it("virada de mês: de 25/01 a 08/02 as datas saem em ordem, com o mês certo", async () => {
    vi.setSystemTime(deviceAheadOfOrg(new Date(2026, 0, 25, 10, 0, 0)));
    // O servidor manda as linhas já ordenadas por data (a janela de 25/01 a 08/02 é dele).
    serve([
      item("a", "2026-01-31", "Janeiro", "1.00"),
      item("b", "2026-02-01", "Fevereiro", "2.00"),
      item("c", "2026-02-08", "Borda", "3.00"),
    ], { today: "2026-01-25" });
    await renderDash();
    const el = await card();
    expect(api.calls.overview[0]).toMatchObject({ date_start: "2026-01-01", date_end: "2026-01-31", upcoming_days: "14" });
    expect(rowsOf(el)).toEqual(["31janJaneiroR$ 1,00", "1fevFevereiroR$ 2,00", "8fevBordaR$ 3,00"]);
    expect(within(el).getByTestId("upcoming-total")).toHaveTextContent("R$ 6,00");
  });

  it("às 23:30 locais o pedido é o do dia local, não o do dia UTC", async () => {
    const prev = process.env.TZ;
    process.env.TZ = "America/Sao_Paulo";
    try {
      vi.setSystemTime(deviceAheadOfOrg(new Date(2026, 3, 15, 23, 30, 0))); // 15/04 23:30 local = 16/04 02:30 UTC
      serve([item("a", "2026-04-16", "Amanhã", "10.00"), item("b", "2026-04-29", "Borda", "5.00")]);
      await renderDash();
      const el = await card();
      // O período pedido é o mês do dia da organização (abril), não o do dia UTC.
      expect(api.calls.overview[0]).toMatchObject({ date_start: "2026-04-01", date_end: "2026-04-30" });
      expect(rowsOf(el)).toEqual(["16abrAmanhãR$ 10,00", "29abrBordaR$ 5,00"]);
    } finally {
      if (prev === undefined) delete process.env.TZ; else process.env.TZ = prev;
    }
  });

  it("erro na projeção: mostra o erro com 'Tentar de novo' (não parece 'nada a vencer') e a nova tentativa carrega", async () => {
    serve(null);
    await renderDash();
    const el = await card();
    expect(within(el).getByRole("heading", { name: "Próximos 14 dias" })).toBeInTheDocument();
    expect(el).toHaveTextContent("Não deu para carregar os próximos vencimentos.");
    expect(within(el).queryByTestId("upcoming-total")).toBeNull();
    // Nova tentativa: pede SÓ a seção dos próximos 14 dias, e agora ela vem.
    api.state.sectionErrors = {};
    api.state.respond = ((prev) => (q) => {
      const r = prev(q);
      return { ...r, upcoming_recurring: { ...r.upcoming_recurring, items: SEMANAL.slice(0, 3), total_by_currency: [money(369.9)] } };
    })(api.state.respond);
    fireEvent.click(within(el).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(within(screen.getByTestId("upcoming-14-days")).getAllByTestId("upcoming-row")).toHaveLength(3));
    expect(api.calls.overview.at(-1).sections).toBe("upcoming_recurring");
    expect(screen.getByTestId("upcoming-14-days")).not.toHaveTextContent("Não deu para carregar");
  });
});
