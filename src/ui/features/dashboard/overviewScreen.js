import { resolveCategoryColorForTag } from "../../data/categoryLabels.js";
import { consolidationReceipt } from "../accounts/accountMeta.js";
import { closedPeriodChipLabel, closedPeriodName } from "./closedPeriod.js";
import { alertsResponseFromOverview } from "./overviewAlertsAdapter.js";
import { entryFromInvoiceItem, failedFromCard } from "./overviewInvoices.js";
import { monthName } from "./overviewRules.js";
import { statementFromSituation } from "./overviewStatement.js";
import { recentRowFromTransaction } from "./recentTransactionRows.js";
import { buildRhythmSeries, expectedSeries } from "./rhythmCurve.js";

/**
 * A resposta de `GET /v1/overview` escrita como a Visão Geral a desenha. Só MAPEAMENTO: códigos e números do servidor
 * viram textos, props e as formas que os blocos de desenho já liam. Nenhuma regra de negócio mora aqui (qual situação
 * vale, qual fatura aparece, quanto é o saldo, o ritmo, as categorias: tudo vem decidido). Cada pedaço sai `null` ou
 * vazio quando a seção dele não veio: ausência nunca vira zero.
 */

const MONTH_NUMBER = /^\d{4}-(\d{2})/;
/** Número de um dinheiro do contrato (`{ amount: "1.20", currency }`), ou `null`. */
export const moneyNumber = (money) => (money && money.amount != null && Number.isFinite(Number(money.amount)) ? Number(money.amount) : null);
const TONE_BY_LEVEL = { on_track: "green", attention: "amber", urgent: "red" };
const TONE_BY_STATUS = { negative_balance: "red", needs_attention: "amber", good: "green", unknown: "neutral" };

/** Os números de `totals` (Entrou, Saiu, Resultado) e o que dizem sobre o período. */
function totalsView(totals) {
  if (!totals) {
    return { inc: 0, exp: 0, bal: 0, totalsKnown: false, isPeriodWithoutActivity: false, periodMoney: { totalsKnown: false, receipt: null, expenseReceipt: null, split: null } };
  }
  const known = Boolean(totals.known);
  const split = !known && Array.isArray(totals.by_currency) && totals.by_currency.length > 1
    ? totals.by_currency.map((r) => ({ currency: r.currency, income: moneyNumber(r.income), expenses: moneyNumber(r.expenses), result: moneyNumber(r.result) }))
    : null;
  return {
    inc: moneyNumber(totals.income) ?? 0,
    exp: moneyNumber(totals.expenses) ?? 0,
    bal: moneyNumber(totals.result) ?? 0,
    totalsKnown: known,
    isPeriodWithoutActivity: totals.has_activity === false,
    periodMoney: {
      totalsKnown: known,
      receipt: known ? consolidationReceipt(totals.consolidation) : null,
      expenseReceipt: known ? consolidationReceipt(totals.expense_consolidation) : null,
      split,
    },
  };
}

/** `pace` do servidor na forma do card: números e o tom (verde, âmbar, vermelho). */
function paceView(pace) {
  if (!pace) return { pace: null, paceTone: null };
  return {
    pace: {
      periodIncome: moneyNumber(pace.period_income),
      expected: moneyNumber(pace.expected_to_date),
      diff: moneyNumber(pace.diff),
      points: Number(pace.points),
      elapsedDays: pace.elapsed_days,
      periodDays: pace.period_days,
    },
    paceTone: TONE_BY_LEVEL[pace.level] ?? null,
  };
}

