// api/overview.ts
//
// `GET /v1/overview`: a Visão Geral inteira numa chamada só (assessment, totals, pace, balance, alerts, invoices_due,
// upcoming_recurring, spending_by_category, spending_curve, recent_transactions, budgets).
//
// Contrato: `fincla-api/docs/FRONTEND_API_GUIDE.md` § "GET /v1/overview" e `docs/contracts/overview.example.json`
// (cópia em `__fixtures__/overview.example.json`, presa por `__tests__/overviewContract.test.ts`).
//
// Dinheiro NÃO é desembrulhado aqui: cada campo continua `{amount: string, currency}` (ausência é `null`, nunca zero).
// A única normalização é a das `recent_transactions`, que seguem a forma de `GET /v1/transactions` e passam pela mesma
// de `listTransactions` (`stampCurrency` + `unwrapMoney`): `value` vira número e a moeda da linha fica em `value_currency`.
//
// Cache HTTP: o servidor devolve `ETag` e `Cache-Control: private, no-cache`; o navegador revalida sozinho com
// `If-None-Match` e entrega o corpo guardado num 304. Por isso nada de `If-None-Match` à mão nem de mexer no
// `validateStatus` do axios (um 304 nunca chega aqui como erro).
import apiClient from './client';
import { stampCurrency, unwrapMoney } from './money';
import type { TransactionWithDebtLink } from './transactions';

/** Dinheiro canônico: valor SEMPRE string, moeda junto. */
export interface OverviewMoney {
  amount: string;
  currency: string;
}

/** Valor conhecido da lista, mas aceita código novo do servidor sem quebrar o tipo. */
type Open<T extends string> = T | (string & {});

export const OVERVIEW_SECTIONS = [
  'assessment',
  'totals',
  'pace',
  'balance',
  'alerts',
  'invoices_due',
  'upcoming_recurring',
  'spending_by_category',
  'spending_curve',
  'recent_transactions',
  'budgets',
] as const;
export type OverviewSectionName = (typeof OVERVIEW_SECTIONS)[number];

/**
 * Enums FECHADOS do contrato (guia § GET /v1/overview). Cada tipo abaixo é derivado destas listas, e o teste de contrato
 * confere que todo valor presente no exemplo do backend está aqui: um valor novo no servidor quebra o teste antes de
 * virar caso sem tratamento na tela.
 */
export const OVERVIEW_ENUMS = {
  periodState: ['current', 'closed', 'future'],
  situationLevel: ['good', 'attention', 'urgent'],
  verdict: ['good', 'attention', 'urgent', 'neutral'],
  status: ['negative_balance', 'needs_attention', 'good', 'unknown'],
  paceLevel: ['on_track', 'attention', 'urgent'],
  balanceBasis: ['today', 'end_of_period'],
  reserveState: ['within_available', 'using_goal_money', 'goal_money_exhausted'],
  invoicesState: ['no_card', 'none_due', 'has_due', 'partial'],
  invoiceStatus: ['open', 'closed'],
  categoryKind: ['tag', 'legacy_name', 'uncategorized'],
  sectionErrorCode: ['piece_failed', 'input_unavailable', 'all_cards_failed', 'field_unavailable'],
  alertLevel: ['urgent', 'attention', 'on_track'],
  alertType: [
    'invoice_due',
    'spending_above_income',
    'budget_exceeded',
    'budget_near_limit',
    'category_above_average',
    'no_income',
    'result_on_track',
    'categories_on_track',
  ],
  situationCode: [
    'no_activity',
    'negative_balance_no_income',
    'invoice_due_today',
    'budget_near_limit',
    'spending_above_expected',
    'income_today_cleared_negative',
    'spending_below_expected',
    'closed_vs_expected',
    'closed_result',
  ],
} as const;
type EnumValue<K extends keyof typeof OVERVIEW_ENUMS> = (typeof OVERVIEW_ENUMS)[K][number];

export interface OverviewPeriod {
  start: string;
  end: string;
  today: string;
  state: Open<EnumValue<'periodState'>>;
  contains_today: boolean;
  up_to: string;
  is_whole_month: boolean;
  within_one_month: boolean;
  days: number;
  elapsed_days: number;
}

export interface OverviewCategoryRef {
  tag_id: string;
  name: string;
  color: string | null;
}

export interface OverviewConsolidation {
  target_currency: string;
  rates: unknown[];
  unavailable: string | null;
}

