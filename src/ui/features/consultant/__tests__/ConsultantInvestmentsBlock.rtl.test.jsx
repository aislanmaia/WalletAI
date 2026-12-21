// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import overview from "../../../../api/__fixtures__/investments/consultant_investments.json";
import { ConsultantInvestmentsBlock } from "../ConsultantInvestmentsBlock.jsx";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  delete window.matchMedia;
});
afterAll(() => server.close());

const serve = (body) => server.use(http.get("*/v1/consultant/investments", () => HttpResponse.json(body)));
const norm = (el) => (el.textContent ?? "").replace(/ /g, " ");
const money = (amount, currency = "BRL") => ({ amount, currency });
const agg = (by_currency, total = null) => ({ total, by_currency, consolidation: { target_currency: "BRL", rates: [], unavailable: by_currency.length > 1 ? "quote_unavailable" : null } });
const renderBlock = (props = {}) => {
  const onOpenClient = vi.fn();
  const onViewAll = vi.fn();
  render(<ConsultantInvestmentsBlock onOpenClient={onOpenClient} onViewAll={onViewAll} {...props} />);
  return { onOpenClient, onViewAll };
};
const rowOf = (name) => screen.getByRole("link", { name: new RegExp(`^${name}`) });
const asPhone = () => {
  window.matchMedia = (query) => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} });
};

describe("B12 §5 · loading", () => {
  it("first visit: the real title and skeletons, no number yet", async () => {
    server.use(http.get("*/v1/consultant/investments", async () => { await new Promise(() => {}); }));
    renderBlock();
    expect(screen.getByRole("heading", { name: "Investimentos dos clientes" })).toBeInTheDocument();
    expect(document.querySelectorAll(".fincla-skel").length).toBeGreaterThanOrEqual(6);
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Camila/ })).toBeNull();
  });
});

