import { describe, expect, it } from "vitest";
import { RHYTHM_MAX_DAILY_POINTS, buildRhythmSeries, expectedSeries, groupCurveWeekly } from "../rhythmCurve.js";

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Curva diária de `n` dias a partir de `start`: o dia i (1-based) acumula i * 10. */
const daily = (start, n) => {
  const [y, m, d] = start.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => ({ date: ymd(new Date(y, m - 1, d + i)), cumulative: `${(i + 1) * 10}.00` }));
};

describe("rhythmCurve — um ponto por dia até 62 dias, por semana acima", () => {
  it("até 62 dias: um ponto por dia, com o dia do mês no rótulo", () => {
    const period = { start: "2026-12-01", days: 31, elapsed_days: 15, state: "current" };
    const { series, meta } = buildRhythmSeries(period, daily("2026-12-01", 15));
    expect(meta.rhythmMode).toBe("daily");
    expect(series).toHaveLength(31);
    expect(series[14].real).toBe(150);
    expect(series[15].real).toBeNull();
  });

  it(`o limite do diário é ${RHYTHM_MAX_DAILY_POINTS} dias: 62 ainda é diário, 63 vira semanal`, () => {
    expect(buildRhythmSeries({ start: "2026-01-01", days: 62, elapsed_days: 62, state: "closed" }, daily("2026-01-01", 62)).meta.rhythmMode).toBe("daily");
    expect(buildRhythmSeries({ start: "2026-01-01", days: 63, elapsed_days: 63, state: "closed" }, daily("2026-01-01", 63)).meta.rhythmMode).toBe("weekly");
  });

  it("semanal: cada ponto é o acumulado do ÚLTIMO dia da semana; a última semana pode ser curta", () => {
    const series = groupCurveWeekly(daily("2026-01-01", 90), { start: "2026-01-01", days: 90, elapsedDays: 90 });
    expect(series).toHaveLength(13); // ceil(90 / 7)
    expect(series[0].real).toBe(70); // dia 7
    expect(series[1].real).toBe(140); // dia 14
    expect(series[12].real).toBe(900); // dia 90 (a semana tem só 6 dias)
    expect(series[0].dayLabel).toBe("1/1–7/1");
  });

  it("semanal: a semana de hoje termina em hoje (não no domingo) e as seguintes não têm gasto", () => {
    // 100 dias, hoje = dia 18 (semana 3 vai do dia 15 ao 21).
    const series = groupCurveWeekly(daily("2026-01-01", 18), { start: "2026-01-01", days: 100, elapsedDays: 18 });
    expect(series[2].real).toBe(180); // dia 18, não o 21
    expect(series[3].real).toBeNull();
    expect(series).toHaveLength(15);
  });

  it("sem curva (sem cotação) não se desenha nada: série vazia", () => {
    expect(buildRhythmSeries({ start: "2026-12-01", days: 31, elapsed_days: 15, state: "current" }, null).series).toEqual([]);
  });

  it("o previsto é por dia: com a curva semanal ou sem previsto, tudo null (ausência não vira zero)", () => {
    const expected = [{ date: "2026-12-01", value: "155.40" }, { date: "2026-12-02", value: "310.00" }];
    expect(expectedSeries(expected, 2)).toEqual([155, 310]);
    expect(expectedSeries(expected, 2, true)).toEqual([null, null]);
    expect(expectedSeries(null, 3)).toEqual([null, null, null]);
  });
});
