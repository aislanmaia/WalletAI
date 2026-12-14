// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, cardWire, futureWire, histRow, historyWire, invoiceWire, money, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(TODAY_DATE.getTime() + 86400000)); /* aparelho um dia à frente da organização (T22) */ });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

function mount({ routes = routesFor(), props = {} } = {}) {
  http = installHttp(routes);
  const navigate = vi.fn();
  const view = render(
    <CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={navigate} isMobile={false} organizationId={ORG}
      onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} {...props} />,
  );
  return { navigate, ...view };
}
const panel = () => screen.findByTestId("invoice-panel");
const text = (el) => el.textContent.replace(/ /g, " ");

describe("Painel da fatura aberta: gabarito da massa (SPEC §7)", () => {
  it("título, valor e resumo (FA.02–FA.04)", async () => {
    mount();
    const p = await panel();
    expect(text(within(p).getByRole("heading", { level: 2 }))).toBe("Fatura de novembro · 31/10 a 30/11 · vence 07/12");
    expect(text(within(p).getByTestId("invoice-total"))).toBe("R$ 1.638,25");
    expect(text(p)).toContain("9 lançamentos · 2 parcelas e 7 compras do ciclo · maior categoria: Alimentação (R$ 509,15)");
  });

  it("trio de métricas: +R$ 473,95 · +R$ 312,40 · 91% com a composição R$ 739,13 · R$ 5.622,62 (FA.12–FA.15)", async () => {
    mount();
    await panel();
    await waitFor(() => expect(text(screen.getByTestId("metric-limit"))).toContain("parcelas futuras R$ 5.622,62"));
    expect(text(screen.getByTestId("metric-previous"))).toBe("Comparado a outubro+R$ 473,95+40,7% · outubro fechou em R$ 1.164,30");
    expect(text(screen.getByTestId("metric-average"))).toBe("Comparado à média de 6 meses+R$ 312,40média R$ 1.325,85 · 23,6% acima");
    expect(text(screen.getByTestId("metric-limit"))).toBe("Limite usado agora91%Atenção" + "livre R$ 739,13 de R$ 8.000,00 · esta fatura R$ 1.638,25 + parcelas futuras R$ 5.622,62");
  });

  it("'Limite usado agora' vem de used_limit do cartão, não de invoice.limit_usage_percent (5)", async () => {
    mount({ routes: routesFor({ cards: [cardWire({ used_limit: money(4000) })], invoice: invoiceWire({ limit_usage_percent: 91 }) }) });
    await panel();
    await waitFor(() => expect(text(screen.getByTestId("metric-limit"))).toContain("50%"));
    expect(text(screen.getByTestId("metric-limit"))).not.toContain("91%");
  });

  it("limite estourado: 'Limite: conferir', barra âmbar a 100% e nunca vermelha", async () => {
    mount({ routes: routesFor({ cards: [cardWire({ credit_limit: money(1000), used_limit: money(1078.47) })] }) });
    await panel();
    const tile = await screen.findByTestId("metric-limit");
    await waitFor(() => expect(text(tile)).toContain("Limite: conferir"));
    expect(text(tile)).toContain("Os lançamentos passam R$ 78,47 do limite cadastrado (R$ 1.000,00).");
    const segments = within(tile).getAllByTestId("limit-bar")[0].children;
    expect(segments).toHaveLength(1);
    expect(segments[0].style.background).toBe("rgb(217, 119, 6)");
    expect(segments[0].style.width).toBe("100%");
  });

  it("computador: Evolução e Saídas por semana têm barras de LARGURA máx. 56 e altura proporcional (a maior enche a área)", async () => {
    mount();
    await panel();
    for (const id of ["evolution-block", "weeks-block"]) {
      const block = await screen.findByTestId(id);
      await waitFor(() => expect(within(block).getAllByTestId("chart-bar-fill").length).toBeGreaterThan(0));
      const fills = within(block).getAllByTestId("chart-bar-fill");
      expect(fills.every((f) => f.style.maxWidth === "56px"), id).toBe(true);
      expect(Math.max(...fills.map((f) => Number.parseFloat(f.style.height))), id).toBe(100);
    }
  });

  it("barra do limite com 2 segmentos: cor do cartão e tom claro; nenhum vermelho", async () => {
    mount();
    await panel();
    const bar = await screen.findByTestId("limit-bar");
    await waitFor(() => expect(bar.children).toHaveLength(2));
    expect(bar.children[0].style.background).toBe("rgb(124, 58, 237)");
    expect(bar.children[1].style.background).not.toBe("rgb(124, 58, 237)");
    expect(bar.outerHTML).not.toMatch(/rgb\(2(20|48), (38|113), (38|113)\)/);
  });

  it("ciclo com 3 marcos e sem 'Paga' (FA.10)", async () => {
    mount();
    await panel();
    const line = await screen.findByTestId("cycle-timeline");
    expect(text(line)).toBe("Ciclo 31/10–30/11hoje · dia 28 de 31Fecha 30/11em 3 diasVence 07/12");
    expect(within(line).queryByText("Paga")).toBeNull();
    expect(line.children).toHaveLength(3);
  });

  it("paga: 'Paga em 07/11 · R$ 1.164,30' no lugar da linha do ciclo (FA.07)", async () => {
    mount({ routes: routesFor({ invoice: invoiceWire({ month: "2026-10", status: "paid", paid_date: "2026-11-07", closing_date: "2026-10-30", due_date: "2026-11-07", total_amount: money(1164.3) }) }), props: { month: 10 } });
    const p = await panel();
    expect(text(p)).toContain("Paga em 07/11 · R$ 1.164,30");
    expect(screen.queryByTestId("cycle-timeline")).toBeNull();
  });
});

