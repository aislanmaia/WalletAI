// api/debtsTypes.ts
/**
 * Tipos do contrato de Dívidas (SPEC-backend.md §4; nomes do BE valem, SPEC-telas C3).
 *
 * Dinheiro fica na forma do fio (`Money = {amount, currency}`, string decimal): a tela formata com a moeda da
 * própria dívida (R-G3, R-G19). Ausência é `null`, nunca `"0.00"` (R-G1).
 */

// ---------------------------------------------------------------- convenções (§4.1)

export interface Money {
  amount: string;
  currency: string;
}

export type RatePeriod = 'month' | 'year';
export type RateBasis = 'effective' | 'nominal';

export interface Rate {
  value: string;
  period: RatePeriod;
  basis: RateBasis;
}

export interface AggregatedMoney {
  total: Money | null;
  by_currency: Money[];
  consolidation: {
    target_currency: string;
    rates: unknown[];
    unavailable: null | 'not_converted';
  };
}

/** `params` de aviso: dinheiro como string quantizada na moeda da dívida (R-M10), datas ISO, outros decimais string. */
export interface Diagnostic {
  code: string;
  params?: Record<string, unknown> | null;
}

export type CalculationStatus =
  | 'calculated'
  | 'declared'
  | 'estimated'
  | 'insufficient_data'
  | 'unsupported'
  | 'unavailable';

export interface Calculation {
  status: CalculationStatus;
  reasons: Diagnostic[];
  warnings: Diagnostic[];
  assumptions: Diagnostic[];
  bundle?: { rule_id: string; bundle_hash: string } | null;
  error_code: string | null;
}

export type AuthorRole = 'owner' | 'member' | 'consultant';

export interface Author {
  user_id: string | null;
  name: string;
  role: AuthorRole;
}

export interface Undo {
  method: 'POST' | 'DELETE' | 'PATCH';
  path: string;
  body: Record<string, unknown> | null;
}

/** Corpo de erro do projeto (`map_domain_error_to_http`); a tela lê `error` + `params` (SPEC-telas C-Erros). */
export interface DebtErrorDetail {
  error: string;
  code: string;
  message: string;
  type: 'not_found' | 'conflict' | 'validation' | 'forbidden' | string;
  params?: Record<string, unknown> | null;
}

// ---------------------------------------------------------------- enums

export type DebtFamily = 'home' | 'vehicle' | 'loans' | 'overdraft' | 'people' | 'other';
export type DebtStatus = 'active' | 'settled' | 'archived';
export type CalculationMode = 'calculated' | 'declared';
export type EntryMode = 'quick' | 'complete';
export type Amortization = 'price' | 'sac' | 'zero_rate' | 'declared' | 'revolving';
export type RateSource = 'contract' | 'implied_rate';
export type SettlementMode = 'auto' | 'confirm';
export type ProductType =
  | 'vehicle_loan'
  | 'mortgage'
  | 'personal_loan'
  | 'payroll_loan'
  | 'student_loan'
  | 'card_installment_plan'
  | 'revolving_card'
  | 'overdraft'
  | 'line_of_credit'
  | 'informal_loan'
  | 'bnpl'
  | 'other';
export type InstallmentStatus =
  | 'paid_before_fincla'
  | 'paid'
  | 'partially_paid'
  | 'due'
  | 'overdue'
  | 'to_confirm'
  | 'projected'
  | 'settled';
/** Escolha do banco num extra; `null` = "não sei" (fica `reduce_term` + "a confirmar"). */
export type PrepaymentApplication = 'reduce_term' | 'reduce_payment';
export type ObservationSource = 'bank_app' | 'statement' | 'bill' | 'support';

// ---------------------------------------------------------------- objetos reutilizados (§4.3)

export interface InstallmentRef {
  seq: number;
  number: number;
  due_date: string;
  amount: Money;
}

