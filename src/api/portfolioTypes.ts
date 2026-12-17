// api/portfolioTypes.ts
/**
 * Tipos do contrato da Carteira de Investimentos (SPEC-servidor.md §4; os nomes do servidor valem, SPEC-telas A4 e o
 * Apêndice "Mapa de nomes"). Rotas E1–E18, E6b, E15p (`portfolio.ts`) e E21/E22/E22b (`accounts.ts`).
 *
 * Dinheiro fica na forma do fio (`Money = {amount, currency}`, string decimal): a tela formata com a moeda do próprio
 * valor (R-G2). Ausência é `null`, nunca `"0.00"` (R-G1). Percentual é string em pontos percentuais (`"1.05"` = 1,05%).
 *
 * As chaves destes tipos são conferidas contra as fixtures do servidor por `__tests__/portfolioContractKeys.ts` (tsc).
 * Os pacotes de tela T5–T10 trazem os próprios tipos (E19, E20, E23, push, transfers) nos arquivos de API deles.
 */

// ---------------------------------------------------------------- convenções (§4.1)

export interface Money {
  amount: string;
  currency: string;
}

/** Pontos percentuais, 2 casas, half-up (`"1.05"`, `"-1.04"`). */
export type Percent = string;

export interface ConsolidationRate {
  base: string;
  quote: string;
  rate: string;
  quoted_on: string;
}

export interface AggregatedMoney {
  total: Money | null;
  by_currency: Money[];
  consolidation: {
    target_currency: string;
    rates: ConsolidationRate[];
    unavailable: null | 'quote_unavailable' | 'not_converted';
  };
}

export type ReasonCode =
  | 'FIRST_CHECK'
  | 'FIRST_VALUATION'
  | 'FLOW_ANSWER_MISSING'
  | 'NOT_CHECKED_IN_MONTH'
  | 'CHAIN_BROKEN'
  | 'NON_POSITIVE_BASE'
  | 'MISSING_COST'
  | 'GAIN_ONLY_FROM_CONVERSION'
  | 'NO_INSTITUTION_IN_CURRENCY'
  | 'NO_DECLARATION'
  | 'BUCKET_HAS_NO_RETURN';

/** Motivo de "sem dados para calcular". `code` é aberto de propósito: um código novo do servidor não quebra a tela. */
export interface Reason {
  code: ReasonCode | (string & {});
  params: Record<string, unknown>;
}

export type AuthorRole = 'owner' | 'member' | 'consultant';

export interface Author {
  user_id: string | null;
  name: string;
  role: AuthorRole;
  via: 'app' | 'connector';
}

/** Rótulo de autoria pronto (R-G15): `null` = nada a mostrar. */
export type AuthorLabel =
  | null
  | { kind: 'consultant'; name: string | null }
  | { kind: 'connector'; name: string | null; consultant: boolean };

export interface Undo {
  method: 'POST' | 'DELETE' | 'PATCH' | 'PUT';
  path: string;
  body: Record<string, unknown> | null;
}

/** Corpo de erro do projeto (`map_domain_error_to_http`): a tela lê `error` + `params`. */
export interface InvestmentErrorDetail {
  error: string;
  code: string;
  message: string;
  type: 'not_found' | 'conflict' | 'validation' | 'forbidden' | string;
  params?: Record<string, unknown> | null;
}

// ---------------------------------------------------------------- vocabulário (A4)

export type AssetClass = 'fixed_income' | 'equity' | 'fund' | 'crypto' | 'other' | 'unspecified';
export type BucketClass = 'idle_cash' | 'unspecified';

export type ProductType =
  | 'cdb'
  | 'lci'
  | 'lca'
  | 'treasury'
  | 'debenture'
  | 'other_fixed_income'
  | 'stock'
  | 'reit'
  | 'etf'
  | 'fund'
  | 'pension_fund'
  | 'crypto'
  | 'other';