describe("Linha das faturas e escolha de fatura", () => {
  it("a tile prevista vale projected_total e a linha menor, posted_amount (D29/D30)", async () => {
    mount();
    const tile = (await screen.findAllByTestId("strip-tile")).find((t) => t.dataset.kind === "forecast");
    expect(text(tile)).toBe("dezembro · prevista" + "R$ 1.201,17" + "R$ 764,07 já lançados");
  });

  it("o link final diz 'até jul/27 →' e leva a Compromissos", async () => {
    const { navigate } = mount();
    fireEvent.click(await screen.findByRole("button", { name: /até jul\/27/ }));
    expect(navigate).toHaveBeenCalledWith({ to: `/cards/${PUB}/commitments` });
  });

  it("clicar numa tile troca a rota da fatura", async () => {
    const { navigate } = mount();
    const oct = (await screen.findAllByTestId("strip-tile")).find((t) => text(t).startsWith("outubro"));
    fireEvent.click(oct);
    expect(navigate).toHaveBeenCalledWith({ to: `/cards/${PUB}/invoices/2026/10` });
  });

  it("mês sem fatura nunca vira R$ 0,00: o painel diz 'Nenhum lançamento nesta fatura.'", async () => {
    mount({ routes: routesFor({ invoice: null }), props: { month: 8 } });
    await screen.findByText("Nenhum lançamento nesta fatura.");
    expect(document.body.textContent).not.toContain("R$ 0,00");
  });

  it("a fatura prevista abre o painel dela com projected_total, sem pedir a fatura ao servidor", async () => {
    mount({ props: { month: 12 } });
    const p = await panel();
    expect(p.dataset.kind).toBe("forecast");
    expect(text(p)).toContain("R$ 1.201,17");
    expect(http.calls.some((c) => /\/invoices\/2026\/12$/.test(c.path))).toBe(false);
  });
});

describe("Entrar no cartão (N10)", () => {
  const overdueRows = () => [histRow(6, 1210, "paid"), histRow(7, 1398, "paid"), histRow(8, 1502, "paid"), histRow(9, 1300, "open", { is_overdue: true, due_date: "2026-10-07" }), histRow(10, 1164.3, "open", { is_overdue: true, due_date: "2026-11-07" }), histRow(11, 1638.25, "open")];

  it("abre a vencida mais antiga", async () => {
    const { navigate } = mount({ routes: routesFor({ history: historyWire(overdueRows()) }), props: { tab: "ledger" } });
    fireEvent.click(await screen.findByRole("tab", { name: "Faturas" }));
    expect(navigate).toHaveBeenCalledWith({ to: `/cards/${PUB}/invoices/2026/9` });
  });

  it("sem vencida, abre a atual", async () => {
    const { navigate } = mount({ props: { tab: "ledger" } });
    fireEvent.click(await screen.findByRole("tab", { name: "Faturas" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: `/cards/${PUB}/invoices/2026/11` }));
  });
});

