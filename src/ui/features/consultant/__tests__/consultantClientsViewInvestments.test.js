import { describe, expect, it } from "vitest";

import overview from "../../../../api/__fixtures__/investments/consultant_investments.json";
import { SORT_OPTIONS, selectConsultantClients } from "../consultantClientsView.js";
import { withInvestmentTotals } from "../consultantInvestmentsView.js";

const wallet = [
  { organization_id: "<id:6>", client_name: "Eduardo Prado", health: 50, patrimonio: "10.00", currency: "BRL" },
  { organization_id: "<id:4>", client_name: "Diana Rocha", health: 50, patrimonio: "10.00", currency: "BRL" },
  { organization_id: "<id:2>", client_name: "Camila Andrade", health: 50, patrimonio: "10.00", currency: "BRL" },
  { organization_id: "<id:1>", client_name: "Bruno Lima", health: 50, patrimonio: "10.00", currency: "BRL" },
  { organization_id: "<id:outsider>", client_name: "Sem E23", health: 50, patrimonio: "10.00", currency: "BRL" },
];

const order = (clients, dir) => selectConsultantClients(clients, { sortKey: "investments", sortDir: dir }).map((c) => c.client_name.split(" ")[0]);

describe("R-PC11 · ordem 'Investimentos' em Clientes", () => {
  it("SORT_OPTIONS ganha { id: 'investments', label: 'Investimentos' }", () => {
    expect(SORT_OPTIONS).toContainEqual({ id: "investments", label: "Investimentos" });
  });

  it("orders by the consolidated invested total (base currency), desc = biggest first", () => {
    // golden: Camila 112.540,00 > Bruno 48.200,00 > Diana 7.950,00
    expect(order(withInvestmentTotals(wallet, overview), "desc").slice(0, 3)).toEqual(["Camila", "Bruno", "Diana"]);
  });

  it("no investment (state none) and clients missing from E23 go LAST in both directions, never as the smallest", () => {
    const merged = withInvestmentTotals(wallet, overview);
    expect(order(merged, "desc").slice(3).sort()).toEqual(["Eduardo", "Sem"]);
    expect(order(merged, "asc").slice(0, 3)).toEqual(["Diana", "Bruno", "Camila"]);
    expect(order(merged, "asc").slice(3).sort()).toEqual(["Eduardo", "Sem"]);
  });

  it("a client with several currencies and NO quote (total null) is not ranked as zero: it goes last", () => {
    const noQuote = {
      ...overview,
      clients: overview.clients.map((c) =>
        c.client_name.startsWith("Camila") ? { ...c, invested: { ...c.invested, total: null } } : c,
      ),
    };
    expect(order(withInvestmentTotals(wallet, noQuote), "desc").slice(0, 2)).toEqual(["Bruno", "Diana"]);
  });

  it("F46-9: a total with amount null (value unknown) goes last in both directions, never as zero", () => {
    const unknown = {
      ...overview,
      clients: overview.clients.map((c) =>
        c.client_name.startsWith("Camila") ? { ...c, invested: { ...c.invested, total: { amount: null, currency: "BRL" } } } : c,
      ),
    };
    const merged = withInvestmentTotals(wallet, unknown);
    expect(order(merged, "desc").slice(0, 2)).toEqual(["Bruno", "Diana"]);
    expect(order(merged, "asc").slice(0, 2)).toEqual(["Diana", "Bruno"]);
    expect(order(merged, "desc")).toContain("Camila");
    expect(order(merged, "desc").indexOf("Camila")).toBeGreaterThanOrEqual(2);
    expect(order(merged, "asc").indexOf("Camila")).toBeGreaterThanOrEqual(2);
  });

  it("does not mutate the wallet", () => {
    const copy = JSON.parse(JSON.stringify(wallet));
    withInvestmentTotals(wallet, overview);
    expect(wallet).toEqual(copy);
  });
});

describe("search param da ordem em /consultant/clients (F45)", () => {
  it("only the known enum-like sort ids survive; anything else is dropped", async () => {
    const { clientsSortFromSearch } = await import("../consultantClientsView.js");
    expect(clientsSortFromSearch({ sort: "investments" })).toEqual({ sort: "investments" });
    expect(clientsSortFromSearch({ sort: "patrimonio" })).toEqual({ sort: "patrimonio" });
    expect(clientsSortFromSearch({ sort: "nope" })).toEqual({ sort: undefined });
    expect(clientsSortFromSearch({ sort: 5 })).toEqual({ sort: undefined });
    expect(clientsSortFromSearch({})).toEqual({ sort: undefined });
    expect(clientsSortFromSearch(undefined)).toEqual({ sort: undefined });
  });
});
