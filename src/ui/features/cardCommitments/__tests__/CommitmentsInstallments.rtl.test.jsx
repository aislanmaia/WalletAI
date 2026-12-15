// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../../cardDetail/CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, byInvoiceWire, fail, futureWire, ok, recurringWire, remainingWire, routesFor } from "./commitmentsFixture.js";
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
const listSection = async () => { const section = await screen.findByTestId("installments-section"); await within(section).findAllByTestId("installment-row"); return section; };
const rows = () => within(screen.getByTestId("installments-section")).getAllByTestId("installment-row");
const rowOf = (name) => rows().find((r) => text(r).includes(name));
const toLadder = async () => { await listSection(); fireEvent.click(within(screen.getByTestId("installments-section")).getByRole("button", { name: "Escada por fatura" })); return screen.findByTestId("installment-ladder"); };

describe("Filtro Tudo · Parcelas · Assinaturas (CP.01–CP.03)", () => {
  it("opções com a contagem, na ordem; escolher Parcelas mostra só os blocos de parcelas", async () => {
    mount();
    await listSection();
    const group = screen.getByRole("group", { name: "Mostrar" });
    expect(within(group).getAllByRole("button").map((b) => text(b))).toEqual(["Tudo", "Parcelas · 2", "Assinaturas · 5"]);
    expect(within(group).getByRole("button", { name: "Tudo" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(group).getByRole("button", { name: "Parcelas · 2" }));
    expect(screen.getByTestId("installments-section")).toBeInTheDocument();
    expect(screen.getByTestId("relief-card")).toBeInTheDocument();
    expect(screen.queryByTestId("subscriptions-section")).toBeNull();
    expect(screen.queryByTestId("commitments-chart")).toBeNull();
    fireEvent.click(within(group).getByRole("button", { name: "Assinaturas · 5" }));
    expect(screen.queryByTestId("installments-section")).toBeNull();
    expect(screen.getByTestId("subscriptions-section")).toBeInTheDocument();
  });

  it("os filtros ficam sempre visíveis, inclusive 'Assinaturas · 0' (substitui CP.02/CC.04)", async () => {
    mount({ routes: routesFor({ recurring: recurringWire({ items: [], alerts: [] }) }) });
    await listSection();
    const group = screen.getByRole("group", { name: "Mostrar" });
    expect(within(group).getAllByRole("button").map((b) => text(b))).toEqual(["Tudo", "Parcelas · 2", "Assinaturas · 0"]);
  });
});

describe("Parcelas neste cartão: lista (CP.63, N1, N2, D72)", () => {
  it("título com a contagem; cada compra com parcela, 'faltam 7 · R$ 3.429,30', valor por fatura e a fatura da última parcela", async () => {
    mount();
    const section = await listSection();
    expect(text(within(section).getByRole("heading", { level: 2 }))).toBe("Parcelas neste cartão · 2");
    const notebook = rowOf("Notebook Dell");
    expect(text(notebook)).toContain("Compras pessoais");
    expect(text(notebook)).toContain("compra em 17 set.");
    expect(text(notebook)).toContain("3/10");
    expect(text(notebook)).toContain("faltam 7 · R$ 3.429,30");
    expect(text(notebook)).toContain("R$ 489,90");
    expect(text(notebook)).toContain("na fatura de jun/27");
    const fridge = rowOf("Geladeira");
    expect(text(fridge)).toContain("4/12");
    expect(text(fridge)).toContain("faltam 8 · R$ 2.193,32");
    expect(text(fridge)).toContain("R$ 274,17");
    expect(text(fridge)).toContain("na fatura de jul/27");
  });

  it("falta pagar incompleto (complete=false): 'R$ —' nunca zero", async () => {
    mount({ routes: routesFor({ future: futureWire({ remaining_balance: remainingWire({ complete: false }) }) }) });
    await listSection();
    expect(text(rowOf("Notebook Dell"))).toContain("faltam 7 · —");
    expect(text(rowOf("Notebook Dell"))).not.toContain("R$ 0,00");
  });

  it("padrão: maior valor primeiro; Ordenar por Progresso e Restante reordenam; Agrupar por Categoria põe o título do grupo", async () => {
    mount();
    const section = await listSection();
    const names = () => within(section).getAllByTestId("installment-name").map((e) => text(e));
    expect(names()).toEqual(["Notebook Dell", "Geladeira Brastemp Frost Free Inverse 462 litros"]);
    fireEvent.click(within(section).getByRole("button", { name: "Progresso" }));
    expect(names()[0]).toBe("Geladeira Brastemp Frost Free Inverse 462 litros"); // 4/12 = 33% > 3/10 = 30%
    fireEvent.click(within(section).getByRole("button", { name: "Restante" }));
    expect(names()[0]).toBe("Notebook Dell");
    fireEvent.click(within(section).getByRole("button", { name: "Categoria" }));
    expect(within(section).getAllByTestId("installment-group").map((e) => text(e))).toEqual(["Compras pessoais · 1", "Moradia · 1"]);
  });

  it("a busca filtra por nome, categoria ou valor", async () => {
    mount();
    const section = await listSection();
    const box = within(section).getByRole("searchbox", { name: "Buscar parcela, categoria ou valor" });
    fireEvent.change(box, { target: { value: "morad" } });
    expect(within(section).getAllByTestId("installment-name").map((e) => text(e))).toEqual(["Geladeira Brastemp Frost Free Inverse 462 litros"]);
    fireEvent.change(box, { target: { value: "489,90" } });
    expect(within(section).getAllByTestId("installment-name").map((e) => text(e))).toEqual(["Notebook Dell"]);
  });

  it("'Ver lançamentos' leva ao Extrato pela descrição", async () => {
    const { navigate } = mount();
    await listSection();
    fireEvent.click(within(rowOf("Notebook Dell")).getByRole("button", { name: "Ver lançamentos" }));
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ to: `/cards/${PUB}/transactions`, search: expect.objectContaining({ fc_q: "Notebook Dell" }) }));
  });

  it("⋯ da compra: Mover abre a janela de mover; Lançar estorno chama o formulário de estorno; Excluir pede confirmação", async () => {
    const onRefund = vi.fn();
    mount({ props: { onRefund } });
    await listSection();
    const open = () => fireEvent.click(within(rowOf("Notebook Dell")).getByRole("button", { name: "Mais ações: mover, estornar, excluir" }));
    open();
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((i) => text(i))).toEqual(["Mover", "Lançar estorno", "Excluir"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Mover" }));
    expect(await screen.findByRole("dialog", { name: /Mover/ })).toBeInTheDocument();
    cleanup(); http.uninstall(); clearRequestMemory();
    mount({ props: { onRefund } });
    await listSection();
    open();
    fireEvent.click(screen.getByRole("menuitem", { name: "Lançar estorno" }));
    expect(onRefund).toHaveBeenCalledWith(expect.objectContaining({ transaction: expect.objectContaining({ description: "Notebook Dell", series_id: "s-notebook" }) }));
  });

  it("sem parcelas o bloco some; erro de future-commitments diz 'Não foi possível carregar as parcelas.' uma vez só", async () => {
    mount({ routes: routesFor({ future: () => fail(500) }) });
    const messages = await screen.findAllByText("Não foi possível carregar as parcelas.");
    expect(messages).toHaveLength(1);
    expect(document.body.textContent).not.toContain("Nenhuma parcela");
  });
});