export interface ImpliedRateOffer {
  rate: Rate;
  rate_annual: Rate;
  source: 'balance' | 'payoff_quote' | 'observed_balance';
  based_on: { amount: Money; on: string };
  if_accepted: { remaining_total: Money; future_interest: Money; installment: Money; last_installment: Money };
}

export interface DebtListItem {
  id: string;
  name: string;
  counterparty_name: string | null;
  product_type: ProductType;
  family: DebtFamily;
  currency: string;
  status: DebtStatus;
  /** K10: o dinheiro foi direto para o vendedor (escolha lembrada). Falso quando há dinheiro registrado. */
  disbursement_to_vendor?: boolean;
  calculation_mode: CalculationMode;
  entry_mode: EntryMode;
  amortization: Amortization;
  rate: Rate | null;
  rate_annual: Rate | null;
  rate_source: RateSource | null;
  /** `null` no cheque especial (saldo único, sem parcela): nunca zero. */
  installment_amount: Money | null;
  installments: { paid: number; total: number | null; remaining: number };
  next_installment: InstallmentRef | null;
  last_due_date: string | null;
  remaining_total: Money | null;
  remaining_total_display: { count: number; installment: Money } | null;
  principal_outstanding: Money | null;
  future_interest: Money | null;
  overdue: { count: number; amount: Money; since: string } | null;
  to_confirm_count: number;
  pending_application_count: number;
  this_month: (InstallmentRef & { status: InstallmentStatus }) | null;
  implied_rate_offer: ImpliedRateOffer | null;
  created_by: Author;
  created_at: string;
  settled_on: string | null;
  /** O valor pago na quitação (o mesmo `settlement.paid`); `null` em dívida ativa, arquivada ou com a quitação desfeita. */
  settlement_paid: Money | null;
  archived_at: string | null;
  calculation: Calculation;
}

export interface LenderQuote {
  amount: Money;
  quoted_on: string;
  source?: ObservationSource | null;
  event_id: string;
  discount: Money | null;
}

export interface DebtTerms {
  strategy: string;
  principal: Money | null;
  rate: Rate | null;
  rate_input: Rate | null;
  number_of_payments: number | null;
  start_date: string;
  first_due_date: string | null;
  payment_amount: Money | null;
  payment_source: 'calculated' | 'contract' | 'declared';
  fees_per_installment: Money | null;
  cet_annual: Rate | null;
  jurisdiction: string | null;
  parameter_sources: { path: string; source: string }[];
  version: number;
  since: string;
  recorded_at: string;
  payment_check: { informed: Money; calculated: Money; difference: Money; tolerance: Money; matches: boolean } | null;
}

export type TermsCompletenessKey = 'payment' | 'installments' | 'due_day' | 'rate' | 'amortization' | 'principal';

export interface DebtPosition {
  as_of: string;
  principal_not_due: Money | null;
  payoff_today: {
    amount: Money;
    discount: Money;
    on: string;
    status: 'estimated';
    lender_quote: { amount: Money; quoted_on: string; event_id: string; discount: Money | null } | null;
  } | null;
  latest_lender_quote: LenderQuote | null;
  next_installment_split: { interest: Money; principal: Money } | null;
  last_observed: { date: string; amount: Money; source: ObservationSource | null; event_id: string } | null;
  divergence: { date: string; observed: Money; estimated: Money; difference: Money } | null;
}

export interface PendingPrepaymentApplication {
  movement_id: string;
  occurred_on: string;
  amount: Money;
  if_reduce_term: { remaining: number; interest_saved: Money };
  if_reduce_payment: { installment: Money; interest_saved: Money };
}

export interface DebtSettlement {
  settled_on: string;
  paid: Money;
  principal: Money;
  cost: Money;
  principal_discount: Money | null;
  interest_forgone: Money | null;
  estimate_at_the_time: Money | null;
  account: { id: string; name: string } | null;
  movement_id: string;
  event_id: string;
  reopens_if_undone: { installments: InstallmentRef[]; total: Money | null };
}

