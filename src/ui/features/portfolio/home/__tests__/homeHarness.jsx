import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

import base from "../../../../../api/__fixtures__/investments/investments_portfolio_base.json";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { installHttp, ok } from "../../model/__tests__/portfolioHttpDouble.js";
import { PortfolioHomeScreen } from "../PortfolioHomeScreen.jsx";

export { base };
export const clone = (value) => JSON.parse(JSON.stringify(value));
export const brl = (amount) => ({ amount, currency: "BRL" });

/** The fixture of the "empty" state: what E1 answers for an organization with no investment account (R-V1). */
export const EMPTY = {
  ...clone(base),
  state: "empty",
  totals: null,
  totals_estimated_part: [],
  last_month: null,
  month_in_progress: null,
  year: null,
  new_money_year: null,
  classes_by_currency: [],
  alerts: { active: [], snoozed: { count: 0, next_return_on: null, items: [] } },
  detail_invite: null,
  institutions: [],
  institution_count: 0,
};

/** One currency only: Camila without the Avenue (USD) account. */
export function oneCurrency() {
  const data = clone(base);
  data.totals = { total: brl("103100.95"), by_currency: [brl("103100.95")], consolidation: { target_currency: "BRL", rates: [], unavailable: null } };
  data.classes_by_currency = data.classes_by_currency.filter((c) => c.currency === "BRL");
  data.last_month.by_currency = data.last_month.by_currency.filter((c) => c.currency === "BRL");
  data.year.by_currency = data.year.by_currency.filter((c) => c.currency === "BRL");
  data.new_money_year.by_currency = data.new_money_year.by_currency.filter((c) => c.currency === "BRL");
  data.institutions = data.institutions.filter((i) => i.currency === "BRL");
  data.institution_count = data.institutions.length;
  data.alerts.active = data.alerts.active.filter((a) => a.kind === "maturity");
  return data;
}

/** Two currencies and no dollar quote today (R-G2): no consolidated total. */
export function noQuote() {
  const data = clone(base);
  data.totals = { ...data.totals, total: null, consolidation: { target_currency: "BRL", rates: [], unavailable: "quote_unavailable" } };
  return data;
}

let http;
export const useHttp = () => http;
export const install = (reply, over = []) => {
  http = installHttp([...over, { method: "GET", match: /^\/investments$/, reply: typeof reply === "function" ? reply : () => ok(reply) }]);
  return http;
};

export function setupHarness() {
  beforeEach(() => { clearRequestMemory(); window.localStorage.clear(); });
  afterEach(() => { cleanup(); clearPortfolioNotice(); http?.uninstall(); http = null; clearRequestMemory(); vi.restoreAllMocks(); });
}

export function mount(props = {}) {
  const navigate = vi.fn();
  const view = render(<PortfolioHomeScreen organizationId="org-1" navigate={navigate} {...props} />);
  return { navigate, ...view };
}
