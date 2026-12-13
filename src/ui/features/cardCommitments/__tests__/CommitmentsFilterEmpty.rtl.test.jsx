// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../../cardDetail/CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, byInvoiceWire, cardWire, futureWire, recurringWire, routesFor } from "./commitmentsFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); delete window.matchMedia; });

const noInstallments = () => futureWire({ by_invoice: byInvoiceWire({ series: [] }), remaining_balance: { complete: true, series: [] } });
const noSubs = () => recurringWire({ items: [], alerts: [] });
function mount({ routes, isMobile = false, card = cardWire() }) {
  http = installHttp(routes);
  const navigate = vi.fn(); const onNewItem = vi.fn();
  render(<CardDetailFrame cardPublicId={PUB} tab="commitments" navigate={navigate} isMobile={isMobile} organizationId={ORG} onReconcileInvoice={vi.fn()} onNewItem={onNewItem} onNewCardRefund={vi.fn()} />);
  return { navigate, onNewItem, card };
}
const text = (el) => el.textContent.replace(/ /g, " ");
const choose = async (name) => { const group = await screen.findByRole("group", { name: "Mostrar" }); await within(group).findByRole("button", { name }); fireEvent.click(within(group).getByRole("button", { name })); };

describe.each([["computador", false], ["celular", true]])("filtro sem itens, %s", (_, isMobile) => {
  it("'Assinaturas · 0' aparece e escolhê-lo mostra a tela vazia de Assinaturas com o texto e a ação certos", async () => {
    const { navigate } = mount({ routes: routesFor({ recurring: noSubs() }), isMobile });
    await choose("Assinaturas · 0");
    const empty = await screen.findByTestId("commitments-filter-empty");
    expect(empty.dataset.kind).toBe("subscriptions");
    expect(text(empty)).toContain("Nenhuma assinatura neste cartão");
    expect(text(empty)).toContain("Quando a mesma cobrança aparece em 3 faturas seguidas (como Netflix ou Spotify), o Fincla reconhece sozinho e ela entra aqui, com o valor de cada mês e a próxima cobrança.");
    expect(within(empty).getByRole("img").getAttribute("aria-label")).toMatch(/Calendário/);
    expect(empty.querySelectorAll("[data-ghost-row]").length).toBeGreaterThanOrEqual(2);
    expect(empty.querySelector("[data-part=previews]").getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByTestId("subscriptions-section")).toBeNull();
    fireEvent.click(within(empty).getByRole("button", { name: "Ver todas as recorrências" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/recurring" });
    fireEvent.click(within(empty).getByRole("button", { name: "Adicionar assinatura" }));
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it("'Parcelas · 0' mostra a tela vazia de Parcelas e 'Lançar compra parcelada' abre o lançamento deste cartão já parcelado", async () => {
    const { onNewItem } = mount({ routes: routesFor({ future: noInstallments() }), isMobile });
    await choose("Parcelas · 0");
    const empty = await screen.findByTestId("commitments-filter-empty");
    expect(empty.dataset.kind).toBe("installments");
    expect(text(empty)).toContain("Nenhuma compra parcelada em andamento");
    expect(text(empty)).toContain("Compras parceladas lançadas neste cartão aparecem aqui com a parcela atual, quanto falta e em que fatura termina.");
    expect(within(empty).queryByRole("button", { name: "Ver todas as recorrências" })).toBeNull();
    expect(empty.querySelectorAll("[data-slice=paid]").length).toBe(3);
    fireEvent.click(within(empty).getByRole("button", { name: "Lançar compra parcelada" }));
    expect(onNewItem).toHaveBeenCalledWith(PUB, { parcelado: true });
  });

  it("aba inteira vazia: a tela geral, sem filtros", async () => {
    mount({ routes: routesFor({ future: noInstallments(), recurring: noSubs() }), isMobile });
    const empty = await screen.findByTestId("commitments-empty");
    expect(text(empty)).toContain("Nada comprometido neste cartão");
    expect(screen.queryByRole("group", { name: "Mostrar" })).toBeNull();
    expect(screen.queryByTestId("commitments-filter-empty")).toBeNull();
  });

  it("cartão arquivado: sem ação principal, só o link das recorrências", async () => {
    mount({ routes: routesFor({ cards: [cardWire({ archived_at: "2026-10-01T00:00:00Z" })], recurring: noSubs() }), isMobile });
    await choose("Assinaturas · 0");
    const empty = await screen.findByTestId("commitments-filter-empty");
    expect(within(empty).queryByRole("button", { name: "Adicionar assinatura" })).toBeNull();
    expect(within(empty).getByRole("button", { name: "Ver todas as recorrências" })).toBeTruthy();
  });

  it("reduzir movimento desliga a animação; sem a preferência, a entrada anima", async () => {
    window.matchMedia = (q) => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    mount({ routes: routesFor({ recurring: noSubs() }), isMobile });
    await choose("Assinaturas · 0");
    let empty = await screen.findByTestId("commitments-filter-empty");
    expect(empty.querySelectorAll("[style*='animation']").length).toBe(0);
    cleanup(); http.uninstall(); clearRequestMemory(); delete window.matchMedia;
    mount({ routes: routesFor({ recurring: noSubs() }), isMobile });
    await choose("Assinaturas · 0");
    empty = await screen.findByTestId("commitments-filter-empty");
    expect(empty.querySelectorAll("[style*='animation']").length).toBeGreaterThan(0);
  });
});
