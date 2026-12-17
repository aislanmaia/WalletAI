/** @vitest-environment jsdom */

import React from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { InvoicesCard } from "../InvoicesCard.jsx";
import { useInvoicesOverview } from "../../../../test/useInvoicesOverviewHarness.js";

/**
 * Card "Faturas dos cartões" (#374) com a API dublada por MSW e o hook de verdade.
 * Relógio: 27/11/2026. Dois cartões com fatura em aberto, um com a FECHADA a pagar
 * (Viagem: fechou em 25/11, vence em 02/12 = 5 dias), um sem lançamentos no ciclo (Empresa).
 */
const ORG = "11111111-1111-4111-8111-111111111111";
const TODAY = "2026-11-27";
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 27, 12, 0, 0));
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.useRealTimers();
});

const money = (amount, currency = "BRL") => ({ amount, currency });
const card = (over = {}) => ({
  id: 1, public_id: `00000000-0000-4000-8000-00000000000${over.id ?? 1}`, organization_id: ORG,
  last4: "1093", brand: "Visa", due_day: 2, closing_day: 25, description: "Viagem", color: "#2563EB",
  currency: "BRL", credit_limit: money("3000.00"), available_limit: money("2687.10"), used_limit: money("312.90"),
  limit_usage_percent: 10, ...over,
});
const invoice = ({ month, status = "open", total, due, closing, currency = "BRL", overdue = false, paidDate = null }) => ({
  month, due_date: due, closing_date: closing, status, is_overdue: overdue, paid_date: paidDate,
  total_amount: total == null ? null : money(total, currency), items: [], items_count: 1,
  days_until_due: 0, previous_month_total: null, month_over_month_change: null,
  limit_usage_percent: 10, category_breakdown: [],
});

const CARDS = [
  card({ id: 1 }),
  card({ id: 2, last4: "4821", description: "Principal", color: "#7C3AED", credit_limit: money("4000.00"), available_limit: money("2157.70"), used_limit: money("1842.30"), limit_usage_percent: 46 }),
  card({ id: 3, last4: "7710", description: "Loja", color: "#D97706", credit_limit: money("1000.00"), available_limit: money("910.10"), used_limit: money("89.90"), limit_usage_percent: 9 }),
  card({ id: 4, last4: "5532", description: "Empresa", color: "#0F766E" }),
];
// cartão -> { "AAAA-MM" | "current": fatura | null }
const baseInvoices = () => ({
  1: { current: invoice({ month: "2026-12", total: "50.00", due: "2026-12-30", closing: "2026-12-25" }),
       "2026-11": invoice({ month: "2026-11", status: "closed", total: "312.90", due: "2026-12-02", closing: "2026-11-25" }) },
  2: { current: invoice({ month: "2026-12", total: "1842.30", due: "2026-12-07", closing: "2026-11-30" }),
       "2026-11": invoice({ month: "2026-11", status: "paid", total: "700.00", due: "2026-11-07", closing: "2026-10-30", paidDate: "2026-11-07" }) },
  3: { current: invoice({ month: "2026-12", total: "89.90", due: "2026-12-17", closing: "2026-12-10" }) },
  4: { current: null },
});

const calls = [];
const paidBodies = [];
function serve({ cards = CARDS, invoices = baseInvoices() } = {}) {
  calls.length = 0;
  server.use(
    http.get("*/v1/credit-cards", () => HttpResponse.json(cards)),
    http.get("*/v1/credit-cards/:id/invoices/current", ({ params }) => HttpResponse.json(invoices[params.id]?.current ?? null)),
    http.get("*/v1/credit-cards/:id/invoices/:y/:m", ({ params }) =>
      HttpResponse.json(invoices[params.id]?.[`${params.y}-${String(params.m).padStart(2, "0")}`] ?? null)),
    http.patch("*/v1/credit-cards/:id/invoices/:y/:m/mark-paid", async ({ params, request }) => {
      calls.push(`mark-paid ${params.id} ${params.y}-${params.m}`);
      paidBodies.push(await request.json());
      return HttpResponse.json({ card_id: Number(params.id), year: Number(params.y), month: Number(params.m), status: "paid", paid_date: TODAY });
    }),
    http.patch("*/v1/credit-cards/:id/invoices/:y/:m/unmark-paid", ({ params }) => {
      calls.push(`unmark-paid ${params.id} ${params.y}-${params.m}`);
      return HttpResponse.json({ card_id: Number(params.id), year: Number(params.y), month: Number(params.m), status: "closed", paid_date: null });
    }),
  );
}

