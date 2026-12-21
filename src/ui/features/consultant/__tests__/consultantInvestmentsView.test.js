import { describe, expect, it } from "vitest";

import overview from "../../../../api/__fixtures__/investments/consultant_investments.json";
import {
  PANEL_ROW_LIMIT,
  baseInvestedView,
  baseMaturitiesView,
  baseMobileSummary,
  baseStaleView,
  clientConferenceView,
  clientInvestedView,
  clientMaturityView,
  clientRowLabel,
  panelRows,
} from "../consultantInvestmentsView.js";

// Intl writes "R$ 1,00" with U+00A0; compare with a plain space.
const t = (s) => (s == null ? s : s.replace(/ /g, " "));
const byName = (name) => overview.clients.find((c) => c.client_name.startsWith(name));
const money = (amount, currency = "BRL") => ({ amount, currency });
const agg = (by_currency) => ({ total: null, by_currency, consolidation: { target_currency: "BRL", rates: [], unavailable: "quote_unavailable" } });

describe("R-PC2 · base invested (never sums currencies)", () => {
  it("shows the first currency big and the others as '+ US$ …' with 'k de n clientes informaram' (golden: R$ 159.250,95 + US$ 1.741,20 · 3 de 4)", () => {
    const v = baseInvestedView(overview.base);
    expect(t(v.value)).toBe("R$ 159.250,95");
    expect(t(v.support)).toBe("+ US$ 1.741,20 · 3 de 4 clientes informaram");
  });

  it("two currencies WITHOUT a quote stay two figures: the consolidated total is not invented", () => {
    const base = { ...overview.base, invested: agg([money("100.00"), money("50.00", "USD")]) };
    const v = baseInvestedView(base);
    expect(t(v.value)).toBe("R$ 100,00");
    expect(t(v.support)).toContain("+ US$ 50,00");
  });

  it("single currency: no '+' part", () => {
    const base = { ...overview.base, invested: agg([money("100.00")]) };
    expect(t(baseInvestedView(base).support)).toBe("3 de 4 clientes informaram");
  });

  it("nobody informed: value is '—' (never R$ 0,00) and support is '0 de {n} clientes informaram'", () => {
    const base = { ...overview.base, invested: agg([]), informed_clients: 0 };
    const v = baseInvestedView(base);
    expect(v.value).toBe("—");
    expect(v.support).toBe("0 de 4 clientes informaram");
  });
});

describe("base · sem atualizar and vencem em 30 dias", () => {
  it("2 clients without update", () => {
    expect(baseStaleView(overview.base)).toEqual({ value: "2 clientes", support: "uma instituição ou mais passou um mês sem conferir" });
  });
  it("0 clients is a known count, written '0 clientes'", () => {
    expect(baseStaleView({ ...overview.base, stale_clients: 0 }).value).toBe("0 clientes");
  });
  it("golden: 2 investimentos · R$ 46.180,42 · Bruno em 28/12, Camila em 09/01", () => {
    const v = baseMaturitiesView(overview.base);
    expect(v.value).toBe("2 investimentos");
    expect(t(v.support)).toBe("R$ 46.180,42 · Bruno em 28/12, Camila em 09/01");
  });
  it("maturity in two currencies is written per currency, never summed", () => {
    const m = { ...overview.base.maturities_30d, count: 2, amount: agg([money("100.00"), money("20.00", "USD")]) };
    expect(t(baseMaturitiesView({ ...overview.base, maturities_30d: m }).support)).toMatch(/^R\$ 100,00 \+ US\$ 20,00 · /);
  });
  it("zero maturities: '0 investimentos' and support '—'", () => {
    const m = { count: 0, amount: agg([]), items: [] };
    expect(baseMaturitiesView({ ...overview.base, maturities_30d: m })).toEqual({ value: "0 investimentos", support: "—" });
  });
  it("more than 3 names: first 3 and '+ n' (Q-B12-7)", () => {
    const item = (n, d) => ({ organization_id: n, client_name: `${n} Silva`, position_name: "X", maturity_on: `2027-01-${d}`, value: money("1.00") });
    const m = { count: 5, amount: agg([money("5.00")]), items: [item("Ana", "01"), item("Bia", "02"), item("Caio", "03"), item("Davi", "04"), item("Eva", "05")] };
    expect(t(baseMaturitiesView({ ...overview.base, maturities_30d: m }).support)).toBe("R$ 5,00 · Ana em 01/01, Bia em 02/01, Caio em 03/01 + 2");
  });
});

describe("R-PC1 · client invested", () => {
  it("Camila: R$ 103.100,95 and 2nd line + US$ 1.741,20", () => {
    const v = clientInvestedView(byName("Camila"));
    expect(t(v.primary)).toBe("R$ 103.100,95");
    expect(v.others.map(t)).toEqual(["+ US$ 1.741,20"]);
  });
  it("Eduardo (no investment): '—', never R$ 0,00", () => {
    expect(clientInvestedView(byName("Eduardo"))).toEqual({ primary: "—", others: [] });
  });
  it("active client with empty by_currency is '—' too", () => {
    expect(clientInvestedView({ ...byName("Bruno"), invested: agg([]) }).primary).toBe("—");
  });
});