export interface OverviewSituation {
  code: Open<EnumValue<'situationCode'>>;
  level: Open<EnumValue<'situationLevel'>>;
  /** Números do código (o conjunto de chaves muda por código); `{}` quando o código não tem números. */
  figures: Record<string, unknown>;
}

export interface OverviewAssessment {
  statement_month: string;
  income_today: OverviewMoney | null;
  /** `null` quando nenhuma situação vale. */
  situation: OverviewSituation | null;
  verdict: Open<EnumValue<'verdict'>>;
  status: Open<EnumValue<'status'>>;
}

export interface OverviewTotalsByCurrency {
  currency: string;
  income: OverviewMoney;
  expenses: OverviewMoney;
  result: OverviewMoney;
}

export interface OverviewTotals {
  from: string;
  up_to: string;
  known: boolean;
  has_activity: boolean;
  transaction_count: number;
  income: OverviewMoney | null;
  gross_expenses: OverviewMoney | null;
  refunds: OverviewMoney | null;
  expenses: OverviewMoney | null;
  result: OverviewMoney | null;
  income_reference: { monthly_income: OverviewMoney; period_income: OverviewMoney; prorated: boolean } | null;
  by_currency: OverviewTotalsByCurrency[] | null;
  consolidation: OverviewConsolidation | null;
  expense_consolidation: OverviewConsolidation | null;
}

export interface OverviewPaceForecast {
  projected: OverviewMoney;
  projected_whole: OverviewMoney;
  income_whole: OverviewMoney;
  diff_whole: OverviewMoney;
  surplus_whole: OverviewMoney;
  spent_per_day: OverviewMoney;
  spent_per_day_whole: OverviewMoney;
  over_income: OverviewMoney;
  over_income_whole: OverviewMoney;
  remaining_days: number;
  target_per_day: OverviewMoney | null;
  target_per_day_whole: OverviewMoney | null;
}

export interface OverviewPace {
  applies_to_today: boolean;
  monthly_income: OverviewMoney;
  period_income: OverviewMoney;
  expected_to_date: OverviewMoney;
  spent_to_date: OverviewMoney;
  diff: OverviewMoney;
  points: number;
  level: Open<EnumValue<'paceLevel'>>;
  elapsed_days: number;
  period_days: number;
  days_in_month: number;
  full_month: boolean;
  /** `null` com zero dias decorridos. */
  forecast: OverviewPaceForecast | null;
  /** `null` quando os avisos falharam. */
  growth: Array<{ tag_id: string; name: string; color: string | null; increase: OverviewMoney }> | null;
}

export interface OverviewBalanceAccount {
  account_id: string;
  name: string;
  institution: string | null;
  balance: OverviewMoney | null;
}

export interface OverviewBalance {
  basis: Open<EnumValue<'balanceBasis'>>;
  at_date: string;
  known: boolean;
  negative: boolean;
  /** `null` = saldo desconhecido (`known = false`). */
  by_currency: OverviewMoney[] | null;
  converted_total: OverviewMoney | null;
  consolidation: OverviewConsolidation | null;
  account_count: number;
  accounts: OverviewBalanceAccount[];
  after_unpaid_invoices: { amount: OverviewMoney; invoices_total: OverviewMoney } | null;
  opening_date: string | null;
  opening: OverviewMoney | null;
  reserve_as_of: string | null;
  total_available: OverviewMoney | null;
  reserved: OverviewMoney | null;
  available: OverviewMoney | null;
  reserve_state: Open<EnumValue<'reserveState'>> | null;
  using_goal_money: OverviewMoney | null;
  overdraft: OverviewMoney | null;
  reserve_consolidation: OverviewConsolidation | null;
  reserved_goals: Array<{ goal_id: string; name: string; amount: OverviewMoney }> | null;
}