describe("Escada por fatura (CP.64–CP.73, N3, N60)", () => {
  it("troca a lista pela grade sem novo pedido; padrão é a lista", async () => {
    mount();
    await listSection();
    expect(screen.getByRole("button", { name: "Lista" })).toHaveAttribute("aria-pressed", "true");
    const before = http.count(/future-commitments$/);
    const ladder = await toLadder();
    expect(ladder).toBeInTheDocument();
    expect(http.count(/future-commitments$/)).toBe(before);
    expect(screen.queryByTestId("installment-row")).toBeNull();
  });

  it("colunas de nov (atual) a jul/27 e nada depois: a última parcela da Geladeira é jul/27", async () => {
    mount();
    const ladder = await toLadder();
    const heads = within(ladder).getAllByTestId("ladder-month").map((e) => text(e));
    expect(heads).toEqual(["nov · atual", "dez", "jan/27", "fev/27", "mar/27", "abr/27", "mai/27", "jun/27", "jul/27"]);
  });

  it("Notebook 3/10: degraus de nov a jun/27, '10/10 · última' em jun/27 e jul/27 vazio", async () => {
    mount();
    const ladder = await toLadder();
    const line = within(ladder).getAllByTestId("ladder-row").find((r) => text(r).includes("Notebook"));
    const cells = within(line).getAllByTestId("ladder-cell").map((c) => text(c));
    expect(cells).toEqual(["489,903/10", "489,904/10", "489,905/10", "489,906/10", "489,907/10", "489,908/10", "489,909/10", "489,9010/10 · última", "—"]);
    const last = within(line).getAllByTestId("ladder-cell")[8];
    expect(last).toHaveAttribute("aria-label", "sem parcela");
    expect(text(line)).toContain("faltam 7");
  });

  it("Geladeira: última parcela de jul/27 vale 274,13 ('12/12 · última')", async () => {
    mount();
    const ladder = await toLadder();
    const line = within(ladder).getAllByTestId("ladder-row").find((r) => text(r).includes("Geladeira"));
    const cells = within(line).getAllByTestId("ladder-cell").map((c) => text(c));
    expect(cells[0]).toBe("274,174/12");
    expect(cells[8]).toBe("274,1312/12 · última");
    expect(text(line)).toContain("faltam 8");
  });

  it("'Total por fatura' = installments_amount de cada fatura e bate com a parte de parcelas do gráfico, mês a mês", async () => {
    mount();
    const ladder = await toLadder();
    const totals = within(within(ladder).getByTestId("ladder-total")).getAllByTestId("ladder-total-cell").map((c) => text(c));
    expect(totals).toEqual(["764,07", "764,07", "764,07", "764,07", "764,07", "764,07", "764,07", "764,07", "274,13"]);
    const heads = within(ladder).getAllByTestId("ladder-month").map((e) => e.dataset.key);
    const chart = await screen.findByTestId("commitments-chart");
    await waitFor(() => expect(within(chart).getAllByTestId("commitment-bar").length).toBeGreaterThan(10));
    const byKey = Object.fromEntries(within(chart).getAllByTestId("commitment-bar").map((b) => [b.dataset.key, b.dataset.installments]));
    expect(heads).toEqual(["2026-11", "2026-12", "2027-1", "2027-2", "2027-3", "2027-4", "2027-5", "2027-6", "2027-7"]);
    heads.forEach((key, i) => expect((Number(byKey[key]) / 100).toFixed(2).replace(".", ",")).toBe(totals[i]));
  });

  it("a coluna 'Compra' fica presa ao rolar de lado (sticky à esquerda) e a grade rola dentro do quadro", async () => {
    mount();
    const ladder = await toLadder();
    const scroller = within(ladder).getByTestId("ladder-scroll");
    expect(scroller.style.overflowX).toBe("auto");
    const sticky = within(ladder).getAllByTestId("ladder-purchase");
    expect(sticky.length).toBeGreaterThan(2); // header + rows + total
    for (const cell of sticky) { expect(cell.style.position).toBe("sticky"); expect(cell.style.left).toBe("0px"); }
  });

  it("a fatura atual fica no tom cheio da categoria e as próximas no tom claro, sólidos (sem listras)", async () => {
    mount();
    const ladder = await toLadder();
    const cells = within(within(ladder).getAllByTestId("ladder-row").find((r) => text(r).includes("Notebook"))).getAllByTestId("ladder-cell");
    expect(cells[0].dataset.state).toBe("current");
    expect(cells[0].style.background).toBe("rgb(124, 58, 237)");
    expect(cells[1].dataset.state).toBe("future");
    expect(cells[1].style.background).not.toBe("rgb(124, 58, 237)");
    expect(cells[7].dataset.state).toBe("last");
    for (const c of cells) expect(c.style.background).not.toMatch(/gradient|repeating/);
  });

  it("clicar num degrau abre a compra; clicar no mês abre a fatura", async () => {
    mount();
    const ladder = await toLadder();
    fireEvent.click(within(within(ladder).getAllByTestId("ladder-row").find((r) => text(r).includes("Notebook"))).getAllByTestId("ladder-cell")[2]);
    expect(await screen.findByRole("dialog", { name: "Notebook Dell" })).toBeInTheDocument();
    cleanup(); http.uninstall(); clearRequestMemory();
    const again = mount();
    const l2 = await toLadder();
    fireEvent.click(within(l2).getAllByTestId("ladder-month")[2]);
    expect(again.navigate).toHaveBeenCalledWith({ to: `/cards/${PUB}/invoices/2027/1` });
  });

  it("a nota explica a grade", async () => {
    mount();
    const ladder = await toLadder();
    expect(text(ladder)).toContain("Cada linha é uma compra; cada coluna, uma fatura.");
  });
});

describe("Quando alivia (CP.74–CP.79, N60)", () => {
  it("por compra, a fatura seguinte à última parcela e o valor da ÚLTIMA parcela (−R$ 489,90; Geladeira −R$ 274,13)", async () => {
    mount();
    const card = await screen.findByTestId("relief-card");
    expect(text(within(card).getByText("Faturas que ficam mais leves"))).toBe("Faturas que ficam mais leves");
    expect(within(card).getAllByTestId("relief-row").map((r) => text(r))).toEqual([
      "Fatura de julho/27termina Notebook Dell (10/10)−R$ 489,90",
      "Fatura de agosto/27termina Geladeira Brastemp Frost Free Inverse 462 litros (12/12)−R$ 274,13",
    ]);
    expect(text(card)).toContain("Até lá, falta pagar R$ 5.622,62 em parcelas. As assinaturas seguem em R$ 238,10/mês.");
  });

  it("falta pagar incompleto: '—' no rodapé, nunca zero", async () => {
    mount({ routes: routesFor({ future: futureWire({ remaining_balance: remainingWire({ complete: false }) }) }) });
    const card = await screen.findByTestId("relief-card");
    expect(text(card)).toContain("Até lá, falta pagar — em parcelas.");
  });
});
