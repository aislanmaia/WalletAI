// @vitest-environment jsdom
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../../api/__fixtures__/debt_family.example.json";
import actions from "../../../../../api/__fixtures__/debt_actions.example.json";

const api = vi.hoisted(() => ({
  getDebt: vi.fn(), getDebtSchedule: vi.fn(), listDebtEvents: vi.fn(), settleDebt: vi.fn(), previewSettlement: vi.fn(), getPayoffEstimate: vi.fn(),
  archiveDebt: vi.fn(), deleteDebt: vi.fn(), replayUndo: vi.fn(),
}));
vi.mock("../../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));
vi.mock("../../../../../api/accounts", () => ({ listAccounts: vi.fn(async () => [{ id: "00000000-0000-4000-8000-000000000003", name: "Conta principal BRL", type: "checking", currency: "BRL", is_active: true, initial_date: "2020-01-01" }]) }));

import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { zodValidator } from "@tanstack/zod-adapter";
import { finclaRootSearchSchema } from "../../../../routing/finclaRootSearchSchema.js";
import { DebtDetailScreen } from "../DebtDetailScreen.jsx";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const clone = (x) => JSON.parse(JSON.stringify(x));
const ORG = "org-1";
const TODAY = "2026-12-05";

function mountRouter(entry = "/debts/d1", { schema = false } = {}) {
  const root = createRootRoute(schema ? { validateSearch: zodValidator(finclaRootSearchSchema) } : {});
  const list = createRoute({ getParentRoute: () => root, path: "/debts", component: () => <div data-testid="debt-list">Lista de dívidas</div> });
  const detail = createRoute({ getParentRoute: () => root, path: "/debts/$debtId", component: () => <DebtDetailScreen organizationId={ORG} debtId="d1" today={TODAY} /> });
  const other = createRoute({ getParentRoute: () => root, path: "/other", component: () => <div>Outra tela</div> });
  const router = createRouter({ routeTree: root.addChildren([list, detail, other]), history: createMemoryHistory({ initialEntries: [entry] }) });
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  clearRequestMemory();
  api.getDebt.mockResolvedValue(clone(family.detail_calculated));
  api.getDebtSchedule.mockResolvedValue(clone(family.schedule));
  api.listDebtEvents.mockResolvedValue(clone(family.events));
  api.getPayoffEstimate.mockResolvedValue({ calculation: {}, on: TODAY, amount: { amount: "50139.01", currency: "BRL" }, amount_if_open_paid: null, open_installments: [], lender_quote: null });
  api.previewSettlement.mockResolvedValue(clone(actions.settle_preview));
});
afterEach(() => { clearDebtNotice(); cleanup(); vi.clearAllMocks(); });

describe("aviso com Desfazer atravessa a troca real de rota (R-G13)", () => {
  it("Quitar sai do detalhe para a Lista e o Desfazer continua lá, reenviando o undo do BE com a mesma chave", async () => {
    const res = clone(actions.settle_response);
    api.settleDebt.mockResolvedValue(res);
    api.replayUndo.mockResolvedValue({});
    const router = mountRouter();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Quitar" }));
    fireEvent.change(await screen.findByLabelText("Valor pago"), { target: { value: "50.010,00" } });
    await screen.findByText("Nenhuma: a 13ª só vence em 10/12.");
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByText(/Você pagou R\$ 50\.010,00/);
    fireEvent.click(screen.getByRole("button", { name: "Quitar dívida" }));
    expect(await screen.findByTestId("debt-list")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/debts");
    expect(screen.queryByRole("heading", { name: "Financiamento do carro" })).toBeNull();
    expect(await screen.findByText(/quitado\./)).toBeTruthy();
    const undoBtn = screen.getByRole("button", { name: "Desfazer" });
    await act(async () => { fireEvent.click(undoBtn); });
    await waitFor(() => expect(api.replayUndo).toHaveBeenCalledTimes(1));
    expect(api.replayUndo).toHaveBeenCalledWith(ORG, res.undo, { idempotencyKey: expect.stringMatching(/^[A-Za-z0-9._:-]{8,}$/) });
  });

  it("o aviso sai quando a pessoa segue para outra tela (próxima ação)", async () => {
    api.settleDebt.mockResolvedValue(clone(actions.settle_response));
    const router = mountRouter();
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Arquivar" }));
    api.archiveDebt.mockResolvedValue({ ...clone(family.detail_calculated), undo: { method: "POST", path: "/v1/debts/d1/unarchive", body: null } });
    fireEvent.click(await screen.findByRole("button", { name: "Arquivar" }));
    expect(await screen.findByText("Financiamento do carro arquivada.")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/debts");
    await act(async () => { await router.navigate({ to: "/other" }); });
    await waitFor(() => expect(screen.queryByText("Financiamento do carro arquivada.")).toBeNull());
  });

  it("a faixa de vencidas da Lista abre /debts/{id}?tab=schedule direto em Parcelas (SPEC 773), com o esquema real da raiz", async () => {
    const router = mountRouter("/debts/d1?tab=schedule", { schema: true });
    await screen.findByRole("heading", { name: "Financiamento do carro" });
    expect(screen.getByRole("tab", { name: "Parcelas" }).getAttribute("aria-selected")).toBe("true");
    expect(router.state.location.search.tab).toBe("schedule");
  });
});