/** Bloco do cheque especial (rotativo) em `DebtDetail.revolving` e `DebtPreviewResponse.revolving`. */
export interface Revolving {
  /** Taxa mensal efetiva. */
  rate: Rate;
  rate_annual: Rate | null;
  /** O saldo informado e a data dele: de onde correm as cobranças mensais. */
  anchor: { date: string; amount: Money; source: 'opening' | 'observed' };
  /** Principal + juros acumulados hoje. */
  balance_today: Money | null;
  /** Juros ainda não cobrados. */
  accrued_interest: Money | null;
  /** Juros da próxima cobrança, sem pagar nada antes. */
  monthly_interest_now: Money | null;
  next_charge_date: string | null;
  paid_since_anchor: { interest: Money; principal: Money };
  /** Saldo sem pagar nada: 3, 6 e 12 meses. */
  if_no_payment: { months: number; on: string; balance: Money }[];
  /** Taxa mensal acima de 8% (teto do BCB para o cheque especial). */
  /** `null` fora do BR (sem teto legal): tratar como “sem aviso”. */
  rate_above_legal_cap: boolean | null;
}

/** E31 `GET /v1/debts/{id}/revolving-payoff`: pagar `monthly_payment` por mês até zerar. Campo que não se aplica vem `null`, nunca 0. */
export interface RevolvingPayoffResponse {
  calculation: Calculation;
  as_of: string;
  monthly_payment: Money;
  /** O pagamento só cobre os juros (ou menos): a dívida não diminui. */
  never_ends: boolean | null;
  /** Com `never_ends`: os juros do mês que o pagamento não cobre. */
  monthly_interest: Money | null;
  /** Acaba, mas depois de 600 meses. */
  exceeds_horizon: boolean | null;
  months: number | null;
  payoff_date: string | null;
  total_interest: Money | null;
  total_paid: Money | null;
  last_payment: Money | null;
}

export interface DebtDetail extends DebtListItem {
  payment_kind?: PaymentKind;
  /** K4: há dinheiro do empréstimo ativo registrado (movimentação `disbursement`). Nunca nulo. */
  has_disbursement?: boolean;
  first_period_days?: number | null;
  grace?: DebtGrace | null;
  rates?: DebtRates | null;
  original_principal: Money | null;
  principal_paid_share: string | null;
  terms: DebtTerms;
  terms_completeness: {
    informed: number;
    total: number;
    items: { key: TermsCompletenessKey; informed: boolean }[];
  } | null;
  position: DebtPosition;
  pending_confirmations: {
    installments: InstallmentRef[];
    prepayment_applications: PendingPrepaymentApplication[];
  };
  payment_account: { id: string; name: string; currency: string; is_active: boolean } | null;
  settlement_mode: SettlementMode;
  category: { id: string; name: string } | null;
  adopted_series: { id: string; description: string; end_date: string } | null;
  settlement: DebtSettlement | null;
  notes: string | null;
  updated_by: Author | null;
  undo?: Undo | null;
  /** Cheque especial calculado; `null` nas demais dívidas e no cheque especial declarado (sem taxa). */
  revolving: Revolving | null;
}

/** Resposta de escrita em `/debts/{id}` que devolve a dívida inteira (E5, E10–E14, E18, E20, E21). */
export type DebtWriteResponse = DebtDetail & { undo: Undo };

export interface ScheduleTransaction {
  id: number;
  value: Money;
  date: string;
  status: string;
  link_origin: string;
  part: string;
  recorded_by: Author | null;
}

export interface ScheduleRow {
  /** O BE manda `"installment"` em toda linha normal; o grupo "pagas antes" manda `"paid_before_group"`. */
  kind: 'installment';
  seq: number;
  number: number;
  terms_version: number;
  due_date: string;
  interest: Money | null;
  principal: Money | null;
  fees: Money | null;
  payment: Money;
  closing_principal: Money | null;
  status: InstallmentStatus;
  paid_amount: Money | null;
  transactions?: ScheduleTransaction[];
  to_confirm: boolean;
}

