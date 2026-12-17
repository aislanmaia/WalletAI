import { addLocalDays, parseLocalYmd, toIsoLocalDate } from "./dashboardDateRange.js";

/**
 * A curva do "Ritmo de gastos" a partir de `spending_curve` (`GET /v1/overview`). O servidor manda o gasto acumulado
 * SEMPRE por dia; aqui só se desenha: um ponto por dia, ou, acima de `RHYTHM_MAX_DAILY_POINTS` dias, um ponto por
 * semana (legibilidade), cujo valor é o acumulado do ÚLTIMO dia da semana (limitado a `last_point_date`).
 */

/** Acima disso, o gráfico de ritmo agrega por semana. */
export const RHYTHM_MAX_DAILY_POINTS = 62;

const EMPTY_META = {
  dim: 1,
  today: 1,
  showTodayMarker: false,
  refLabel: "Hoje",
  progressSuffix: "",
  rhythmMode: "daily",
};

/** Centavos preservados: o ponto de hoje tem de ser o mesmo número do card ("Saiu"). */
const cents = (v) => Math.round(v * 100) / 100;

/** `cumulative` (string com 2 casas) → número, ou `null` se não for um número. */
const cumulativeOf = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? cents(n) : null;
};

/**
 * Agrupa a curva diária em semanas de 7 dias contados do início do período.
 *
 * @param {{ date: string, cumulative: string }[]} spent  um ponto por dia, do início até `last_point_date`
 * @param {{ start: string, days: number, elapsedDays: number }} period  `elapsedDays` = dias até hoje (0 = nenhum)
 * @returns {{ dia: number, real: number | null, dayLabel: string }[]} um ponto por semana; semana depois de hoje = `real: null`
 */
export function groupCurveWeekly(spent, { start, days, elapsedDays }) {
  const startD = parseLocalYmd(start);
  if (!startD || !(days > 0)) return [];
  const byDate = new Map((spent ?? []).map((p) => [String(p.date).slice(0, 10), cumulativeOf(p.cumulative)]));
  const buckets = Math.ceil(days / 7);
  // A semana de hoje é a última com gasto; as seguintes ainda não aconteceram.
  const todayBucket = elapsedDays > 0 ? Math.floor((elapsedDays - 1) / 7) : -1;
  const series = [];
  for (let b = 0; b < buckets; b += 1) {
    const fromDay = b * 7;
    const toDay = Math.min(fromDay + 6, days - 1);
    const d0 = addLocalDays(startD, fromDay);
    const d1 = addLocalDays(startD, toDay);
    // O último dia da semana que já passou (a semana de hoje termina em hoje, não no domingo).
    const lastDay = Math.min(toDay, elapsedDays - 1);
    const value = b <= todayBucket ? byDate.get(toIsoLocalDate(addLocalDays(startD, lastDay))) ?? null : null;
    series.push({ dia: b + 1, real: value, dayLabel: `${d0.getDate()}/${d0.getMonth() + 1}–${d1.getDate()}/${d1.getMonth() + 1}` });
  }
  return series;
}

/** Um ponto por dia: o acumulado do dia, ou `null` depois de hoje. */
function dailySeries(spent, { start, days }) {
  const startD = parseLocalYmd(start);
  if (!startD) return [];
  const byDate = new Map((spent ?? []).map((p) => [String(p.date).slice(0, 10), cumulativeOf(p.cumulative)]));
  const series = [];
  for (let i = 0; i < days; i += 1) {
    const day = addLocalDays(startD, i);
    series.push({
      dia: i + 1,
      real: byDate.get(toIsoLocalDate(day)) ?? null,
      dayLabel: day.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(/\./g, ""),
    });
  }
  return series;
}

/**
 * Série e marcas do gráfico.
 *
 * @param {{ start: string, days: number, elapsed_days: number, state: string }} period  `period` do overview
 * @param {{ date: string, cumulative: string }[] | null} spent  `spending_curve.spent` (`null` = sem cotação: não se desenha)
 * @returns {{ series: { dia: number, real: number | null, dayLabel: string }[], meta: { dim: number, today: number, showTodayMarker: boolean, refLabel: string, progressSuffix: string, rhythmMode: "daily" | "weekly" } }}
 */
export function buildRhythmSeries(period, spent) {
  if (!period || !Array.isArray(spent)) return { series: [], meta: { ...EMPTY_META } };
  const days = period.days;
  const weekly = days > RHYTHM_MAX_DAILY_POINTS;
  const geometry = { start: period.start, days, elapsedDays: period.elapsed_days };
  const series = weekly ? groupCurveWeekly(spent, geometry) : dailySeries(spent, geometry);
  const dim = series.length;
  let today = 1;
  let showTodayMarker = true;
  let refLabel = "Hoje";
  if (period.state === "future") {
    showTodayMarker = false;
  } else if (period.state === "closed") {
    today = dim;
    refLabel = "Fim";
  } else {
    today = weekly ? Math.floor((period.elapsed_days - 1) / 7) + 1 : period.elapsed_days;
  }
  const pct = dim > 0 ? Math.round((today / dim) * 100) : 0;
  return {
    series,
    meta: {
      dim,
      today,
      showTodayMarker,
      refLabel,
      progressSuffix: weekly ? `sem. ${today}/${dim} · ${pct}% do período` : `${today}/${dim} · ${pct}% do período`,
      rhythmMode: weekly ? "weekly" : "daily",
    },
  };
}

/**
 * O previsto pela renda, um valor por ponto da série, em reais inteiros (como o gráfico sempre mostrou). O servidor só
 * manda o previsto por DIA e só para um período dentro de um mês (`expected`); com a curva por semana, ou sem renda,
 * não há previsto: tudo `null` (ausência não vira zero).
 *
 * @param {{ date: string, value: string }[] | null | undefined} expected  `spending_curve.expected`
 * @param {number} count  quantos pontos tem a série
 * @param {boolean} weekly
 */
export function expectedSeries(expected, count, weekly = false) {
  if (!Array.isArray(expected) || weekly || expected.length === 0) return Array.from({ length: Math.max(count, 0) }, () => null);
  return Array.from({ length: Math.max(count, 0) }, (_, i) => {
    // Sem valor (`null`, vazio) é "não sei": `Number(null)` seria 0.
    const raw = expected[i]?.value;
    const n = raw == null || raw === "" ? Number.NaN : Number(raw);
    return Number.isFinite(n) ? Math.round(n) : null;
  });
}
