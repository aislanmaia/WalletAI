import { fmtAbs, fmtSgn } from "../../formatters.js";
import { mergeNavSearch } from "../../routing/searchContract.js";
import { invoiceAlerts } from "./invoicesView.js";
import { consolidationReceipt } from "../accounts/accountMeta.js";
import { filterConsolidation } from "./periodMoney.js";
import { wholeText } from "./wholeMoney.js";

/**
 * Apresentação dos avisos de hoje (`GET /v1/overview/alerts`, #376). Só texto e agrupamento:
 * as regras (quando um aviso existe, ordem, limites) moram no servidor — nunca reordene aqui.
 */

export const LEVEL_CHIP = { urgent: "Urgente", attention: "Atenção", on_track: "Bom" };
export const LEVEL_HEADING = { urgent: "Urgente", attention: "Atenção", on_track: "Em dia" };
export const LEVEL_ORDER = ["urgent", "attention", "on_track"];

/** Máximo de linhas no card; o resto vira "+N". */
export const CARD_MAX_LINES = 3;

const MONTHS_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// `amount: null` é "não sei": vira `null` (e "—"), nunca `Number(null)` = 0.
const num = (money) => (money && money.amount != null && money.amount !== "" ? Number(money.amount) : null);
const ABSENT = "—";
/** Com centavos (lançamentos). Ausência é "—", nunca zero. */
export const moneyText = (money) => (money && Number.isFinite(num(money)) ? fmtAbs(num(money), money.currency) : ABSENT);
/** Valor redondo ("R$ 516"): manchetes e números do detalhe. Moeda de 0 casas já sai redonda. */
export const moneyRound = (money) => (money && Number.isFinite(num(money)) ? wholeText((v) => fmtAbs(v, money.currency), num(money)) : ABSENT);
/** Valor redondo COM sinal ("+R$ 340", "−R$ 12"), a partir de um número já na moeda `currency`. */
export const signedWhole = (value, currency) => (Number.isFinite(value) && currency ? wholeText((v) => fmtSgn(v, currency), value) : ABSENT);
/** Valor redondo SEM sinal a partir de um número e da moeda base ("R$ 7.200"). */
export const wholeIn = (value, currency) => (Number.isFinite(value) && currency ? wholeText((v) => fmtAbs(v, currency), value) : ABSENT);
/** Com centavos e com sinal ("+R$ 2.220,00"), de um dinheiro do contrato. */
export const moneySigned = (money) => (money && Number.isFinite(num(money)) ? fmtSgn(num(money), money.currency) : ABSENT);
const percentText = (value) => (Number.isFinite(value) ? `${Math.round(value)}%` : ABSENT);

/** O recibo da conversão que produziu os números do aviso (`null` se nada foi convertido). */
export const alertReceipt = (alert) => consolidationReceipt(alert?.consolidation);

/** As moedas com despesa em `month_result_by_currency` (`null` se a resposta não traz a quebra). */
function expenseCurrenciesOf(byCurrency) {
  if (!Array.isArray(byCurrency) || byCurrency.length === 0) return null;
  const out = new Set();
  for (const e of byCurrency) {
    const currency = e?.expenses?.currency;
    if (currency && num(e.expenses) > 0) out.add(currency);
  }
  return out;
}

const MONEY_ALERT_TYPES = new Set(["result_on_track", "spending_above_income", "budget_exceeded"]);

/**
 * Leva para dentro de cada aviso de dinheiro o recibo que a resposta traz FORA dele (`consolidation`, API 12b).
 * Sem cotação a API não dispara `result_on_track` nem `spending_above_income` (e manda `month_result: null` com
 * `month_result_by_currency`), então não há aviso para escrever lado a lado. Contrato opcional: sem o campo a
 * resposta sai como veio.
 */
export function withMoneyContext(response) {
  if (!response) return response;
  const consolidation = response.consolidation ?? null;
  if (!consolidation) return response;
  // O gasto só foi convertido nas moedas em que houve despesa: o aviso de renda cita só esses pares.
  const spent = expenseCurrenciesOf(response.month_result_by_currency);
  const expenseConsolidation = spent ? filterConsolidation(consolidation, spent) : consolidation;
  return {
    ...response,
    alerts: (response.alerts ?? []).map((a) =>
      MONEY_ALERT_TYPES.has(a.type)
        ? { ...a, consolidation: a.consolidation ?? consolidation, expense_consolidation: a.expense_consolidation ?? expenseConsolidation }
        : a,
    ),
    month_result: response.month_result ? { ...response.month_result, consolidation } : response.month_result,
  };
}