export interface PaidBeforeGroup {
  kind: 'paid_before_group';
  from_number: number;
  to_number: number;
  from_due: string;
  to_due: string;
  payment: Money;
}

export interface BalancePoint {
  date: string;
  principal: Money;
}

// ---------------------------------------------------------------- E30 juros × abatimento do que foi pago

/** Soma por moeda + total convertido para a base (`null` sem cotação, ou quando nada foi somado). */
export interface ConvertedMoney {
  total: Money | null;
  by_currency: Money[];
  consolidation: {
    target_currency: string;
    rates: { base: string; quote: string; rate: string; quoted_on: string }[];
    unavailable: string | null;
  };
}

export interface DebtPaidSplitDebt {
  debt_id: string;
  name: string;
  currency: string;
  interest: Money | null;
  principal: Money | null;
  fees: Money | null;
  paid: Money;
}

export interface DebtPaidSplitExcluded {
  debt_id: string;
  name: string;
  reason: 'split_unknown' | 'unreadable';
}

/** E30 `GET /v1/debts/paid-split`: do que foi pago em dívidas no período, quanto foi juros e quanto abateu a dívida. */
export interface DebtPaidSplitResponse {
  period: { start: string; end: string };
  interest: ConvertedMoney;
  principal: ConvertedMoney;
  fees: ConvertedMoney;
  total_paid: ConvertedMoney;
  by_debt: DebtPaidSplitDebt[];
  excluded: DebtPaidSplitExcluded[];
}

// ---------------------------------------------------------------- E1 lista

export type DebtListStatusFilter = 'active' | 'closed';
export type DebtListSort = 'family' | 'rate_desc';

export interface DebtListResponse {
  items: DebtListItem[];
  groups: {
    family: DebtFamily;
    count: number;
    remaining_total: AggregatedMoney;
    this_month: AggregatedMoney;
    debt_ids: string[];
  }[];
  totals: {
    active_count: number;
    remaining_total: AggregatedMoney;
    principal_outstanding: AggregatedMoney;
    due_this_month: AggregatedMoney;
    due_this_month_counts: { paid: number; due: number; overdue: number; to_confirm: number };
    future_interest: AggregatedMoney;
    future_interest_excluded_count: number;
    future_interest_excluded: { debt_id: string; name: string }[];
    overdue: {
      count: number;
      amount: AggregatedMoney;
      items: { debt_id: string; debt_name: string; seq: number; number: number; due_date: string; amount: Money }[];
    } | null;
    owed_total: AggregatedMoney | null;
  } | null;
  this_month_installments: {
    debt_id: string;
    debt_name: string;
    seq: number;
    number: number;
    due_date: string;
    amount: Money;
    status: InstallmentStatus;
  }[];
  card_commitments:
    | {
        status: 'ok';
        card_count: number;
        total: AggregatedMoney;
        invoices_unpaid: AggregatedMoney;
        future_installments: AggregatedMoney;
        /** One per active card; `overdue_invoice` = its oldest past-due unpaid invoice (the overview alert's rule). */
        by_card: {
          card_id: number;
          card_name: string;
          overdue_invoice: { year: number; month: number; due_date: string; amount: Money } | null;
        }[];
      }
    | { status: 'error' }
    | null;
  closed_counts: { settled: number; archived: number };
  truncated?: boolean;
}

// ---------------------------------------------------------------- E3 / E4 cadastro

