import { describe, expect, it } from "vitest";

import { T22, T_LA, T_TOKYO } from "./instants.js";
import { formatCivilDay, formatDayMonth, formatHour, formatWeekday, shortZoneName, todayInZone } from "../zonedFormat.js";

describe("F-F1 formatHour", () => {
  it("formats the wall-clock hour in the zone", () => {
    expect(formatHour(T22, "America/Sao_Paulo")).toBe("22:00");
    expect(formatHour(T22, "Asia/Tokyo")).toBe("10:00");
    expect(formatHour(T22, "America/New_York")).toBe("20:00");
  });
  it("renders midnight as 00:00, never 24:00", () => {
    // T_TOKYO = 00:00 of the 13th in Tokyo
    expect(formatHour(T_TOKYO, "Asia/Tokyo")).toBe("00:00");
  });
  it("returns null for an unknown zone or an invalid instant", () => {
    expect(formatHour(T22, "Mars/Olympus")).toBeNull();
    expect(formatHour("not a date", "America/Sao_Paulo")).toBeNull();
  });
});

describe("F-F2 formatWeekday", () => {
  it("drops the trailing dot of the short weekday", () => {
    expect(formatWeekday(T22, "America/Sao_Paulo")).toBe("sáb");
    expect(formatWeekday(T22, "Asia/Tokyo")).toBe("dom");
  });
  it("reads a civil day without a zone", () => {
    expect(formatWeekday("2026-12-12")).toBe("sáb");
  });
});

describe("F-F3 formatDayMonth", () => {
  it("formats dd/mm in the zone", () => {
    expect(formatDayMonth(T_TOKYO, "Asia/Tokyo")).toBe("13/12");
    expect(formatDayMonth(T_TOKYO, "America/Sao_Paulo")).toBe("12/12");
  });
  it("turns the year differently per zone", () => {
    const instant = new Date("2027-01-01T02:30:00Z"); // 2026-12-31 23:30 in São Paulo
    expect(formatDayMonth(instant, "America/Sao_Paulo")).toBe("31/12");
    expect(formatDayMonth(instant, "Europe/Lisbon")).toBe("01/01");
  });
});

describe("F-F4 formatCivilDay", () => {
  it("formats a civil day as `sáb, 12/12`", () => {
    expect(formatCivilDay("2026-12-12")).toBe("sáb, 12/12");
    expect(formatCivilDay("2026-12-13")).toBe("dom, 13/12");
  });
  it("does not move a day back when the device zone is behind UTC", () => {
    const original = process.env.TZ;
    process.env.TZ = "Pacific/Honolulu"; // UTC-10
    try {
      expect(formatCivilDay("2026-12-12")).toBe("sáb, 12/12");
      expect(formatCivilDay("2027-01-01")).toBe("sex, 01/01");
    } finally {
      process.env.TZ = original;
    }
  });
  it("returns null for an impossible or malformed day", () => {
    expect(formatCivilDay("2026-02-30")).toBeNull();
    expect(formatCivilDay("12/12/2026")).toBeNull();
    expect(formatCivilDay(null)).toBeNull();
  });
});

describe("F-F5 todayInZone", () => {
  it("returns the civil day the instant falls on in the zone", () => {
    expect(todayInZone(T_LA, "America/Los_Angeles")).toBe("2026-12-12");
    expect(todayInZone(T_LA, "America/Sao_Paulo")).toBe("2026-12-13");
    expect(todayInZone(T22, "America/Sao_Paulo")).toBe("2026-12-12");
    expect(todayInZone(T22, "Asia/Tokyo")).toBe("2026-12-13");
  });
  it("returns null for an unknown zone", () => {
    expect(todayInZone(T22, "-03:00")).toBeNull();
  });
});

describe("F-F6 daylight saving", () => {
  it("shifts New York at 2027-03-14 07:00Z", () => {
    expect(formatHour(new Date("2027-03-14T06:59:00Z"), "America/New_York")).toBe("01:59");
    expect(formatHour(new Date("2027-03-14T07:00:00Z"), "America/New_York")).toBe("03:00");
  });
  it("repeats 01:30 on 2026-11-01", () => {
    expect(formatHour(new Date("2026-11-01T05:30:00Z"), "America/New_York")).toBe("01:30");
    expect(formatHour(new Date("2026-11-01T06:30:00Z"), "America/New_York")).toBe("01:30");
  });
});

describe("F-F8 shortZoneName", () => {
  it("uses the catalog short name", () => {
    expect(shortZoneName("America/Sao_Paulo")).toBe("Brasília");
    expect(shortZoneName("Asia/Tokyo")).toBe("Tóquio");
  });
  it("falls back to the last segment with spaces", () => {
    expect(shortZoneName("America/Araguaina")).toBe("Araguaina");
    expect(shortZoneName("America/Port_of_Spain")).toBe("Port of Spain");
    expect(shortZoneName("UTC")).toBe("UTC");
  });
});

describe("offsets are not zones (F-Z8, R-O1)", () => {
  it("rejects `-03:00` and abbreviations", async () => {
    const { isValidTimeZone } = await import("../zonedFormat.js");
    expect(isValidTimeZone("-03:00")).toBe(false);
    expect(isValidTimeZone("BRT")).toBe(false);
    expect(isValidTimeZone("America/Sao_Paulo")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
  });
});