export type InstitutionKind = 'bank_or_broker' | 'retirement' | 'crypto' | 'other';
export type ValueStatus = 'checked' | 'estimated';
export type FlowAnswer = 'added' | 'withdrew' | 'untouched';
export type CompositionStatus = 'exact' | 'estimated';
export type InstitutionFlag = 'idle_cash' | 'missing_answer' | 'unspecified' | 'stale' | 'estimated';
export type YieldKind = 'cdi_percent' | 'ipca_plus' | 'prefixed_annual' | 'selic_plus';
export type ViewerRole = 'owner' | 'member' | 'consultant';

// ---------------------------------------------------------------- objetos reutilizados (§4.3)

export interface AlertParams {
  position_id?: string;
  position_name?: string;
  account_id?: string;
  account_name?: string;
  account_short_name?: string;
  maturity_on?: string;
  days_left?: number;
  status?: 'upcoming' | 'due_today' | 'overdue';
  value?: Money;
  checked_on?: string;
  missing_month?: string;
  last_value?: Money;
  last_checked_on?: string;
  days_since?: number;
}

export interface SnoozeOption {
  /** `in_7_days`, `week_before_maturity`, `on_maturity`, `end_of_month`: a tela só traduz o código e manda o `until`. */
  code: string;
  until: string;
}

export interface Alert {
  alert_key: string;
  kind: 'maturity' | 'stale' | (string & {});
  subject_id: string;
  cycle_key: string;
  params: AlertParams;
  open_target: { type: 'position' | 'institution' | (string & {}); id: string };
  snooze_options: SnoozeOption[];
}

export interface PendingNewMoneyItem {
  kind: 'transfer' | 'declaration' | (string & {});
  id: string;
  on: string;
  amount?: Money;
  direction?: 'added' | 'withdrew';
}

export interface PendingNewMoney {
  amount: Money;
  since: string;
  items: PendingNewMoneyItem[];
}

export interface LastCheck {
  check_id: string;
  checked_on: string;
  value: Money;
  days_ago: number;
  recorded_by: Author;
  author_label: AuthorLabel;
}

export interface LastMonth {
  month: string;
  gain: Money | null;
  percent: Percent | null;
  reason: Reason | null;
}

export interface MissingAnswer {
  check_id: string;
  month: string;
  period_start: string;
  period_end: string;
}

export interface SubtitleHint {
  crypto_quantity: { quantity: string; unit: string } | null;
  only_quick_split: boolean;
}

export interface InstitutionSummary {
  account_id: string;
  name: string;
  short_name: string;
  account_type: 'investment' | 'crypto';
  kind: InstitutionKind;
  currency: string;
  declared: boolean;
  value: Money;
  value_status: ValueStatus;
  value_source: 'check' | 'ledger_balance';
  last_check: LastCheck | null;
  pending_new_money: PendingNewMoney | null;
  last_month: LastMonth | null;
  idle_cash: Money | null;
  unspecified: Money | null;
  position_count: number;
  position_names: string[];
  subtitle_hint: SubtitleHint;
  flags: InstitutionFlag[];
  missing_answers: MissingAnswer[];
  alerts: Alert[];
  /** Só na resposta de cadastro (E5) e em E2. */
  composition_status?: CompositionStatus;
}

export interface BucketDetail {
  declared: Money;
  declared_on: string | null;
  pending: Money | null;
  pending_since: string | null;
  acknowledged: boolean;
}

export interface PositionSummary {
  position_id: string;
  account_id: string | null;
  institution_name: string | null;
  institution_short_name: string | null;
  name: string;
  asset_class: AssetClass | 'idle_cash';
  product_type: ProductType | null;
  origin: string;
  currency: string;
  value: Money;
  value_status: 'exact' | 'estimated';
  value_source: 'manual' | 'calculated' | 'bucket_move';
  valued_on: string;
  days_ago: number;
  maturity_on: string | null;
  days_to_maturity: number | null;
  average_price: Money | null;
  quantity: string | null;
  is_bucket: boolean;
  bucket_detail: BucketDetail | null;
  author_label: AuthorLabel;
  suggested_by_name: string | null;
  alerts: Alert[];
}

export interface MonthReturn {
  month: string;
  period_start: string;
  period_end: string;
  start_value: Money;
  end_value: Money;
  new_money: Money | null;
  flow_answer: FlowAnswer | null;
  gain: Money | null;
  percent: Percent | null;
  reason: Reason | null;
  assumptions: string[];
}