export interface DebtCreateBody {
  entry_mode: EntryMode;
  name: string;
  counterparty_name?: string | null;
  product_type: ProductType;
  direction?: 'payable';
  currency?: string;
  jurisdiction?: string | null;
  payment_account_id?: string | null;
  settlement_mode?: SettlementMode;
  /** K3: `payroll` = descontada no salário (`payment_account_id` é a conta do salário; sem `settlement_mode`). */
  payment_kind?: PaymentKind;
  category_tag_id?: string | null;
  notes?: string | null;
  // Rápido e completo "A partir de hoje" (R-C18)
  balance?: string | null;
  balance_as_of?: string | null;
  installment_amount?: string;
  remaining_installments?: number;
  installments_total?: number | null;
  next_due_date?: string;
  use_implied_rate?: boolean;
  // Completo
  opening_mode?: 'contract' | 'balance';
  original_principal?: string;
  rate?: Rate;
  amortization?: 'price' | 'sac';
  number_of_payments?: number;
  origination_date?: string;
  first_due_date?: string;
  contract_payment_amount?: string;
  payment_source?: 'calculated' | 'contract';
  installments_paid_before?: number;
  fees_per_installment?: string;
  cet_annual?: Rate;
  // Ambos
  adopt_series_id?: string | null;
  /** Dinheiro do empréstimo: lançado agora (`account_id`, `amount`, `occurred_on`) ou já lançado (`transaction_id`, K4: sem conta, data nem valor). */
  disbursement?: { account_id: string; amount: string; occurred_on: string } | { transaction_id: number } | null;
  /** K10: “foi direto para o vendedor”; sem `disbursement`. */
  disbursement_to_vendor?: boolean;
}

export type PaymentKind = 'account' | 'payroll';

/** K5: carência (juros dos dias a mais do 1º período, somados ao saldo). `null` sem carência. */
export interface DebtGrace {
  days: number;
  capitalized_interest: Money;
}

/** K5: taxa do contrato × taxa usada na conta (`implied_rate` = a que fecha com a parcela do contrato). */
export interface DebtRates {
  contract: Rate | null;
  used: Rate | null;
  used_source: 'contract' | 'implied_rate' | null;
}

/** K4 E32 `GET /v1/debts/disbursement-candidates`. */
export interface DisbursementCandidate {
  /** Id da transação no backend: inteiro (E32 `DisbursementCandidateItem.id: int`). */
  id: number;
  description: string;
  date: string;
  amount: Money;
  account: { id: string; name: string };
}

export interface DisbursementCandidatesResponse {
  items: DisbursementCandidate[];
  /** Data da âncora de saldo de cada conta que tem uma; conta sem âncora não aparece. */
  account_anchors: Record<string, string>;
  /** K10: por conta, o saldo informado já inclui o dia da âncora. Ausente numa API antiga. */
  account_anchors_include_same_day?: Record<string, boolean>;
}

export interface DisbursementCandidatesQuery {
  amount: string;
  date: string;
  currency: string;
}

/** K4 E34 `as`: o que a transação vira na dívida. */
export type DebtLinkRole = 'disbursement' | 'installment' | 'prepayment' | 'settlement';

/** K4 E33: uma dívida para onde a transação pode ir, com o papel sugerido (só data e valor). */
export interface DebtLinkOption {
  debt_id: string;
  debt_name: string;
  suggested_as: DebtLinkRole;
  /** Só em `installment`: a parcela em aberto que bate (`installment_number` de `installments_total`). */
  installment_seq: number | null;
  installment_number: number | null;
  installments_total: number | null;
}

/** K4 E33 `GET /v1/transactions/{id}/debt-link-options`. Lista vazia vem com `reason`. */
export interface DebtLinkOptionsResponse {
  items: DebtLinkOption[];
  reason: string | null;
}

/** K4 E34 `POST /v1/debts/{id}/link-transaction`. `installment_seq` é obrigatório com `as: "installment"`. */
export interface LinkTransactionBody {
  transaction_id: number;
  as: DebtLinkRole;
  installment_seq?: number;
}

export interface LinkTransactionResponse {
  debt: DebtDetail;
  event_id: string;
  transaction_id: number;
  as: DebtLinkRole;
  /** `null` em `installment`. */
  movement_id: string | null;
  undo: Undo;
}

