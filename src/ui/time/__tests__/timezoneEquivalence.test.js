import { describe, expect, it } from "vitest";

import { areEquivalentZones } from "../timezoneEquivalence.js";

const FROM = new Date("2026-12-12T11:00:00Z");

describe("F-Z5 areEquivalentZones", () => {
  it("treats zones with the same offset all year as equivalent", () => {
    expect(areEquivalentZones("America/Fortaleza", "America/Sao_Paulo", FROM)).toBe(true);
    expect(areEquivalentZones("Asia/Calcutta", "Asia/Kolkata", FROM)).toBe(true);
    expect(areEquivalentZones("Europe/Lisbon", "Europe/London", FROM)).toBe(true);
  });
  it("tells apart zones that differ at any point of the year", () => {
    expect(areEquivalentZones("America/Sao_Paulo", "America/Manaus", FROM)).toBe(false);
    expect(areEquivalentZones("America/New_York", "Europe/London", FROM)).toBe(false);
  });
  it("is not decided by the current offset alone", () => {
    // In December Lisbon and Abidjan are both UTC+0; in summer Lisbon is UTC+1.
    expect(areEquivalentZones("Europe/Lisbon", "Africa/Abidjan", FROM)).toBe(false);
  });
  it("is symmetric and reflexive, and false for unknown ids", () => {
    expect(areEquivalentZones("America/Manaus", "America/Sao_Paulo", FROM)).toBe(areEquivalentZones("America/Sao_Paulo", "America/Manaus", FROM));
    expect(areEquivalentZones("Asia/Tokyo", "Asia/Tokyo", FROM)).toBe(true);
    expect(areEquivalentZones("Mars/Olympus", "America/Sao_Paulo", FROM)).toBe(false);
    expect(areEquivalentZones(null, "America/Sao_Paulo", FROM)).toBe(false);
  });
});