export interface ClassSegment {
  asset_class: AssetClass;
  value: Money;
  share_percent: Percent;
  position_count: number;
  institution_names: string[];
  positions: PositionSummary[];
}

export interface IdleCashByInstitution {
  account_id: string;
  name: string;
  /** `declared + pending`: a tela não soma dinheiro. */
  amount: Money;
  declared: Money;
  pending: Money | null;
  pending_since: string | null;
}

export interface ClassBarResponse {
  currency: string;
  bar_total: Money;
  segments: ClassSegment[];
  composition_status: CompositionStatus;
  idle_cash: { total: Money; by_institution: IdleCashByInstitution[] } | null;
}

// ---------------------------------------------------------------- E1 `GET /v1/investments`

export type PortfolioSort = 'value' | 'name' | 'oldest_check';

export interface MissingInstitution {
  account_id: string;
  name: string;
  reason: Reason;
}

export interface LastMonthByCurrency {
  currency: string;
  gain: Money | null;
  percent: Percent | null;
  reason: Reason | null;
  missing: MissingInstitution[];
  assumptions: string[];
}

export interface PortfolioLastMonth {
  month: string;
  through: string | null;
  by_currency: LastMonthByCurrency[];
}

export interface MonthInProgress {
  month: string;
  checked_count: number;
  total_count: number;
  missing_count: number;
  missing: { account_id: string; name: string; short_name: string; reason?: Reason }[];
}

export interface YearMissingAnswer {
  check_id: string;
  account_id: string;
  name: string;
  short_name: string;
  month: string;
  period_start: string;
  period_end: string;
}

export interface YearByCurrency {
  currency: string;
  gain: Money | null;
  percent: Percent | null;
  since: string | null;
  until: string | null;
  reason: Reason | null;
  assumptions: string[];
  known_parts: { account_id: string; name: string; short_name: string; gain: Money }[];
  missing_answers: YearMissingAnswer[];
}

export interface NewMoneyYearByCurrency {
  currency: string;
  amount: Money | null;
  known_amount: Money;
  includes_pending: Money | null;
  includes_pending_since: string | null;
  since: string;
  until: string;
  missing_answers: YearMissingAnswer[];
}

export interface SnoozedAlert {
  action_id: string;
  alert: Alert;
  snooze_until: string;
}

export interface DetailInvite {
  account_id: string;
  account_name: string;
  account_short_name: string;
  amount: Money;
  reward: 'maturity_alert' | 'return_per_investment';
}

/** Cartão de sugestão do consultor (E19, T10). Aqui só o que E1 devolve; o pacote T10 detalha. */
export interface PortfolioSuggestion {
  suggestion_id: string;
  [key: string]: unknown;
}

export interface PortfolioResponse {
  today: string;
  timezone: string;
  state: 'empty' | 'active';
  /** `null` com `state = "empty"`: os números do topo ficam escondidos. */
  totals: AggregatedMoney | null;
  totals_estimated_part: Money[];
  last_month: PortfolioLastMonth | null;
  month_in_progress: MonthInProgress | null;
  year: { year: number; by_currency: YearByCurrency[] } | null;
  new_money_year: { year: number; by_currency: NewMoneyYearByCurrency[] } | null;
  classes_by_currency: ClassBarResponse[];
  alerts: {
    active: Alert[];
    snoozed: { count: number; next_return_on: string | null; items: SnoozedAlert[] };
  };
  detail_invite: DetailInvite | null;
  institutions: InstitutionSummary[];
  institution_count: number;
  positions_without_institution: PositionSummary[];
  suggestions: PortfolioSuggestion[];
  viewer: { role: ViewerRole };
}

// ---------------------------------------------------------------- E2 `GET …/institutions/{account_id}`

export type ChartRange = '6m' | '12m' | 'all';

export interface ChartPoint {
  on: string;
  value?: Money;
  estimated: boolean;
}

