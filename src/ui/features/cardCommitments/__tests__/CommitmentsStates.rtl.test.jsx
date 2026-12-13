// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { hold, installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../../cardDetail/CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, byInvoiceWire, cardWire, fail, futureWire, historyWire, money, ok, recurringWire, routesFor } from "./commitmentsFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const frame = (props = {}) => <CardDetailFrame cardPublicId={PUB} tab="commitments" navigate={vi.fn()} isMobile={false} organizationId={ORG} onReconcileInvoice={vi.fn()} onNewItem={vi.fn()} onNewCardRefund={vi.fn()} {...props} />;
function mount({ routes = routesFor(), props = {} } = {}) {
  http = installHttp(routes);
  return render(frame(props));
}
const text = (el) => el.textContent.replace(/ /g, " ");

describe("Carregando: as 5 situações (§5)", () => {
  it("(1) 1ª visita: esqueletos com a altura final; nada parece vazio nem zerado", async () => {
    const gate = hold();
    mount({ routes: routesFor({ future: () => gate.reply(), recurring: () => gate.reply() }) });
    await screen.findByTestId("commitments-tab");
    await waitFor(() => expect(screen.getAllByTestId("commitments-skeleton").length).toBeGreaterThan(2));
    expect(screen.queryByTestId("commitments-empty")).toBeNull();
    expect(document.body.textContent).not.toMatch(/R\$ 0,00|Nenhum|Nada comprometido/);
    await act(async () => gate.release(ok(futureWire())));
  });

  it("(2) revisita: mostra o dado de antes na hora e atualiza sem esqueleto", async () => {
    const first = mount();
    await screen.findByTestId("forecast-total");
    first.unmount();
    const gate = hold();
    http.uninstall();
    http = installHttp(routesFor({ future: () => gate.reply() }));
    render(frame());
    expect(await screen.findByTestId("forecast-total")).toHaveTextContent("R$ 1.201,17");
    expect(screen.queryAllByTestId("commitments-skeleton")).toHaveLength(0);
    await act(async () => gate.release(ok(futureWire())));
  });

  it("(3) trocar o período: só o gráfico e a média ficam em esqueleto; o topo e os avisos não se mexem", async () => {
    const gate = hold();
    let held = false;
    mount({ routes: routesFor({ history: (c) => (held && Number(c.params.months) === 3 ? gate.reply() : ok(historyWire(Number(c.params.months)))) }) });
    await screen.findByTestId("commitments-chart");
    await waitFor(() => expect(within(screen.getByTestId("commitments-chart")).getAllByTestId("commitment-bar")).toHaveLength(18));
    held = true;
    fireEvent.click(screen.getByRole("button", { name: /^Últimas 6 faturas/ }));
    fireEvent.click(within(within(await screen.findByRole("dialog", { name: "Período" })).getByRole("group", { name: "Faturas já pagas" })).getByRole("button", { name: "3", exact: true }));
    await waitFor(() => expect(within(screen.getByTestId("average-card")).queryAllByTestId("commitments-skeleton").length).toBeGreaterThan(0));
    expect(screen.getByTestId("forecast-total")).toHaveTextContent("R$ 1.201,17");
    expect(screen.getByTestId("attention-section")).toBeInTheDocument();
    await act(async () => gate.release(ok(historyWire(3))));
  });

  it("(4) trocar de organização com a resposta antiga atrasada: nada do cartão anterior aparece", async () => {
    const gate = hold();
    const view = mount({ routes: routesFor({ future: (c) => (c.params.organization_id === ORG ? gate.reply() : ok(futureWire({ by_invoice: byInvoiceWire({ count: 3 }) }))) }) });
    await screen.findByTestId("commitments-tab");
    view.rerender(frame({ organizationId: "org-2" }));
    await waitFor(() => expect(screen.getByTestId("forecast-total")).toHaveTextContent("R$ 1.201,17"));
    const before = screen.getByTestId("commitments-tab").textContent;
    await act(async () => gate.release(ok(futureWire({ by_invoice: byInvoiceWire({ count: 13, monthly: 999 }) }))));
    expect(screen.getByTestId("commitments-tab").textContent).toBe(before);
    expect(document.body.textContent).not.toContain("R$ 999,00");
  });

  it("(5) depois de salvar os números trocam no lugar, sem esqueleto", async () => {
    const state = { low: false };
    const recurring = () => ok(recurringWire({ items: [{ ...recurringWire().items[3], is_low_usage: state.low }, ...recurringWire().items.filter((_, i) => i !== 3)] }));
    mount({ routes: routesFor({ recurring, extra: [{ method: "PATCH", match: /recurring-charges\/spotify$/, reply: () => { state.low = true; return ok({}); } }] }) });
    await screen.findByTestId("subscriptions-section");
    const box = within(screen.getAllByTestId("subscription-row").find((r) => text(r).includes("Spotify"))).getByRole("checkbox", { name: /Uso pouco/ });
    fireEvent.click(box);
    await waitFor(() => expect(within(screen.getAllByTestId("subscription-row").find((r) => text(r).includes("Spotify"))).getByRole("checkbox", { name: /Uso pouco/ })).toBeChecked());
    expect(screen.queryAllByTestId("commitments-skeleton")).toHaveLength(0);
  });
});

describe("Vazio (CC.70, computador)", () => {
  const empty = () => routesFor({ future: futureWire({ by_invoice: byInvoiceWire({ series: [] }), remaining_balance: { complete: true, series: [] } }), recurring: recurringWire({ items: [], alerts: [], other_accounts_count: 0 }) });

  it("sem parcelas e sem assinaturas: o card 'Nada comprometido neste cartão' no lugar dos blocos, sem chips", async () => {
    mount({ routes: empty() });
    const box = await screen.findByTestId("commitments-empty");
    expect(text(box)).toContain("Nada comprometido neste cartão");
    expect(text(box)).toContain("Sem parcelas e sem assinaturas cobradas aqui. Quando você comprar parcelado, ou o Fincla encontrar uma cobrança que se repete nas faturas, ela aparece nesta aba.");
    expect(within(box).getByRole("button", { name: "Adicionar assinatura" })).toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "Ver todas as recorrências" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Mostrar" })).toBeNull();
    expect(screen.queryByTestId("commitments-chart")).toBeNull();
  });

  it("erro numa fonte nunca vira vazio: com recurring em erro e parcelas ok, mostra os blocos e o erro", async () => {
    mount({ routes: routesFor({ recurring: () => fail(500) }) });
    await screen.findByTestId("installments-section");
    expect(screen.queryByTestId("commitments-empty")).toBeNull();
  });
});