export interface DebtPreviewResponse {
  calculation: Calculation;
  mode: CalculationMode | null;
  schedule: {
    rows: (ScheduleRow | PaidBeforeGroup)[];
    totals: { payment: Money; interest: Money | null; principal: Money | null; fees: Money | null };
  } | null;
  remaining: {
    count: number;
    remaining_total: Money | null;
    remaining_total_display: { count: number; installment: Money } | null;
    future_interest: Money | null;
    principal_outstanding: Money | null;
  };
  payment_check: {
    informed: Money;
    calculated: Money;
    difference: Money;
    tolerance: Money;
    matches: boolean;
    implied_rate: Rate | null;
  } | null;
  implied_rate_offer: ImpliedRateOffer | null;
  first_period_days: number | null;
  grace: DebtGrace | null;
  rates: DebtRates | null;
  installments_paid_before: number;
  inferred_rate?: Rate | null;
  inferred_rate_annual?: Rate | null;
  /** Cheque especial calculado: saldo de hoje e "sem pagar". `null` nas demais. */
  revolving: Revolving | null;
}

// ---------------------------------------------------------------- E5 editar dados

export interface DebtUpdateBody {
  name?: string;
  counterparty_name?: string | null;
  payment_account_id?: string | null;
  settlement_mode?: SettlementMode;
  category_tag_id?: string | null;
  notes?: string | null;
  /** K10: lembrar (ou desfazer) “o dinheiro foi direto para o vendedor”. */
  disbursement_to_vendor?: boolean;
}

// ---------------------------------------------------------------- E6 cronograma

export interface DebtScheduleResponse {
  calculation: Calculation;
  rows: (ScheduleRow | PaidBeforeGroup)[];
  summary_row: {
    from_number: number;
    to_number: number;
    interest: Money | null;
    principal: Money | null;
    fees: Money | null;
    payment: Money;
  } | null;
  warnings: Diagnostic[];
  balance_series: BalancePoint[];
}

// ---------------------------------------------------------------- E7 histórico

export interface DebtEvent {
  id: string;
  type: string;
  effective_date: string;
  sequence: number;
  amount: Money | null;
  payload: Record<string, unknown>;
  movement: { id: string; kind: string; account: { id: string; name: string } | null } | null;
  reversed: boolean;
  reversed_by_event_id: string | null;
  recorded_by: Author;
  recorded_at: string;
}

export interface DebtEventsResponse {
  items: DebtEvent[];
  next_before_sequence: number | null;
}

// ---------------------------------------------------------------- E8 / E28 adoção

export interface AdoptionCandidatesQuery {
  installmentAmount?: string;
  dueDay?: number;
  currency?: string;
  nextDueDate?: string;
  includeDismissed?: boolean;
}

export interface AdoptionCandidate {
  series_id: string;
  description: string;
  amount: Money;
  day_of_month: number;
  category: { id: string; name: string } | null;
  account: { id: string; name: string } | null;
  reasons: string[];
  amount_diff_pct: string | null;
  stops_on: string | null;
}

export interface AdoptionCandidatesResponse {
  items: AdoptionCandidate[];
}

export interface AdoptionDismissResponse {
  dismissed_series_ids: string[];
  undo: Undo;
}

// ---------------------------------------------------------------- E9 capacidades

export interface FinancialCapabilitiesResponse {
  extension: { id: string; version: string };
  certification_floor: string;
  defaults: {
    rounding: { minor_units: number; interest_mode: string; payment_mode: string };
    allocation_order: string[];
    pro_rata: { method: string; day_count: string; period_days: number } | null;
  } | null;
  presets: { product_type: ProductType; strategy: string; profile: string }[];
  rules: { rule_id: string; version: string; certification: string; strategy: string; meets_floor: boolean }[];
}

// ---------------------------------------------------------------- E10 completar termos

export type CompleteTermsBody =
  | { source: 'implied_rate'; offer_rate: string }
  | ({ source: 'contract_terms' } & Pick<
      DebtCreateBody,
      | 'opening_mode'
      | 'original_principal'
      | 'rate'
      | 'amortization'
      | 'number_of_payments'
      | 'origination_date'
      | 'first_due_date'
      | 'contract_payment_amount'
      | 'payment_source'
      | 'installments_paid_before'
      | 'cet_annual'
      | 'balance'
      | 'balance_as_of'
      | 'remaining_installments'
      | 'next_due_date'
    >);