export interface InstitutionCheck {
  check_id: string;
  month: string;
  checked_on: string;
  period_start: string | null;
  period_end: string | null;
  value: Money;
  flow_answer: FlowAnswer | null;
  /** Valor que a pessoa informou, sem sinal; `null` com `untouched` ou sem resposta. */
  flow_amount: Money | null;
  /** F do período, com sinal. */
  new_money: Money | null;
  gain: Money | null;
  percent: Percent | null;
  reason: Reason | null;
  recorded_by: Author;
  author_label: AuthorLabel;
  superseded: boolean;
}

/** Linha corrente ("dezembro ainda não conferido"). */
export interface InstitutionPendingMonth {
  month: string;
  status: 'not_checked';
  pending_new_money: PendingNewMoney | null;
}

export interface InstitutionResponse extends InstitutionSummary {
  today: string;
  timezone: string;
  cumulative: {
    since: string | null;
    gain: Money | null;
    percent: Percent | null;
    reason: Reason | null;
    assumptions: string[];
    missing: unknown[];
  };
  chart: ChartPoint[];
  positions: PositionSummary[];
  composition_status: CompositionStatus;
  checks: (InstitutionCheck | InstitutionPendingMonth)[];
}

// ---------------------------------------------------------------- E3 `GET …/positions/{position_id}`

export interface PositionConditions {
  product_type: ProductType | null;
  yield_kind: YieldKind | null;
  yield_value: string | null;
  applied_amount: Money | null;
  applied_on: string | null;
  maturity_on: string | null;
  liquidity: 'at_maturity' | 'daily' | null;
  ticker: string | null;
  market: string | null;
  quantity: string | null;
  average_price: Money | null;
  cost: Money | null;
  unit_price: Money | null;
  dividends_received: Money | null;
}

export interface SinceApplied {
  method: 'simple_return' | 'cost_basis_return';
  gain: Money | null;
  percent: Percent | null;
  includes_dividends: Money | null;
  reason: Reason | null;
}

export interface PositionValuation {
  valuation_id: string;
  as_of: string;
  value?: Money;
  gain: Money | null;
  percent: Percent | null;
  reason: Reason | null;
  author_label: AuthorLabel;
}

export interface PositionResponse extends PositionSummary {
  today: string;
  timezone: string;
  conditions: PositionConditions;
  since_applied: SinceApplied;
  last_month: MonthReturn | null;
  maturity: { on: string; days_left: number; alert_on: string; alert_sent_on: string | null } | null;
  /** `null` num balde (BUCKET_HAS_NO_RETURN); `[]` com uma só avaliação. */
  chart: ChartPoint[] | null;
  valuations: PositionValuation[];
  suggestion: { suggestion_id: string; suggested_by_name: string | null } | null;
}

// ---------------------------------------------------------------- E4–E10 (cadastro)

export interface InstitutionSuggestion {
  source: 'account' | 'transfer_destination';
  account_id: string | null;
  name: string;
  kind_hint: 'bank_or_broker' | 'crypto' | null;
  hint: 'already_in_accounts' | 'seen_in_transfers';
}

export interface NewAccountBody {
  name: string;
  kind: InstitutionKind;
  currency?: string;
}

/** E5. `account_id` OU `new_account` (os dois ou nenhum: 422). `value: null` só com `account_id`. */
export interface CreateInstitutionBody {
  account_id?: string;
  new_account?: NewAccountBody;
  value: string | null;
  as_of?: string;
  split?: { fixed_income?: string; equity?: string };
}

export interface CreateInstitutionResponse {
  institution: InstitutionSummary;
  check_id: string | null;
  created_position_ids: string[];
  undo: Undo | null;
}

export type ExcessAnswer = 'new_money' | 'already_in_total';

/** E6, E7 (prévia) e itens de E6b. Os campos de classe seguem R-C7 do servidor. */
export interface PositionBody {
  account_id?: string | null;
  currency?: string;
  product_type: ProductType;
  asset_class?: AssetClass;
  name?: string;
  value?: string | null;
  as_of?: string;
  source_bucket?: BucketClass | null;
  excess_answer?: ExcessAnswer | null;
  applied_amount?: string;
  applied_on?: string;
  yield_kind?: YieldKind;
  yield_value?: string;
  maturity_on?: string;
  liquidity?: 'at_maturity' | 'daily';
  dividends_received?: string;
  ticker?: string;
  market?: string;
  quantity?: string;
  average_price?: string;
  unit_price?: string;
  suggestion_id?: string;
}