export interface OverviewAlertItem {
  id: string;
  level: Open<EnumValue<'alertLevel'>>;
  type: Open<EnumValue<'alertType'>>;
  category: OverviewCategoryRef | null;
  budget: {
    limit: OverviewMoney;
    spent: OverviewMoney;
    remaining: OverviewMoney;
    over_by: OverviewMoney | null;
    usage_percent: number;
    days_remaining: number;
    per_day: OverviewMoney | null;
    /** `null` sem média (categoria sem histórico, ou orçamento de tag que não é categoria). */
    average: OverviewMoney | null;
    transaction_count: number;
    result_without_overage: OverviewMoney | null;
  } | null;
  trend: {
    spent: OverviewMoney;
    average: OverviewMoney;
    increase_percent: number;
    baseline_months: string[];
    baseline_totals: Array<{ month: string; total: OverviewMoney }>;
    top_details: Array<{
      tag_id: string;
      name: string;
      spent: OverviewMoney;
      average: OverviewMoney;
      increase: OverviewMoney;
    }>;
  } | null;
  income: unknown;
  result: { income: OverviewMoney; expenses: OverviewMoney; result: OverviewMoney } | null;
  on_track_categories: Array<{ category: OverviewCategoryRef; spent: OverviewMoney; average: OverviewMoney }>;
  on_track_baseline_months: string[];
  largest_transactions: Array<{ id: number; description: string; date: string; amount: OverviewMoney }>;
  invoice: {
    card_id: number;
    public_id: string | null;
    card_description: string | null;
    brand: string;
    last4: string;
    short_name_needs_last4: boolean;
    invoice_month: string;
    status: Open<EnumValue<'invoiceStatus'>>;
    due_date: string;
    days_until_due: number;
    amount: OverviewMoney;
  } | null;
  average_per_transaction: OverviewMoney | null;
  average_per_transaction_whole: OverviewMoney | null;
  consolidation: OverviewConsolidation | null;
  expense_consolidation: OverviewConsolidation | null;
}

export interface OverviewAlerts {
  as_of_date: string;
  period_start: string;
  period_end: string;
  days_remaining: number;
  items: OverviewAlertItem[];
  counts: { urgent: number; attention: number; on_track: number };
  all_clear: boolean;
  highest_budget_usage_percent: number | null;
  budgets_comfortable: boolean;
  month_result: { income: OverviewMoney; expenses: OverviewMoney; result: OverviewMoney } | null;
  month_result_by_currency: Array<{ income: OverviewMoney; expenses: OverviewMoney; result: OverviewMoney }>;
  on_track_summary: { count: number; includes_result: boolean; categories_count: number | null } | null;
  rhythm_row: { level: Open<EnumValue<'paceLevel'>> } | null;
  consolidation: OverviewConsolidation | null;
}

export interface OverviewInvoiceItem {
  card_id: number;
  public_id: string | null;
  card_description: string | null;
  brand: string;
  last4: string;
  short_name_needs_last4: boolean;
  /** `null` = o aparelho escolhe a cor. */
  color: string | null;
  currency: string | null;
  has_limit: boolean;
  limit_usage_percent: number | null;
  available_limit: OverviewMoney | null;
  invoice_month: string;
  status: Open<EnumValue<'invoiceStatus'>>;
  is_overdue: boolean;
  overdue: boolean;
  due_date: string;
  closing_date: string | null;
  paid_date: string | null;
  amount: OverviewMoney;
  days_until_due: number;
  days_until_closing: number | null;
  due_soon: boolean;
  can_mark_paid: boolean;
}

export interface OverviewInvoicesDue {
  state: Open<EnumValue<'invoicesState'>>;
  card_count: number;
  failed_card_count: number;
  items: OverviewInvoiceItem[];
  total_due_by_currency: OverviewMoney[] | null;
  failed_cards: Array<{ card_id: number; card_description: string; brand: string; last4: string; color: string }>;
}

export interface OverviewUpcomingRecurring {
  from: string;
  to: string;
  items: Array<{ series_id: string; date: string; description: string; amount: OverviewMoney }>;
  total_by_currency: OverviewMoney[];
}

export interface OverviewCategoryRow {
  kind: Open<EnumValue<'categoryKind'>>;
  tag_id: string | null;
  name: string | null;
  color: string | null;
  icon_key: string | null;
  system_key: string | null;
  amount: OverviewMoney | null;
  by_currency: OverviewMoney[] | null;
  converted: boolean;
  share_percent: number | null;
  budget: { budget_id: string; limit: OverviewMoney } | null;
}

export interface OverviewSpendingByCategory {
  from: string;
  to: string;
  budgets_apply: boolean;
  rows: OverviewCategoryRow[];
  total: OverviewMoney | null;
  total_by_currency: OverviewMoney[] | null;
  consolidation: OverviewConsolidation | null;
}