// ---------------------------------------------------------------- E11 / E12 anotações

export interface ObservedBalanceBody {
  principal_outstanding: string;
  observed_on: string;
  source?: ObservationSource | null;
}

export interface PayoffQuoteBody {
  amount: string;
  quoted_on: string;
  source?: ObservationSource | null;
}

// ---------------------------------------------------------------- E15 excluir

export interface DebtDeleteResponse {
  deleted: true;
  undo: Undo;
}

// ---------------------------------------------------------------- movimentações (E19, E22, E24)

export interface DebtMovement {
  id: string;
  kind: 'disbursement' | 'prepayment' | 'settlement';
  label: string;
  occurred_on: string;
  signed_amount: Money;
  amount: Money;
  principal_amount: Money;
  cost_amount: Money | null;
  cost_transaction_id: number | null;
  /**
   * Só no pagamento do cheque especial (E19, E24): a divisão lida do motor na hora. Nele `cost_amount` é null e
   * `principal_amount` é o valor aplicado à dívida (não o abatimento); a divisão é esta. `null` nos demais.
   * Sempre `interest + principal + pending` = valor pago; `pending` é a parte paga que espera a próxima cobrança.
   */
  revolving_split: { interest: Money; principal: Money; pending: Money } | null;
  interest_forgone: Money | null;
  account: { id: string; name: string } | null;
  debt: { id: string; name: string; status: DebtStatus; product_type: ProductType };
  description: string;
  reconciled: boolean;
  reversed: boolean;
  created_by: Author;
}

/** De onde saiu o dinheiro (E19, E22, E27, E29). `include_in_total` = "Incluir no saldo disponível" (B-24, padrão `false`). */
export type MoneySource =
  | { kind: 'account'; account_id: string }
  | { kind: 'new_account'; name: string; initial_balance: string; initial_date: string; include_in_total?: boolean }
  | { kind: 'none' };

export interface PrepaymentOutcome {
  principal_reduction: Money;
  penalty: Money | null;
  application: PrepaymentApplication | null;
  installment_before: Money;
  installment_after: Money;
  remaining_before: number;
  remaining_after: number;
}

// ---------------------------------------------------------------- E16 / E17 / E18 parcelas

export interface InstallmentPaymentBody {
  amount?: string;
  paid_on?: string;
  account_id?: string;
  /**
   * P18 (B-26): obrigatório **presente** quando `amount` > em aberto da parcela; `null` = "não sei".
   * Ausente ≠ `null`: o BE distingue os dois (`model_fields_set`). Nunca preencher sem a escolha da pessoa.
   */
  excess_application?: PrepaymentApplication | null;
}

export interface InstallmentPaymentResponse {
  installment: ScheduleRow;
  transaction: { id: number; value: Money; date: string; status: string; link_origin: string; part: string };
  excess: { movement: DebtMovement; application: PrepaymentApplication | null; outcome: PrepaymentOutcome | null } | null;
  debt: DebtDetail;
  warnings: Diagnostic[];
  undo: Undo;
}

export interface InstallmentPaymentUndoResponse {
  installment: ScheduleRow;
  debt: DebtDetail;
  undo: Undo;
}

// ---------------------------------------------------------------- E19 / E20 / E21 / E29 pagamento extra

export interface PrepaymentBody {
  amount: string;
  occurred_on: string;
  /** Ausente no cheque especial (o BE não pede nem usa); `null` = "não sei" nas dívidas parceladas. */
  application?: PrepaymentApplication | null;
  penalty?: string | null;
  source: MoneySource;
}

export interface PrepaymentResponse {
  movement: DebtMovement;
  /** `null` em dívida declarada (sem motor): a tela não mostra "antes/depois". */
  outcome: PrepaymentOutcome | null;
  account_created: { id: string; name: string } | null;
  debt: DebtDetail;
  warnings: Diagnostic[];
  undo: Undo;
}

