/** @vitest-environment jsdom */
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRootRoute, createRoute, createRouter, createMemoryHistory, RouterProvider, Outlet } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";

/* "Criar orçamento para X" com o router e o `useNavTo` REAIS: o clique na Visão Geral cai em /planning/budgets com o modal
   aberto e a categoria escolhida; fechar limpa a URL; o histórico volta para a Visão Geral. */
// The page reads the 3-month averages from the overview alerts: never hit the real API.
vi.mock("../../../api/overviewAlerts", () => ({ getOverviewAlerts: vi.fn(() => Promise.resolve({ alerts: [] })) }));
vi.mock("../../features/budgets/BudgetHistoryChart.jsx", () => ({ BudgetHistoryChart: () => null }));
vi.mock("../../../api/organizations", () => ({ getOrganization: vi.fn(() => Promise.resolve({ id: "org-1", base_currency: "BRL" })) }));
vi.mock("../../data/budgetsAdapter.js", async (importOriginal) => {
  const tag = (id, name) => ({ id, name, tag_type: { name: "categoria" }, sort_order: 1 });
  return {
    ...(await importOriginal()),
    listBudgetsForUi: () => Promise.resolve({ budgets: [] }),
    listBudgetCategoryChoicesForUi: () => Promise.resolve([tag("t-food", "Alimentação")]),
    listBudgetHistoryForUi: () => Promise.resolve({ months: [] }),
  };
});

import { finclaRootSearchSchema } from "../../routing/finclaRootSearchSchema.js";
import { useNavTo } from "../../routing/useNavTo.js";
import { OrcamentosPage } from "../OrcamentosPage.jsx";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

afterEach(cleanup);
function Overview() {
  const navTo = useNavTo({ session: {}, setCenarioId() {}, onSignOutReset() {} });
  return <button onClick={() => navTo("planning", { area: "budgets", newBudget: true, filterCat: "t-food" })}>criar orçamento</button>;
}
function makeRouter(initial) {
  const root = createRootRoute({ validateSearch: zodValidator(finclaRootSearchSchema), component: Outlet });
  const dash = createRoute({ getParentRoute: () => root, path: "dashboard", component: Overview });
  const plan = createRoute({ getParentRoute: () => root, path: "planning/$area", component: () => <OrcamentosPage organizationId="org-1" dataMode="live" /> });
  return createRouter({ routeTree: root.addChildren([dash, plan]), history: createMemoryHistory({ initialEntries: [initial] }) });
}

it("da Visão Geral: cai em Orçamentos com o modal aberto e a categoria escolhida; fechar limpa a URL; voltar vai à Visão Geral", async () => {
  const router = makeRouter("/dashboard");
  render(<RouterProvider router={router} />);
  fireEvent.click(await screen.findByText("criar orçamento"));
  expect(await screen.findByRole("dialog", { name: "Novo orçamento" })).toBeInTheDocument();
  expect(await screen.findByText(/Limite mensal — Alimentação/)).toBeInTheDocument();
  expect(router.state.location.pathname).toBe("/planning/budgets");
  expect(router.state.location.search).toEqual({ new: "budget", fc_category: "t-food" });
  fireEvent.click(screen.getByText("×"));
  await waitFor(() => expect(router.state.location.search).toEqual({}));
  expect(screen.queryByRole("dialog")).toBeNull();
  router.history.back();
  await waitFor(() => expect(router.state.location.pathname).toBe("/dashboard"));
});

it("recarregar o endereço com o modal aberto reabre o modal", async () => {
  render(<RouterProvider router={makeRouter("/planning/budgets?new=budget&fc_category=t-food")} />);
  expect(await screen.findByText(/Limite mensal — Alimentação/)).toBeInTheDocument();
});

it("voltar do navegador com o modal aberto (entrada anterior sem parâmetros na mesma tela) fecha o modal", async () => {
  const router = makeRouter("/planning/budgets");
  render(<RouterProvider router={router} />);
  await router.navigate({ to: "/planning/budgets", search: { new: "budget", fc_category: "t-food" } });
  expect(await screen.findByText(/Limite mensal — Alimentação/)).toBeInTheDocument();
  router.history.back();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(router.state.location.search).toEqual({});
});