export interface OverviewSpendingCurve {
  currency: string;
  from: string;
  up_to: string;
  last_point_date: string | null;
  spent: Array<{ date: string; cumulative: string }> | null;
  /** `null` sem renda ou com período que cruza meses. */
  expected: Array<{ date: string; value: string }> | null;
}

/** Linha de `GET /v1/transactions` já normalizada: `value` número, moeda em `value_currency`. */
export type OverviewRecentTransaction = TransactionWithDebtLink;

export interface OverviewRecentTransactions {
  limit: number;
  items: OverviewRecentTransaction[];
}

export interface OverviewBudgets {
  month: string;
  history_months: string[];
  items: Array<{
    budget_id: string;
    tag_id: string;
    name: string;
    color: string | null;
    currency: string;
    limit: OverviewMoney;
    base_amount: OverviewMoney;
    month_limit: { month: string; amount: OverviewMoney } | null;
    spent: OverviewMoney;
    usage_percent: number;
    /** `null` quando a leitura do histórico falhou. */
    history: Array<{ month: string; spent: OverviewMoney }> | null;
  }>;
  budgeted_tag_ids: string[] | null;
}

export interface OverviewSectionError {
  section: OverviewSectionName | (string & {});
  code: Open<EnumValue<'sectionErrorCode'>>;
  /** Só com `field_unavailable` (ex.: `balance.opening`). */
  field: string | null;
  inputs: string[];
}

/**
 * Seção não pedida: a chave NÃO existe. Seção pedida que falhou: a chave vem `null` (+ entrada em `section_errors`).
 * Por isso toda seção é opcional e anulável.
 */
export interface OverviewResponse {
  organization_id: string;
  period: OverviewPeriod;
  assessment?: OverviewAssessment | null;
  totals?: OverviewTotals | null;
  pace?: OverviewPace | null;
  balance?: OverviewBalance | null;
  alerts?: OverviewAlerts | null;
  invoices_due?: OverviewInvoicesDue | null;
  upcoming_recurring?: OverviewUpcomingRecurring | null;
  spending_by_category?: OverviewSpendingByCategory | null;
  spending_curve?: OverviewSpendingCurve | null;
  recent_transactions?: OverviewRecentTransactions | null;
  budgets?: OverviewBudgets | null;
  section_errors: OverviewSectionError[];
}

export interface GetOverviewParams {
  organizationId: string;
  dateStart: string;
  dateEnd: string;
  /** Ausente ou vazio = todas. Uma string já separada por vírgula também vale. */
  sections?: readonly string[] | string;
  recentLimit?: number;
  upcomingDays?: number;
}

/** `sections` no formato do fio (vírgula, sem espaços), ou `undefined` quando se quer todas. */
export const serializeSections = (sections: GetOverviewParams['sections']): string | undefined => {
  if (sections == null) return undefined;
  const list = (typeof sections === 'string' ? sections.split(',') : [...sections]).map((s) => s.trim()).filter(Boolean);
  return list.length ? list.join(',') : undefined;
};

/**
 * Normaliza as linhas de `recent_transactions` como `listTransactions`: a moeda da linha é guardada em
 * `value_currency` ANTES de `unwrapMoney` reduzir `value` a número.
 */
const normalizeRecentTransactions = (block: OverviewRecentTransactions | null | undefined) => {
  if (!block || !Array.isArray(block.items)) return block;
  return {
    ...block,
    items: block.items.map((row) =>
      unwrapMoney(stampCurrency(row as unknown as Record<string, unknown>, 'value')) as unknown as OverviewRecentTransaction,
    ),
  };
};

export const getOverview = async (
  { organizationId, dateStart, dateEnd, sections, recentLimit, upcomingDays }: GetOverviewParams,
  options?: { signal?: AbortSignal },
): Promise<OverviewResponse> => {
  const response = await apiClient.get<OverviewResponse>('/overview', {
    params: {
      organization_id: organizationId,
      date_start: dateStart,
      date_end: dateEnd,
      sections: serializeSections(sections),
      recent_limit: recentLimit,
      upcoming_days: upcomingDays,
    },
    signal: options?.signal,
  });
  const data = response.data;
  if (data && 'recent_transactions' in data && data.recent_transactions) {
    return { ...data, recent_transactions: normalizeRecentTransactions(data.recent_transactions) as OverviewRecentTransactions };
  }
  return data;
};
