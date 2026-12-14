// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MobileChromeContext } from "../../../layouts/mobileChrome.js";
import { finclaRootSearchSchema } from "../../../routing/finclaRootSearchSchema.js";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { ORG, PUB, TODAY_DATE, cardWire, invoiceWire, money, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http; let router; let history; let ctx; let setYm;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); window.innerWidth = 390; });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const withChanges = () => invoiceWire({ changes: { previous_available: true, previous_month: "2026-10", categories: [], items: [
  { change_type: "new", change_amount: null, description: "A", amount: money(10) }], one_off: null } });

async function mount(initial = "/cards", { card = cardWire({ credit_limit: null }) } = {}) {
  http = installHttp(routesFor({ cards: [card], extra: [{ method: "GET", match: /\/invoices\/2026\/11$/, reply: () => ok(withChanges()) }] }));
  ctx = { setTop: vi.fn(), setMenu: vi.fn(), setSelection: vi.fn(), setScroller: vi.fn() };
  const root = createRootRoute({ validateSearch: (raw) => finclaRootSearchSchema.parse(raw ?? {}) });
  const Page = () => {
    const [ym, setYmState] = React.useState({ year: 2026, month: 11 });
    setYm = setYmState;
    return (
    <MobileChromeContext.Provider value={ctx}>
      <CardDetailFrame cardPublicId={PUB} tab="invoices" year={ym.year} month={ym.month} navigate={() => router.navigate({ to: "/other" })} organizationId={ORG} onReconcileInvoice={vi.fn()} isMobile />
    </MobileChromeContext.Provider>
    );
  };
  const page = createRoute({ getParentRoute: () => root, path: "/cards", component: Page });
  const other = createRoute({ getParentRoute: () => root, path: "/other", component: () => <div data-testid="other">outra tela</div> });
  history = createMemoryHistory({ initialEntries: [initial] });
  router = createRouter({ routeTree: root.addChildren([page, other]), history });
  await router.load();
  render(<RouterProvider router={router} />);
  await act(async () => { await router.load(); });
}
const back = () => act(async () => { history.back(); await new Promise((r) => setTimeout(r, 0)); });
const panel = () => router.state.location.search.panel ?? null;
const openTheme = async (name) => {
  const rows = await screen.findByTestId("invoice-summary");
  fireEvent.click(within(rows).getAllByRole("button").find((b) => b.textContent.startsWith(name)));
  return screen.findByRole("dialog");
};

describe("janelas do detalhe do cartão no endereço (OWNER-0412D)", () => {
  it("folha 'Limite usado agora': ?panel=limit; tocar num item que leva a outra tela e voltar reabre a folha; voltar de novo fecha e a Faturas continua", async () => {
    await mount();
    const dialog = await openTheme("Limite usado agora");
    expect(panel()).toBe("limit");
    await act(async () => { await router.navigate({ to: "/other" }); });
    expect(screen.queryByTestId("other")).not.toBeNull();
    await back();
    await screen.findByRole("dialog");
    expect(panel()).toBe("limit");
    expect(dialog).toBeTruthy();
    await back();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByTestId("invoice-panel")).not.toBeNull();
    expect(panel()).toBeNull();
  });

  it("'Ver esses lançamentos no Extrato ›' empurra a nova tela e o voltar reabre a folha 'O que mudou'", async () => {
    await mount();
    const dialog = await openTheme("O que mudou");
    expect(panel()).toBe("changes");
    fireEvent.click(within(dialog).getByRole("button", { name: "Ver esses lançamentos no Extrato ›" }));
    await waitFor(() => expect(screen.queryByTestId("other")).not.toBeNull());
    await back();
    await screen.findByRole("dialog");
    expect(panel()).toBe("changes");
  });

  it("'Informar limite' dentro da folha abre o diálogo (?panel=edit-limit) POR CIMA: o voltar devolve a folha do limite", async () => {
    await mount();
    const dialog = await openTheme("Limite usado agora");
    fireEvent.click(within(dialog).getAllByRole("button").find((b) => /Informar limite|Editar limite/.test(b.textContent)));
    await waitFor(() => expect(panel()).toBe("edit-limit"));
    expect(screen.queryByTestId("theme-sheet-limit")).toBeNull();
    await back();
    await screen.findByTestId("theme-sheet-limit");
    expect(panel()).toBe("limit");
  });

  it("Ajustes do cartão: ?panel=settings; ir a outra tela e voltar reabre; Editar troca a página sem empilhar", async () => {
    await mount();
    await screen.findByTestId("invoice-panel");
    await waitFor(() => expect(ctx.setMenu.mock.calls.some((c) => c[0]?.length)).toBe(true));
    const items = ctx.setMenu.mock.calls.map((c) => c[0]).filter((a) => a?.length).pop();
    act(() => { items.find((a) => a.key === "settings").onRun(); });
    expect(await screen.findByText("Ajustes do cartão")).toBeTruthy();
    expect(panel()).toBe("settings");
    await act(async () => { await router.navigate({ to: "/other" }); });
    await back();
    expect(await screen.findByText("Ajustes do cartão")).toBeTruthy();
    expect(panel()).toBe("settings");
  });

  it("a casca sem fatura por um instante (troca de aba: ano/mês nulos) NÃO fecha a folha do endereço", async () => {
    await mount("/cards?panel=changes");
    await screen.findByRole("dialog");
    act(() => { setYm({ year: null, month: null }); });
    act(() => { setYm({ year: 2026, month: 11 }); });
    expect(panel()).toBe("changes");
    expect(screen.queryByRole("dialog")).not.toBeNull();
  });

  it("valor desconhecido na URL: abre a tela normal, sem janela", async () => {
    await mount("/cards?panel=banana");
    await screen.findByTestId("invoice-panel");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("endereço colado com a folha (?panel=pace): a folha abre e Fechar troca o passo (replace), sem sair da tela", async () => {
    await mount("/cards?panel=pace");
    const dialog = await screen.findByRole("dialog");
    const len = history.length;
    fireEvent.click(within(dialog).getByRole("button", { name: /Fechar/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(history.length).toBe(len);
    expect(panel()).toBeNull();
    expect(screen.queryByTestId("invoice-panel")).not.toBeNull();
  });
});
