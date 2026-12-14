import { invoiceKey } from "./invoiceScope.js";
import { weekEnd } from "./ledgerHistory.js";

const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const positive = (row, currency) => Number(row.amount) > 0 && (!currency || row.amount_currency === currency);

/**
 * Barras do card "Saídas por mês/semana".
 *
 * - Uma fatura marcada: SEMANAS dela (`by_week`), porque um mês de calendário não
 *   descreve uma fatura que cruza a virada de mês. Cada semana é clicável (recorte de datas).
 * - Várias faturas (ou recorte por período): uma barra por FATURA (`by_invoice`),
 *   rotulada com o mês de referência, como nos apps de banco. Com faturas marcadas, só elas
 *   têm barra; sem marcação (período), todas as do período.
 * - Só saídas (> 0) na moeda do cartão; nada vira zero por ausência.
 * - `breakdown.projected_by_invoice` (estimativa de recorrências ainda não cobradas) vira `bar.projected`; nunca soma ao `amount` confirmado.
 * - Só é clicável a fatura que o seletor conhece (`selectableKeys`): uma barra antiga demais não vira recorte.
 */
export function buildOutflows({ mode, summary, ladder, selectedKeys, selectableKeys, selectedWeek = null, currency, now = null }) {
  // Com uma semana marcada o resumo já vem recortado nela: as outras barras vêm da consulta sem o recorte de semana (`ladder`).
  const breakdown = (ladder ?? summary)?.breakdown;
  if (mode === "weeks") {
    const bars = (breakdown?.by_week ?? []).filter((row) => positive(row, currency)).map((row) => {
      const [, month, day] = row.week_start.split("-").map(Number);
      const label = `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}`;
      return { key: row.week_start, label, title: `Semana de ${label}`, amount: Number(row.amount), from: row.week_start, to: weekEnd(row.week_start), selected: !selectedWeek || selectedWeek === row.week_start, clickable: true };
    });
    return { kind: "weeks", bars };
  }
  const chosen = new Set(selectedKeys);
  // Linhas do mesmo mês somam (nunca a última vence): cada uma é uma parte da estimativa.
  const projectedByKey = new Map();
  (breakdown?.projected_by_invoice ?? []).filter((row) => Number(row.amount) > 0 && (!currency || row.amount_currency === currency)).forEach((row) => {
    const key = invoiceKey(row.year, row.month);
    const before = projectedByKey.get(key);
    projectedByKey.set(key, { year: row.year, month: row.month, amount: (before?.amount ?? 0) + Number(row.amount), count: (before?.count ?? 0) + Number(row.count ?? 0), approximate: Boolean(before?.approximate || row.approximate) });
  });
  const labelOf = (year, month) => now && year === now.getFullYear() ? MONTHS[month - 1] : `${MONTHS[month - 1]}/${String(year).slice(2)}`;
  const confirmed = (breakdown?.by_invoice ?? []).filter((row) => positive(row, currency)).map((row) => {
    const key = invoiceKey(row.year, row.month);
    return { key, year: row.year, month: row.month, label: labelOf(row.year, row.month), title: `Fatura de ${MONTHS[row.month - 1]} ${row.year}`, amount: Number(row.amount), projected: projectedByKey.get(key) ?? null, selected: chosen.size === 0 || chosen.has(key), clickable: selectableKeys ? selectableKeys.has(key) : true };
  });
  // Meses só com estimativa (sem lançamento nenhum ainda) também ganham barra: sem valor confirmado e sem clique.
  const known = new Set(confirmed.map((bar) => bar.key));
  const projectedOnly = [...projectedByKey.entries()].filter(([key]) => !known.has(key)).map(([key, row]) => ({
    key, year: row.year, month: row.month, label: labelOf(row.year, row.month), title: `Fatura de ${MONTHS[row.month - 1]} ${row.year}`,
    amount: 0, projected: row, selected: true, clickable: false,
  }));
  // Com faturas marcadas o gráfico retrata o recorte: só elas têm barra (o ladder traz o cartão inteiro, mas as outras faturas não pertencem ao recorte).
  // Sem marcação (recorte por período) todas as faturas do período aparecem.
  const inScope = (bar) => chosen.size === 0 || chosen.has(bar.key);
  const bars = [...confirmed, ...projectedOnly].filter(inScope).sort((a, b) => (a.year - b.year) || (a.month - b.month));
  return { kind: "invoices", bars, hasProjection: bars.some((bar) => bar.projected) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Extrato (FE-T07): as barras de "Saídas por semana" (EX.13–EX.18, N31, N35)
// ---------------------------------------------------------------------------------------------------------------------


/**
 * As semanas da fatura (N31) com a categoria clicada: `all` = `by_week` de TODAS as compras avulsas da fatura (a altura da
 * barra), `part` = `by_week` só da categoria (a parte colorida). Cada barra diz se é a semana escolhida (`week` = { from, to }).
 * A semana sem compra é "R$ 0,00" conhecido (T122); valor desconhecido continua `null` (nunca zero).
 * `cycleWeeks` = o resultado de `cycleWeeks` (cards/model/ledger.js) sobre `all`; `partWeeks` o mesmo sobre `part`.
 */
export function extratoWeekBars({ allWeeks, partWeeks = null, week = null, format }) {
  if (!allWeeks || allWeeks.empty) return { empty: true, bars: [] };
  const partBy = new Map((partWeeks?.weeks ?? []).map((w) => [w.weekStart, w.cents]));
  const max = Math.max(0, ...allWeeks.weeks.map((w) => w.cents ?? 0));
  const bars = allWeeks.weeks.map((w) => {
    const total = w.cents;
    const part = partWeeks ? (partBy.get(w.weekStart) ?? 0) : null;
    return {
      key: w.start, start: w.start, end: w.end, rangeLabel: w.rangeLabel, inProgress: w.inProgress,
      totalCents: total, partCents: part, valueCents: part ?? total,
      valueText: format(part ?? total), ofText: part != null ? `de ${format(total)}` : null,
      heightPct: max > 0 && total != null ? (total / max) * 100 : 0,
      partPct: max > 0 && part != null ? (part / max) * 100 : 0,
      chosen: Boolean(week) && week.from === w.start && week.to === w.end,
      faded: Boolean(week) && !(week.from === w.start && week.to === w.end),
    };
  });
  return { empty: false, bars };
}

/** EX.18: o rodapé; as parcelas (R$ …) só aparecem quando a fatura tem parcelas. */
export const outflowsFootnote = (parcelsText) => (parcelsText
  ? `Barras sólidas, previsto em tom claro · as parcelas (${parcelsText}) não entram numa semana; ficam no grupo da lista`
  : "Barras sólidas, previsto em tom claro");

/** Parcelas da fatura em centavos = total do recorte − compras avulsas (mesma moeda); `null` se algum dos dois não é conhecido. */
export function parcelsCents(totalCents, oneOffCents) {
  if (totalCents == null || oneOffCents == null) return null;
  return Math.max(0, totalCents - oneOffCents);
}
