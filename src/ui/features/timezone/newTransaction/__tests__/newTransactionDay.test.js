import { afterEach, describe, expect, it, vi } from "vitest";

import { T08, T22, T_LA, T_TOKYO } from "../../../../time/__tests__/instants.js";
import { userTodayYmd } from "../../../../time/useUserToday.js";
import { todayInZone } from "../../../../time/zonedFormat.js";
import { orgDayHintText, settledSubtext, shouldShowOrgDayHint } from "../newTransactionDay.js";

const SP = "America/Sao_Paulo";
const TOKYO = "Asia/Tokyo";
const LA = "America/Los_Angeles";

afterEach(() => vi.useRealTimers());

// SPEC-telas F-L4 tables: org SP, user Tokyo.
const at = (instant, orgTz, userTz) => ({ orgToday: todayInZone(instant, orgTz), userToday: userTodayYmd({ now: instant, userTimezone: userTz, organizationTimezone: orgTz }) });

describe("shouldShowOrgDayHint (F-L4)", () => {
  it("T22, org SP, user Tokyo, date 13/12, switch on: hint", () => {
    const days = at(T22, SP, TOKYO);
    expect(days).toEqual({ orgToday: "2026-12-12", userToday: "2026-12-13" });
    expect(shouldShowOrgDayHint({ settled: true, method: "pix", date: "2026-12-13", ...days })).toBe(true);
  });
  it("the user is already on 13/12 while the UTC day (the device-clock trap) is still 12/12: hint", () => {
    const instant = new Date("2026-12-12T23:30:00Z");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(instant); // the device clock reads 12/12 in UTC
    const days = at(instant, SP, TOKYO);
    expect(days).toEqual({ orgToday: "2026-12-12", userToday: "2026-12-13" });
    expect(instant.toISOString().slice(0, 10)).toBe("2026-12-12");
    expect(shouldShowOrgDayHint({ settled: true, method: "pix", date: "2026-12-13", ...days })).toBe(true);
  });
  it("T08 (user 12/12 20:00, org 12/12): no hint", () => {
    const days = at(T08, SP, TOKYO);
    expect(shouldShowOrgDayHint({ settled: true, method: "pix", date: "2026-12-12", ...days })).toBe(false);
  });
  it("org Tokyo + user LA at T_LA: user is behind, no hint", () => {
    const days = at(T_LA, TOKYO, LA);
    expect(days.userToday < days.orgToday).toBe(true);
    expect(shouldShowOrgDayHint({ settled: true, method: "pix", date: days.userToday, ...days })).toBe(false);
  });
  it("credit card: no hint", () => {
    expect(shouldShowOrgDayHint({ settled: true, method: "credito", date: "2026-12-13", ...at(T22, SP, TOKYO) })).toBe(false);
  });
  it("switch off: no hint", () => {
    expect(shouldShowOrgDayHint({ settled: false, method: "pix", date: "2026-12-13", ...at(T22, SP, TOKYO) })).toBe(false);
  });
  it("date after the user's today (future paid date): no hint, the subtext explains", () => {
    expect(shouldShowOrgDayHint({ settled: true, method: "pix", date: "2026-12-20", ...at(T22, SP, TOKYO) })).toBe(false);
  });
  it("org today missing: no hint (never a device day)", () => {
    expect(shouldShowOrgDayHint({ settled: true, method: "pix", date: "2026-12-13", orgToday: null, userToday: "2026-12-13" })).toBe(false);
  });
});

describe("settledSubtext (F-L3)", () => {
  it("date after org today: names the day and the organization", () => {
    expect(settledSubtext({ date: "2026-12-13", orgToday: "2026-12-12" })).toBe("Entra no saldo em 13/12 (dia da organização).");
  });
  it("date up to org today: now", () => {
    expect(settledSubtext({ date: "2026-12-12", orgToday: "2026-12-12" })).toBe("Entra no saldo da conta agora.");
    expect(settledSubtext({ date: "2026-12-01", orgToday: "2026-12-12" })).toBe("Entra no saldo da conta agora.");
  });
  it("org today not arrived: neutral, never 'agora'", () => {
    expect(settledSubtext({ date: "2026-12-13", orgToday: null })).toBe("Entra no saldo no dia 13/12.");
  });
});

describe("orgDayHintText (§2.6)", () => {
  it("fills the four placeholders from the foundation formatters", () => {
    expect(orgDayHintText({ userToday: "2026-12-13", orgToday: "2026-12-12", orgTimezone: SP, date: "2026-12-13", now: T22 }))
      .toBe("Para você já é 13/12. Na organização ainda é 12/12 (Brasília, 22:00): o valor entra no saldo quando chegar 13/12 lá.");
  });
  it("no valid organization zone: no text", () => {
    expect(orgDayHintText({ userToday: "2026-12-13", orgToday: "2026-12-12", orgTimezone: null, date: "2026-12-13", now: T22 })).toBeNull();
  });
});
