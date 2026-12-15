// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { ledgerMenuItems } from "../../cards/model/menus.js";
import { CardDetailHeader } from "../CardDetailHeader.jsx";
import { CardDetailFrame } from "../CardDetailPage.jsx";
import { CardTabMenuContext, useCardTabMenu, useCardTabMenuHost } from "../CardTabMenuContext.jsx";
import { ORG, PUB, TODAY_DATE, cardWire, routesFor } from "./cardDetailFixture.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });
const text = (el) => el.textContent.replace(/ /g, " ");

function FakeLedgerTab({ onSelect }) {
  useCardTabMenu("ledger", { sections: ledgerMenuItems({}), onSelect });
  return null;
}
function Harness({ tab, onSelect, mountTab = true }) {
  const host = useCardTabMenuHost();
  return (
    <CardTabMenuContext.Provider value={host.api}>
      <CardDetailHeader card={cardWire()} tab={tab} menu={host.menu} settings={{}} />
      {mountTab ? <FakeLedgerTab onSelect={onSelect} /> : null}
    </CardTabMenuContext.Provider>
  );
}

describe("CardTabMenuContext (MN.02/MN.03): a aba registra, a moldura desenha", () => {
  it("uma aba falsa registra as seções do Extrato e a escolha chega nela com o item", () => {
    const onSelect = vi.fn();
    render(<Harness tab="ledger" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Mais ações: Extrato" }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((i) => text(i))).toEqual(["Lançar compra", "Selecionar lançamentos", "Exportar lançamentos", "Exibição", "Ajustes do cartão›"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Exportar lançamentos" }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "export-entries" }));
  });

  it("sem registro (ou registro de outra aba) o ⋯ fica desabilitado, nunca com os itens de outra aba", () => {
    render(<Harness tab="invoices" onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Mais ações: Faturas" }).disabled).toBe(true);
    cleanup();
    render(<Harness tab="ledger" mountTab={false} />);
    expect(screen.getByRole("button", { name: "Mais ações: Extrato" }).disabled).toBe(true);
  });
});

describe("⋯ da aba Faturas na moldura (MN.01)", () => {
  const frame = (props) => <CardDetailFrame cardPublicId={PUB} tab="invoices" year={2026} month={11} navigate={props.navigate} organizationId={ORG} onReconcileInvoice={vi.fn()} onNewItem={props.onNewItem} onNewCardRefund={props.onNewCardRefund} />;

  it("itens, seções e as escolhas: Lançar compra, Lançar estorno, Ver todas as faturas", async () => {
    http = installHttp(routesFor());
    const props = { navigate: vi.fn(), onNewItem: vi.fn(), onNewCardRefund: vi.fn() };
    render(frame(props));
    await screen.findByTestId("invoice-panel");
    const open = async () => { const b = await screen.findByRole("button", { name: "Mais ações: Faturas" }); await vi.waitFor(() => expect(b.disabled).toBe(false)); fireEvent.click(b); return screen.getByRole("menu"); };
    let menu = await open();
    expect(within(menu).getAllByRole("menuitem").map(text)).toEqual(["Conciliar com a fatura do banco", "Exportar fatura", "Anotação da fatura", "Lançar compra", "Lançar estorno", "Ver todas as faturas", "Ajustes do cartão›"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Lançar compra" }));
    expect(props.onNewItem).toHaveBeenCalledWith(PUB);
    menu = await open();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Lançar estorno" }));
    expect(props.onNewCardRefund).toHaveBeenCalledWith(PUB);
    menu = await open();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Ver todas as faturas" }));
    const rows = await screen.findAllByTestId("all-invoices-row");
    expect(rows.map((r) => text(r.firstChild))).toEqual(["julho de 2027", "janeiro de 2027", "dezembro de 2026", "novembro de 2026", "outubro de 2026", "setembro de 2026", "agosto de 2026", "julho de 2026", "junho de 2026"]);
    fireEvent.click(rows[4]);
    expect(props.navigate).toHaveBeenCalledWith({ to: `/cards/${PUB}/invoices/2026/10` });
  });

  it("Ajustes do cartão › abre a 2ª página; 'Editar cartão' abre a janela com 'Excluir cartão' ligado", async () => {
    http = installHttp(routesFor());
    render(frame({ navigate: vi.fn() }));
    await screen.findByTestId("invoice-panel");
    const b = await screen.findByRole("button", { name: "Mais ações: Faturas" });
    await vi.waitFor(() => expect(b.disabled).toBe(false));
    fireEvent.click(b);
    fireEvent.click(screen.getByRole("menuitem", { name: /Ajustes do cartão/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Editar cartão/ }));
    expect(await screen.findByText("Editar cartão")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Excluir cartão" })).toBeTruthy();
  });

  it("excluir cartão: a janela mostra as contagens reais do servidor (14 faturas, 212 compras)", async () => {
    http = installHttp(routesFor({ extra: [{ method: "GET", match: /\/credit-cards\/\d+\/counts$/, reply: () => ok({ invoices_count: 14, purchases_count: 212 }) }] }));
    render(frame({ navigate: vi.fn() }));
    await screen.findByTestId("invoice-panel");
    const b = await screen.findByRole("button", { name: "Mais ações: Faturas" });
    await vi.waitFor(() => expect(b.disabled).toBe(false));
    fireEvent.click(b);
    fireEvent.click(screen.getByRole("menuitem", { name: /Ajustes do cartão/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Editar cartão/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Excluir cartão" }));
    const dialog = await screen.findByRole("alertdialog");
    await vi.waitFor(() => expect(text(dialog)).toContain("14 faturas"));
    expect(text(dialog)).toContain("212 compras");
  });
});
