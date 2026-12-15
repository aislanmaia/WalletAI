// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../../cardDetail/CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, fail, historyRow, historyRowsBack, historyWire, ok, routesFor } from "./commitmentsFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

function mount({ routes = routesFor(), props = {} } = {}) {
  http = installHttp(routes);
  const navigate = vi.fn();
  render(<CardDetailFrame cardPublicId={PUB} tab="commitments" navigate={navigate} isMobile={false} organizationId={ORG} onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} {...props} />);
  return { navigate };
}
const text = (el) => el.textContent.replace(/ /g, " ");
const chart = () => screen.findByTestId("commitments-chart");
const bars = () => within(screen.getByTestId("commitments-chart")).getAllByTestId("commitment-bar");
const barOf = (label) => bars().find((b) => b.dataset.label === label);
const choose = async (group, name) => fireEvent.click(within(within(await screen.findByRole("dialog", { name: "Período" })).getByRole("group", { name: group })).getByRole("button", { name, exact: true }));
const periodOf = (which) => screen.getAllByRole("button", { name: new RegExp(which === "paid" ? "^(Nenhuma|Últimas|Desde|\\w{3}/\\d{2} a)" : "^(Próximas|Até a última)") }).find((b) => !b.closest('[role="dialog"]'));

describe("Gráfico 'Compromissos por fatura' (CP.35–CP.45, N62)", () => {
  it("uma barra por fatura de jun a nov/27, cronológica, com os rótulos de mês (ano corrente sem ano; 'nov · atual')", async () => {
    mount();
    const el = await chart();
    await waitFor(() => expect(bars()).toHaveLength(18));
    expect(bars().map((b) => b.dataset.label)).toEqual(["jun", "jul", "ago", "set", "out", "nov · atual", "dez", "jan/27", "fev/27", "mar/27", "abr/27", "mai/27", "jun/27", "jul/27", "ago/27", "set/27", "out/27", "nov/27"]);
    expect(text(within(el).getByRole("heading", { level: 2 }))).toBe("Compromissos por fatura");
    expect(text(el)).toContain("parcelas");
    expect(text(el)).toContain("assinaturas");
  });

  it("o valor de cada barra = parcelas + assinaturas (jun 223,10 · ago 497,27 · nov 1.002,17 · dez 1.201,17 · jul/27 512,23 · ago/27 238,10)", async () => {
    mount();
    await chart();
    await waitFor(() => expect(bars()).toHaveLength(18));
    const value = (label) => barOf(label).getAttribute("aria-label");
    expect(value("jun")).toBe("Fatura de junho: R$ 223,10");
    expect(value("ago")).toBe("Fatura de agosto: R$ 497,27");
    expect(value("nov · atual")).toBe("Fatura de novembro, atual: R$ 1.002,17");
    expect(value("dez")).toBe("Fatura de dezembro: R$ 1.201,17");
    expect(value("jul/27")).toBe("Fatura de julho de 2027: R$ 512,23");
    expect(value("ago/27")).toBe("Fatura de agosto de 2027: R$ 238,10");
  });

  it("o valor só aparece na barra apontada ou focada", async () => {
    mount();
    const el = await chart();
    await waitFor(() => expect(bars()).toHaveLength(18));
    expect(text(el)).not.toContain("R$ 1.201,17");
    fireEvent.mouseEnter(barOf("dez"));
    expect(within(el).getAllByText("R$ 1.201,17")).toHaveLength(1);
    fireEvent.mouseLeave(barOf("dez"));
    expect(text(el)).not.toContain("R$ 1.201,17");
    fireEvent.focus(barOf("set"));
    expect(within(el).getAllByText("R$ 987,17")).toHaveLength(1);
    expect(text(el)).not.toContain("R$ 1.201,17");
  });

  it("a fase pelo status: paga em cinza, a aberta no tom escuro, as futuras no tom claro, sempre sólidas (sem listras)", async () => {
    mount();
    await chart();
    await waitFor(() => expect(bars()).toHaveLength(18));
    const bg = (label, part) => within(barOf(label)).getByTestId(`bar-${part}`).style.background;
    expect(barOf("set").dataset.phase).toBe("paid");
    expect(barOf("nov · atual").dataset.phase).toBe("current");
    expect(barOf("dez").dataset.phase).toBe("future");
    expect(bg("set", "installments")).toBe("rgb(107, 114, 128)");
    expect(bg("set", "subscriptions")).toBe("rgb(156, 163, 175)");
    expect(bg("nov · atual", "installments")).toBe("rgb(76, 29, 149)");
    expect(bg("nov · atual", "subscriptions")).toBe("rgb(15, 118, 110)");
    expect(bg("dez", "installments")).toBe("rgb(196, 181, 253)");
    expect(bg("dez", "subscriptions")).toBe("rgb(153, 246, 228)");
    for (const el of document.querySelectorAll('[data-testid^="bar-"]')) expect(el.style.background).not.toMatch(/gradient|repeating/);
  });

  it("depois da última parcela só ficam as assinaturas (ago/27 sem a parte de parcelas)", async () => {
    mount();
    await chart();
    await waitFor(() => expect(bars()).toHaveLength(18));
    expect(within(barOf("ago/27")).queryByTestId("bar-installments")).toBeNull();
    expect(within(barOf("ago/27")).getByTestId("bar-subscriptions")).toBeInTheDocument();
  });

  it("clicar na barra (ou no mês) abre aquela fatura na aba Faturas, inclusive a prevista", async () => {
    const { navigate } = mount();
    await chart();
    await waitFor(() => expect(bars()).toHaveLength(18));
    fireEvent.click(barOf("dez"));
    expect(navigate).toHaveBeenCalledWith({ to: `/cards/${PUB}/invoices/2026/12` });
    fireEvent.click(barOf("jul/27"));
    expect(navigate).toHaveBeenLastCalledWith({ to: `/cards/${PUB}/invoices/2027/7` });
  });

  it("assinaturas das faturas pagas desconhecidas (recurring_charges_amount null): a barra fica parcial e diz '—', nunca 0", async () => {
    const rows = [6, 7, 8, 9, 10, 11].map((m) => historyRow(m, m === 9 ? { recurring_charges_amount: null } : {}));
    mount({ routes: routesFor({ history: historyWire(6, { rows }) }) });
    await chart();
    await waitFor(() => expect(bars()).toHaveLength(18));
    expect(barOf("set").getAttribute("aria-label")).toBe("Fatura de setembro: parcelas R$ 764,07 · assinaturas —");
    expect(barOf("set").getAttribute("aria-label")).not.toContain("R$ 0,00");
  });

  it("o history com erro: barras da aberta e das futuras + a mensagem do bloco, sem esconder o que veio", async () => {
    mount({ routes: routesFor({ history: () => fail(500) }) });
    await chart();
    await waitFor(() => expect(bars()).toHaveLength(13));
    expect(within(screen.getByTestId("commitments-chart")).getAllByText("Não foi possível carregar as faturas.")).toHaveLength(1);
    expect(barOf("jun")).toBeUndefined();
  });

  it("by_invoice com erro: 'Não foi possível carregar as faturas.' e 'Tentar de novo' no bloco", async () => {
    mount({ routes: routesFor({ future: () => fail(500) }) });
    const el = await chart();
    expect(await within(el).findByText("Não foi possível carregar as faturas.")).toBeInTheDocument();
    expect(within(el).getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });
});

describe("Período do gráfico e da média (CP.38–CP.39, N61–N63)", () => {
  it("chips: 'Últimas 6 faturas ▾' e 'Próximas 12 faturas ▾', cada um com o seu rótulo", async () => {
    mount();
    const el = await chart();
    expect(text(el)).toContain("Já pagas");
    expect(text(el)).toContain("Que ainda vêm");
    expect(text(periodOf("paid"))).toBe("Últimas 6 faturas ▾");
    expect(text(periodOf("future"))).toBe("Próximas 12 faturas ▾");
  });

  it("escolher 3 nas pagas muda o gráfico e a média juntos (history?months=3), sem mexer no topo nem nos avisos", async () => {
    mount();
    await chart();
    await waitFor(() => expect(bars()).toHaveLength(18));
    expect(text(await screen.findByTestId("average-card"))).toContain("Média por categoria · jun a nov");
    const recurringBefore = http.count(/recurring-charges$/);
    const futureBefore = http.count(/future-commitments$/);
    fireEvent.click(periodOf("paid"));
    await choose("Faturas já pagas", "3");
    await waitFor(() => expect(http.calls.some((c) => /invoices\/history$/.test(c.path) && c.params.months === 3 && c.params.include_commitments)).toBe(true));
    await waitFor(() => expect(bars()).toHaveLength(15));
    expect(text(periodOf("paid"))).toBe("Últimas 3 faturas ▾");
    expect(text(screen.getByTestId("average-card"))).toContain("Média por categoria · set a nov");
    expect(http.count(/recurring-charges$/)).toBe(recurringBefore);
    expect(http.count(/future-commitments$/)).toBe(futureBefore);
  });

  it("a média por categoria (N63): Compras pessoais R$ 244,95 na frente, depois Moradia R$ 182,78; o rodapé repete o chip", async () => {
    mount();
    const card = await screen.findByTestId("average-card");
    await within(card).findAllByTestId("average-row");
    const lines = within(card).getAllByTestId("average-row").map((r) => text(r));
    expect(lines.slice(0, 2)).toEqual(["Compras pessoaisR$ 244,95", "MoradiaR$ 182,78"]);
    expect(text(card)).toContain("Segue o mesmo recorte do gráfico por fatura (“Últimas 6 faturas”).");
  });

  it("'Nenhuma' nas pagas: o card da média some e o gráfico começa na aberta", async () => {
    mount();
    await chart();
    fireEvent.click(periodOf("paid"));
    await choose("Faturas já pagas", "Nenhuma");
    await waitFor(() => expect(screen.queryByTestId("average-card")).toBeNull());
    await waitFor(() => expect(bars()[0].dataset.label).toBe("nov · atual"));
    expect(text(periodOf("paid"))).toBe("Nenhuma ▾");
  });

  it("'Desde o início' com 24 faturas diz 'Últimas 24 faturas' (e nunca pede mais de 24)", async () => {
    mount({ routes: routesFor({ history: (c) => ok({ ...historyWire(6), monthly_data: historyRowsBack(24).slice(-Number(c.params.months)) }) }) });
    await chart();
    fireEvent.click(periodOf("paid"));
    await choose("Faturas já pagas", "Desde o início");
    await waitFor(() => expect(text(periodOf("paid"))).toBe("Últimas 24 faturas ▾"));
    expect(Math.max(...http.calls.filter((c) => /invoices\/history$/.test(c.path)).map((c) => c.params.months))).toBe(24);
  });

  it("'Desde o início' com poucas faturas mantém o nome", async () => {
    mount();
    await chart();
    fireEvent.click(periodOf("paid"));
    await choose("Faturas já pagas", "Desde o início");
    await waitFor(() => expect(text(periodOf("paid"))).toBe("Desde o início ▾"));
  });

  it("'Que vêm': 3 faturas cortam o gráfico em dez, jan e fev depois da aberta", async () => {
    mount();
    await chart();
    await waitFor(() => expect(bars()).toHaveLength(18));
    fireEvent.click(periodOf("future"));
    await choose("Faturas que vêm", "3");
    await waitFor(() => expect(bars().map((b) => b.dataset.label).slice(5)).toEqual(["nov · atual", "dez", "jan/27", "fev/27"]));
    expect(text(periodOf("future"))).toBe("Próximas 3 faturas ▾");
  });

  it("'Até a última parcela' mostra até jul/27 (a fatura da última parcela)", async () => {
    mount();
    await chart();
    fireEvent.click(periodOf("future"));
    await choose("Faturas que vêm", "Até a última parcela");
    await waitFor(() => expect(bars().at(-1).dataset.label).toBe("jul/27"));
    expect(text(periodOf("future"))).toBe("Até a última parcela ▾");
  });

  it("'Escolher' De/Até: De não passa da 1ª fatura; o chip diz 'set/26 a out/26'", async () => {
    mount();
    await chart();
    fireEvent.click(periodOf("paid"));
    const panel = await screen.findByRole("dialog", { name: "Período" });
    fireEvent.click(within(within(panel).getByRole("group", { name: "Faturas já pagas" })).getByRole("button", { name: "Escolher" }));
    fireEvent.change(within(panel).getByLabelText("De, mês"), { target: { value: "9" } });
    fireEvent.change(within(panel).getByLabelText("De, ano"), { target: { value: "2026" } });
    fireEvent.change(within(panel).getByLabelText("Até, mês"), { target: { value: "10" } });
    fireEvent.change(within(panel).getByLabelText("Até, ano"), { target: { value: "2026" } });
    fireEvent.click(within(panel).getByRole("button", { name: /^Ver \d+ faturas$/ }));
    await waitFor(() => expect(text(periodOf("paid"))).toBe("set/26 a out/26 ▾"));
    await waitFor(() => expect(bars().slice(0, 2).map((b) => b.dataset.label)).toEqual(["set", "out"]));
  });

  it("'Voltar ao padrão' devolve 6 e 12; Esc fecha o painel e devolve o foco ao chip", async () => {
    mount();
    await chart();
    fireEvent.click(periodOf("paid"));
    const panel = await screen.findByRole("dialog", { name: "Período" });
    await choose("Faturas já pagas", "12");
    await waitFor(() => expect(text(periodOf("paid"))).toBe("Últimas 12 faturas ▾"));
    fireEvent.click(within(panel).getByRole("button", { name: "Voltar ao padrão" }));
    await waitFor(() => expect(text(periodOf("paid"))).toBe("Últimas 6 faturas ▾"));
    fireEvent.keyDown(panel, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Período" })).toBeNull());
    expect(document.activeElement).toBe(periodOf("paid"));
  });

  it("o ⋯ da aba (MN.03) tem 'Período do gráfico' e abre o mesmo painel", async () => {
    mount();
    await chart();
    fireEvent.click(await screen.findByRole("button", { name: "Mais ações: Compromissos" }));
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((i) => text(i))).toEqual(["Adicionar assinatura", "Período do gráfico", "Ver todas as recorrências", "Ajustes do cartão›"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Período do gráfico" }));
    expect(await screen.findByRole("dialog", { name: "Período" })).toBeInTheDocument();
  });

  it("'Adicionar assinatura' e 'Ver todas as recorrências' do ⋯ navegam", async () => {
    const { navigate } = mount();
    await chart();
    fireEvent.click(await screen.findByRole("button", { name: "Mais ações: Compromissos" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Ver todas as recorrências" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/recurring" });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações: Compromissos" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Adicionar assinatura" }));
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ search: expect.any(Function) }));
    const search = navigate.mock.calls.at(-1)[0].search({ a: 1 });
    expect(search).toMatchObject({ a: 1, fc_modal: "new-recurring", fc_card: PUB });
  });
});

