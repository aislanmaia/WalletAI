import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolvePeriodDisplayBounds } from "../periodDateBounds.js";

describe("resolvePeriodDisplayBounds", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 8, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("mes retorna primeiro e último dia do mês corrente", () => {
    expect(resolvePeriodDisplayBounds("mes", "", "", "2026-06-08")).toEqual({
      from: "2026-06-01",
      to: "2026-06-30",
    });
  });

  it("3m retorna intervalo rolling de 3 meses até hoje", () => {
    expect(resolvePeriodDisplayBounds("3m", "", "", "2026-06-08")).toEqual({
      from: "2026-03-08",
      to: "2026-06-08",
    });
  });

  it("custom usa customFrom/customTo", () => {
    expect(resolvePeriodDisplayBounds("custom", "2026-01-01", "2026-01-15")).toEqual({
      from: "2026-01-01",
      to: "2026-01-15",
    });
  });

  it("os atalhos contam do hoje da ORGANIZAÇÃO (08/06), não do aparelho (já em 09/06)", () => {
    vi.setSystemTime(new Date(2026, 5, 9, 12, 0, 0));
    expect(resolvePeriodDisplayBounds("hoje", "", "", "2026-06-08")).toEqual({ from: "2026-06-08", to: "2026-06-08" });
    expect(resolvePeriodDisplayBounds("semana", "", "", "2026-06-08")).toEqual({ from: "2026-06-01", to: "2026-06-08" });
  });

  it("sem o dia da organização os atalhos não têm limites (nunca o relógio do aparelho)", () => {
    expect(resolvePeriodDisplayBounds("mes")).toEqual({ from: "", to: "" });
    expect(resolvePeriodDisplayBounds("hoje", "", "", null)).toEqual({ from: "", to: "" });
  });

  it("tudo retorna vazio", () => {
    expect(resolvePeriodDisplayBounds("tudo")).toEqual({ from: "", to: "" });
  });
});
