/**
 * Harness of the client-view tests: the REAL app (router, `App`, session, pages, API client) over a fake server
 * that records every request. Only the network is faked (the axios adapter).
 */
import React from "react";
import { act, render } from "@testing-library/react";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { AxiosError } from "axios";

import apiClient from "../../../../api/client";
import { finclaRouter } from "../../../routing/finclaRouter.jsx";
import { VIEWED_CLIENT_KEY } from "../viewedClientStore.js";

import { overviewEmpty } from "../../../../test/fakeOverviewApi.js";
import { orgDayBehindDevice } from "../../cardHub/__tests__/orgTodayMock.js";
import { ACCOUNT_ID, BRUNO, CAMILA, CARD_ID, CATEGORY_ID, PERSONAL } from "./clientViewIds.js";

export { ACCOUNT_ID, BRUNO, CAMILA, CARD_ID, CATEGORY_ID, PERSONAL };

export const organization = (id, name, monthlyIncome = null, baseCurrency = "BRL") => ({
  id,
  name,
  description: null,
  base_currency: baseCurrency,
  org_type: "personal",
  monthly_income: monthlyIncome === null ? null : { amount: String(monthlyIncome), currency: baseCurrency },
  avatar_url: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: null,
});

export const ORGS = {
  [PERSONAL]: organization(PERSONAL, "Casa do Consultor", 5000),
  [CAMILA]: organization(CAMILA, "Família Camila"),
  [BRUNO]: organization(BRUNO, "Casa do Bruno", 7000),
};

const membership = (id, role) => ({ organization: ORGS[id], membership: { id: `m-${id}`, role, created_at: "2026-01-01T00:00:00Z" } });

export function createFakeServer() {
  const server = {
    requests: [],
    /** `[organizationId, role]` of the logged user. */
    memberships: [[PERSONAL, "owner"], [CAMILA, "consultant"], [BRUNO, "consultant"]],
    user: {
      id: "consultant-user",
      first_name: "Otávio",
      last_name: "Consultor",
      email: "consultor@example.com",
      is_consultant: true,
      onboarding_completed: true,
      subscription: { plan: "consultant_pro", status: "active", is_entitled: true, features: ["multi_org_dashboard", "advanced_reports", "what_if_simulations"] },
    },
    /** `(request) => undefined | { status, data } | Promise` to override an answer. */
    override: null,
    /** Requests that name an organization, anywhere (path, query or body). */
    naming(organizationId) {
      return this.requests.filter((r) => r.text.includes(organizationId));
    },
  };

  const respond = (url, params = null) => {
    if (url === "/overview") {
      // The whole Visão Geral in one call: an organization with nothing yet (the tests that need more override it).
      return overviewEmpty({ today: orgDayBehindDevice(new Date()), start: params?.date_start, end: params?.date_end, organizationId: params?.organization_id, declaredIncome: ORGS[params?.organization_id]?.monthly_income ? Number(ORGS[params.organization_id].monthly_income.amount) : null });
    }
    if (url === "/users/me") return server.user;
    if (url === "/memberships/my-organizations") {
      const organizations = server.memberships.map(([id, role]) => membership(id, role));
      return { total: organizations.length, organizations };
    }
    const org = /^\/organizations\/([^/]+)$/.exec(url);
    if (org) return ORGS[org[1]];
    if (url === "/tags/catalog") {
      return { categories: [{ id: CATEGORY_ID, system_key: null, label: "Alimentação", icon_key: null, color: null, allowed_transaction_types: ["expense", "income"], is_fallback: false, details: [] }] };
    }
    if (url === "/consultant/quota") return { limit: 10, used: 2, remaining: 8 };
    if (url === "/consultant/clients") return { total: 0, clients: [], health_pending: 0 };
    if (["/accounts", "/credit-cards", "/goals", "/currencies"].includes(url)) {
      if (url === "/credit-cards") return [{ id: 1, public_id: CARD_ID, brand: "Visa", last4: "1234", description: "Cartão", credit_limit: null, due_day: 10, closing_day: 3 }];
      return [];
    }
    return {
      data: [], items: [], accounts: [], budgets: [], series: [], tags: [], tag_types: [], categories: [], alerts: [],
      invoices: [], cards: [], imports: [], total: 0,
      pagination: { total: 0, pages: 0, page: 1, limit: 20, has_next: false, has_prev: false },
    };
  };

  apiClient.defaults.adapter = async (config) => {
    const url = config.url;
    const body = typeof config.data === "string" ? config.data : JSON.stringify(config.data ?? null);
    const request = {
      method: String(config.method).toUpperCase(),
      url,
      params: config.params ?? null,
      text: `${url} ${JSON.stringify(config.params ?? null)} ${body}`,
    };
    server.requests.push(request);
    // The impact preview is not under test here; the drawer copes with it being unavailable.
    const custom = (await server.override?.(request)) ?? (["/financial-impact/simulate", "/budgets/preview-transaction"].includes(url) ? { status: 422, data: { detail: "unavailable" } } : undefined);
    const status = custom?.status ?? 200;
    const data = custom && "data" in custom ? custom.data : respond(url, config.params ?? null);
    const response = { data: structuredClone(data), status, statusText: String(status), headers: {}, config };
    if (status >= 400) throw new AxiosError(`HTTP ${status}`, AxiosError.ERR_BAD_RESPONSE, config, null, response);
    return response;
  };
  return server;
}

export const viewing = (organizationId, extra = {}) => {
  window.sessionStorage.setItem(VIEWED_CLIENT_KEY, JSON.stringify({ organizationId, clientName: "Camila Duarte", origin: "portfolio", ...extra }));
};

export function setWidth(width) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

export async function openApp(path) {
  window.localStorage.setItem("auth_token", "token");
  const history = createMemoryHistory({ initialEntries: [path] });
  finclaRouter.update({ ...finclaRouter.options, history });
  // The router is a module singleton: its location must be this test's BEFORE the first render.
  await finclaRouter.load();
  const view = render(<RouterProvider router={finclaRouter} />);
  await act(async () => {
    await finclaRouter.load();
  });
  return {
    ...view,
    history,
    router: finclaRouter,
    path: () => finclaRouter.state.location.pathname,
    go: (to, extra = {}) => act(async () => { await finclaRouter.navigate({ to, ...extra }); }),
    back: () => act(async () => { history.back(); }),
  };
}