export interface CreatePositionResponse {
  position: PositionSummary;
  institution: InstitutionSummary | null;
  bucket_after: Money | null;
  new_money_declared: Money | null;
  check_requested: boolean;
  undo: Undo | null;
}

export interface PositionPreviewResponse {
  suggested_name: string | null;
  value: Money | null;
  cost: Money | null;
  since_applied: Pick<SinceApplied, 'gain' | 'percent' | 'includes_dividends' | 'reason'>;
  maturity: { on: string; days_left: number; alert_on: string } | null;
  bucket_after: Money | null;
  available: Money | null;
  excess: Money | null;
}

export type BucketPositionBody = Omit<PositionBody, 'account_id' | 'source_bucket' | 'excess_answer'>;

export interface BucketDeclarationBody {
  source_bucket: BucketClass;
  items: BucketPositionBody[];
  acknowledge_rest: boolean;
  excess_answer?: ExcessAnswer;
}

export interface BucketDeclarationResponse {
  batch_id: string;
  positions: PositionSummary[];
  institution: InstitutionSummary;
  bucket_after: Money | null;
  new_money_declared: Money | null;
  check_requested: boolean;
  undo: Undo | null;
}

export interface BucketDeclarationPreviewResponse {
  available: Money;
  items_total: Money;
  /** `null` em instituição sem número (livro 0). */
  bucket_after: Money | null;
  new_money_declared: Money | null;
  exceeds: boolean;
  excess: Money | null;
}

export interface BatchUndoResponse {
  batch_id: string;
  undone_count: number;
}

/** E8: só atributos; `value` é proibido (422). `null` limpa os opcionais. */
export type PositionPatchBody = Partial<{
  name: string;
  product_type: ProductType | null;
  yield_kind: YieldKind | null;
  yield_value: string | null;
  maturity_on: string | null;
  liquidity: 'at_maturity' | 'daily' | null;
  ticker: string | null;
  quantity: string | null;
  average_price: string | null;
  dividends_received: string | null;
}>;

export interface PositionWriteResponse {
  position: PositionSummary;
  undo: Undo | null;
}

export interface PositionDeleteResponse {
  position_id: string;
  deleted: boolean;
  undo: Undo | null;
}

export interface ValuationBody {
  value?: string;
  unit_price?: string;
  as_of?: string;
}

export interface ValuationResponse {
  valuation_id: string;
  position: PositionSummary;
  last_month: MonthReturn | null;
  undo: Undo | null;
}

export interface ValuationUndoResponse {
  valuation_id: string;
  undone: boolean;
  position: PositionSummary;
}

export interface DeclarationUndoResponse {
  [key: string]: unknown;
}

// ---------------------------------------------------------------- E11–E16 (conferência e fluxo)

export interface CheckDraftPrefill {
  flow_answer: 'added' | 'withdrew';
  amount: Money;
  items: { kind: 'transfer' | 'declaration'; id: string; on: string; amount: Money; direction: 'added' | 'withdrew' }[];
}

export interface CheckDraftPendingAnswer {
  check_id: string;
  month: string;
  period_start: string;
  period_end: string;
  start_value: Money;
  end_value: Money;
}

export interface CheckDraftRow {
  account_id: string;
  name: string;
  short_name: string;
  currency: string;
  last_check: { checked_on: string; value: Money } | null;
  stale: boolean;
  stale_alert: 'active' | 'snoozed' | 'dismissed' | null;
  question_since: string | null;
  prefill: CheckDraftPrefill | null;
  pending_answers: CheckDraftPendingAnswer[];
}

export interface CheckDraftResponse {
  today: string;
  /** Só quando quem lê é consultor (R-M1); `null` para a própria pessoa. */
  client_first_name: string | null;
  rows: CheckDraftRow[];
}

export interface CheckRowBody {
  account_id: string;
  value: string | null;
  as_of?: string;
  flow_answer: FlowAnswer | null;
  flow_amount: string | null;
}

export interface CheckBatchBody {
  rows: CheckRowBody[];
}