/** "2026-11-20" → { y, m, d } (sem `Date`: nada de fuso). */
function parseYmd(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  return match ? { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) } : null;
}

/** "hoje, 20/11" — a etiqueta dos avisos quando o período escolhido já terminou. */
export function todayLabel(asOfDate) {
  const p = parseYmd(asOfDate);
  if (!p) return "hoje";
  return `hoje, ${String(p.d).padStart(2, "0")}/${String(p.m).padStart(2, "0")}`;
}

export function monthName(asOfDate) {
  const p = parseYmd(asOfDate);
  return p ? MONTHS_LONG[p.m - 1] : "";
}

/** "2026-11-14T21:00:00" → "14 nov". */
export function shortDate(value) {
  const p = parseYmd(value);
  return p ? `${p.d} ${MONTHS_SHORT[p.m - 1]}` : "";
}

/** ["2026-08","2026-09","2026-10"] → "ago a out". */
export function baselineText(months) {
  if (!months?.length) return "";
  const names = months.map((m) => MONTHS_SHORT[Number(String(m).slice(5, 7)) - 1]).filter(Boolean);
  if (names.length === 0) return "";
  return names.length === 1 ? names[0] : `${names[0]} a ${names[names.length - 1]}`;
}

/** ["2026-08","2026-09","2026-10"] → "agosto a outubro" (as notas de cálculo escrevem o mês por extenso). */
export function baselineLongText(months) {
  if (!months?.length) return "";
  const names = months.map((m) => MONTHS_LONG[Number(String(m).slice(5, 7)) - 1]).filter(Boolean);
  if (names.length === 0) return "";
  return names.length === 1 ? names[0] : `${names[0]} a ${names[names.length - 1]}`;
}

