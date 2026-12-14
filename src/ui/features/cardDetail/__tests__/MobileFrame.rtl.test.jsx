// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { MobileChromeContext } from "../../../layouts/mobileChrome.js";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { fail, hold, installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, cardWire, futureWire, historyWire, invoiceWire, money, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(TODAY_DATE.getTime() + 86400000)); /* aparelho um dia à frente da organização (T22) */ });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });
const text = (el) => el.textContent.replace(/ /g, " ");
const chrome = () => ({ setTop: vi.fn(), setMenu: vi.fn(), setSelection: vi.fn(), setScroller: vi.fn() });
const mount = (routes, { props = {}, ctx = chrome() } = {}) => {
  http = installHttp(routes);
  const navigate = vi.fn();
  const tree = (extra = {}) => (
    <MobileChromeContext.Provider value={ctx}>
      <CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={navigate} organizationId={ORG} onReconcileInvoice={vi.fn()} isMobile {...props} {...extra} />
    </MobileChromeContext.Provider>
  );
  const view = render(tree());
  return { ctx, navigate, rerender: (extra) => view.rerender(tree(extra)) };
};
const withChanges = () => invoiceWire({ changes: { previous_available: true, previous_month: "2026-10", categories: [], items: [
  { change_type: "new", change_amount: null, description: "A", amount: money(10) }, { change_type: "removed", change_amount: null, description: "B", amount: money(20) }, { change_type: "changed_value", change_amount: money(12), description: "C", amount: money(30) },
], one_off: null } });
const routes = () => routesFor({ extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(withChanges()) }] });

describe("Moldura do celular: topo nativo, abas segmentadas, sem h1", () => {
  it("registra nome e '‹ Cartões' no topo, sem h1 nem breadcrumb, e abas em segmentado", async () => {
    const { ctx, navigate } = mount(routes());
    await screen.findByTestId("invoice-panel");
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    await waitFor(() => expect(ctx.setTop).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringContaining("Principal") })));
    const top = ctx.setTop.mock.calls.map((c) => c[0]).find((t) => t?.title);
    expect(top.back.label).toBe("Cartões");
    expect(top.menuWidth).toBe(300);
    expect(top.swatch).toMatch(/^#/);
    top.back.run();
    expect(navigate).toHaveBeenCalled();
    const tabs = screen.getByRole("tablist", { name: "Abas do cartão" });
    expect(within(tabs).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Faturas", "Extrato", "Compromissos"]);
    expect(within(tabs).getByRole("tab", { name: "Faturas" }).getAttribute("aria-selected")).toBe("true");
  });

  it("o '⋯' do topo leva os itens da aba aberta; 'Ajustes do cartão' abre a folha", async () => {
    const { ctx } = mount(routes());
    await screen.findByTestId("invoice-panel");
    await waitFor(() => expect(ctx.setMenu.mock.calls.some((c) => c[0]?.length)).toBe(true));
    const items = ctx.setMenu.mock.calls.map((c) => c[0]).filter((a) => a?.length).pop();
    expect(items.map((a) => a.label)).toContain("Exportar fatura");
    items.find((a) => a.key === "settings").onRun();
    expect(await screen.findByText("Ajustes do cartão")).toBeTruthy();
  });
});