describe("B12 §2 · success (desktop)", () => {
  it("shows title, subtitle, link, the three base numbers (PC2–PC10)", async () => {
    serve(overview);
    renderBlock();
    await screen.findByRole("link", { name: /Camila/ });
    const section = screen.getByRole("region", { name: "Investimentos dos clientes" });
    const text = norm(section);
    expect(text).toContain("quem precisa conferir e quem tem vencimento perto · valores informados pelos clientes");
    expect(screen.getByText("Ver todos ›")).toBeInTheDocument();
    expect(text).toContain("Investido pelos clientes");
    expect(text).toContain("R$ 159.250,95");
    expect(text).toContain("+ US$ 1.741,20 · 3 de 4 clientes informaram");
    expect(text).toContain("Sem atualizar");
    expect(text).toContain("2 clientes");
    expect(text).toContain("uma instituição ou mais passou um mês sem conferir");
    expect(text).toContain("Vencem em 30 dias");
    expect(text).toContain("2 investimentos");
    expect(text).toContain("R$ 46.180,42 · Bruno em 28/12, Camila em 09/01");
    for (const h of ["Cliente", "Investido", "Conferência", "Vence em 30 dias"]) expect(within(section).getByText(h)).toBeInTheDocument();
  });

  it("one row per client in the SERVER order (R-K7), with the texts of the board", async () => {
    serve(overview);
    renderBlock();
    await screen.findByRole("link", { name: /Camila/ });
    const rows = screen.getAllByRole("link").filter((a) => /Camila|Diana|Bruno|Eduardo/.test(a.getAttribute("aria-label") ?? ""));
    expect(rows.map((r) => r.getAttribute("aria-label").split(",")[0])).toEqual(["Camila Andrade", "Diana Rocha", "Bruno Lima", "Eduardo Prado"]);
    const camila = norm(rowOf("Camila"));
    expect(camila).toContain("R$ 103.100,95");
    expect(camila).toContain("+ US$ 1.741,20");
    expect(camila).toContain("sem atualizar");
    expect(camila).toContain("Avenue desde 31/10 · 4 de 5 em dia");
    expect(camila).toContain("vence em 25 dias");
    expect(camila).toContain("CDB XP 110% do CDI · R$ 34.180,42");
    expect(norm(rowOf("Diana"))).toContain("desde 30/09 · 1 instituição");
    const bruno = norm(rowOf("Bruno"));
    expect(bruno).toContain("3 de 3 conferidas em 30/11");
    expect(bruno).not.toContain("sem atualizar");
    expect(bruno).toContain("vence em 13 dias");
  });

  it("accessible name of a row: client, invested, conference, maturity (§6 A11y)", async () => {
    serve(overview);
    renderBlock();
    const a = await screen.findByRole("link", { name: /Bruno/ });
    expect(a.getAttribute("aria-label").replace(/ /g, " ")).toBe(
      "Bruno Lima, investido R$ 48.200,00, 3 de 3 conferidas em 30/11, vence em 13 dias LCI Inter · R$ 12.000,00",
    );
  });

  it("client without investment: 'nenhum investimento informado' and '—', never R$ 0,00", async () => {
    serve(overview);
    renderBlock();
    await screen.findByRole("link", { name: /Eduardo/ });
    const eduardo = norm(rowOf("Eduardo"));
    expect(eduardo).toContain("nenhum investimento informado");
    expect(eduardo).toContain("—");
    expect(eduardo).not.toMatch(/R\$\s?0,00/);
    expect(eduardo).not.toContain("sem atualizar");
    expect(norm(screen.getByRole("region", { name: "Investimentos dos clientes" }))).not.toMatch(/R\$\s?0,00/);
  });

  it("shows only 5 rows (Q-B12-9)", async () => {
    const bruno = overview.clients[2];
    serve({ ...overview, clients: Array.from({ length: 7 }, (_, i) => ({ ...bruno, organization_id: `o${i}`, client_name: `Cliente ${i}` })) });
    renderBlock();
    await screen.findByRole("link", { name: /Cliente 0/ });
    expect(screen.getAllByRole("link", { name: /^Cliente \d/ })).toHaveLength(5);
  });

  it("two currencies without a quote: two figures, no invented consolidated total", async () => {
    const base = { ...overview.base, invested: agg([money("100.00"), money("50.00", "USD")]) };
    serve({ ...overview, base });
    renderBlock();
    await screen.findByRole("link", { name: /Camila/ });
    const text = norm(screen.getByRole("region", { name: "Investimentos dos clientes" }));
    expect(text).toContain("R$ 100,00");
    expect(text).toContain("+ US$ 50,00");
    expect(text).not.toContain("R$ 150,00");
  });
});

