import { describe, expect, it } from "vitest";

import { DEVICE_GROUP_LABEL, REGION_ORDER, SUPPORT_TEXT, TIMEZONE_CATALOG, deviceTimezone, groupTimezones } from "../timezoneCatalog.js";

const NOW = new Date("2026-12-12T11:00:00Z");
const labels = (groups) => groups.map((group) => group.label);
const ids = (groups) => groups.flatMap((group) => group.zones.map((zone) => zone.id));
const groupOf = (groups, label) => groups.find((item) => item.label === label);

describe("F-Z1 catalog", () => {
  it("has the Brazilian zones, canonical ids and Tokyo as specified", () => {
    const byId = Object.fromEntries(TIMEZONE_CATALOG.map((zone) => [zone.id, zone]));
    expect(byId["America/Sao_Paulo"]).toMatchObject({ short: "Brasília", label: "Brasília, São Paulo, Belo Horizonte" });
    expect(byId["America/Fortaleza"].label).toBe("Fortaleza, Recife, Salvador");
    expect(byId["America/Cuiaba"].label).toBe("Cuiabá, Campo Grande");
    expect(byId["America/Noronha"].label).toBe("Fernando de Noronha");
    expect(byId["America/New_York"].label).toBe("Nova York, Miami");
    expect(byId["Asia/Tokyo"]).toMatchObject({ short: "Tóquio", label: "Tóquio", country: "Japão" });
    expect(byId.UTC).toBeDefined();
  });
  it("has no duplicate ids and only valid IANA ids", () => {
    const all = TIMEZONE_CATALOG.map((zone) => zone.id);
    expect(new Set(all).size).toBe(all.length);
    for (const id of all) expect(() => new Intl.DateTimeFormat("en", { timeZone: id })).not.toThrow();
  });
});

describe("F-Z2 groups", () => {
  it("lists regions in the fixed order, Brazil first, no 'Outros fusos' without a query", () => {
    const groups = groupTimezones({ deviceZone: null, selectedZone: "America/Sao_Paulo", query: "", now: NOW });
    expect(labels(groups)).toEqual(REGION_ORDER.slice(1));
    expect(groupOf(groups, "América do Sul").zones.slice(0, 3).map((zone) => zone.id)).toEqual(["America/Sao_Paulo", "America/Fortaleza", "America/Belem"]);
  });
});

describe("F-Z3 device zone", () => {
  it("shows the device zone only in its own group, out of the region group", () => {
    const groups = groupTimezones({ deviceZone: "America/New_York", selectedZone: "America/Sao_Paulo", query: "", now: NOW });
    expect(groups[0].label).toBe(DEVICE_GROUP_LABEL);
    expect(groups[0].zones.map((zone) => zone.id)).toEqual(["America/New_York"]);
    expect(groupOf(groups, "América do Norte").zones.map((zone) => zone.id)).not.toContain("America/New_York");
    expect(groupOf(groups, "América do Norte").zones[0].id).toBe("America/Chicago");
    expect(ids(groups).filter((id) => id === "America/New_York")).toHaveLength(1);
  });
  it("keeps a device zone that is outside the catalog, named by F-F8", () => {
    const groups = groupTimezones({ deviceZone: "America/Araguaina", selectedZone: "America/Sao_Paulo", query: "", now: NOW });
    expect(groups[0]).toMatchObject({ label: DEVICE_GROUP_LABEL });
    expect(groups[0].zones[0]).toMatchObject({ id: "America/Araguaina", short: "Araguaina" });
  });
  it("has no device group when the device zone is missing or invalid", () => {
    expect(labels(groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "", now: NOW }))).not.toContain(DEVICE_GROUP_LABEL);
    expect(labels(groupTimezones({ deviceZone: "-03:00", selectedZone: "UTC", query: "", now: NOW }))).not.toContain(DEVICE_GROUP_LABEL);
  });
});

describe("F-Z4 current outside the catalog", () => {
  it("opens an 'Atual' group on top", () => {
    const groups = groupTimezones({ deviceZone: "America/New_York", selectedZone: "Africa/Bissau", query: "", now: NOW });
    expect(groups[0]).toMatchObject({ label: "Atual" });
    expect(groups[0].zones[0]).toMatchObject({ id: "Africa/Bissau", short: "Bissau" });
  });
  it("does not open it when the selection is the device zone or in the catalog", () => {
    expect(labels(groupTimezones({ deviceZone: "Africa/Bissau", selectedZone: "Africa/Bissau", query: "", now: NOW }))).not.toContain("Atual");
    expect(labels(groupTimezones({ deviceZone: null, selectedZone: "Asia/Tokyo", query: "", now: NOW }))).not.toContain("Atual");
  });
});