describe("Geometria do gráfico (CP.37, CP.40, CP.41)", () => {
  const stackOf = (label) => within(barOf(label)).getByTestId("bar-stack");
  const pct = (el) => Number.parseFloat(el.style.height);

  it("área de 270 com gap 10 e padding-topo 6", async () => {
    mount();
    await waitFor(() => expect(bars()).toHaveLength(18));
    const area = screen.getByTestId("chart-area");
    expect(area.style.height).toBe("276px"); // 270 de área + 6 de padding-topo (a caixa da prancha)
    expect(area.style.gap).toBe("10px");
    expect(area.style.paddingTop).toBe("6px");
  });

  it("toda pilha tem 72% da largura, no máximo 160, e gap 2 entre as partes", async () => {
    mount();
    await waitFor(() => expect(bars()).toHaveLength(18));
    for (const label of ["jun", "dez", "ago/27"]) {
      const stack = stackOf(label);
      expect(stack.style.width).toBe("72%");
      expect(stack.style.maxWidth).toBe("160px");
      expect(stack.style.gap).toBe("2px");
    }
  });

  it("a maior pilha enche a área (100%) e as outras são proporcionais ao total (ago/27 = 238,10 de 1.201,17)", async () => {
    mount();
    await waitFor(() => expect(bars()).toHaveLength(18));
    const heights = bars().map((b) => pct(within(b).getByTestId("bar-stack")));
    expect(Math.max(...heights)).toBe(100);
    expect(stackOf("dez").style.height).toBe("100%");
    expect(pct(stackOf("ago/27"))).toBeCloseTo((238.1 / 1201.17) * 100, 1);
  });

  it("dez/26: a divisão da pilha é proporcional a parcelas 764,07 e assinaturas 437,10 (238,10 + 199,00), pelo flex-grow de cada parte (flex: n 1 0)", async () => {
    mount();
    await waitFor(() => expect(bars()).toHaveLength(18));
    const grow = (el) => Number(el.style.flexGrow);
    const inst = grow(within(barOf("dez")).getByTestId("bar-installments"));
    const subs = grow(within(barOf("dez")).getByTestId("bar-subscriptions"));
    expect(inst).toBe(76407);
    expect(subs).toBe(43710);
    expect(inst / subs).toBeCloseTo(764.07 / 437.1, 4);
  });

  it("legenda: quadrados 10×10 em roxo claro (parcelas) e verde-água (assinaturas), as cores das barras futuras", async () => {
    mount();
    await waitFor(() => expect(bars()).toHaveLength(18));
    const swatches = [...within(screen.getByTestId("chart-legend")).getByText("parcelas").querySelectorAll("[data-swatch]"), ...within(screen.getByTestId("chart-legend")).getByText("assinaturas").querySelectorAll("[data-swatch]")];
    expect(swatches.map((s) => s.style.background)).toEqual(["rgb(196, 181, 253)", "rgb(153, 246, 228)"]);
    for (const s of swatches) { expect(s.style.width).toBe("10px"); expect(s.style.height).toBe("10px"); }
    expect(within(barOf("jan/27")).getByTestId("bar-installments").style.background).toBe("rgb(196, 181, 253)");
    expect(within(barOf("jan/27")).getByTestId("bar-subscriptions").style.background).toBe("rgb(153, 246, 228)");
  });
});