describe("B12 §5 · empty, no clients, error", () => {
  it("nobody informed: '—' + '0 de n clientes informaram' and every client 'nenhum investimento informado'", async () => {
    const none = (c) => ({ ...c, state: "none", invested: null, institutions_total: 0, institutions_up_to_date: 0, stale: [], all_checked_on: null, next_maturity: null, attention_score: 0 });
    serve({
      base: { ...overview.base, invested: agg([]), informed_clients: 0, stale_clients: 0, maturities_30d: { count: 0, amount: agg([]), items: [] } },
      clients: overview.clients.map(none),
    });
    renderBlock();
    await screen.findByRole("link", { name: /Camila/ });
    const text = norm(screen.getByRole("region", { name: "Investimentos dos clientes" }));
    expect(text).toContain("0 de 4 clientes informaram");
    expect(text).toContain("0 clientes");
    expect(text).toContain("0 investimentos");
    expect(text).not.toMatch(/R\$\s?0,00/);
    expect(screen.getAllByText("nenhum investimento informado")).toHaveLength(4);
  });

  it("base without clients: the block does not appear", async () => {
    serve({ base: { ...overview.base, total_clients: 0, informed_clients: 0, stale_clients: 0 }, clients: [] });
    renderBlock();
    await waitFor(() => expect(document.querySelectorAll(".fincla-skel").length).toBe(0));
    expect(screen.queryByRole("heading", { name: "Investimentos dos clientes" })).toBeNull();
  });

  it("F46-9: a BRL amount of null next to a known USD one shows '—' and the USD value, never R$ 0,00 or null", async () => {
    const partial = { total: null, by_currency: [{ amount: null, currency: "BRL" }, { amount: "1741.20", currency: "USD" }], consolidation: { target_currency: "BRL", rates: [], unavailable: "value_unknown" } };
    serve({
      base: { ...overview.base, invested: partial, maturities_30d: { ...overview.base.maturities_30d, amount: partial } },
      clients: overview.clients.map((c) => (c.client_name.startsWith("Camila") ? { ...c, invested: partial } : c)),
    });
    renderBlock();
    await screen.findByRole("link", { name: /Camila/ });
    const text = norm(screen.getByRole("region", { name: "Investimentos dos clientes" }));
    expect(text).toContain("US$ 1.741,20");
    expect(text).not.toMatch(/null|R\$\s?0,00/);
    expect(rowOf("Camila").getAttribute("aria-label")).not.toMatch(/null|R\$\s?0,00/);
  });

  it("hasClients=false (the Painel already knows the base is empty): no request, no skeleton, no card", async () => {
    let calls = 0;
    server.use(http.get("*/v1/consultant/investments", () => { calls += 1; return HttpResponse.json(overview); }));
    renderBlock({ hasClients: false });
    await new Promise((r) => setTimeout(r, 30));
    expect(calls).toBe(0);
    expect(document.querySelectorAll(".fincla-skel").length).toBe(0);
    expect(screen.queryByRole("heading", { name: "Investimentos dos clientes" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("hasClients=null (still unknown): skeleton, but no request yet", async () => {
    let calls = 0;
    server.use(http.get("*/v1/consultant/investments", () => { calls += 1; return HttpResponse.json(overview); }));
    renderBlock({ hasClients: null });
    await new Promise((r) => setTimeout(r, 30));
    expect(calls).toBe(0);
    expect(document.querySelectorAll(".fincla-skel").length).toBeGreaterThan(0);
  });

  it("error: message inside the card; 'Tentar de novo' reloads only the block", async () => {
    server.use(http.get("*/v1/consultant/investments", () => HttpResponse.json({ detail: "x" }, { status: 500 })));
    renderBlock();
    expect(await screen.findByText("Não foi possível carregar os investimentos dos clientes.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Investimentos dos clientes" })).toBeInTheDocument();
    serve(overview);
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("link", { name: /Camila/ })).toBeInTheDocument();
    expect(screen.queryByText("Não foi possível carregar os investimentos dos clientes.")).toBeNull();
  });
});

describe("B12 §6 · interactions", () => {
  it("clicking a row opens the client's report on the Investimentos tab (R-PC10)", async () => {
    serve(overview);
    const { onOpenClient } = renderBlock();
    await userEvent.click(await screen.findByRole("link", { name: /Diana/ }));
    expect(onOpenClient).toHaveBeenCalledWith("<id:4>", "investments");
  });

  it("'Ver todos ›' calls onViewAll", async () => {
    serve(overview);
    const { onViewAll } = renderBlock();
    await screen.findByRole("link", { name: /Camila/ });
    await userEvent.click(screen.getByText("Ver todos ›"));
    expect(onViewAll).toHaveBeenCalledTimes(1);
  });
});

describe("B12 §2 · phone (390)", () => {
  it("summary line instead of the strip, subtitle kept (Q-B12-6), a line per datum", async () => {
    asPhone();
    serve(overview);
    renderBlock();
    await screen.findByRole("link", { name: /Camila/ });
    const text = norm(screen.getByRole("region", { name: "Investimentos dos clientes" }));
    expect(text).toContain("quem precisa conferir e quem tem vencimento perto · valores informados pelos clientes");
    expect(text).toContain("+ US$ 1.741,20 · 2 sem atualizar · 2 vencem em 30 dias");
    expect(text).not.toContain("Investido pelos clientes");
    expect(norm(rowOf("Camila"))).toContain("CDB XP 110% do CDI · R$ 34.180,42");
  });

  it("a client without maturity omits the line instead of writing '—'", async () => {
    asPhone();
    serve(overview);
    renderBlock();
    await screen.findByRole("link", { name: /Diana/ });
    expect(norm(rowOf("Diana"))).not.toContain("vence em");
    expect(norm(rowOf("Diana"))).not.toMatch(/—/);
  });
});