/** "2026-11-20" → 20. */
export function dayOfMonth(ymd) {
  return parseYmd(ymd)?.d ?? null;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * A frase do aviso em pedaços: `bold` marca o número que importa.
 * @returns {{ text: string, bold?: boolean }[]}
 */
export function alertHeadline(alert) {
  const name = alert.category?.name ?? "";
  switch (alert.type) {
    case "budget_exceeded":
      return [{ text: `${name} passou ` }, { text: moneyRound(alert.budget?.over_by), bold: true }, { text: " do limite" }];
    case "budget_near_limit":
      return [{ text: `${name} em ` }, { text: percentText(alert.budget?.usage_percent), bold: true }, { text: " do orçamento" }];
    case "category_above_average":
      return [{ text: `${name} subiu ` }, { text: percentText(alert.trend?.increase_percent), bold: true }];
    case "spending_above_income":
      return [{ text: "Gastos passaram " }, { text: moneyRound(alert.income?.over_by), bold: true }, { text: " da sua renda" }];
    case "no_income":
      return [{ text: "Nenhuma receita neste mês até agora" }];
    case "result_on_track": {
      const r = alert.result?.result;
      return [{ text: "Resultado do mês " }, { text: r && Number.isFinite(num(r)) ? fmtSgn(Math.round(num(r)), r.currency).replace(/,0+$/, "") : ABSENT, bold: true }];
    }
    case "categories_on_track": {
      const list = alert.on_track_categories;
      if (!Array.isArray(list)) return [{ text: "Categorias no nível de sempre" }];
      return [{ text: plural(list.length, "categoria", "categorias"), bold: true }, { text: " no nível de sempre" }];
    }
    case "invoice_due": {
      const { card_name: name, days_until_due: days } = alert.invoice;
      const when = days < 0 ? `venceu há ${plural(-days, "dia", "dias")}` : days === 0 ? "vence hoje" : `vence em ${plural(days, "dia", "dias")}`;
      return [{ text: `Fatura do ${name} ` }, { text: when, bold: true }];
    }
    default:
      return [{ text: "Aviso" }];
  }
}

/** Quantos avisos pedem atenção de fato (Urgente + Atenção): o "Em dia" não conta. */
export function actionableAlerts(alerts) {
  return (alerts ?? []).filter((a) => a.level !== "on_track");
}

/** Sem Urgente nem Atenção: o card mostra o positivo. */
export function isAllClear(response) {
  const c = response?.counts;
  if (c) return c.urgent === 0 && c.attention === 0;
  return actionableAlerts(response?.alerts).length === 0;
}

/**
 * Linha positiva do card sem avisos. Só afirma "abaixo de 70%" quando o dado prova;
 * sem orçamentos (`null`) ou com uso entre 70% e o limite de atenção, fica o texto neutro.
 */
export function positiveHasDetail(response) {
  const highest = response?.highest_budget_usage_percent;
  return typeof highest === "number" && highest < 70;
}

export function positiveText(response) {
  const highest = response?.highest_budget_usage_percent;
  if (typeof highest === "number" && highest < 70) return "Todos os orçamentos abaixo de 70%";
  return "Nada pede atenção hoje";
}

/** Ids das linhas que não são um aviso do servidor (o detalhe delas é montado no FE). */
export const RHYTHM_ID = "rhythm";
export const POSITIVE_ID = "positive";
export const SUMMARY_ID = "ontrack_summary";

/**
 * A lista da gaveta (final-avisos: "Todos os avisos por nível"). Mostra TUDO o que o card mostra, e toda linha
 * com detalhe é tocável:
 * - a linha do ritmo (`rhythm`, do card) vai primeiro no nível dela (`alertId: "rhythm"`);
 * - sem Urgente nem Atenção, o positivo do card ("Todos os orçamentos abaixo de 70%") entra no Em dia
 *   (`alertId: "positive"`; o neutro "Nada pede atenção hoje" não tem o que mostrar: `alertId: null`);
 * - o "Em dia" só aparece quando tem item (nada de grupo vazio).
 * Dentro de cada nível a ordem é a do servidor. Cada item: `{ key, level, alertId, alert?, parts? }`.
 */
export function listGroups(response, { rhythm = null } = {}) {
  const alerts = response?.alerts ?? [];
  return LEVEL_ORDER.map((level) => {
    const items = [];
    if (rhythm && rhythm.level === level) items.push({ key: RHYTHM_ID, level, alertId: RHYTHM_ID, parts: rhythm.parts });
    if (level === "on_track" && isAllClear(response)) {
      items.push({ key: POSITIVE_ID, level, alertId: positiveHasDetail(response) ? POSITIVE_ID : null, parts: [{ text: positiveText(response) }] });
    }
    for (const alert of alerts) if (alert.level === level) items.push({ key: alert.id, level, alertId: alert.id, alert });
    return { level, heading: LEVEL_HEADING[level], items };
  }).filter((g) => g.items.length > 0);
}

/**
 * As linhas do card, da MAIS grave para a menos grave (prancha "Um aviso": Urgente → Atenção → Bom): o ritmo entra na
 * posição do nível dele, antes dos avisos do mesmo nível; o positivo e o resumo do Em dia (nível Bom) vêm por último.
 * Cada entrada: `{ kind: "rhythm" | "positive" | "alert" | "summary", level, alertId, alert? }`, e `alertId` é o detalhe
 * que a linha abre (`null` = não tem detalhe). `summary` = as partes da linha "N pontos em dia" (ou `null`).
 *
 * "Até 3 linhas, do mais urgente para o menos; o resto vira +N" (prancha "Vários avisos"): a linha do ritmo, o
 * positivo e cada aviso de Urgente/Atenção CONTAM; a 4ª em diante vai para `hidden` (o "+N" do rodapé). O resumo do
 * Em dia é o fecho do card e não conta (a prancha mostra 3 avisos e ele por baixo).
 * @returns {{ entries: object[], hidden: object[] }}
 */
export function cardLineEntries(response, { rhythm = null, summary = null, priorityId = null } = {}) {
  const all = [];
  if (rhythm) all.push({ kind: "rhythm", level: rhythm.level, alertId: RHYTHM_ID });
  if (isAllClear(response)) all.push({ kind: "positive", level: "on_track", alertId: positiveHasDetail(response) ? POSITIVE_ID : null });
  for (const alert of actionableAlerts(response?.alerts)) all.push({ kind: "alert", level: alert.level, alertId: alert.id, alert });
  if (summary) all.push({ kind: "summary", level: "on_track", alertId: SUMMARY_ID });
  const rank = (e) => LEVEL_ORDER.indexOf(e.level);
  // Ordenação ESTÁVEL: dentro do nível o ritmo vem primeiro e os avisos seguem a ordem do servidor.
  const sorted = all.map((e, i) => [e, i]).sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j).map(([e]) => e);
  // As linhas à vista: as primeiras do CARD_MAX_LINES. A prioritária (a que a ação do estado resolve) que cairia no "+N"
  // toma o lugar da última delas; a ordem por nível não muda.
  const countable = sorted.filter((e) => e.kind !== "summary");
  const shown = new Set(countable.slice(0, CARD_MAX_LINES));
  const priority = priorityId ? countable.find((e) => e.alertId === priorityId) : null;
  if (priority && !shown.has(priority)) {
    shown.delete([...shown].pop());
    shown.add(priority);
  }
  const entries = [];
  const hidden = [];
  for (const e of sorted) (e.kind === "summary" || shown.has(e) ? entries : hidden).push(e);
  return { entries, hidden };
}