/** `forecast` e `growth` do ritmo, nos números inteiros que o detalhe do ritmo mostra. */
export function rhythmDetailFigures(pace) {
  const f = pace?.forecast;
  return {
    forecast: f
      ? {
          projected: moneyNumber(f.projected),
          projectedRound: moneyNumber(f.projected_whole),
          incomeRound: moneyNumber(f.income_whole),
          diff: moneyNumber(f.diff_whole),
          surplus: moneyNumber(f.surplus_whole),
          spentPerDay: moneyNumber(f.spent_per_day_whole),
          overIncome: moneyNumber(f.over_income_whole),
          remainingDays: f.remaining_days,
          target: f.target_per_day_whole ? moneyNumber(f.target_per_day_whole) : null,
        }
      : null,
    // "Onde mais cresceu": as três maiores altas (o servidor manda todas, da maior para a menor).
    growth: (pace?.growth ?? []).slice(0, 3).map((g) => ({ tagId: g.tag_id, name: g.name, increase: moneyNumber(g.increase), currency: g.increase?.currency })),
  };
}

function accountBalancesView(balance) {
  if (!balance) return { list: null, count: 0, rows: [] };
  return {
    list: balance.by_currency?.length ? balance.by_currency.map((m) => ({ currency: m.currency, amount: moneyNumber(m) })) : null,
    count: balance.account_count ?? 0,
    rows: (balance.accounts ?? []).map((a) => ({ id: a.account_id, name: a.name, institution: a.institution || null, currency: a.balance?.currency ?? null, balance: moneyNumber(a.balance) })),
  };
}

/** A divisão "disponível × reservado" (só com algo reservado). */
function reserveView(balance) {
  if (!balance) return null;
  const total = moneyNumber(balance.total_available);
  const reserved = moneyNumber(balance.reserved);
  const free = moneyNumber(balance.available);
  if (total === null || reserved === null || free === null || !(reserved > 0)) return null;
  const goals = (balance.reserved_goals ?? []).map((g) => ({ goal_id: g.goal_id, name: g.name, amount: moneyNumber(g.amount), currency: g.amount?.currency }));
  return { currency: balance.total_available.currency, total, reserved, free, goalCount: goals.length, goals };
}

/** Projeção do saldo depois de pagar o cartão (fora do período encerrado). */
function projectionView(balance, periodClosed) {
  const p = balance?.after_unpaid_invoices;
  if (!p || periodClosed) return null;
  const amount = moneyNumber(p.amount);
  const payTotal = moneyNumber(p.invoices_total);
  return amount === null || payTotal === null ? null : { amount, payTotal, currency: p.amount.currency };
}

/** As linhas de "Para onde foi" e o que as totaliza. */
function categoriesView(block) {
  if (!block) return { rows: [], total: null, totalByCurrency: null, receipt: null };
  const rows = (block.rows ?? []).map((r) => {
    const name = r.name || "Sem categoria";
    const value = moneyNumber(r.amount);
    return {
      tagId: r.tag_id ?? undefined,
      name,
      value,
      // `null` = a moeda base da organização (quando a linha não tem número, são as somas por moeda que valem).
      currency: r.amount?.currency ?? null,
      byCurrency: value === null && r.by_currency ? r.by_currency.map((m) => ({ currency: m.currency, amount: moneyNumber(m) })) : null,
      converted: Boolean(r.converted),
      color: r.color || resolveCategoryColorForTag({ name, system_key: r.system_key, icon_key: r.icon_key }),
      share: r.share_percent == null ? null : r.share_percent / 100,
      limit: r.budget ? { amount: moneyNumber(r.budget.limit), currency: r.budget.limit?.currency ?? null } : null,
    };
  });
  const total = moneyNumber(block.total);
  return {
    rows,
    total: total === null ? null : { value: total, currency: block.total.currency },
    totalByCurrency: (block.total_by_currency ?? []).map((m) => ({ currency: m.currency, amount: moneyNumber(m) })),
    receipt: consolidationReceipt(block.consolidation),
  };
}

/** Os "Próximos 14 dias". */
const SHORT_MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function upcomingRowsFromOverview(block) {
  return (block?.items ?? []).map((i) => {
    const ymd = String(i.date).slice(0, 10);
    return {
      key: `${i.series_id}|${ymd}`,
      name: i.description,
      value: moneyNumber(i.amount),
      currency: i.amount?.currency ?? null,
      day: Number(ymd.slice(8, 10)),
      monthShort: SHORT_MONTHS[Number(ymd.slice(5, 7)) - 1],
    };
  });
}

