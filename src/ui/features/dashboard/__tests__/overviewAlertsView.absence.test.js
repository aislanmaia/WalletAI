import { describe, expect, it } from "vitest";
import { moneyRound, moneySigned, moneyText } from "../overviewAlertsView.js";

const unknown = { amount: null, currency: "BRL" };

describe("overviewAlertsView — dinheiro ausente é '—', nunca zero", () => {
  it.each([["moneyText", moneyText], ["moneyRound", moneyRound], ["moneySigned", moneySigned]])("%s com amount null", (_n, fn) => {
    expect(fn(unknown)).toBe("—");
    expect(fn(null)).toBe("—");
  });
  it("zero de verdade continua zero", () => {
    expect(moneyText({ amount: "0.00", currency: "BRL" })).toMatch(/0,00/);
  });
});