const BUDGET_TYPES = new Set(["budget_exceeded", "budget_near_limit"]);

/**
 * O aviso (linha do card) que a ação do estado resolve, ou `null` (a ação então fica no fim da coluna).
 * "Registrar receita" → o aviso de falta de receita; "Marcar como paga" / "Ver fatura" → o aviso da fatura que vence hoje;
 * "Ver <categoria>" → o aviso de orçamento dessa categoria.
 */
export function actionLineId(action, { alerts = null, dueInvoice = null } = {}) {
  if (!action || !Array.isArray(alerts)) return null;
  switch (action.kind) {
    case "register-income":
      return alerts.find((a) => a.type === "no_income")?.id ?? null;
    case "mark-invoice-paid":
    case "view-invoice": {
      const id = dueInvoice?.entry ? `invoice-due-${dueInvoice.entry.cardId}` : null;
      return id && alerts.some((a) => a.id === id) ? id : null;
    }
    case "see-where-it-went":
      return RHYTHM_ID;
    case "view-category":
      return alerts.find((a) => BUDGET_TYPES.has(a.type) && (action.categoryTagId ? a.category?.tag_id === action.categoryTagId : a.category?.name === action.categoryName))?.id ?? null;
    default:
      return null;
  }
}

/** Opções do `onNav("transactions", …)`: categoria (por id) e um intervalo `{ start, end }` (YYYY-MM-DD). */
export function transactionsNavForRange(range, categoryTagId) {
  return { filterCat: categoryTagId, txFrom: range?.start, txTo: range?.end };
}

/** O mesmo, com o período do aviso (a resposta de avisos traz `period_start`/`period_end`). */
export function transactionsNavOpts(response, categoryTagId) {
  return transactionsNavForRange({ start: response.period_start, end: response.period_end }, categoryTagId);
}

/** Endereço real dos Lançamentos para essas opções (um `<a href>` abre em nova aba); as regras são as do clique. */
export function transactionsHref(opts) {
  const query = new URLSearchParams(mergeNavSearch({}, "transactions", opts)).toString();
  return query ? `/transactions?${query}` : "/transactions";
}

/** Clique normal navega pelo app; com Ctrl/Cmd/Shift/Alt, botão do meio ou alvo próprio, o navegador abre a nova aba pelo `href`. */
export function isPlainClick(ev) {
  return ev.button === 0 && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey;
}

/** "2 pontos em dia: resultado e 6 categorias": UMA linha para todo o "Em dia" do card. */
export function onTrackSummary(alerts) {
  const items = (alerts ?? []).filter((a) => a.level === "on_track");
  if (items.length === 0) return null;
  const names = items.map((a) => {
    if (a.type === "result_on_track") return "resultado";
    if (a.type === "categories_on_track") {
      return Array.isArray(a.on_track_categories) ? plural(a.on_track_categories.length, "categoria", "categorias") : "categorias";
    }
    return "";
  }).filter(Boolean);
  const joined = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0] ?? "";
  return [
    { text: plural(items.length, "ponto", "pontos") + " em dia", bold: true },
    ...(joined ? [{ text: `: ${joined}` }] : []),
  ];
}

/** "+1 aviso de atenção": diz o nível do que ficou de fora do card. */
export function hiddenText(hiddenAlerts) {
  const n = hiddenAlerts.length;
  if (n === 0) return "";
  const levels = new Set(hiddenAlerts.map((a) => a.level));
  const noun = n === 1 ? "aviso" : "avisos";
  if (levels.size === 1 && levels.has("attention")) return `+${n} ${noun} de atenção`;
  if (levels.size === 1 && levels.has("urgent")) return `+${n} ${n === 1 ? "aviso urgente" : "avisos urgentes"}`;
  return `+${n} ${noun}`;
}