describe("Faturas no celular: chips, card e resumo de 6 temas", () => {
  it("chips de mês (a escolhida marcada), card com o valor e os 6 temas da massa", async () => {
    mount(routes());
    const total = await screen.findByTestId("invoice-total");
    expect(text(total)).toBe("R$ 1.638,25");
    const chips = screen.getAllByTestId("strip-tile");
    expect(chips.filter((c) => c.dataset.selected === "true")).toHaveLength(1);
    expect(screen.getByTestId("strip-chips").getAttribute("role")).toBe("tablist");
    const rows = await screen.findByTestId("invoice-summary");
    const names = ["Comparação", "Limite usado agora", "Ritmo do gasto", "O que mudou", "Categorias", "Parcelas e estornos"];
    const btns = within(rows).getAllByRole("button");
    expect(btns.map((b) => names.find((n) => b.textContent.startsWith(n)))).toEqual(names);
    expect(screen.queryByTestId("recent-block")).toBeNull();
    expect(screen.queryByText("Itens recentes")).toBeNull();
    await waitFor(() => expect(text(rows)).toContain("R$ 509,15"));
    for (const v of ["+40,7%", "91%", "+R$ 473,95", "R$ 764,07"]) expect(text(rows)).toContain(v);
  });

  it("cada tema abre a sua folha com os blocos de FC.14 e devolve o foco à linha", async () => {
    mount(routes());
    const rows = await screen.findByTestId("invoice-summary");
    const expectations = {
      "Comparação": ["Comparado a outubro", "Evolução das faturas"],
      "Limite usado agora": ["Limite usado agora"],
      "Ritmo do gasto": ["Saídas por semana"],
      "O que mudou": ["Mudou desde outubro", "Ver esses lançamentos no Extrato ›"],
      "Categorias": ["Gasto por categoria", "Orçamentos"],
      "Parcelas e estornos": ["Ver em Compromissos ›"],
    };
    for (const [name, wanted] of Object.entries(expectations)) {
      const row = within(rows).getAllByRole("button").find((b) => b.textContent.startsWith(name));
      row.focus();
      fireEvent.click(row);
      const dialog = await screen.findByRole("dialog");
      expect(text(dialog)).toContain("Fatura de novembro · R$ 1.638,25");
      for (const w of wanted) await waitFor(() => expect(text(dialog)).toContain(w));
      expect(within(dialog).queryByText("Itens recentes")).toBeNull();
      fireEvent.click(within(dialog).getByRole("button", { name: /Fechar/ }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(document.activeElement).toBe(row);
    }
  });

  it("'Ver esses lançamentos no Extrato ›' navega para o Extrato da fatura e a folha fica no endereço (o voltar a reabre)", async () => {
    const { navigate } = mount(routes());
    const rows = await screen.findByTestId("invoice-summary");
    fireEvent.click(within(rows).getAllByRole("button").find((b) => b.textContent.startsWith("O que mudou")));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Ver esses lançamentos no Extrato ›" }));
    expect(navigate).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeNull();
  });

  it("trocar de fatura fecha a folha aberta", async () => {
    const { rerender } = mount(routes());
    const rows = await screen.findByTestId("invoice-summary");
    fireEvent.click(within(rows).getAllByRole("button")[0]);
    await screen.findByRole("dialog");
    rerender({ month: 10 });
    await waitFor(() => expect(screen.getAllByTestId("strip-tile").find((c) => c.dataset.selected === "true")?.textContent).toMatch(/^out/));
    await screen.findByTestId("invoice-summary");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("alvos de toque >= 44 nas linhas e nos chips", async () => {
    mount(routes());
    const rows = await screen.findByTestId("invoice-summary");
    for (const b of within(rows).getAllByRole("button")) expect(b.style.minHeight).toMatch(/^(4[4-9]|[5-9]\d)px$/);
    for (const c of screen.getAllByTestId("strip-tile")) expect(Number.parseInt(c.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
  });

  it("dentro das folhas, toda linha tocável tem alvo >= 44", async () => {
    mount(routes());
    const rows = await screen.findByTestId("invoice-summary");
    for (const name of ["O que mudou", "Categorias", "Parcelas e estornos"]) {
      fireEvent.click(within(rows).getAllByRole("button").find((b) => b.textContent.startsWith(name)));
      const dialog = await screen.findByRole("dialog");
      await waitFor(() => expect(within(dialog).getAllByRole("button").length).toBeGreaterThan(1));
      const small = within(dialog).getAllByRole("button").filter((b) => !/Fechar/.test(b.getAttribute("aria-label") ?? b.textContent) && Number.parseInt(b.style.minHeight || "0", 10) < 44).map((b) => b.textContent.slice(0, 30));
      expect(small, name).toEqual([]);
      fireEvent.click(within(dialog).getByRole("button", { name: /Fechar/ }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
  });

  it("'O que mudou': o número da linha é o nº de linhas da folha (nunca 0 com itens na folha)", async () => {
    mount(routesFor());
    const rows = await screen.findByTestId("invoice-summary");
    const row = within(rows).getAllByRole("button").find((b) => b.textContent.startsWith("O que mudou"));
    const shown = Number(text(row).match(/(\d+)\s*›?$/)?.[1]);
    fireEvent.click(row);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getAllByTestId("change-row").length).toBeGreaterThan(0));
    expect(shown).toBe(within(dialog).getAllByTestId("change-row").length);
    expect(shown).toBeGreaterThan(0);
  });

  it("resposta atrasada ao trocar de fatura: a folha aberta fecha e nunca mostra dado da fatura anterior", async () => {
    const slow = hold();
    const { rerender } = mount(routesFor({ extra: [
      { method: "GET", match: /\/invoices\/2026\/10$/, reply: () => slow.reply() },
      { method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(withChanges()) },
    ] }));
    const rows = await screen.findByTestId("invoice-summary");
    fireEvent.click(within(rows).getAllByRole("button").find((b) => b.textContent.startsWith("Comparação")));
    const dialog = await screen.findByRole("dialog");
    expect(text(dialog)).toContain("R$ 1.638,25");
    rerender({ month: 10 });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByTestId("invoice-summary")).toBeNull();
    expect(screen.queryByTestId("invoice-total")).toBeNull();
    slow.release(ok(invoiceWire({ total_amount: money(777), month_over_month_change: 5 })));
    await waitFor(() => expect(text(screen.getByTestId("invoice-total"))).toBe("R$ 777,00"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(text(screen.getByTestId("invoice-summary"))).toContain("+5,0%");
    expect(text(screen.getByTestId("invoice-summary"))).not.toContain("+40,7%");
  });

  it("a resposta atrasada da fatura anterior não sobrescreve a nova", async () => {
    const slow = hold();
    const { rerender } = mount(routesFor({ extra: [
      { method: "GET", match: /\/invoices\/2026\/11$/, reply: () => slow.reply() },
      { method: "GET", match: /\/invoices\/2026\/10$/, reply: () => ok(invoiceWire({ total_amount: money(777) })) },
    ] }));
    await screen.findByTestId("invoice-panel-skeleton");
    rerender({ month: 10 });
    await waitFor(() => expect(text(screen.getByTestId("invoice-total"))).toBe("R$ 777,00"));
    slow.release(ok(withChanges()));
    await new Promise((r) => setTimeout(r, 30));
    expect(text(screen.getByTestId("invoice-total"))).toBe("R$ 777,00");
  });

  it("erro do detalhe não vira resumo vazio; sem lançamento só mostra Comparação e Limite", async () => {
    mount(routesFor({ extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: () => fail(500) }] }));
    expect(await screen.findByTestId("invoice-panel-error")).toBeTruthy();
    expect(screen.queryByTestId("invoice-summary")).toBeNull();
    cleanup(); http.uninstall(); clearRequestMemory();
    mount(routesFor({ extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(invoiceWire({ items_count: 0, category_breakdown: [] })) }] }));
    const rows = await screen.findByTestId("invoice-summary");
    expect(within(rows).getAllByRole("button")).toHaveLength(2);
  });
});

const row = (rows, name) => within(rows).getAllByRole("button").find((b) => b.textContent.startsWith(name));
const openTheme = async (name) => {
  const rows = await screen.findByTestId("invoice-summary");
  const r = row(rows, name);
  r.focus();
  fireEvent.click(r);
  return { r, dialog: await screen.findByRole("dialog") };
};
const usd = (o) => JSON.parse(JSON.stringify(o).replaceAll('"BRL"', '"USD"'));

describe("Folhas do celular: segmentado, categorias, limite, foco, moeda, prevista", () => {
  it("O que mudou: 'Por categoria' (categorias + compras do ciclo) e 'Item a item' (séries)", async () => {
    const base = invoiceWire();
    const wireWith = invoiceWire({ changes: { ...base.changes, items: [{ change_type: "new", description: "Netflix", series_id: "s9", current_amount: money(40), previous_amount: null, change_amount: null }] } });
    mount(routesFor({ extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(wireWith) }] }));
    const { dialog } = await openTheme("O que mudou");
    const tabs = within(dialog).getByRole("tablist", { name: "Ver mudanças" });
    expect(within(tabs).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Por categoria", "Item a item"]);
    await waitFor(() => expect(within(dialog).getAllByTestId("change-row")).toHaveLength(4));
    expect(text(dialog)).not.toContain("Netflix");
    fireEvent.click(within(tabs).getByRole("tab", { name: "Item a item" }));
    await waitFor(() => expect(within(dialog).getAllByTestId("change-row")).toHaveLength(1));
    expect(text(dialog)).toContain("Netflix");
    fireEvent.click(within(tabs).getByRole("tab", { name: "Por categoria" }));
    await waitFor(() => expect(within(dialog).getAllByTestId("change-row")).toHaveLength(4));
  });

  it("Categorias: 3 linhas e 'Ver as {N} categorias' mostra as demais na mesma folha e some", async () => {
    const base = invoiceWire();
    const cats = Array.from({ length: 5 }, (_, i) => ({ ...base.category_breakdown[0], category_id: `c${i}`, category_name: `Cat ${i}`, percentage: 20 }));
    mount(routesFor({ extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(invoiceWire({ category_breakdown: cats })) }] }));
    const { dialog } = await openTheme("Categorias");
    await waitFor(() => expect(within(dialog).getAllByTestId("category-row")).toHaveLength(3));
    fireEvent.click(within(dialog).getByRole("button", { name: "Ver as 5 categorias" }));
    expect(within(dialog).getAllByTestId("category-row")).toHaveLength(5);
    expect(within(dialog).queryByRole("button", { name: /Ver as/ })).toBeNull();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("Limite sem limite e 'conferir': botões >= 44; abrir o diálogo de edição fecha a folha antes", async () => {
    for (const card of [cardWire({ credit_limit: null }), cardWire({ used_limit: money(9000) })]) {
      mount(routesFor({ cards: [card], extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(withChanges()) }] }));
      const { dialog } = await openTheme("Limite usado agora");
      const small = within(dialog).getAllByRole("button").filter((b) => !/Fechar/.test(b.getAttribute("aria-label") ?? b.textContent) && Number.parseInt(b.style.minHeight || "0", 10) < 44);
      expect(small.map((b) => b.textContent)).toEqual([]);
      const action = within(dialog).getAllByRole("button").find((b) => /Informar limite|Editar limite/.test(b.textContent));
      fireEvent.click(action);
      await waitFor(() => expect(screen.queryByTestId("theme-sheet-limit")).toBeNull());
      cleanup(); http.uninstall(); clearRequestMemory();
    }
  });

  it("alvos >= 44 também nas folhas Limite, Comparação e Ritmo", async () => {
    mount(routes());
    for (const name of ["Limite usado agora", "Comparação", "Ritmo do gasto"]) {
      const { dialog } = await openTheme(name);
      await waitFor(() => expect(text(dialog)).toContain(name === "Comparação" ? "Evolução das faturas" : name === "Ritmo do gasto" ? "Saídas por semana" : "Limite cadastrado"));
      const small = within(dialog).getAllByRole("button").filter((b) => !/Fechar/.test(b.getAttribute("aria-label") ?? b.textContent) && Number.parseInt(b.style.minHeight || "0", 10) < 44 && b.dataset.testid !== "chart-bar");
      expect(small.map((b) => b.textContent.slice(0, 30)), name).toEqual([]);
      fireEvent.click(within(dialog).getByRole("button", { name: /Fechar/ }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
  });

  it("o foco ENTRA na folha ao abrir (antes de fechar) e volta à linha", async () => {
    mount(routes());
    const { r, dialog } = await openTheme("Categorias");
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    fireEvent.click(within(dialog).getByRole("button", { name: /Fechar/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(r);
  });

  it("Comparação: gráfico da folha de 120 de área, gap 6 e barras de até 34; seções em 11/600 maiúsculas", async () => {
    mount(routes());
    const { dialog } = await openTheme("Comparação");
    const group = await waitFor(() => within(dialog).getAllByRole("group")[0]);
    expect(group.style.height).toBe("120px");
    expect(group.style.gap).toBe("6px");
    const fills = within(dialog).getAllByTestId("chart-bar-fill");
    expect(fills.every((f) => f.style.maxWidth === "34px")).toBe(true); // 34 é a LARGURA máxima, não a altura
    const heights = fills.map((f) => Number.parseFloat(f.style.height));
    expect(Math.max(...heights)).toBe(100); // a maior barra enche a área
    expect(heights[0]).toBeCloseTo((1210 / 1638.25) * 100, 0);
    const title = within(dialog).getByText("Evolução das faturas");
    expect(title.style.fontSize).toBe("11px");
    expect(title.style.fontWeight).toBe("600");
    expect(title.style.textTransform).toBe("uppercase");
  });

  it("ao abrir a folha Comparação: o destaque é a fatura escolhida e o foco não está numa barra", async () => {
    mount(routes());
    const { dialog } = await openTheme("Comparação");
    const bars = await waitFor(() => { const b = within(dialog).getAllByTestId("chart-bar"); expect(b.length).toBeGreaterThan(1); return b; });
    expect(bars.filter((b) => b.getAttribute("aria-pressed") === "true")).toHaveLength(1);
    expect(bars.find((b) => b.getAttribute("aria-pressed") === "true").lastChild.textContent).toBe("nov");
    expect(bars.map((b) => b.lastChild.textContent).every((t) => !t.includes("·"))).toBe(true);
    expect(bars.some((b) => b === document.activeElement)).toBe(false);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("chip 'dez · prevista' vale projected_total; abrir a prevista: sem os 6 temas, card com o valor previsto", async () => {
    const { rerender } = mount(routes());
    await screen.findByTestId("invoice-summary");
    const chip = screen.getAllByTestId("strip-tile").find((c) => c.textContent.startsWith("dez · prevista"));
    expect(text(chip)).toContain("R$ 1.201,17");
    rerender({ month: 12 });
    const panel = await screen.findByTestId("invoice-panel");
    await waitFor(() => expect(screen.getByTestId("invoice-panel").dataset.kind).toBe("forecast"));
    expect(text(panel)).toContain("R$ 1.201,17");
    expect(screen.queryByTestId("invoice-summary")).toBeNull();
  });

  it("tocar no chip de jan/27 navega para /cards/{PUB}/invoices/2027/1", async () => {
    const { navigate } = mount(routes());
    await screen.findByTestId("invoice-summary");
    fireEvent.click(screen.getAllByTestId("strip-tile").find((c) => c.textContent.startsWith("jan · prevista")));
    expect(navigate).toHaveBeenCalledWith({ to: `/cards/${PUB}/invoices/2027/1` });
  });

  it("cartão em dólar: 'US$' no card, nos chips e no Limite; nunca 'R$'", async () => {
    mount(routesFor({
      cards: [usd(cardWire({ currency: "USD" }))], invoice: usd(withChanges()), history: usd(historyWire()), current: usd(invoiceWire()), future: usd(futureWire()),
    }));
    const rows = await screen.findByTestId("invoice-summary");
    await waitFor(() => expect(text(rows)).toContain("US$"));
    for (const el of [screen.getByTestId("invoice-panel"), screen.getByTestId("strip-chips"), rows]) {
      expect(text(el)).toContain("US$");
      expect(text(el)).not.toContain("R$");
    }
    expect(text(row(rows, "Limite usado agora"))).toContain("US$");
  });
});

describe("O que mudou: aba vazia aponta para a outra", () => {
  it("sem itens: 'Item a item' diz 'Nada em Item a item; veja Por categoria.'", async () => {
    mount(routesFor());
    const { dialog } = await openTheme("O que mudou");
    await waitFor(() => expect(within(dialog).getAllByTestId("change-row").length).toBeGreaterThan(0));
    fireEvent.click(within(dialog).getByRole("tab", { name: "Item a item" }));
    await waitFor(() => expect(text(dialog)).toContain("Nada em Item a item; veja Por categoria."));
    expect(text(dialog)).not.toContain("Sem mudanças identificadas");
  });

  it("sem categorias mas com itens: 'Por categoria' diz 'Nada por categoria; veja Item a item.'", async () => {
    const base = invoiceWire();
    const only = invoiceWire({ changes: { ...base.changes, categories: [], one_off: null, items: [{ change_type: "new", description: "Netflix", series_id: "s9", current_amount: money(40), previous_amount: null, change_amount: null }] } });
    mount(routesFor({ extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(only) }] }));
    const { dialog } = await openTheme("O que mudou");
    await waitFor(() => expect(text(dialog)).toContain("Nada por categoria; veja Item a item."));
  });
});