describe("R-PC4 · conference text", () => {
  it("(a) Camila: tag + 'Avenue desde 31/10 · 4 de 5 em dia'", () => {
    expect(clientConferenceView(byName("Camila"))).toEqual({ stale: true, text: "Avenue desde 31/10 · 4 de 5 em dia" });
  });
  it("(b) Diana: all stale and only 1: 'desde 30/09 · 1 instituição'", () => {
    expect(clientConferenceView(byName("Diana"))).toEqual({ stale: true, text: "desde 30/09 · 1 instituição" });
  });
  it("(c) Bruno: no tag, '3 de 3 conferidas em 30/11'", () => {
    expect(clientConferenceView(byName("Bruno"))).toEqual({ stale: false, text: "3 de 3 conferidas em 30/11" });
  });
  it("(c) different dates (all_checked_on null): '{t} de {t} em dia'", () => {
    expect(clientConferenceView({ ...byName("Bruno"), all_checked_on: null })).toEqual({ stale: false, text: "3 de 3 em dia" });
  });
  it("(d) Eduardo: 'nenhum investimento informado', no tag", () => {
    expect(clientConferenceView(byName("Eduardo"))).toEqual({ stale: false, text: "nenhum investimento informado", empty: true });
  });
  it("2+ stale (Q-B12-3): '{n} instituições desde {oldest} · {k} de {t} em dia'", () => {
    const c = {
      ...byName("Camila"),
      institutions_up_to_date: 3,
      stale: [
        { account_id: "a", name: "Avenue", last_checked_on: "2026-10-31" },
        { account_id: "b", name: "Rico", last_checked_on: "2026-09-12" },
      ],
    };
    expect(clientConferenceView(c)).toEqual({ stale: true, text: "2 instituições desde 12/09 · 3 de 5 em dia" });
  });
});

describe("F46-1 · conference never claims 'em dia' for an institution that was not checked", () => {
  it("3 institutions, 2 up to date, none stale, never all checked: '2 de 3 em dia', not '3 de 3'", () => {
    const c = { ...byName("Bruno"), institutions_total: 3, institutions_up_to_date: 2, stale: [], all_checked_on: null };
    expect(clientConferenceView(c)).toEqual({ stale: false, text: "2 de 3 em dia" });
  });
  it("one never-checked institution: '0 de 1 em dia'", () => {
    const c = { ...byName("Bruno"), institutions_total: 1, institutions_up_to_date: 0, stale: [], all_checked_on: null };
    expect(clientConferenceView(c).text).toBe("0 de 1 em dia");
  });
});

describe("null dates never print 'null'", () => {
  it("stale entry without last_checked_on", () => {
    const c = { ...byName("Camila"), stale: [{ account_id: "a", name: "Avenue", last_checked_on: null }] };
    expect(clientConferenceView(c).text).not.toMatch(/null/);
    expect(clientConferenceView(c).text).toBe("Avenue desde — · 4 de 5 em dia");
  });
  it("maturity with more_count and no maturity_on", () => {
    const c = byName("Camila");
    const v = clientMaturityView({ ...c, next_maturity: { ...c.next_maturity, maturity_on: null, more_count: 1 } });
    expect(v.text).not.toMatch(/null/);
    expect(v.text).toBe("CDB XP 110% do CDI em — + 1");
  });
  it("base maturities item without maturity_on", () => {
    const base = { ...overview.base, maturities_30d: { ...overview.base.maturities_30d, items: overview.base.maturities_30d.items.map((i) => ({ ...i, maturity_on: null })) } };
    expect(baseMaturitiesView(base).support).not.toMatch(/null/);
  });
});