/** Orçamentos do mês: o mapa `tag → limite` do "Ajustar orçamento" e das barras de uso, o histórico por categoria. */
export function budgetsViewFromOverview(block, { failed, retry }) {
  const limits = new Map();
  for (const b of block?.items ?? []) {
    limits.set(String(b.tag_id), {
      amount: moneyNumber(b.limit),
      currency: b.currency ?? null,
      id: b.budget_id ?? null,
      baseAmount: moneyNumber(b.base_amount),
      name: b.name ?? "",
      spent: moneyNumber(b.spent),
      usagePercent: Number.isFinite(Number(b.usage_percent)) ? Number(b.usage_percent) : null,
      monthLimit: b.month_limit ? { month: b.month_limit.month, amount: moneyNumber(b.month_limit.amount) } : null,
    });
  }
  const items = block?.items ?? [];
  return {
    limits,
    loaded: true,
    failed,
    retry,
    /** "Seus últimos meses em X": `history: null` no servidor = a leitura falhou (a tela mostra o erro com nova tentativa). */
    historyFor(tagId) {
      // A seção `budgets` inteira falhou (API de orçamentos fora do ar): o histórico não veio, e a pessoa pode tentar de novo.
      if (failed) return { rows: [], loaded: true, failed: true, retry };
      const item = items.find((b) => String(b.tag_id) === String(tagId));
      if (!item) return { rows: [], loaded: true, failed: false, retry };
      if (item.history == null) return { rows: [], loaded: true, failed: true, retry };
      return { rows: item.history.map((h) => ({ month: h.month, spent: moneyNumber(h.spent) })), loaded: true, failed: false, retry };
    },
    /** "Tem orçamento" (para oferecer "Criar orçamento"): `null` no servidor = não deu para saber. */
    budgeted: { tagIds: new Set((block?.budgeted_tag_ids ?? []).map(String)), loaded: true, failed: block?.budgeted_tag_ids == null },
  };
}

/**
 * A fatura da frase "vence hoje". O servidor a escolhe entre TODAS as não pagas (R-22), não só a que `invoices_due` mostra
 * por cartão (que pode ser outra, vencida e mais antiga): por isso a referência leva também a entrada montada das próprias
 * cifras da frase (`entry`), usada quando o card não tem a fatura.
 */
function dueInvoiceRefOf(figures, todayYmd) {
  const entry = entryFromInvoiceItem({
    card_id: figures.card_id,
    public_id: figures.public_id ?? null,
    card_description: figures.card_description,
    brand: figures.brand,
    last4: figures.last4,
    short_name_needs_last4: figures.short_name_needs_last4,
    invoice_month: figures.invoice_month,
    status: figures.invoice_status,
    due_date: todayYmd,
    amount: figures.amount,
    currency: figures.amount?.currency ?? null,
  });
  return { cardId: figures.card_id, month: figures.invoice_month, entry };
}

/**
 * @param {import("../../../api/overview").OverviewResponse | null} data
 * @param {{
 *   organizationId: string | null,
 *   todayYmd: string,
 *   baseCode: string | null,
 *   appliedRange: { start: string, end: string },
 *   fmtAbs: (v: number) => string,
 *   fmtSgn: (v: number) => string,
 *   fmtRowAbs: (v: number, currency?: string | null) => string,
 *   wholeMoney: (v: number) => string,
 *   budgetsFailed: boolean,
 *   retryBudgets: () => void,
 * }} ctx
 */
