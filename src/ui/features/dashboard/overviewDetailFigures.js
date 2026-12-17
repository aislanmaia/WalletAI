/**
 * Contas dos detalhes dos avisos (gavetas A, B, C e D da página "Histórico" do protótipo). Funções puras:
 * a tela só formata o que sai daqui. Arredondar é coisa de exibição; a diferença mostrada sai dos valores
 * mostrados, para nunca diferir R$ 1 do que a pessoa subtrai de cabeça.
 */

const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const finite = (n) => typeof n === "number" && Number.isFinite(n);
// `amount: null` é "não sei", nunca zero (`Number(null)` é 0).
const amountOf = (money) => (money && money.amount != null && money.amount !== "" && Number.isFinite(Number(money.amount)) ? Number(money.amount) : null);

/** "2026-08" ou "2026-11-20" → "ago" / "nov". */
export function monthLabel(value) {
  return MONTHS_SHORT[Number(String(value).slice(5, 7)) - 1] ?? "";
}

/**
 * D: previsão do mês = gasto ÷ dias passados × dias do período (a média diária DESTE mês, repetida até o fim).
 * `periodIncome` é o mesmo da barra "da sua renda" (`pace.periodIncome`). `null` quando não dá para prever.
 * - `diff` = previsão − renda, SOBRE os valores arredondados que a tela mostra;
 * - `remainingDays` não conta hoje; `target` = o que sobra da renda ÷ esses dias (`null` no último dia
 *   ou quando o gasto já passou da renda: não existe meta que feche dentro dela).
 */
export function rhythmForecast({ spent, periodIncome, elapsedDays, periodDays }) {
  if (!finite(spent) || !finite(periodIncome) || !finite(elapsedDays) || !finite(periodDays)) return null;
  if (elapsedDays <= 0 || periodDays <= 0) return null;
  const projected = (spent / elapsedDays) * periodDays;
  const projectedRound = Math.round(projected);
  const incomeRound = Math.round(periodIncome);
  const remainingDays = Math.max(0, periodDays - elapsedDays);
  const left = periodIncome - spent;
  return {
    projected,
    projectedRound,
    incomeRound,
    diff: projectedRound - incomeRound,
    // Verde: previsão e renda saem do mesmo `pace`; a sobra nunca é negativa (≤ R$ 0,50 de gasto sobre o previsto ainda é verde).
    surplus: Math.max(0, incomeRound - projectedRound),
    spentPerDay: spent / elapsedDays,
    // Quanto o gasto até hoje já passou da renda do período (0 quando não passou).
    overIncome: Math.max(0, spent - periodIncome),
    remainingDays,
    target: remainingDays > 0 && left > 0 ? left / remainingDays : null,
  };
}

/**
 * D: "Onde mais cresceu": quanto cada categoria passou da média, a maior alta primeiro, até `limit`.
 * Fontes: avisos com `trend` (categoria acima da média e orçamentos que também subiram) e as categorias
 * "em dia" que ainda assim passaram da média. Só a moeda base entra (valores de moedas diferentes não se
 * comparam) e cada categoria aparece uma vez. Ninguém subiu: `[]` (a seção some).
 * @returns {{ tagId: string, name: string, increase: number, currency: string }[]}
 */
export function growthRows(alerts, onTrackCategories, currency, limit = 3) {
  const byTag = new Map();
  const add = (category, spent, average) => {
    const s = amountOf(spent);
    const a = amountOf(average);
    if (!category || s === null || a === null || spent.currency !== currency || average.currency !== currency) return;
    const increase = s - a;
    if (!(increase > 0)) return;
    const prev = byTag.get(category.tag_id);
    if (!prev || increase > prev.increase) byTag.set(category.tag_id, { tagId: category.tag_id, name: category.name, increase, currency });
  };
  for (const alert of alerts ?? []) if (alert?.trend) add(alert.category, alert.trend.spent, alert.trend.average);
  for (const row of onTrackCategories ?? []) add(row.category, row.spent, row.average);
  return [...byTag.values()].sort((x, y) => y.increase - x.increase).slice(0, limit);
}

/** B: "faltam 10 dias · cerca de R$ 8 por dia". Hoje não conta; no último dia não há "por dia". */
export function daysLeftText(daysRemaining, perDayText) {
  if (!finite(daysRemaining)) return null;
  if (daysRemaining <= 0) return "último dia do mês";
  const days = daysRemaining === 1 ? "falta 1 dia" : `faltam ${daysRemaining} dias`;
  return perDayText ? `${days} · cerca de ${perDayText} por dia` : days;
}

/** C: "12 lançamentos · média de R$ 45 por lançamento". `null` sem contagem. */
export function entriesText(count, averageText) {
  if (!finite(count) || count <= 0) return null;
  const noun = count === 1 ? "lançamento" : "lançamentos";
  return averageText ? `${count} ${noun} · média de ${averageText} por lançamento` : `${count} ${noun}`;
}

/** Alturas (px) das barras e da linha de referência na MESMA escala: o maior valor (ou a linha) ocupa `maxPx`. */
export function barLayout(values, line, maxPx) {
  const peak = Math.max(0, line ?? 0, ...values.map((v) => v ?? 0));
  const px = (v) => (peak > 0 && finite(v) ? Math.round((v / peak) * maxPx) : 0);
  return { heights: values.map(px), line: px(line) };
}
