/** @vitest-environment jsdom */
/**
 * E23 `GET /v1/consultant/investments` (SPEC-servidor §4.4) pinned to `consultant_investments.json`.
 *
 * `consultant_investments.json` is a byte copy of the server's real fixture
 * (`fincla-api` tests/contract_fixtures/investments/consultant_investments.json, C7 #739 @98224813).
 * This test asserts the SHAPE of the contract (keys and types), never the persona numbers.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import fixture from "../__fixtures__/investments/consultant_investments.json";
import { getInvestmentsOverview } from "../consultant";

const BASE_KEYS = ["informed_clients", "invested", "maturities_30d", "stale_clients", "total_clients"];
const MATURITIES_KEYS = ["amount", "count", "items"];
const MATURITY_ITEM_KEYS = ["client_name", "maturity_on", "organization_id", "position_name", "value"];
const CLIENT_KEYS = [
  "all_checked_on", "attention_score", "client_name", "institutions_total", "institutions_up_to_date",
  "invested", "next_maturity", "organization_id", "stale", "state",
];
const NEXT_MATURITY_KEYS = ["days_left", "maturity_on", "more_count", "position_name", "value"]; // more_count: F45 (other maturities in 30 days)
const STALE_KEYS = ["account_id", "last_checked_on", "name"];
const AGGREGATED_KEYS = ["by_currency", "consolidation", "total"];

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const keys = (o) => Object.keys(o).sort();
const isMoney = (m) => keys(m).join() === "amount,currency" && typeof m.amount === "string" && /^-?\d+\.\d{2}$/.test(m.amount);

describe("E23 consultant investments contract", () => {
  it("the fixture has the keys the SPEC names", () => {
    expect(keys(fixture)).toEqual(["base", "clients"]);
    expect(keys(fixture.base)).toEqual(BASE_KEYS);
    expect(keys(fixture.base.maturities_30d)).toEqual(MATURITIES_KEYS);
    for (const item of fixture.base.maturities_30d.items) expect(keys(item)).toEqual(MATURITY_ITEM_KEYS);
    expect(keys(fixture.base.invested)).toEqual(AGGREGATED_KEYS);
    expect(keys(fixture.base.maturities_30d.amount)).toEqual(AGGREGATED_KEYS);
    for (const c of fixture.clients) {
      expect(keys(c)).toEqual(CLIENT_KEYS);
      expect(["active", "none"]).toContain(c.state);
      if (c.invested) expect(keys(c.invested)).toEqual(AGGREGATED_KEYS);
      if (c.next_maturity) {
        expect(keys(c.next_maturity)).toEqual(NEXT_MATURITY_KEYS);
        expect(Number.isInteger(c.next_maturity.more_count)).toBe(true);
      }
      for (const s of c.stale) expect(keys(s)).toEqual(STALE_KEYS);
    }
  });

  it("money is {amount: decimal string, currency} everywhere", () => {
    for (const m of fixture.base.invested.by_currency) expect(isMoney(m)).toBe(true);
    for (const c of fixture.clients) for (const m of c.invested?.by_currency ?? []) expect(isMoney(m)).toBe(true);
  });

  it("getInvestmentsOverview hits /consultant/investments and hands the body over untouched (money stays labelled)", async () => {
    let path = null;
    server.use(http.get("*/v1/consultant/investments", ({ request }) => {
      path = new URL(request.url).pathname;
      return HttpResponse.json(fixture);
    }));
    const data = await getInvestmentsOverview();
    expect(path).toBe("/v1/consultant/investments");
    expect(data).toEqual(fixture);
    expect(data.base.invested.by_currency[0]).toEqual({ amount: "159250.95", currency: "BRL" });
  });
});