export function buildOverviewScreen(data, ctx) {
  const period = data?.period ?? null;
  const labelRange = period ? { start: period.start, end: period.end } : ctx.appliedRange;
  const periodClosed = period?.state === "closed";
  const totals = totalsView(data?.totals ?? null);
  const { pace, paceTone } = paceView(data?.pace ?? null);
  const income = data?.totals?.income_reference ?? null;
  const assessment = data?.assessment ?? null;
  // The month comes from the server or from the period on screen; never from the device clock (date foundation lock).
  const statementMonthKey = assessment?.statement_month ?? period?.start ?? ctx.appliedRange?.start ?? null;
  const monthIndex = Number(MONTH_NUMBER.exec(String(statementMonthKey ?? ""))?.[1]) - 1;
  const statementMonth = Number.isFinite(monthIndex) ? monthName(monthIndex) : "";
  const balance = data?.balance ?? null;
  const accountBalances = accountBalancesView(balance);
  const statement = assessment?.situation
    ? statementFromSituation(assessment.situation, {
        fmt: { money: (v, currency) => ctx.fmtRowAbs(v, currency), whole: ctx.wholeMoney },
        monthName: statementMonth,
        closedRange: periodClosed ? labelRange : null,
        todayYmd: ctx.todayYmd,
        paceTone,
        signed: (v) => (v < 0 ? ctx.fmtSgn(v) : ctx.fmtAbs(v)),
      })
    : null;
  const rhythm = buildRhythmSeries(period, data?.spending_curve?.spent ?? null);
  const categories = categoriesView(data?.spending_by_category ?? null);
  const alertsResponse = alertsResponseFromOverview(data?.alerts ?? null, data?.organization_id ?? ctx.organizationId);
  const invoicesBlock = data?.invoices_due ?? null;
  return {
    period,
    labelRange,
    periodHasToday: Boolean(period?.contains_today),
    periodInOneMonth: Boolean(period?.within_one_month),
    periodClosed,
    closedName: periodClosed ? closedPeriodName(labelRange, ctx.todayYmd) : null,
    closedChipLabel: periodClosed ? closedPeriodChipLabel(labelRange) : null,
    closedBalanceDate: periodClosed ? balance?.at_date ?? labelRange.end : null,
    statementMonth,
    ...totals,
    // O que a barra "da sua renda" compara (a renda do perfil); ausente = sem barra.
    monthlyIncome: income ? moneyNumber(income.monthly_income) : null,
    pace,
    paceTone,
    paceDetail: rhythmDetailFigures(data?.pace ?? null),
    accountBalances,
    balanceNegative: Boolean(balance?.negative),
    reserve: periodClosed ? null : reserveView(balance),
    openingBalance: { status: "ready", amount: moneyNumber(balance?.opening) },
    cardProjection: projectionView(balance, periodClosed),
    verdict: assessment?.verdict ?? "neutral",
    tone: TONE_BY_STATUS[assessment?.status] ?? "neutral",
    statement,
    /** A fatura que a frase do topo (`invoice_due_today`) trata: o cartão e o mês (acha a entrada em `invoices.entries`). */
    dueInvoiceRef: assessment?.situation?.code === "invoice_due_today"
      ? dueInvoiceRefOf(assessment.situation.figures, ctx.todayYmd)
      : null,
    alertsResponse,
    rhythmSafe: rhythm.series,
    rhythmMeta: rhythm.meta,
    rhythmExpected: expectedSeries(data?.spending_curve?.expected, rhythm.series.length, rhythm.meta.rhythmMode === "weekly"),
    categories,
    recentTransactions: (data?.recent_transactions?.items ?? []).map(recentRowFromTransaction),
    invoicesBase: invoicesBlock
      ? {
          entries: (invoicesBlock.items ?? []).map(entryFromInvoiceItem),
          failedCards: invoicesBlock.failed_card_count ?? 0,
          failed: (invoicesBlock.failed_cards ?? []).map(failedFromCard),
          cardCount: invoicesBlock.card_count ?? 0,
        }
      : null,
    upcomingRows: upcomingRowsFromOverview(data?.upcoming_recurring ?? null),
    budgetsView: budgetsViewFromOverview(data?.budgets ?? null, { failed: ctx.budgetsFailed, retry: ctx.retryBudgets }),
  };
}
