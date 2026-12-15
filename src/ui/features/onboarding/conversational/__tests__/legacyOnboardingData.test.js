import { describe, expect, it } from "vitest";
import { buildImmediateRecurringPreview } from "../../onboardingValueUtils.js";
import { toLegacyOnboardingData } from "../legacyOnboardingData.js";

describe("toLegacyOnboardingData", () => {
  it("maps a fixed income so the immediate recurring preview still works", () => {
    const legacy = toLegacyOnboardingData({ firstName: "Marina", income: { kind: "fixed", amount: "4.800,00", day: 5 } }, "Finanças de Marina");
    expect(legacy).toMatchObject({ orgNome: "Finanças de Marina", orgTipo: "personal", membros: [] });
    const preview = buildImmediateRecurringPreview(legacy, "2026-12-11");
    expect(preview).toMatchObject({ val: 4800, dia: 5, tipo: "receita" });
  });

  it("creates no preview for variable or skipped income, and falls back on the org name", () => {
    const legacy = toLegacyOnboardingData({ firstName: "", income: { kind: "varies" } });
    expect(legacy.orgNome).toBe("Minhas finanças");
    expect(buildImmediateRecurringPreview(legacy, "2026-12-11")).toBeNull();
    expect(buildImmediateRecurringPreview(toLegacyOnboardingData({ income: { kind: "skip" } }), "2026-12-11")).toBeNull();
  });
});