describe("F-Z6 search", () => {
  it("ignores case and accents and matches the label", () => {
    const groups = groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "sao paulo", now: NOW });
    expect(groups.map((item) => item.label)).toEqual(["América do Sul"]);
    expect(ids(groups)).toEqual(["America/Sao_Paulo"]);
  });
  it("matches the country", () => {
    expect(ids(groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "japao", now: NOW }))).toEqual(["Asia/Tokyo"]);
  });
  it("matches the id with / and _ as spaces", () => {
    expect(ids(groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "los angeles", now: NOW }))).toContain("America/Los_Angeles");
    expect(ids(groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "america sao", now: NOW }))).toEqual(["America/Sao_Paulo"]);
  });
  it("shows Kolkata exactly once, even with the alias in the platform list", () => {
    const groups = groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "kolkata", now: NOW });
    expect(ids(groups).filter((id) => /Kolkata|Calcutta/.test(id))).toEqual(["Asia/Kolkata"]);
    expect(groups[0].zones[0].short).toBe("Índia");
  });
  it("adds 'Outros fusos' with 2+ letters, skipping the catalog and aliases of it", () => {
    const groups = groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "kabul", now: NOW });
    expect(groupOf(groups, "Outros fusos").zones.map((zone) => zone.id)).toEqual(["Asia/Kabul"]);
    const calcutta = groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "calcutta", now: NOW });
    expect(ids(calcutta)).not.toContain("Asia/Calcutta");
  });
  it("keeps 'Outros fusos' out of a one-letter query, and drops empty groups", () => {
    const groups = groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "q", now: NOW });
    expect(labels(groups)).not.toContain("Outros fusos");
    expect(groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "zzzzzz", now: NOW })).toEqual([]);
  });
  it("only ever returns IANA ids (F-Z8)", () => {
    const all = ids(groupTimezones({ deviceZone: "America/New_York", selectedZone: "Africa/Bissau", query: "a", now: NOW }));
    for (const id of all) expect(id).toMatch(/^[A-Za-z]+(\/[A-Za-z_]+)*$/);
  });
});

describe("deviceTimezone", () => {
  it("returns a valid id or null", () => {
    const id = deviceTimezone();
    expect(id === null || typeof id === "string").toBe(true);
  });
});

describe("F-S9 support text", () => {
  const plain = (parts) => parts.map((part) => part.text).join("");
  it("has the copy of each context", () => {
    expect(plain(SUPPORT_TEXT.onboarding)).toBe("Ele define o \"hoje\" e o saldo do seu Fincla. Dá para mudar depois em Perfil.");
    expect(plain(SUPPORT_TEXT.organization)).toBe("Ele define o \"hoje\" e o saldo do seu Fincla.");
    expect(plain(SUPPORT_TEXT.user)).toBe("Usado na data sugerida quando você lança algo e na hora dos seus avisos.");
    expect(SUPPORT_TEXT.onboarding.find((part) => part.bold).text).toBe("\"hoje\"");
  });
});

describe("aliases in the platform list (orchestrator: only canonical aliases are hidden)", () => {
  it("still finds a distinct named zone whose offsets equal a catalog zone (Reykjavik is UTC+0 like UTC)", () => {
    const groups = groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "reykjavik", now: NOW });
    expect(groupOf(groups, "Outros fusos").zones.map((zone) => zone.id)).toEqual(["Atlantic/Reykjavik"]);
  });
  it("hides an alias of a catalog zone (same canonical id)", () => {
    expect(ids(groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "calcutta", now: NOW }))).not.toContain("Asia/Calcutta");
    expect(ids(groupTimezones({ deviceZone: null, selectedZone: "UTC", query: "buenos aires", now: NOW }))).toEqual(["America/Argentina/Buenos_Aires"]);
  });
  it("a device zone that is an alias of its catalog entry shows once, in 'Do seu aparelho'", () => {
    const groups = groupTimezones({ deviceZone: "Asia/Calcutta", selectedZone: "UTC", query: "", now: NOW });
    expect(groups[0]).toMatchObject({ label: DEVICE_GROUP_LABEL });
    expect(groups[0].zones[0].id).toBe("Asia/Kolkata");
    expect(ids(groups).filter((id) => id === "Asia/Kolkata")).toHaveLength(1);
  });
});
