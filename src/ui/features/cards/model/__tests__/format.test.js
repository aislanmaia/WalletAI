import { describe, it, expect } from "vitest";
import {
  ABSENT, toCents, currencyOf, fmtCents, fmtSignedCents, fmtPercent1, parseYmd, daysBetween, addDays, ddmm,
  monthName, monthShort, shortMonthYear, addMonths, compareInvoice, daysInMonth, plural, capitalize,
} from "../format.js";

describe("toCents", () => {
  it("reads canonical money, number and string without float drift", () => {
    expect(toCents({ amount: "7260.87", currency: "BRL" })).toBe(726087);
    expect(toCents(7260.87)).toBe(726087);
    expect(toCents("1638.25")).toBe(163825);
    expect(toCents("312.40")).toBe(31240);
    expect(toCents("2467.49")).toBe(246749);
    expect(toCents(0)).toBe(0);
    expect(toCents("0.00")).toBe(0);
    expect(toCents(-12.3)).toBe(-1230);
  });
  it("absence is null, never 0", () => {
    for (const v of [null, undefined, "", "  ", NaN, "abc", { amount: null, currency: "BRL" }, {}]) expect(toCents(v)).toBeNull();
  });
});

describe("currencyOf / fmtCents", () => {
  it("prefers the money's own currency, then the fallback, never BRL", () => {
    expect(currencyOf({ amount: "1", currency: "USD" }, "BRL")).toBe("USD");
    expect(currencyOf(5, "EUR")).toBe("EUR");
    expect(currencyOf(5)).toBeNull();
  });
  it("formats cents in the card currency and null as a dash", () => {
    expect(fmtCents(73913, "BRL")).toBe("R$ 739,13");
    expect(fmtCents(31240, "USD")).toBe("US$ 312,40");
    expect(fmtCents(0, "BRL")).toBe("R$ 0,00");
    expect(fmtCents(null, "BRL")).toBe(ABSENT);
    expect(fmtCents(100, null)).toBe(ABSENT);
  });
  it("signed", () => {
    expect(fmtSignedCents(47395, "BRL")).toBe("+R$ 473,95");
    expect(fmtSignedCents(-47395, "BRL")).toBe("−R$ 473,95");
    expect(fmtSignedCents(null, "BRL")).toBe(ABSENT);
  });
  it("percent with one decimal", () => {
    expect(fmtPercent1(40.7)).toBe("40,7");
    expect(fmtPercent1(23.56)).toBe("23,6");
    expect(fmtPercent1(12.5)).toBe("12,5");
    expect(fmtPercent1(null)).toBe(ABSENT);
  });
});

describe("local dates", () => {
  it("parses and diffs", () => {
    expect(parseYmd("2026-11-30")).toEqual({ y: 2026, m: 11, d: 30 });
    expect(parseYmd("nope")).toBeNull();
    expect(daysBetween("2026-11-27", "2026-11-30")).toBe(3);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetween(null, "2026-11-30")).toBeNull();
  });
  it("adds days across month and year", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("ddmm and month names", () => {
    expect(ddmm("2026-12-07")).toBe("07/12");
    expect(ddmm(null)).toBe(ABSENT);
    expect(monthName(11)).toBe("novembro");
    expect(monthShort(11)).toBe("nov");
    expect(shortMonthYear({ year: 2027, month: 7 })).toBe("jul/27");
    expect(daysInMonth(2027, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
  });
  it("invoice month arithmetic", () => {
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(addMonths({ year: 2026, month: 11 }, 7)).toEqual({ year: 2027, month: 6 });
    expect(compareInvoice({ year: 2026, month: 12 }, { year: 2027, month: 1 })).toBeLessThan(0);
  });
  it("small helpers", () => {
    expect(plural(1, "fatura", "faturas")).toBe("1 fatura");
    expect(plural(3, "fatura", "faturas")).toBe("3 faturas");
    expect(capitalize("elo")).toBe("Elo");
  });
});