const onNav = vi.fn();
const onChanged = vi.fn();
const renders = [];
function Harness({ isMobile = false, org = ORG }) {
  const invoices = useInvoicesOverview({ organizationId: org, enabled: true, today: TODAY, refreshKey: 0 });
  renders.push({ org, names: invoices.entries.map((e) => e.name) });
  return <InvoicesCard vm={{ invoices, isMobile, todayYmd: TODAY, onNav, onInvoicePaidChanged: onChanged }} />;
}
const tabs = () => screen.getAllByRole("tab");
const tabNames = () => tabs().map((t) => Array.from(t.children).map((c) => c.textContent.trim()).join(" "));
const detail = () => screen.getByTestId("invoice-detail");

describe("Faturas dos cartões (#374)", () => {
  it("ordena pelo vencimento mais próximo, abre no primeiro e mostra o total só do que está a pagar", async () => {
    serve();
    render(<Harness />);
    await screen.findByText("Faturas dos cartões");
    // Viagem (fechada, vence 02/12) vem antes de Principal (07/12) e Loja (17/12); Empresa (sem lançamentos) não aparece.
    await waitFor(() => expect(tabNames()).toEqual(["Viagem •• 1093 R$ 312,90", "Principal •• 4821 R$ 1.842,30", "Loja •• 7710 R$ 89,90"]));
    expect(tabs()[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs()[1]).toHaveAttribute("aria-selected", "false");
    expect(screen.getByText("R$ 2.245,10 no total")).toBeInTheDocument();
    const d = detail();
    expect(within(d).getByText("Viagem •• 1093")).toBeInTheDocument();
    expect(within(d).getByText("Fechada em 25 nov")).toBeInTheDocument();
    expect(within(d).getByText("vence 2 dez")).toBeInTheDocument();
    expect(within(d).getByText("Vence em 5 dias")).toBeInTheDocument();
    expect(within(d).getByText("10% do limite · R$ 2.687,10 livres")).toBeInTheDocument();
  });

  it("fatura aberta nunca oferece 'Marcar como paga'; mostra 'Ver fatura'", async () => {
    serve();
    render(<Harness />);
    await screen.findByText("Faturas dos cartões");
    await waitFor(() => expect(tabs()).toHaveLength(3));
    fireEvent.click(tabs()[1]);
    const d = detail();
    expect(within(d).getByText("Principal •• 4821")).toBeInTheDocument();
    expect(within(d).getByText("Aberta")).toBeInTheDocument();
    expect(within(d).getByText("Aberta · fecha em 3 dias")).toBeInTheDocument();
    expect(within(d).getByText("46% do limite · R$ 2.157,70 livres")).toBeInTheDocument();
    expect(within(d).queryByRole("button", { name: "Marcar como paga" })).toBeNull();
    fireEvent.click(within(d).getByRole("button", { name: "Ver fatura" }));
    // Deep link da fatura DAQUELE cartão (rota /cards/:id/invoices/:ano/:mês), não o hub.
    expect(onNav).toHaveBeenCalledWith("cards", { path: "/cards/00000000-0000-4000-8000-000000000002/invoices/2026/12" });
    fireEvent.click(tabs()[2]);
    expect(within(detail()).getByText("Aberta · fecha 10 dez")).toBeInTheDocument();
  });

  it("fatura fechada oferece 'Marcar como paga'; pagar atualiza o card sem recarregar e dá para desfazer", async () => {
    serve();
    render(<Harness />);
    await screen.findByText("Faturas dos cartões");
    await waitFor(() => expect(tabs()).toHaveLength(3));
    fireEvent.click(within(detail()).getByRole("button", { name: "Marcar como paga" }));
    await waitFor(() => expect(within(detail()).getByText("Paga")).toBeInTheDocument());
    expect(calls).toEqual(["mark-paid 1 2026-11"]);
    expect(onChanged).toHaveBeenCalled();
    expect(within(detail()).queryByRole("button", { name: "Marcar como paga" })).toBeNull();
    // O card não some: segue na lista e o total deixa de contar a fatura paga.
    expect(tabs()).toHaveLength(3);
    expect(screen.getByText("R$ 1.932,20 no total")).toBeInTheDocument();
    fireEvent.click(within(detail()).getByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(within(detail()).getByRole("button", { name: "Marcar como paga" })).toBeInTheDocument());
    expect(calls).toEqual(["mark-paid 1 2026-11", "unmark-paid 1 2026-11"]);
    expect(screen.getByText("R$ 2.245,10 no total")).toBeInTheDocument();
  });

  it("fatura vencida e não paga também oferece 'Marcar como paga', com o chip Vencida", async () => {
    const inv = baseInvoices();
    inv[1]["2026-11"] = invoice({ month: "2026-11", status: "closed", total: "312.90", due: "2026-11-20", closing: "2026-11-10", overdue: true });
    serve({ invoices: inv });
    render(<Harness />);
    await screen.findByText("Faturas dos cartões");
    await waitFor(() => expect(tabs()).toHaveLength(3));
    expect(within(detail()).getByText("Vencida")).toBeInTheDocument();
    expect(within(detail()).getByText("venceu 20 nov")).toBeInTheDocument();
    expect(within(detail()).getByRole("button", { name: "Marcar como paga" })).toBeInTheDocument();
  });

  it("se marcar como paga falhar, diz o erro e a fatura continua a pagar", async () => {
    serve();
    server.use(http.patch("*/v1/credit-cards/:id/invoices/:y/:m/mark-paid", () => HttpResponse.json({ detail: "x" }, { status: 500 })));
    render(<Harness />);
    await screen.findByText("Faturas dos cartões");
    await waitFor(() => expect(tabs()).toHaveLength(3));
    fireEvent.click(within(detail()).getByRole("button", { name: "Marcar como paga" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível marcar a fatura como paga");
    expect(within(detail()).getByRole("button", { name: "Marcar como paga" })).toBeInTheDocument();
    expect(screen.getByText("R$ 2.245,10 no total")).toBeInTheDocument();
  });

  it("limite não cadastrado e valor ausente não viram R$ 0,00 nem 0%", async () => {
    const inv = baseInvoices();
    const cards = [
      card({ id: 1, credit_limit: null, available_limit: null, used_limit: null, limit_usage_percent: null }),
      CARDS[1],
    ];
    inv[1]["2026-11"] = invoice({ month: "2026-11", status: "closed", total: null, due: "2026-12-02", closing: "2026-11-25" });
    serve({ cards, invoices: inv });
    render(<Harness />);
    await screen.findByText("Faturas dos cartões");
    await waitFor(() => expect(tabs()).toHaveLength(2));
    expect(tabNames()[0]).toBe("Viagem •• 1093 —");
    expect(within(detail()).getByText("Limite não cadastrado")).toBeInTheDocument();
    expect(within(detail()).queryByText(/0%/)).toBeNull();
    expect(within(detail()).queryByText(/R\$ 0,00/)).toBeNull();
    // Um valor desconhecido torna o total desconhecido: nunca a soma só do que se sabe.
    expect(screen.getByText("— no total")).toBeInTheDocument();
  });

  it("a moeda da fatura segue a do cartão e duas moedas não se somam", async () => {
    const inv = baseInvoices();
    const cards = [
      card({ id: 1, currency: "USD", credit_limit: money("5000.00", "USD"), available_limit: money("4687.10", "USD"), used_limit: money("312.90", "USD"), limit_usage_percent: 6 }),
      CARDS[1],
    ];
    inv[1]["2026-11"] = invoice({ month: "2026-11", status: "closed", total: "312.90", due: "2026-12-02", closing: "2026-11-25", currency: "USD" });
    serve({ cards, invoices: inv });
    render(<Harness />);
    await screen.findByText("Faturas dos cartões");
    await waitFor(() => expect(tabs()).toHaveLength(2));
    expect(tabNames()).toEqual(["Viagem •• 1093 US$ 312,90", "Principal •• 4821 R$ 1.842,30"]);
    expect(within(detail()).getByText("6% do limite · US$ 4.687,10 livres")).toBeInTheDocument();
    expect(screen.getByText("US$ 312,90 + R$ 1.842,30 no total")).toBeInTheDocument();
  });

  it("no computador mostra 3 cartões e '+N' que leva a Cartões; no celular todos viram chips", async () => {
    const inv = baseInvoices();
    inv[4] = { current: invoice({ month: "2026-12", total: "640.00", due: "2026-12-20", closing: "2026-12-12" }) };
    serve({ invoices: inv });
    const { unmount } = render(<Harness />);
    await screen.findByText("Faturas dos cartões");
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(3));
    fireEvent.click(screen.getByRole("link", { name: "Ver os outros cartões" }));
    expect(onNav).toHaveBeenCalledWith("cards");
    expect(screen.getByRole("link", { name: "Ver os outros cartões" })).toHaveTextContent("+1");
    // Prancha: o "+N" tem a mesma altura dos chips (52) e a coluna de 44 px com gap 6; com 60 ele esticava a fileira inteira.
    const more = screen.getByRole("link", { name: "Ver os outros cartões" });
    expect(more.style.minHeight).toBe("52px");
    expect(more.parentElement.style.gridTemplateColumns).toMatch(/ 44px$/);
    expect(more.parentElement.style.gap).toBe("6px");
    unmount();
    render(<Harness isMobile />);
    await screen.findByText("Faturas dos cartões");
    await waitFor(() => expect(tabNames()).toEqual(["Viagem •• 1093 R$ 312,90", "Principal •• 4821 R$ 1.842,30", "Loja •• 7710 R$ 89,90", "Empresa •• 5532 R$ 640,00"]));
    expect(screen.queryByRole("link", { name: "Ver os outros cartões" })).toBeNull();
  });

  it("fatura fechada: o celular mostra as duas ações, 'Marcar como paga' e 'Ver fatura', como o computador; a aberta só 'Ver fatura'", async () => {
    serve();
    render(<Harness isMobile />);
    await screen.findByText("Faturas dos cartões");
    await waitFor(() => expect(tabs().length).toBeGreaterThanOrEqual(3));
    const buttons = () => within(detail()).getAllByRole("button").map((b) => b.textContent.trim());
    // Viagem (fechada) abre primeiro: as duas, nesta ordem.
    expect(buttons()).toEqual(["Marcar como paga", "Ver fatura"]);
    fireEvent.click(tabs()[1]);
    expect(buttons()).toEqual(["Ver fatura"]);
  });

  it("sem nenhuma fatura com lançamentos o card fica, com o texto de sem fatura a pagar (e sem abas)", async () => {
    serve({ invoices: { 1: { current: null }, 2: { current: null }, 3: { current: null }, 4: { current: null } } });
    render(<Harness />);
    expect(await screen.findByTestId("invoices-none-due")).toHaveTextContent("Nenhuma fatura a pagar agora");
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });

  it("marcar como paga manda a data de HOJE (local) como data do pagamento", async () => {
    paidBodies.length = 0;
    serve();
    render(<Harness />);
    await screen.findByText("Faturas dos cartões");
    await waitFor(() => expect(tabs()).toHaveLength(3));
    fireEvent.click(within(detail()).getByRole("button", { name: "Marcar como paga" }));
    await waitFor(() => expect(calls).toEqual(["mark-paid 1 2026-11"]));
    expect(paidBodies).toEqual([{ paid_date: TODAY }]);
  });

  it("trocar de organização com resposta lenta: nenhuma fatura da anterior aparece, nem quando ela chega atrasada", async () => {
    const ORG_B = "22222222-2222-4222-8222-222222222222";
    const slowA = () => http.get("*/v1/credit-cards", async ({ request }) => {
      const org = new URL(request.url).searchParams.get("organization_id");
      if (org === ORG) { await delay(500); return HttpResponse.json([CARDS[0]]); }
      return HttpResponse.json([card({ id: 9, description: "Outra", last4: "0009", color: "#0F766E" })]);
    });
    serve();
    server.use(
      slowA(),
      http.get("*/v1/credit-cards/9/invoices/current", () => HttpResponse.json(invoice({ month: "2026-12", total: "77.00", due: "2026-12-09", closing: "2026-11-30" }))),
    );
    const { rerender } = render(<Harness org={ORG} />);
    rerender(<Harness org={ORG_B} />);
    await waitFor(() => expect(tabNames()).toEqual(["Outra •• 0009 R$ 77,00"]));
    await new Promise((r) => setTimeout(r, 700));
    expect(tabNames()).toEqual(["Outra •• 0009 R$ 77,00"]);
    expect(screen.queryByText(/Viagem/)).toBeNull();
  });

  it("ao trocar de organização, enquanto a nova carrega não sobra fatura da anterior (o card vira esqueleto)", async () => {
    const ORG_B = "22222222-2222-4222-8222-222222222222";
    serve();
    server.use(http.get("*/v1/credit-cards", async ({ request }) => {
      const org = new URL(request.url).searchParams.get("organization_id");
      if (org === ORG_B) { await delay(400); return HttpResponse.json([]); }
      return HttpResponse.json(CARDS);
    }));
    renders.length = 0;
    const { rerender } = render(<Harness org={ORG} />);
    await waitFor(() => expect(tabs()).toHaveLength(3));
    rerender(<Harness org={ORG_B} />);
    // Nem no primeiro render depois da troca: a chave org|dia vem junto do dado e é conferida no render.
    expect(renders.filter((r) => r.org === ORG_B).every((r) => r.names.length === 0)).toBe(true);
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(screen.queryByTestId("invoices-card")).toBeNull();
    expect(screen.queryByTestId("invoices-card-skeleton")).not.toBeNull();
    await screen.findByTestId("invoices-no-card");
  });

  it("ao trocar a chave org|dia, o erro e o 'ocupado' da ação anterior são limpos", async () => {
    const ORG_B = "22222222-2222-4222-8222-222222222222";
    serve();
    server.use(http.patch("*/v1/credit-cards/:id/invoices/:y/:m/mark-paid", async () => { await delay(300); return HttpResponse.json({ detail: "x" }, { status: 500 }); }));
    const { rerender } = render(<Harness org={ORG} />);
    await waitFor(() => expect(tabs()).toHaveLength(3));
    fireEvent.click(within(detail()).getByRole("button", { name: "Marcar como paga" }));
    await waitFor(() => expect(within(detail()).getByRole("button", { name: "Marcar como paga" })).toBeDisabled());
    // Outra organização com um cartão de MESMO id: o botão dela não pode herdar o "ocupado" de lá.
    rerender(<Harness org={ORG_B} />);
    await waitFor(() => expect(tabs()).toHaveLength(3));
    expect(within(detail()).getByRole("button", { name: "Marcar como paga" })).not.toBeDisabled();
    // A resposta atrasada (erro) da organização anterior não vira erro na tela da nova.
    await new Promise((r) => setTimeout(r, 450));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(within(detail()).getByRole("button", { name: "Marcar como paga" })).not.toBeDisabled();
  });
});
