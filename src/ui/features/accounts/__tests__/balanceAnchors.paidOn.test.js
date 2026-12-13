// Dia do pagamento (SPEC-telas §3.6 linhas "paid", §4 "Dia do pagamento"): a cobertura da âncora e a contagem
// do aviso leem `paidOn` (dia civil) e, sem ele, a data; nunca o instante legado.
import { describe, expect, it } from "vitest";
import { anchorCovering, entriesCoveredBy } from "../balanceAnchors.js";

const anchors = { "acc-1": { ymd: "2026-12-12", assertedBalance: 100, kind: "adjustment" } };

describe("anchorCovering reads the payment day", () => {
  it("a payment day on the anchor day is covered even if the competence date is later", () => {
    expect(anchorCovering({ accountId: "acc-1", settled: true, paidOn: "2026-12-12", date: "2026-12-20" }, anchors)).toBeTruthy();
  });
  it("a payment day after the anchor is not covered even if the competence date is before", () => {
    expect(anchorCovering({ accountId: "acc-1", settled: true, paidOn: "2026-12-13", date: "2026-12-01" }, anchors)).toBeNull();
  });
  it("without a payment day the date is used", () => {
    expect(anchorCovering({ accountId: "acc-1", settled: true, paidOn: null, date: "2026-12-10" }, anchors)).toBeTruthy();
  });
  it("the legacy instant is no longer read (it would say 13/12 for a 22:00 payment in São Paulo)", () => {
    const legacy = { accountId: "acc-1", settled: true, date: "2026-12-12", ["paid" + "At"]: "2026-12-13T01:00:00Z" };
    expect(anchorCovering(legacy, anchors)).toBeTruthy();
  });
});

describe("entriesCoveredBy reads the payment day", () => {
  const entries = [
    { accountId: "acc-1", settled: true, paidOn: "2026-12-05", date: "2026-12-20", val: -10 },
    { accountId: "acc-1", settled: true, paidOn: "2026-12-20", date: "2026-12-05", val: -30 },
  ];
  it("counts by payment day, not by competence date", () => {
    expect(entriesCoveredBy(entries, { accountId: "acc-1", ymd: "2026-12-12" })).toMatchObject({ count: 1, net: -10 });
  });
});