describe("R-PC8 · maturity of a client", () => {
  const withDays = (days_left) => ({ ...byName("Camila"), next_maturity: { ...byName("Camila").next_maturity, days_left, more_count: 0 } });
  it("T1: 0 days is 'vence hoje', 1 day is 'vence amanhã', 2+ is 'vence em N dias'", () => {
    expect(clientMaturityView(withDays(0)).tag).toBe("vence hoje");
    expect(clientMaturityView(withDays(1)).tag).toBe("vence amanhã");
    expect(clientMaturityView(withDays(2)).tag).toBe("vence em 2 dias");
  });
  it("the screen-reader label carries the same wording", () => {
    expect(clientRowLabel(withDays(1))).toContain("vence amanhã");
    expect(clientRowLabel(withDays(1))).not.toMatch(/1 dias/);
    expect(clientRowLabel(withDays(0))).toContain("vence hoje");
  });
  it("Camila: 'vence em 25 dias' + 'CDB XP 110% do CDI · R$ 34.180,42'", () => {
    const v = clientMaturityView(byName("Camila"));
    expect(v.tag).toBe("vence em 25 dias");
    expect(t(v.text)).toBe("CDB XP 110% do CDI · R$ 34.180,42");
  });
  it("2+ maturities (F45 more_count): '{investimento} em {dd/mm} + {n}' (T17)", () => {
    const c = byName("Camila");
    const v = clientMaturityView({ ...c, next_maturity: { ...c.next_maturity, more_count: 1 } });
    expect(v.tag).toBe("vence em 25 dias");
    expect(t(v.text)).toBe("CDB XP 110% do CDI em 09/01 + 1");
  });
  it("more_count 0 or missing keeps 'name · value'", () => {
    const c = byName("Camila");
    expect(t(clientMaturityView({ ...c, next_maturity: { ...c.next_maturity, more_count: 0 } }).text)).toBe("CDB XP 110% do CDI · R$ 34.180,42");
    const { more_count, ...old } = c.next_maturity;
    expect(t(clientMaturityView({ ...c, next_maturity: old }).text)).toBe("CDB XP 110% do CDI · R$ 34.180,42");
  });
  it("no maturity: null (the screen writes '—')", () => {
    expect(clientMaturityView(byName("Diana"))).toBeNull();
  });
});

describe("R-PC5/R-K7 · the screen does not reorder; 5 rows before 'Ver todos'", () => {
  it("keeps the server order (Camila, Diana, Bruno, Eduardo)", () => {
    expect(panelRows(overview.clients).map((c) => c.client_name.split(" ")[0])).toEqual(["Camila", "Diana", "Bruno", "Eduardo"]);
  });
  it("shows at most 5, in the order received", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ ...byName("Bruno"), organization_id: `o${i}` }));
    expect(PANEL_ROW_LIMIT).toBe(5);
    expect(panelRows(many).map((c) => c.organization_id)).toEqual(["o0", "o1", "o2", "o3", "o4"]);
  });
});

describe("PC-M5 · phone summary", () => {
  it("golden: 'R$ 159.250,95' / '+ US$ 1.741,20 · 2 sem atualizar · 2 vencem em 30 dias'", () => {
    const v = baseMobileSummary(overview.base);
    expect(t(v.value)).toBe("R$ 159.250,95");
    expect(t(v.support)).toBe("+ US$ 1.741,20 · 2 sem atualizar · 2 vencem em 30 dias");
  });
  it("nobody informed: '—' and the known counts, with '0 de n clientes informaram' up front", () => {
    const base = { ...overview.base, invested: agg([]), informed_clients: 0, stale_clients: 0, maturities_30d: { count: 0, amount: agg([]), items: [] } };
    const v = baseMobileSummary(base);
    expect(v.value).toBe("—");
    expect(v.support).toBe("0 de 4 clientes informaram · 0 sem atualizar · 0 vencem em 30 dias");
  });
});

describe("F46-9 · a currency with an unknown amount is '—', never zero, never 'null'", () => {
  const partial = { total: null, by_currency: [{ amount: null, currency: "BRL" }, { amount: "1741.20", currency: "USD" }], consolidation: { target_currency: "BRL", rates: [], unavailable: "value_unknown" } };
  const bad = /null|R\$\s?0,00/;

  it("base invested: the unknown primary currency is '—' and the known one still shows", () => {
    const v = baseInvestedView({ ...overview.base, invested: partial });
    expect(v.value).toBe("—");
    expect(t(v.support)).toContain("+ US$ 1.741,20");
    expect(`${v.value} ${v.support}`).not.toMatch(bad);
  });
  it("base invested: an unknown secondary currency is '+ —'", () => {
    const v = baseInvestedView({ ...overview.base, invested: { ...partial, by_currency: [partial.by_currency[1], partial.by_currency[0]] } });
    expect(t(v.value)).toBe("US$ 1.741,20");
    expect(v.support).toContain("+ —");
    expect(v.support).not.toMatch(bad);
  });
  it("client row: same rule for primary and others", () => {
    const v = clientInvestedView({ ...byName("Camila"), invested: partial });
    expect(v.primary).toBe("—");
    expect(v.others.map(t)).toEqual(["+ US$ 1.741,20"]);
  });
  it("maturities of the base: the partial amount keeps the known currency and dashes the unknown one", () => {
    const base = { ...overview.base, maturities_30d: { ...overview.base.maturities_30d, amount: partial } };
    const s = t(baseMaturitiesView(base).support);
    expect(s).toContain("— + US$ 1.741,20");
    expect(s).not.toMatch(bad);
  });
  it("next maturity with unknown value: '—', not 'R$ 0,00'", () => {
    const c = byName("Camila");
    const v = clientMaturityView({ ...c, next_maturity: { ...c.next_maturity, more_count: 0, value: { amount: null, currency: "BRL" } } });
    expect(v.text).toBe("CDB XP 110% do CDI · —");
  });
  it("mobile summary never prints null", () => {
    expect(baseMobileSummary({ ...overview.base, invested: partial }).support).not.toMatch(bad);
  });
});