const RHYTHM_LEVEL = { green: "on_track", amber: "attention", red: "urgent" };

/** "2026-04-11" → 30 (dias do mês dessa data); `null` se a data não vale. */
function daysInMonthOf(ymd) {
  const p = parseYmd(ymd);
  return p ? new Date(p.y, p.m, 0).getDate() : null;
}

/**
 * Título do detalhe do ritmo (D), pela cor do ritmo. Verde e vermelho falam do FECHAMENTO (renda × previsão); o
 * âmbar fala do que já aconteceu ("acima do previsto até hoje"). Recorte menor que o mês: "Período", não "Mês".
 */
export function rhythmDetailTitle(tone, fullMonth = true) {
  const subject = fullMonth ? "Mês" : "Período";
  if (tone === "green") return `${subject} deve fechar dentro da renda`;
  if (tone === "amber") return "Gasto acima do previsto até hoje";
  return `${subject} deve fechar acima da renda`;
}

/**
 * A linha do ritmo ("Gastou R$ X a menos/mais que o previsto até hoje"), primeira da lista.
 * Vem do ritmo da tela (não do endpoint) e a etiqueta segue o TOM DO RITMO. Sem renda ou sem
 * valores, `null`: a linha não aparece. `currency` = a moeda base da organização (os números do
 * detalhe nunca assumem "R$").
 */
export function rhythmLine({ pace, spent, tone, totalsKnown, fmtAbs: fmt, monthlyIncome = null, range = null, currency = null, series = null, receipt = null, figures = null }) {
  if (!pace || !totalsKnown || !tone || !Number.isFinite(pace.diff) || !Number.isFinite(spent)) return null;
  // A diferença já arredondada por `periodRhythm`: a frase do topo, a cor e esta linha leem o mesmo número.
  const diff = pace.diff;
  const monthDays = range?.start ? daysInMonthOf(range.start) : null;
  const fullMonth = monthDays === null || pace.periodDays === monthDays;
  return {
    level: RHYTHM_LEVEL[tone],
    id: RHYTHM_ID,
    // Os números do detalhe vêm do MESMO `pace` que a barra "da sua renda" usa: nada é recalculado.
    detail: {
      spent, expected: pace.expected, diff, points: pace.points, monthlyIncome, periodIncome: pace.periodIncome,
      elapsedDays: pace.elapsedDays, periodDays: pace.periodDays, range, currency, tone, fullMonth, series,
      // Previsão e diferença saem de um gasto convertido: o detalhe leva a cotação e a data que o produziram.
      receipt,
      // Previsão e "onde mais cresceu" já vêm prontos do servidor (`pace.forecast` / `pace.growth`).
      forecast: figures?.forecast ?? null, growth: figures?.growth ?? [],
    },
    // O título de 20 px do detalhe (D) é outro texto: a linha do card só diz quanto passou do previsto.
    detailParts: [{ text: rhythmDetailTitle(tone, fullMonth) }],
    parts: [
      { text: "Gastou " },
      { text: fmt(Math.abs(diff)).replace(/,0+$/, ""), bold: true },
      { text: ` a ${diff <= 0 ? "menos" : "mais"} que o previsto até hoje` },
    ],
  };
}

/**
 * Acrescenta à resposta do servidor os avisos de fatura que vence (#374), montados no FE a partir
 * das faturas do card. Cada um entra antes do primeiro aviso do servidor do mesmo nível ou de nível
 * menos grave; a ordem do servidor não muda. Sem resposta, `null` (o card de avisos não existe sem ela).
 */
export function withInvoiceAlerts(response, entries, today) {
  if (!response) return response;
  const extra = invoiceAlerts(entries ?? [], today);
  if (extra.length === 0) return response;
  const rank = (a) => LEVEL_ORDER.indexOf(a.level);
  const alerts = [...(response.alerts ?? [])];
  const counts = response.counts ? { ...response.counts } : null;
  LEVEL_ORDER.forEach((level, r) => {
    const group = extra.filter((a) => a.level === level);
    if (group.length === 0) return;
    let at = alerts.findIndex((a) => rank(a) >= r);
    if (at < 0) at = alerts.length;
    alerts.splice(at, 0, ...group);
    if (counts) counts[level] = (counts[level] ?? 0) + group.length;
  });
  return { ...response, alerts, ...(counts ? { counts } : {}) };
}