export interface CheckPreviewRow {
  account_id: string;
  complete: boolean;
  gain: Money | null;
  percent: Percent | null;
  reason: Reason | null;
  warnings: Reason[];
}

export interface CheckPreviewResponse {
  rows: CheckPreviewRow[];
  complete_count: number;
  total_count: number;
  gain_by_currency: { currency: string; gain: Money | null; percent: Percent | null }[];
  value_of_complete_by_currency: Money[];
}

export interface CheckBatchResponse {
  batch_id: string;
  saved_count: number;
  checks: { check_id: string; account_id: string }[];
  institutions: InstitutionSummary[];
  totals: AggregatedMoney;
  undo: Undo | null;
}

export interface FlowAnswerBody {
  flow_answer: FlowAnswer;
  flow_amount: string | null;
}

export interface FlowAnswerResponse {
  check_id: string;
  answer_id: string;
  institution: InstitutionSummary;
  year: YearByCurrency | null;
  undo: Undo | null;
}

export interface FlowAnswerUndoResponse {
  [key: string]: unknown;
}

export interface FlowPreviewResponse {
  check_id: string;
  month: string;
  gain: Money | null;
  percent: Percent | null;
  reason: Reason | null;
}

export interface InstitutionFlowBody {
  direction: 'added' | 'withdrew';
  amount: string;
  occurred_on?: string;
}

export interface InstitutionFlowResponse {
  flow_id: string;
  institution: InstitutionSummary;
  undo: Undo | null;
}

// ---------------------------------------------------------------- E17, E18

export interface InstitutionPatchBody {
  kind?: InstitutionKind;
  idle_acknowledged?: boolean;
  detail_invite_dismissed?: boolean;
}

export interface InstitutionWriteResponse {
  institution: InstitutionSummary;
  undo: Undo | null;
}

export type AlertAction = 'snooze' | 'dismiss';

export interface AlertActionBody {
  alert_key: string;
  action: AlertAction;
  /** Obrigatório em `snooze`: um `until` de `snooze_options` do aviso. */
  snooze_until?: string;
}

export interface AlertActionResponse {
  action_id: string;
  alert_key: string;
  action: AlertAction;
  snooze_until: string | null;
  undo: Undo | null;
}

export interface AlertActionUndoResponse {
  action_id: string;
  action: AlertAction;
  undone: boolean;
}

// ---------------------------------------------------------------- E21, E22, E22b (Minhas Contas)

export interface AccountsOverviewResponse {
  today: string;
  timezone: string;
  available: {
    total: AggregatedMoney;
    change: { month: string; by_currency: { currency: string; amount: Money }[] } | null;
    account_count: number;
  };
  invested: {
    total: AggregatedMoney;
    by_currency: Money[];
    last_month: PortfolioLastMonth | null;
    month_in_progress: MonthInProgress | null;
    account_count: number;
    without_institution: { by_currency: Money[]; position_count: number } | null;
  };
  changes: {
    cash: { month: string; items: { account_id: string; name: string; amount: Money }[] };
    investments: { month: string; items: { account_id: string; name: string; gain: Money }[] };
    stable: { account_id: string; name: string; month: string }[];
    no_data: { account_id: string; name: string; reason: Reason }[];
    new_money_not_yield: { account_id: string; name: string; amount: Money; since: string }[];
    changed_count: number;
  };
  cash_accounts: {
    account_id: string;
    name: string;
    type: string;
    balance: Money;
    change: { month: string; amount: Money; since: string | null } | null;
    stable: boolean;
    last_movement_on: string | null;
    outside_available: boolean;
  }[];
  investment_accounts: InstitutionSummary[];
}

export interface MonthEndBalancesResponse {
  account_id: string;
  currency: string;
  /** `balance` é `null` antes da abertura da conta (nunca o saldo inicial inventado). */
  points: { month: string; on: string; balance: Money | null; partial: boolean }[];
}

export interface MonthSummaryResponse {
  account_id: string;
  month: string;
  currency: string;
  entries_count: number;
  income: Money;
  expenses: Money;
  transfers_in: Money;
  transfers_out: Money;
  debt_movements: { inflow: Money; outflow: Money };
  inflow: Money;
  outflow: Money;
}
