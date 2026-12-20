import { describe, expect, it } from "vitest";
import { statementFromSituation } from "../overviewStatement.js";
import { expectedSeries } from "../rhythmCurve.js";

const fmt = { money: (v) => (v == null ? "—" : `R$ ${v}`), whole: (v) => `R$ ${Math.abs(v)}` };
const ctx = { fmt, monthName: "dezembro" };
const money = (amount) => ({ amount, currency: "BRL" });

describe("achado 5: ausência não vira zero (frase do topo)", () => {
  it.each(["spending_above_expected", "spending_below_expected"])("%s sem a diferença (null): não escreve a frase", (code) => {
    expect(statementFromSituation({ code, figures: { diff: null } }, ctx)).toBeNull();
    expect(statementFromSituation({ code, figures: {} }, ctx)).toBeNull();
    expect(statementFromSituation({ code, figures: { diff: money(null) } }, ctx)).toBeNull();
  });

  it("com a diferença conhecida (inclusive zero) escreve a frase", () => {
    const s = statementFromSituation({ code: "spending_above_expected", figures: { diff: money("120.00") } }, ctx);
    expect(s.segments.map((x) => x.text).join("")).toContain("R$ 120 a mais");
    expect(statementFromSituation({ code: "spending_below_expected", figures: { diff: money("0.00") } }, ctx)).not.toBeNull();
  });

  it("income_today_cleared_negative sem o valor: não escreve a frase", () => {
    expect(statementFromSituation({ code: "income_today_cleared_negative", figures: { income_today: null } }, ctx)).toBeNull();
  });
});

describe("achado 5: ausência não vira zero (previsto da curva)", () => {
  it("um ponto previsto sem valor (null/vazio) é null, não 0", () => {
    const expected = [{ date: "2026-12-01", value: "100.00" }, { date: "2026-12-02", value: null }, { date: "2026-12-03", value: "" }, { date: "2026-12-04", value: "0.00" }];
    expect(expectedSeries(expected, 4)).toEqual([100, null, null, 0]);
  });
});
