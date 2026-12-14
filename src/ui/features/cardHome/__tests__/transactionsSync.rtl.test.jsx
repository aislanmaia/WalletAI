// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp, invoiceWire, money, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { Outlet, RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";

import { finclaRootSearchSchema } from "../../../routing/finclaRootSearchSchema.js";
import { CardHomePage } from "../CardHomePage.jsx";
import { TODAY, loja, massRoutes, principal, travel } from "./homeMass.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY); });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const page = (props = {}) => <CardHomePage organizationId="org-1" navigate={() => {}} urlCard="p1" {...props} />;
const text = (el) => el.textContent.replace(/ /g, " ");

describe("tela inicial x painel oficial de Nova transação (A2)", () => {
  it("salvar no painel (token muda) recarrega a carteira e o valor novo aparece na fatura em foco", async () => {
    let total = 1638.25;
    http = installHttp(massRoutes({ inv1: () => ok(invoiceWire({ month: "2026-11", total_amount: money(total) })) }));
    const view = render(page({ transactionsRefreshToken: 0 }));
    const focused = await screen.findByLabelText("Fatura do cartão em foco");
    await waitFor(() => expect(text(focused)).toContain("1.638,25"));
    const before = http.count(/\/credit-cards\/1\/invoices\/2026\/11$/);
    total = 1700;
    view.rerender(page({ transactionsRefreshToken: 1 }));
    await waitFor(() => expect(text(screen.getByLabelText("Fatura do cartão em foco"))).toContain("1.700,00"));
    expect(http.count(/\/credit-cards\/1\/invoices\/2026\/11$/)).toBeGreaterThan(before);
  });

  it("uma mutação da tela inicial (marcar como paga) avisa a tela Transações", async () => {
    http = installHttp([
      { method: "PATCH", match: /\/mark-paid$/, reply: () => ok({ card_id: 2, year: 2026, month: 11, status: "paid", paid_date: "2026-11-27", paid_account_id: "acc-1" }) },
      ...massRoutes(),
    ]);
    const onTransactionsInvalidate = vi.fn();
    render(page({ urlCard: "p2", onTransactionsInvalidate }));
    const focused = await screen.findByLabelText("Fatura do cartão em foco");
    fireEvent.click(await within(focused).findByRole("button", { name: "Marcar como paga" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Marcar como paga" }).disabled).toBe(false));
    fireEvent.click(within(dialog).getByRole("button", { name: "Marcar como paga" }));
    await waitFor(() => expect(onTransactionsInvalidate).toHaveBeenCalled());
  });

  it("trocar o cartão em foco pelo ROTEADOR real (?card=) tira o aviso com o Desfazer (N38), sem prop injetada", async () => {
    const A = "00000000-0000-4000-8000-0000000000a2"; // Loja (fatura vencida: tem "Marcar como paga")
    const B = "00000000-0000-4000-8000-0000000000b1"; // Principal
    http = installHttp([
      { method: "PATCH", match: /\/mark-paid$/, reply: () => ok({ card_id: 2, year: 2026, month: 11, status: "paid", paid_date: "2026-11-27", paid_account_id: "acc-1" }) },
      ...massRoutes({ cards: ok([{ ...principal, public_id: B }, { ...loja, public_id: A }, travel]) }),
    ]);
    const root = createRootRoute({ validateSearch: zodValidator(finclaRootSearchSchema), component: Outlet });
    const cards = createRoute({ getParentRoute: () => root, path: "cards", component: () => <CardHomePage organizationId="org-1" /> });
    const router = createRouter({ routeTree: root.addChildren([cards]), history: createMemoryHistory({ initialEntries: [`/cards?card=${A}`] }) });
    render(<RouterProvider router={router} />);
    const focused = await screen.findByLabelText("Fatura do cartão em foco");
    fireEvent.click(await within(focused).findByRole("button", { name: "Marcar como paga" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Marcar como paga" }).disabled).toBe(false));
    fireEvent.click(within(dialog).getByRole("button", { name: "Marcar como paga" }));
    await screen.findByText(/marcada como paga/);
    await act(async () => { await router.navigate({ to: "/cards", search: { card: B } }); });
    await waitFor(() => expect(screen.queryByText(/marcada como paga/)).toBeNull());
  });
});