/** E29: corpo do E19 (`application` ignorado) + `installment_seq` (P18: prévia do E16 com excesso; `amount` = excesso). */
export interface PrepaymentPreviewBody {
  amount: string;
  occurred_on: string;
  application?: PrepaymentApplication | null;
  penalty?: string | null;
  source: MoneySource;
  installment_seq?: number;
}

export interface PrepaymentOption {
  installment_after: Money;
  last_installment: Money;
  remaining_after: number;
  payoff_date: string;
  future_interest_after: Money;
  interest_saved: Money;
  months_saved: number;
  net_saving: Money | null;
}

export interface PrepaymentPreviewResponse {
  options: { reduce_term: PrepaymentOption; reduce_payment: PrepaymentOption };
  penalty: Money | null;
  warnings: Diagnostic[];
}

// ---------------------------------------------------------------- E22 / E23 / E27 quitação

export type OpenInstallmentChoice = 'already_paid' | 'included_in_payoff';

export interface SettleBody {
  paid_amount: string;
  settled_on: string;
  source: MoneySource;
  open_installments: { seq: number; choice: OpenInstallmentChoice }[];
}

export interface SettlementSplit {
  paid: Money;
  principal: Money;
  cost: Money;
  principal_discount: Money | null;
  interest_forgone: Money | null;
  estimate_at_the_time: Money | null;
}

export interface SettleResponse {
  movement: DebtMovement;
  split: SettlementSplit;
  trashed_transaction_ids: number[];
  debt: DebtDetail;
  undo: Undo;
}

export interface SettlePreviewResponse {
  split: SettlementSplit;
  open_installments: (InstallmentRef & { choice: OpenInstallmentChoice })[];
  account_effect: { account: { id: string; name: string } | null; new_account: { name: string } | null; signed_amount: Money };
}

export interface SettleUndoResponse {
  debt: DebtDetail;
  to_confirm: InstallmentRef[];
  to_confirm_total: Money | null;
  undo: Undo;
}

// ---------------------------------------------------------------- E25 / E26 simulador

export interface PayoffEstimateResponse {
  calculation: Calculation;
  on: string;
  amount: Money | null;
  amount_if_open_paid: Money | null;
  principal_not_due: Money | null;
  pro_rata_interest: Money | null;
  due_open: Money | null;
  open_installments: (InstallmentRef & { transaction_id: number | null })[];
  principal_outstanding: Money | null;
  future_interest: Money | null;
  discount: Money | null;
  lender_quote: LenderQuote | null;
}

export type ScenarioExtraPayment =
  | { type: 'one_off'; on: string; amount: string }
  | { type: 'monthly'; start: string; end: string | null; amount: string };

export interface PayoffScenarioBody {
  extra_payments: ScenarioExtraPayment[];
  settle_on: string | null;
  penalty: string | null;
}

export interface ScenarioSummary {
  payoff_date: string;
  remaining_payments: number;
  total_to_pay: Money;
  future_interest: Money;
  future_fees: Money | null;
  /** `null` nos exemplos do BE (os 6 resumos do E26). */
  last_installment: Money | null;
  balance_series: BalancePoint[];
}

export interface ScenarioComparison {
  base: ScenarioSummary;
  alternative: ScenarioSummary;
  delta: { months_saved: number; interest_saved: Money; net_saving: Money | null; new_installment: Money };
  base_warnings: Diagnostic[];
  alternative_warnings: Diagnostic[];
  /** Quanto custa quitar em `settle_on` (E26); `null` quando o corpo não manda `settle_on`. */
  settlement_amount: Money | null;
}

export interface PayoffScenarioResponse {
  supported: boolean;
  reasons: Diagnostic[];
  as_of: string;
  scenarios: { reduce_term: ScenarioComparison | null; reduce_payment: ScenarioComparison | null };
  calculation: Calculation;
}
