/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRootRoute, createRoute, createRouter, createMemoryHistory, RouterProvider, Outlet } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";

/* Navegação REAL (router de verdade, `useNavTo` real): da Visão Geral para os Lançamentos de uma categoria, o endereço
   final carrega fc_category e o período, e um "recarregamento" (nova instância do router nesse endereço) mostra a mesma lista. */
const listTransactionsMock = vi.fn();
vi.mock("../../../api/transactions", () => ({
  listTransactions: (...a) => listTransactionsMock(...a),
  getTransactionsSummary: vi.fn().mockResolvedValue({ total_income: 0, total_expenses: 0, total_refunds: 0, balance: 0 }),
  getTransactionsFacets: vi.fn().mockResolvedValue({}),
}));
const LEISURE_ID = "b30276df-06b6-44d6-8056-1ea199dde7f4";
vi.mock("../../../api/tags", () => ({
  getCategoryCatalog: vi.fn().mockResolvedValue({ categories: [
    { id: "b30276df-06b6-44d6-8056-1ea199dde7f4", label: "Lazer e entretenimento", system_key: "leisure_entertainment", icon_key: "party-popper", details: [] },
    { id: "6a9d1c52-1f3e-4b7a-8c2d-9e0f1a2b3c4d", label: "Transporte", system_key: "transport", icon_key: "car", details: [] },
    { id: "3f1e7a90-5b2c-4d68-9a0e-7c4b1d2e8f55", label: "Saúde", system_key: "health", icon_key: "heart", details: [] },
  ] }),
}));
vi.mock("../../features/transactions/filters/useTransactionsTagCatalog.js", () => ({ useTransactionsTagCatalog: () => ({ rows: [], loading: false, error: "" }) }));
vi.mock("../../../api/balanceAdjustments", () => ({ listOrgBalanceAdjustments: vi.fn().mockResolvedValue([]) }));
vi.mock("../../../api/accounts", () => ({ listAccounts: vi.fn().mockResolvedValue([]) }));

beforeAll(() => { globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} }; });
beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1440 });
  listTransactionsMock.mockResolvedValue({ data: [], pagination: { total: 0, page: 1, limit: 20 } });
});
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

import { finclaRootSearchSchema } from "../../routing/finclaRootSearchSchema.js";
import { useNavTo } from "../../routing/useNavTo.js";
import { TransacoesPage } from "../TransacoesPage.jsx";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

function Overview() {
  const navTo = useNavTo({ session: {}, setCenarioId() {}, onSignOutReset() {} });
  return <button onClick={() => navTo("transactions", { filterCat: LEISURE_ID, txFrom: "2026-11-01", txTo: "2026-11-30" })}>ver lazer</button>;
}
function makeRouter(initial) {
  const root = createRootRoute({ validateSearch: zodValidator(finclaRootSearchSchema), component: Outlet });
  const dash = createRoute({ getParentRoute: () => root, path: "dashboard", component: Overview });
  const tx = createRoute({ getParentRoute: () => root, path: "transactions", component: () => (
    <TransacoesPage onNav={vi.fn()} onNewTx={vi.fn()} onEditTx={vi.fn()} isMobile={false} dataMode="live" organizationId="org-test" transactionsRefreshToken={0} onTransactionsInvalidate={vi.fn()} />
  ) });
  return createRouter({ routeTree: root.addChildren([dash, tx]), history: createMemoryHistory({ initialEntries: [initial] }) });
}
const settle = () => new Promise((r) => setTimeout(r, 150));
const lastQuery = () => listTransactionsMock.mock.calls.at(-1)?.[0];

it("da Visão Geral para a categoria: o endereço termina com fc_category + período e a lista sai filtrada", async () => {
  const router = makeRouter("/dashboard");
  render(<RouterProvider router={router} />);
  fireEvent.click(await screen.findByText("ver lazer"));
  await waitFor(() => expect(lastQuery()?.category).toEqual(["leisure_entertainment"]));
  await settle();
  expect(router.state.location.pathname).toBe("/transactions");
  expect(router.state.location.search).toEqual({ fc_category: LEISURE_ID, fc_from: "2026-11-01", fc_to: "2026-11-30" });
  // voltar não é "desfeito" pela página: o histórico guarda UMA entrada para os Lançamentos (replace, não push)
  router.history.back();
  await waitFor(() => expect(router.state.location.pathname).toBe("/dashboard"));
});

it("recarregar o endereço (nova instância do router) mostra a mesma lista e nunca a lista sem filtro", async () => {
  render(<RouterProvider router={makeRouter(`/transactions?fc_category=${LEISURE_ID}&fc_from=2026-11-01&fc_to=2026-11-30`)} />);
  await waitFor(() => expect(lastQuery()?.category).toEqual(["leisure_entertainment"]));
  expect(lastQuery()).toMatchObject({ date_start: "2026-11-01", date_end: "2026-11-30" });
  for (const [q] of listTransactionsMock.mock.calls) expect(q.category ?? q.tag_id).toBeDefined();
});
