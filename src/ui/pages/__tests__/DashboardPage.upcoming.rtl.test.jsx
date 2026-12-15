/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupServer } from "msw/node";
import { DashboardPage } from "../DashboardPage.jsx";
import { FAKE_TODAY, dashboardApi } from "../../../test/fakeDashboardApi.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
import { deviceAheadOfOrg } from "../../features/cardHub/__tests__/orgTodayMock.js";

/**
 * Card "Próximos 14 dias" (#375): as ocorrências da projeção de recorrências na janela
 * [hoje, hoje + 14 dias], por data. API dublada por MSW; hook e tela são os de produção.
 * Relógio em 15/04/2026: a janela vai até 29/04 (a borda é inclusiva, 14 dias depois de hoje).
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

function serve(projection, extra = {}) {
  api = dashboardApi({ projection, ...extra });
  server.resetHandlers(...api.handlers);
}

const item = (series_id, date, description, amount, over = {}) => ({
  series_id,
  date,
  value: { amount, currency: "BRL" },
  type: "expense",
  description,
  category: "casa",
  ...over,
});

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
    await waitFor(() => expect(api.calls.projectionParams.some((p) => p.date_end === "2026-04-29")).toBe(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("upcoming-14-days")).toBeNull();
    expect(screen.queryByText("Próximos 14 dias")).toBeNull();
    expect(screen.queryByText(/Próximos Débitos/)).toBeNull();
    expect(screen.queryByText(/Nenhuma despesa recorrente/)).toBeNull();
    expect(screen.queryByText("+ Adicionar recorrência")).toBeNull();
  });

  it("a janela é exatamente [hoje, hoje + 14 dias]: pede 15/04 a 29/04 e corta a ocorrência de 30/04", async () => {
    serve([
      item("a", "2026-04-29", "Na borda", "10.00"),
      item("b", "2026-04-30", "Um dia depois", "999.00"),
    ]);
    await renderDash();
    const el = await card();
    await waitFor(() => expect(api.calls.projectionParams.some((p) => p.date_start === "2026-04-15" && p.date_end === "2026-04-29")).toBe(true));
    expect(rowsOf(el)).toEqual(["29abrNa bordaR$ 10,00"]);
    expect(within(el).getByTestId("upcoming-total")).toHaveTextContent("R$ 10,00");
    expect(el).not.toHaveTextContent("Um dia depois");
  });

  it("só despesas entram: receita recorrente não aparece nem soma", async () => {
    serve([
      item("s", "2026-04-18", "Salário", "5000.00", { type: "income" }),
      item("i", "2026-04-20", "Internet", "119.90"),
    ]);
    await renderDash();
    const el = await card();
    expect(rowsOf(el)).toEqual(["20abrInternetR$ 119,90"]);
    expect(within(el).getByTestId("upcoming-total")).toHaveTextContent("R$ 119,90");
  });

  it("duas moedas: o total sai por moeda, cada linha na própria moeda, nada de soma misturada", async () => {
    serve([
      item("n", "2026-04-18", "Netflix", "20.00", { value: { amount: "20.00", currency: "USD" } }),
      item("i", "2026-04-20", "Internet", "100.00"),
    ]);
    await renderDash();
    const el = await card();
    expect(within(el).getByTestId("upcoming-total").textContent.replace(/\s/g, " ")).toBe("R$ 100,00 + US$ 20,00");
    expect(rowsOf(el)[0].replace(/\s/g, " ")).toBe("18abrNetflixUS$ 20,00");
  });


  it("uma ocorrência de HOJE não aparece, mesmo que a API a mande: a janela começa amanhã", async () => {
    serve([
      item("h", "2026-04-15", "Vence hoje", "77.00"),
      item("a", "2026-04-16", "Amanhã", "10.00"),
    ]);
    await renderDash();
    const el = await card();
    expect(rowsOf(el)).toEqual(["16abrAmanhãR$ 10,00"]);
    expect(within(el).getByTestId("upcoming-total")).toHaveTextContent("R$ 10,00");
    expect(el).not.toHaveTextContent("Vence hoje");
  });

  it("virada de mês: de 25/01 a 08/02 as datas saem em ordem, com o mês certo", async () => {
    vi.setSystemTime(deviceAheadOfOrg(new Date(2026, 0, 25, 10, 0, 0)));
    serve([
      item("c", "2026-02-08", "Borda", "3.00"),
      item("b", "2026-02-01", "Fevereiro", "2.00"),
      item("a", "2026-01-31", "Janeiro", "1.00"),
      item("d", "2026-02-09", "Fora", "9.00"),
    ]);
    await renderDash();
    const el = await card();
    await waitFor(() => expect(api.calls.projectionParams.some((p) => p.date_start === "2026-01-25" && p.date_end === "2026-02-08")).toBe(true));
    expect(rowsOf(el)).toEqual(["31janJaneiroR$ 1,00", "1fevFevereiroR$ 2,00", "8fevBordaR$ 3,00"]);
    expect(within(el).getByTestId("upcoming-total")).toHaveTextContent("R$ 6,00");
  });

  it("às 23:30 locais a janela é a do dia local, não a do dia UTC", async () => {
    const prev = process.env.TZ;
    process.env.TZ = "America/Sao_Paulo";
    try {
      vi.setSystemTime(deviceAheadOfOrg(new Date(2026, 3, 15, 23, 30, 0))); // 15/04 23:30 local = 16/04 02:30 UTC
      serve([item("a", "2026-04-16", "Amanhã", "10.00"), item("b", "2026-04-29", "Borda", "5.00"), item("c", "2026-04-30", "Fora", "1.00")]);
      await renderDash();
      const el = await card();
      await waitFor(() => expect(api.calls.projectionParams.some((p) => p.date_start === "2026-04-15" && p.date_end === "2026-04-29")).toBe(true));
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
    api.state.projection = SEMANAL;
    fireEvent.click(within(el).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(within(screen.getByTestId("upcoming-14-days")).getAllByTestId("upcoming-row")).toHaveLength(3));
    expect(screen.getByTestId("upcoming-14-days")).not.toHaveTextContent("Não deu para carregar");
  });
});
