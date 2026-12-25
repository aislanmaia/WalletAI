// types/api.ts
import type { CheckoutQuote } from "./checkout";

// ===== AUTENTICAÇÃO =====
export type UserRole = 'owner' | 'member' | 'consultant';

export interface ConsultantCategoryTemplate {
  id: string;
  name: string;
  version: number;
  definition: Record<string, unknown>;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface SaveConsultantCategoryTemplateRequest {
  name: string;
  definition: Record<string, unknown>;
  is_default?: boolean;
}

export interface LoginRequest {
  email: string;
  password: string;
}

/**
 * Compact subscription embedded in legacy auth payloads.
 *
 * Returned by ``POST /auth/login`` and ``GET /auth/me``. The richer object
 * with the embedded ``Plan`` and full billing lifecycle lives at
 * ``GET /v1/subscriptions/me`` (see ``Subscription`` further down).
 */
export interface EmbeddedSubscription {
  checkout_selection?: CheckoutQuote["selection"] | null;
  billing_cycle?: "monthly" | "yearly";
  gateway_provider?: "manual" | "asaas" | "sponsored";
  sponsor_user_id?: string | null;
  sponsor_organization_id?: string | null;
  is_entitled?: boolean;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
  beta_enabled?: boolean;
  courtesy_plan?: string | null;
  courtesy_until?: string | null;
  /** Slug do plano (``essential``, ``pro``, ``beta``, …). */
  plan: string;
  status:
    | 'active'
    | 'pending_payment'
    | 'past_due'
    | 'cancelled'
    | 'expired'
    | 'inactive';
  max_organizations: number;
  max_users_per_org: number;
  /** Feature keys; lê do plano subjacente quando o backend popula. */
  features?: string[];
}

export interface LoginResponse {
  token: string;
  /** Seconds until the token expires; absent on tokens issued before sessions were short-lived. */
  expires_in?: number;
  user_id: string;
  email: string;
  role: UserRole;
  subscription: EmbeddedSubscription;
}

export type OnboardingMotive =
  | 'understand_spending'
  | 'control_card'
  | 'save_for_goal'
  | 'get_out_of_debt'
  | 'organize_with_family';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  phone: string | null;
  onboarding_completed: boolean;
  /** Fuso IANA do usuário; `null` = usa o da organização. Só muda data sugerida e hora de aviso. */
  timezone?: string | null;
  /** Chaves estáveis dos motivos do onboarding (1 a 5); `null`/ausente = não informado. */
  onboarding_motives?: OnboardingMotive[] | null;
  created_at: string;
  subscription?: EmbeddedSubscription;
}

// ===== PLANOS, ASSINATURA E FATURAS =====

export type PlanAudience = 'standard' | 'consultant';

export interface Plan {
  id: string;
  name: string;
  description: string;
  audience: PlanAudience;
  monthly_price_cents: number;
  yearly_price_cents: number | null;
  max_organizations: number;
  max_users_per_org: number;
  features: string[];
  display_order: number;
}

export interface ListPlansResponse {
  items: Plan[];
}

export type SubscriptionStatus =
  | 'active'
  | 'pending_payment'
  | 'past_due'
  | 'cancelled'
  | 'expired';

export type SubscriptionGatewayProvider = 'asaas' | 'manual' | 'sponsored';

export type BillingCycle = 'monthly' | 'yearly';

export interface Subscription {
  is_entitled?: boolean;
  beta_enabled?: boolean;
  courtesy_plan?: string | null;
  courtesy_until?: string | null;
  billed_plan?: string;
  max_organizations?: number;
  max_users_per_org?: number;
  checkout_selection?: CheckoutQuote["selection"] | null;
  id: string;
  plan: Plan;
  status: SubscriptionStatus;
  billing_cycle: BillingCycle;
  gateway_provider: SubscriptionGatewayProvider;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  cancelled_at: string | null;
  recent_invoices: Invoice[];
}

export type InvoiceStatus =
  | 'pending'
  | 'paid'
  | 'overdue'
  | 'refunded'
  | 'cancelled';

export type InvoicePaymentMethod = 'credit_card' | 'pix' | 'boleto';

export interface Invoice {
  id: string;
  subscription_id?: string;
  amount_cents: number;
  currency: string;
  status: InvoiceStatus;
  due_date: string;
  payment_method: InvoicePaymentMethod | null;
  invoice_url: string | null;
  pdf_url: string | null;
  description: string;
}

export interface ListInvoicesResponse {
  items: Invoice[];
  limit: number;
  offset: number;
}

export interface ChangePlanRequest {
  target_plan_id: string;
  billing_cycle?: BillingCycle;
  /**
   * Apenas dígitos (11 para CPF, 14 para CNPJ). Enviado quando o backend
   * sinaliza ``code: "cpf_required"`` — primeira contratação de quem chegou
   * sem ter passado o documento no signup (beta tester, conta legada).
   * Não persistimos localmente; vai direto para o gateway de pagamento.
   */
  cpf_cnpj?: string;
}

export interface ChangePlanResponse {
  subscription_id: string;
  target_plan_id: string;
  status: SubscriptionStatus;
  /** ASAAS hosted checkout. ``null`` quando o gateway só aplicou um update. */
  checkout_url: string | null;
}

/** Server-calculated annual change. Monetary values are integer centavos. */
export interface AnnualSettlementRequest {
  target: CheckoutQuote["selection"];
  strategy?: "preserve_anniversary" | "restart_year";
  accept?: boolean;
}

export interface AnnualSettlementOperation {
  id: string | null;
  amount_due_cents: number;
  unused_paid_cents: number;
  credit_cents: 0;
  remaining_days: number;
  period_days: number;
  apply_at: "after_settlement" | "next_renewal";
  preserves_anniversary: boolean;
  provider_capability: "manual_settlement_required";
  status: "preview" | "support_requested" | "superseded";
  catalog_version: string;
  message: string;
  /** Protocolo que a pessoa pode consultar e enviar ao suporte. */
  support_protocol: string | null;
  /** Capacidade efetiva calculada no servidor para a proposta de consultor. */
  effective_capacity: number | null;
}

export interface CancelSubscriptionResponse {
  subscription_id: string;
  status: SubscriptionStatus;
  cancel_at_period_end: boolean;
  /** ISO 8601 datetime. ``null`` quando ainda não há período pago. */
  effective_until: string | null;
}

export interface UpdateProfileRequest {
  first_name?: string | null;
  last_name?: string | null;
  avatar_url?: string | null;
  phone?: string | null;
  onboarding_completed?: boolean | null;
  onboarding_motives?: OnboardingMotive[] | null;
  /** Fuso IANA próprio do usuário; `null` = usa o da organização (SPEC-backend §4.2). */
  timezone?: string | null;
}

// ===== ORGANIZAÇÕES =====
/** Valores canônicos em respostas; no POST/PATCH o backend aceita aliases em PT. */
export type OrgTypeCanonical = 'personal' | 'couple' | 'family' | 'business';

export interface CreateOrganizationRequest {
  name: string;
  description?: string | null;
  org_type?: OrgTypeCanonical | string;
  monthly_income?: number | string | null;
  avatar_url?: string | null;
}

export interface Organization {
  id: string;
  name: string;
  description: string | null;
  /** ISO 4217 — a moeda base da organização. É a unidade de `monthly_income` e de
   *  todo agregado que a organização produz. */
  base_currency: string;
  org_type: string | null;
  /** Renda declarada. Chega como `{amount, currency}` e sai desembrulhada.
   *  `null` = não declarou — NÃO é zero, e é sobre este número que o painel de
   *  saúde compara o gasto. */
  monthly_income: number | null;
  avatar_url: string | null;
  /** Fuso IANA da organização (relógio contábil). Ausente = contrato antigo: erro de contrato, não SP. */
  timezone: string;
  /** A dona já confirmou o fuso? Ausente = a pergunta única não aparece. */
  timezone_confirmed: boolean;
  /** Hoje da organização, `YYYY-MM-DD`, pelo relógio do pedido: a única fonte de "hoje" das regras de dinheiro. */
  today: string;
  created_at: string;
  updated_at: string | null;
}

export interface UpdateOrganizationRequest {
  name?: string | null;
  description?: string | null;
  org_type?: string | null;
  monthly_income?: number | null;
  avatar_url?: string | null;
}

export interface CreateOrganizationResponse {
  organization: Organization;
  membership: {
    id: string;
    user_id: string;
    organization_id: string;
    role: 'owner' | 'member';
    created_at: string;
  };
}

export type OrganizationInvitationStatus =
  | 'pending'
  | 'accepted'
  | 'cancelled'
  | 'expired';

export interface OrganizationInvitation {
  id: string;
  email: string;
  organization_id: string;
  status: OrganizationInvitationStatus;
  expires_at: string;
  created_at: string;
  accepted_at: string | null;
  cancelled_at: string | null;
  last_sent_at: string | null;
}

export interface CreateOrganizationInvitationsResponse {
  invitations: OrganizationInvitation[];
}

export interface ListOrganizationInvitationsResponse {
  total: number;
  invitations: OrganizationInvitation[];
}

export interface ResendOrganizationInvitationResponse {
  invitation: OrganizationInvitation;
}

export interface AcceptInvitationRequest {
  token: string;
  first_name?: string | null;
  last_name?: string | null;
  password: string;
}

export interface AcceptInvitationResponse {
  user: {
    id: string;
    email: string;
    role: string;
    first_name: string | null;
    last_name: string | null;
  };
  membership: {
    id: string;
    user_id: string;
    organization_id: string;
    role: 'member';
    created_at: string;
  };
  invitation: OrganizationInvitation;
}

export interface OrganizationWithMembership {
  organization: Organization;
  membership: {
    id: string;
    /** `consultant` = org de um CLIENTE que o usuário assessora — nunca é "a conta dele" (ver personalOrganizations); só se abre pela visão do cliente. */
    role: 'owner' | 'member' | 'consultant';
    created_at: string;
  };
}

export interface MyOrganizationsResponse {
  total: number;
  organizations: OrganizationWithMembership[];
}

// ===== MEMBERSHIPS =====
export interface Membership {
  membership_id: string;
  user_id: string;
  role: 'owner' | 'member' | 'consultant';
  created_at: string;
}

export interface OrganizationMembersResponse {
  organization: {
    id: string;
    name: string;
  };
  total_members: number;
  members: Membership[];
}

// ===== WHATSAPP CONNECTIONS =====
export interface WhatsAppConnection {
  id: string;
  user_id: string;
  organization_id: string;
  phone_number: string;
  is_active: boolean;
  connected_at: string;
}

export interface CreateWhatsAppConnectionRequest {
  organization_id: string;
  phone_number: string;
}

/**
 * Resposta do POST /whatsapp-connections: o vínculo nasce PENDENTE. O
 * `verification_code` (6 dígitos) aparece só aqui — o usuário precisa enviá-lo
 * ao bot pelo WhatsApp, do número que está vinculando, para ativar.
 */
export interface PendingWhatsAppLink {
  status: 'pending';
  connection_id: string;
  phone_number: string;
  verification_code: string;
  expires_at: string; // ISO 8601
  wa_me_url: string; // deep link para o bot com o código: "https://wa.me/55...?text=123456"
}

/** Número do próprio bot, para a UI exibir e criar deep link. */
export interface WhatsAppAssistantInfo {
  phone_number: string;
  display_name: string;
  wa_me_url: string;
}

export interface ListWhatsAppConnectionsResponse {
  total: number;
  connections: WhatsAppConnection[];
}

// ===== USUÁRIOS =====
export interface RegisterOwnerRequest {
  email: string;
  password: string;
  plan?: 'free' | 'beta' | 'premium';
}

export interface RegisterOwnerResponse {
  id: string;
  email: string;
  role: 'owner';
  created_at: string;
  subscription: {
    plan: 'free' | 'beta' | 'premium';
    status: 'active';
    max_organizations: number;
    max_users_per_org: number;
  };
}

export interface RegisterMemberRequest {
  email: string;
  password: string;
  organization_id: string;
}

export interface RegisterMemberResponse {
  user: {
    id: string;
    email: string;
    role: 'member';
    created_at: string;
  };
  membership: {
    id: string;
    organization_id: string;
    role: 'member';
    created_at: string;
  };
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

export interface ChangePasswordResponse {
  message: string;
  user_id: string;
}

// ===== TAG TYPES =====
export interface TagType {
  id: string;
  name: string;
  description: string | null;
  is_required: boolean;
  max_per_transaction: number | null;
}

export interface TagTypesResponse {
  tag_types: TagType[];
}

export interface CreateTagTypeRequest {
  name: string;
  description?: string | null;
  is_required?: boolean;
  max_per_transaction?: number | null;
}

export interface UpdateTagTypeRequest {
  name?: string;
  description?: string | null;
  is_required?: boolean;
  max_per_transaction?: number | null;
}

// ===== TAGS =====
export interface TagTypeInfo {
  id: string;
  name: string;
  description: string | null;
  is_required: boolean;
  max_per_transaction: number | null;
}

export interface Tag {
  id: string;
  name: string;
  /** Localized display label resolved by the API for the requested locale. */
  label: string;
  tag_type: TagTypeInfo;
  color: string | null;
  is_default: boolean;
  is_active: boolean;
  organization_id: string;
  sort_order: number;
  is_onboarding_highlight: boolean;
  /** Lucide em kebab-case; ver fincla-api/docs/FRONTEND_API_GUIDE.md — Tags */
  icon_key: string | null;
  /** Tipo `detalhe`: UUID da categoria pai; `null` para categorias */
  parent_category_tag_id: string | null;
  system_key: string | null;
  custom_name: string | null;
  custom_icon_key: string | null;
  allowed_transaction_types: Array<'income' | 'expense' | 'refund'> | null;
  is_fallback: boolean;
}

export interface CreateTagRequest {
  name: string;
  tag_type_id: string;
  color?: string | null;
  sort_order?: number;
  is_onboarding_highlight?: boolean;
  icon_key?: string | null;
  parent_category_tag_id?: string | null;
  allowed_transaction_types?: Array<'income' | 'expense' | 'refund'> | null;
}

export interface UpdateTagRequest {
  name: string;
  tag_type_id: string;
  color?: string | null;
  sort_order?: number;
  is_onboarding_highlight?: boolean;
  icon_key?: string | null;
  parent_category_tag_id?: string | null;
  allowed_transaction_types?: Array<'income' | 'expense' | 'refund'> | null;
  custom_name?: string | null;
  custom_icon_key?: string | null;
}

export interface TagsResponse {
  tags: Tag[];
}

export interface CategoryCatalogDetail {
  id: string;
  system_key: string | null;
  label: string;
  icon_key: string | null;
}

export interface CategoryCatalogItem {
  id: string;
  system_key: string | null;
  label: string;
  icon_key: string | null;
  color: string | null;
  allowed_transaction_types: Array<'income' | 'expense' | 'refund'>;
  is_fallback: boolean;
  details: CategoryCatalogDetail[];
}

export interface CategoryCatalogResponse {
  categories: CategoryCatalogItem[];
}

// ===== TRANSAÇÕES =====
export interface CreateTransactionRequest {
  organization_id: string;
  type: 'income' | 'expense' | 'refund';
  description: string;
  /** Obrigatório: pelo menos uma tag do tipo categoria (ver guia da API) */
  tag_ids: string[];
  value: number;
  payment_method: string;
  date: string; // ISO datetime string (YYYY-MM-DDTHH:MM or YYYY-MM-DDTHH:MM:SS)
  card_id?: number | null;
  modality?: 'cash' | 'installment' | 'refund' | null;
  installments_count?: number | null;
  recurring?: boolean;
  category?: string | null; // Campo legado
  /** FK opcional para a transação estornada. Só válida quando type='refund'. */
  refund_of_transaction_id?: number | null;
  /** Conta de liquidação (Fase 0). Omitido => conta default da org. */
  account_id?: string | null;
  /** Dia civil do pagamento ("YYYY-MM-DD", nunca instante). Preenchido, a transação nasce paga (status='paid'); omitir => compromisso pendente (confirmed). */
  paid_on?: string | null;
}

export interface UpdateTransactionRequest {
  type?: 'income' | 'expense' | 'refund';
  description?: string;
  tag_ids?: string[];
  value?: number;
  payment_method?: string;
  date: string; // REQUIRED - ISO datetime string
  recurring?: boolean;
  category?: string; // Campo legado
  /** Obrigatório para associar cobrança de cartão; não use last4 no lugar (ver guia da API). */
  card_id?: number;
  modality?: 'cash' | 'installment' | 'refund';
  installments_count?: number;
}

/** Resumo agregado dos estornos linkados a uma transação. */
export interface RefundsSummary {
  count: number;
  total_value: number;
}

export interface Transaction {
  id: number;
  organization_id: string;
  type: 'income' | 'expense' | 'refund';
  description: string;
  tags: Record<string, Tag[]>;
  value: number;
  /** Moeda original da linha, preservada pelo cliente antes de desembrulhar value. */
  value_currency?: string | null;
  payment_method: string;
  date: string;
  /**
   * Eixo de liquidação. `'paid'` = já entrou no saldo da conta; `'confirmed'` =
   * compromisso pendente. (`'pending'`/`'cancelled'` existem no enum do domínio
   * mas não são produzidos pelos fluxos atuais.) Antes este tipo dizia
   * `'pending' | 'completed' | 'cancelled'`, que nunca correspondeu à resposta real.
   */
  status: 'paid' | 'confirmed' | 'pending' | 'cancelled';
  /** Dia do caixa ("YYYY-MM-DD", SPEC-backend §4.4). `null` = não pago — e então fora do saldo da conta. */
  paid_on?: string | null;
  /** Conta de liquidação (Fase 0). */
  account_id?: string | null;
  recurring: boolean;
  /** Presente quando a transação foi materializada a partir de uma série (`/v1/recurring-series`). */
  series_id?: string | null;
  created_at: string;
  updated_at: string;
  /** Occurrence-based: set when the transaction is a credit-card installment. */
  credit_card_id?: number | null;
  installment_info?: InstallmentInfo[] | null;
  category?: string | null; // Campo legado
  // Campos derivados (modality é inferido de installment_info no adapter)
  card_last4?: string | null;
  modality?: 'cash' | 'installment' | 'refund' | null;
  installments_count?: number | null;
  /** Set apenas quando type='refund' e o estorno aponta para uma compra original. */
  refund_of_transaction_id?: number | null;
  /** Resumo dos estornos linkados a esta transação. Sempre vem populado quando count > 0. */
  refunds_summary?: RefundsSummary | null;
  /** Lista completa dos estornos linkados. Só vem quando include_refunds=true. */
  refunds?: Transaction[] | null;
  /** A fatura em que o lançamento de cartão cai (BE-10); `null` fora de cartão. */
  invoice?: { id: number; year: number; month: number } | null;
}

/** Info de parcela quando a transação aparece na lista por causa do vencimento no range */
export interface InstallmentInfo {
  installment_number: number;
  total_installments: number;
  due_date: string; // YYYY-MM-DD
  amount: number;
  /** Data da COMPRA (a mesma nas N parcelas); `due_date` é o vencimento da parcela. */
  purchase_date?: string | null;
}

export type SortByField = 'date' | 'value' | 'type' | 'payment_method' | 'description' | 'category';
export type SortOrder = 'asc' | 'desc';

export interface ListTransactionsQuery {
  organization_id: string;
  /** Lançamentos de um ou mais cartões (param repetido, OU entre cartões; E com os
   *  outros filtros — fincla-api#468). Cartão inexistente/de outra org → 404
   *  `CREDIT_CARD_NOT_FOUND`. */
  credit_card_id?: number | number[];
  /** Uma ou mais faturas (id do histórico/fatura atual); param repetido. */
  invoice_id?: number | number[];
  type?: 'income' | 'expense' | 'refund';
  /** Um valor, ou vários (casa com qualquer um) — serializado como param repetido. */
  category?: string | string[];
  /** Um valor, ou vários (casa com qualquer um) — serializado como param repetido. */
  payment_method?: string | string[];
  description?: string;
  /**
   * Eixo de liquidação: `true` = só as que já entraram no saldo da conta
   * (`status='paid'`), `false` = só os compromissos pendentes. Omita para as duas.
   * `/transactions/summary` aceita o mesmo param — passe os dois juntos, senão o card
   * de totais soma um conjunto de linhas e a lista mostra outro.
   */
  settled?: boolean;
  /**
   * Um valor, ou vários (casa com qualquer um). Combina com `category` por AND,
   * então as duas facets podem estar ativas ao mesmo tempo.
   */
  tag_id?: string | string[];
  tag_match?: 'any' | 'all';
  date_start?: string;
  date_end?: string;
  value_min?: number;
  value_max?: number;
  /**
   * Moeda em que a faixa acima é lida (ex.: `"EUR"`). Sem ela a faixa vale para
   * TODA moeda — `100–249,99` traz tanto 100 reais quanto 100 euros. Mande a
   * `currency` da barra clicada no histograma, senão a faceta promete uma
   * seleção que a lista não entrega.
   */
  value_currency?: string;
  recurring?: boolean;
  /** `one_off` = compras avulsas e estornos (sem série); `installment` = compras parceladas. */
  commitment_kind?: 'one_off' | 'installment';
  /**
   * A modalidade que a fatura do cartão mostra em cada linha (`items[].modality`, fincla-api#525): `refund` =
   * estornos; `cash` = série à vista; `installment` = as demais linhas. É o filtro "Modalidade" de Lançamentos da fatura.
   */
  modality?: 'cash' | 'installment' | 'refund';
  page?: number;
  limit?: number;
  sort_by?: SortByField;
  sort_order?: SortOrder;
  /** Uma linha por COMPRA (a parcelada só como 1ª parcela), `sort_by=date` pela data da compra; `total` conta compras. */
  purchases_only?: boolean;
}

/** Um nome de facet aceito por `GET /v1/transactions/facets`. */
export type TransactionFacetName =
  | 'type'
  | 'category'
  | 'tag'
  | 'payment_method'
  | 'settlement'
  | 'recurring'
  | 'value_bucket';

/** Uma opção selecionável de uma facet, com quantas transações ela traria. */
export interface FacetOption {
  value: string;
  label: string | null;
  count: number;
}

/**
 * Uma faixa do histograma de valor. As DUAS pontas são inclusivas — é
 * exatamente o par `value_min`/`value_max` que um clique na barra manda de
 * volta. `from`/`to` nulos são faixas abertas, e o backend devolve a chave
 * com `null` de propósito: sem ela, `if (b.from !== undefined)` mandaria
 * `value_min=undefined` e a barra traria o conjunto errado.
 */
export interface FacetValueBucket {
  /**
   * A moeda DESTA barra. O histograma é segmentado por moeda, nunca convertido:
   * os limites são clicáveis e viram `value_min`/`value_max`, e um limite
   * convertido selecionaria linhas diferentes amanhã, quando a taxa mudasse.
   * O mesmo intervalo volta uma vez por moeda presente no filtro — mande esta
   * moeda como `value_currency` ao clicar.
   */
  currency: string;
  from: number | null;
  to: number | null;
  count: number;
}

/** Uma facet de exatamente dois desfechos. */
export interface FacetBinary {
  paid?: number | null;
  pending?: number | null;
  yes?: number | null;
  no?: number | null;
}

export interface TransactionsFacetsQuery
  extends Omit<ListTransactionsQuery, 'page' | 'limit' | 'sort_by' | 'sort_order' | 'purchases_only'> {
  /** Facets a calcular. Omita para receber todas. */
  facets?: TransactionFacetName[];
  localize_labels?: boolean;
  locale?: string;
}

/**
 * Contagens por opção do painel de filtro.
 *
 * Semântica de drill-down: a contagem de cada opção é «quantas linhas eu teria
 * se marcasse ESTA opção», com todos os OUTROS filtros aplicados. Consequência
 * que a UI precisa respeitar: as opções de uma facet só somam `total` quando o
 * filtro DELA está inativo — com um filtro próprio ativo, as contagens são
 * hipóteses, não uma partição.
 *
 * Facets não pedidas voltam como `null`, não ausentes.
 */
export interface TransactionsFacetsResponse {
  type: FacetOption[] | null;
  category: FacetOption[] | null;
  tag: FacetOption[] | null;
  payment_method: FacetOption[] | null;
  settlement: FacetBinary | null;
  recurring: FacetBinary | null;
  value_bucket: FacetValueBucket[] | null;
  total: number;
}

export interface PaginationMetadata {
  page: number;
  limit: number;
  total: number;
  pages: number;
  has_next: boolean;
  has_prev: boolean;
}

export interface PaginatedTransactionsResponse {
  data: Transaction[];
  pagination: PaginationMetadata;
}

export interface TransactionsSummaryQuery {
  organization_id: string;
  /** Repetível, como na lista (fincla-api#468). Com vários, `projected_by_invoice` vem `null`. */
  credit_card_id?: number | number[];
  invoice_id?: number | number[];
  include_breakdown?: boolean;
  locale?: string;
  type?: 'income' | 'expense' | 'refund';
  category?: string | string[];
  /** Quando o filtro da UI usa UUID da tag categoria (alinhado a GET /transactions) */
  tag_id?: string | string[];
  tag_match?: 'any' | 'all';
  /** Um valor, ou vários (casa com qualquer um) — serializado como param repetido. */
  payment_method?: string | string[];
  description?: string;
  date_start?: string;
  date_end?: string;
  value_min?: number;
  value_max?: number;
  /**
   * Moeda em que a faixa acima é lida (ex.: `"EUR"`). Sem ela a faixa vale para
   * TODA moeda — `100–249,99` traz tanto 100 reais quanto 100 euros. Mande a
   * `currency` da barra clicada no histograma, senão a faceta promete uma
   * seleção que a lista não entrega.
   */
  value_currency?: string;
  /** `true` = só transações recorrentes; `false` = só não recorrentes */
  recurring?: boolean;
  /** `one_off` = compras avulsas e estornos (sem série); `installment` = compras parceladas. */
  commitment_kind?: 'one_off' | 'installment';
  /**
   * A modalidade que a fatura do cartão mostra em cada linha (`items[].modality`, fincla-api#525): `refund` =
   * estornos; `cash` = série à vista; `installment` = as demais linhas. É o filtro "Modalidade" de Lançamentos da fatura.
   */
  modality?: 'cash' | 'installment' | 'refund';
  /** Mesmo eixo de `ListTransactionsQuery.settled` — mande junto com o da lista. */
  settled?: boolean;
  /**
   * Moeda do recorte (fincla-api#520, D1): `true` -> se todas as linhas estão numa moeda só, os totais vêm nela.
   * Só as telas que abrem o painel de exportação mandam (`withSliceCurrency`), para tela e arquivo baterem.
   * A Visão Geral e os demais NÃO mandam: eles escrevem os totais com o símbolo da moeda base.
   */
  slice_currency?: boolean;
  /**
   * "Exportar seleção" (fincla-api#524): os totais só destes lançamentos (até 500). Substitui o recorte: os
   * demais filtros são ignorados. Id fora da organização -> 404 `TRANSACTION_NOT_FOUND`.
   */
  ids?: number[];
}

export interface PeriodInfo {
  start_date: string | null;
  end_date: string | null;
}

export interface FiltersInfo {
  organization_id: string;
  type: string | null;
  category: string | null;
  /** Eco dos métodos aplicados, já normalizados. */
  payment_methods: string[] | null;
  date_start: string | null;
  date_end: string | null;
  recurring?: boolean | null;
  tag_id?: string | null;
  /** Um cartão → número; vários → lista (fincla-api#468). */
  credit_card_id?: number | number[] | null;
}

/** Projeção de recorrências na mesma janela que date_start/date_end (séries ativas; não é soma de linhas em transactions). */
export interface RecurringInPeriod {
  total_expense: number;
  total_income: number;
  period: {
    start_date: string;
    end_date: string;
  };
  series_count_expense?: number;
  series_count_income?: number;
}

/** Maior lançamento de um tipo dentro do filtro. `value` é sempre positivo. */
export interface LargestTransaction {
  description: string;
  value: number;
  /** YYYY-MM-DD */
  date: string;
}

export interface TransactionsSummaryResponse {
  total_transactions: number;
  /** Moeda dos totais (extraída na fronteira); `null` quando não houve total. */
  currency?: string | null;
  /** Total movimentado no recorte, por moeda original; preservado como Money. */
  by_currency?: Array<{ amount: string; currency: string }>;
  total_value: number;
  total_income: number;
  /** Bruto — soma absoluta de transações type='expense' (não desconta estornos). */
  total_expenses: number;
  /** Bruto — soma absoluta de transações type='refund'. */
  total_refunds: number;
  /** Líquido — total_income − total_expenses + total_refunds. Conta TUDO no
   *  filtro, pago ou não; para só o liquidado, ver `settled_balance`. */
  balance: number;
  /** Média GLOBAL. Para média por tipo: total_income / income_count. */
  average_transaction: number;
  period: PeriodInfo;
  filters_applied: FiltersInfo;
  /** Presente quando date_start e date_end são enviados e válidos (inclusivos). */
  recurring_in_period?: RecurringInPeriod;

  // ── Estatísticas expandidas ────────────────────────────────────────────
  /** Contagens do FILTRO inteiro, por tipo — não da página carregada. É o que
   *  permite calcular média por tipo sem dividir um total do filtro pela
   *  contagem de uma página (o bug que fazia a média sair 10× alta). */
  income_count: number;
  expense_count: number;
  refund_count: number;
  /** `null` quando não há nenhuma linha daquele tipo no filtro — diferente de
   *  um lançamento de R$ 0. */
  largest_income: LargestTransaction | null;
  largest_expense: LargestTransaction | null;
  /** Linhas com status != 'paid', de QUALQUER tipo. Mesma régua do parâmetro
   *  `settled` e do "N a pagar" do cabeçalho da lista. */
  unsettled_count: number;
  /** O dinheiro em aberto, separado nos três tipos. A contagem acima não
   *  separa, então um total só de despesas ao lado dela descreveria um conjunto
   *  diferente do que ela conta.
   *
   *  Vale sempre:
   *  `balance − settled_balance === unsettled_income − unsettled_expenses + unsettled_refunds` */
  unsettled_expenses: number;
  unsettled_income: number;
  unsettled_refunds: number;
  /** Mesma fórmula de `balance`, restrita a status = 'paid'. */
  settled_balance: number;
  /**
   * Só com `slice_currency=true` (as telas que abrem o painel de exportação): se o arquivo do MESMO recorte pode
   * trazer o saldo da conta ("Incluir saldo", fincla-api#541) e, se não, por quê. A regra é do servidor; o painel só
   * mostra. `reason`: `selection` | `card` | `filtered` | `no_period` | `invalid_period` | `inactive_account` | `no_accounts` |
   * `mixed_currencies`; `message` é a frase em pt-BR para o painel.
   */
  balance_statement?: { available: boolean; reason: string | null; message: string | null } | null;
  /** Opt-in, full filtered result. Values remain separate by currency. */
  breakdown?: {
    by_category: Array<{ category: string; amount: number; amount_currency?: string | null }>;
    by_month: Array<{ year: number; month: number; amount: number; amount_currency?: string | null }>;
    /** Uma linha por fatura e moeda; `year`/`month` são o mês de REFERÊNCIA da fatura (rótulo do banco). */
    by_invoice?: Array<{ invoice_id: number; credit_card_id: number; year: number; month: number; amount: number; amount_currency?: string | null }>;
    /** Semanas ISO (segunda-feira); só vem preenchido quando o filtro é exatamente uma fatura. */
    by_week?: Array<{ week_start: string; amount: number; amount_currency?: string | null }>;
    /** ESTIMATIVA de recorrências do cartão ainda não cobradas, por fatura. `null`/ausente = não calculada. */
    projected_by_invoice?: Array<{ year: number; month: number; amount: number; amount_currency?: string | null; count: number; approximate: boolean }> | null;
  } | null;
}

// ===== CARTÕES DE CRÉDITO =====
export interface CreateCreditCardRequest {
  organization_id: string;
  last4: string;
  brand: string;
  due_day: number;
  description?: string | null;
  credit_limit?: number;
  closing_day?: number;
  color?: string;
  /** Conta de liquidação; omitido = conta default da organização. */
  account_id?: string;
}

export interface UpdateCreditCardRequest {
  organization_id: string;
  last4?: string;
  brand?: string;
  due_day?: number;
  description?: string | null;
  credit_limit?: number;
  closing_day?: number;
  color?: string;
  /** Anotação livre (até 2000 caracteres). `""` limpa; omitir ou `null` mantém. */
  notes?: string | null;
  /** A partir de qual fatura valem novos dias de vencimento/fechamento. Omitido = `next_invoice`. Ignorado se os dias não mudam. */
  apply_from?: CardCycleApplyFrom;
  /** BE-12: `true` arquiva, `false` desarquiva; omitido ou `null` não muda. Editar outro campo nunca arquiva. */
  archived?: boolean | null;
}

export type CardCycleApplyFrom = "next_invoice" | "open_invoice" | "all_history";

/** Par vencimento/fechamento em vigor a partir de uma fatura (identificada pelo mês em que fecha). `1900` = desde o início. */
export interface CardCycleRule {
  effective_year: number;
  effective_month: number;
  due_day: number;
  closing_day: number;
}

export interface CreditCard {
  id: number;
  /** Stable opaque identifier for browser routes; the numeric id stays internal to API requests. */
  public_id: string;
  organization_id: string;
  last4: string;
  brand: string;
  due_day: number;
  description: string | null;
  credit_limit: number | null;
  closing_day: number;
  color: string | null;
  notes?: string | null;
  /** ISO 4217, herdada da conta em que o cartão liquida. */
  currency?: string | null;
  available_limit: number | null;
  /** `null` só quando não dá para dizer a moeda do cartão (conta de liquidação
   *  ausente). Zero usado é um FATO e chega como `0`. */
  used_limit: number | null;
  limit_usage_percent: number | null;
  /** Dias ao longo do tempo, do mais antigo ao mais novo. `due_day`/`closing_day` são os da fatura aberta hoje; uma mudança agendada aparece só aqui. */
  cycle_rules?: CardCycleRule[];
  /** BE-12: quando foi arquivado (ISO 8601 UTC, com `Z`); `null` = ativo; ausente = resposta antiga. */
  archived_at?: string | null;
  /** Parcelas que ainda vão cair (BE-9); chega desembrulhado (`unwrapMoney`). `amount: null` / ausente = não sei, nunca 0. */
  future_installments?: { amount: number | null; last_invoice: { year: number; month: number } | null } | null;
}

export interface CategoryBreakdown {
  category_id: string | null;
  category_name: string;
  category_color: string;
  total: number;
  percentage: number;
  transaction_count: number;
}

export interface PurchaseInfo {
  purchase_date: string;
  total_value: number;
  last_installment_date: string;
  remaining_after_this: number;
}

export interface InvoiceItemResponse {
  id: number;
  // Occurrence-based: the installment IS a transaction; `id` and `transaction_id`
  // are the installment transaction id; `series_id` groups the purchase.
  series_id: string | null;
  transaction_id: number;
  transaction_date: string;
  description: string;
  amount: number;
  installment_number: number;
  total_installments: number;
  modality: 'cash' | 'installment' | 'refund';
  tags: Record<string, Tag[]>;
  purchase_info?: PurchaseInfo;
}

export interface InvoiceResponse {
  /** Id da fatura (o `invoice_id` de /transactions); `null` enquanto o mês não tem linha de fatura. */
  invoice_id?: number | null;
  /** Capturada pelo cliente do MoneyResponse antes de desembrulhar os valores. */
  currency?: string | null;
  month: string;
  due_date: string;
  total_amount: number;
  status: 'open' | 'closed' | 'paid';
  items: InvoiceItemResponse[];
  closing_date: string | null;
  days_until_due: number;
  is_overdue: boolean;
  paid_date: string | null;
  previous_month_total: number | null;
  month_over_month_change: number | null;
  limit_usage_percent: number | null;
  items_count: number;
  category_breakdown: CategoryBreakdown[];
  six_month_average?: number | null;
  six_month_average_change?: number | null;
  six_month_average_invoices_count?: number;
  /** Recorrências, parcelas e estornos do ciclo (magnitudes na moeda do cartão). Zero é fato conhecido. */
  commitments_summary?: {
    recurring_count: number;
    recurring_total: number;
    installments_count: number;
    installments_total: number;
    ending_count: number;
    ending_released: number;
    refunds_count: number;
    refunds_total: number;
  } | null;
  spending_pace?: {
    cycle_start: string;
    cycle_end: string;
    current: { day: number; date: string; cumulative: number }[];
    previous: { cycle_start: string; cycle_end: string; points: { day: number; date: string; cumulative: number }[] } | null;
  } | null;
  changes?: {
    previous_available: boolean;
    previous_month: string | null;
    categories: {
      category_id: string | null;
      category_name: string;
      category_color: string | null;
      current_total: number;
      previous_total: number;
      change: number;
    }[];
    items: {
      change_type: 'new' | 'removed' | 'changed_value';
      commitment_type: 'installment' | 'recurring';
      series_id: string;
      description: string;
      category_id: string | null;
      category_name: string | null;
      current_amount: number | null;
      previous_amount: number | null;
      change_amount: number | null;
      installment_number: number | null;
      total_installments: number | null;
      occurrences_current: number | null;
      occurrences_previous: number | null;
    }[];
    one_off: {
      current_count: number;
      current_total: number;
      previous_count: number;
      previous_total: number;
    } | null;
  } | null;
}

// ===== HISTÓRICO DE FATURAS =====
export interface InvoiceHistoryItem {
  /** Vencimento e atraso derivados no servidor (fatura não paga com vencimento já passado). */
  due_date?: string | null;
  is_overdue?: boolean;
  year: number;
  month: number;
  month_name: string;
  total_amount: number;
  total_amount_currency?: string | null;
  status: string;
  /** Id da fatura para filtrar /transactions; `null` quando o mês ainda não tem fatura. */
  invoice_id?: number | null;
  items_count: number;
  top_category: string | null;
  category_breakdown?: Record<string, number>;
  installments_amount?: number | null;
  installments_amount_currency?: string | null;
  recurrences_amount?: number | null;
  recurrences_amount_currency?: string | null;
  /** BE-7: conferida com o extrato / conta que pagou. Ausente = resposta antiga (desconhecido). */
  reconciled?: boolean;
  paid_account_id?: string | null;
  /** Assinaturas detectadas na fatura (BE-5); chega desembrulhado (`unwrapMoney`), com a moeda em `recurring_charges_amount_currency`. `null`/ausente = não sei, nunca 0. */
  recurring_charges_amount?: number | null;
  recurring_charges_amount_currency?: string | null;
  commitments_category_breakdown?: {
    category_id: string | null;
    category_name: string;
    installments_amount: number | { amount: string; currency: string };
    installments_amount_currency?: string | null;
    recurrences_amount: number | { amount: string; currency: string };
    recurrences_amount_currency?: string | null;
    /** Assinaturas da categoria (BE-5), desembrulhado; moeda em `recurring_charges_amount_currency`. */
    recurring_charges_amount?: number | { amount: string; currency: string } | null;
    recurring_charges_amount_currency?: string | null;
  }[] | null;
}

export interface InvoiceHistorySummary {
  total_spent: number;
  average_monthly: number;
  highest_month: { month: string; amount: number } | null;
  lowest_month: { month: string; amount: number } | null;
}

export interface InvoiceHistoryResponse {
  card_id: number;
  card_name: string;
  period_start: string;
  period_end: string;
  summary: InvoiceHistorySummary;
  monthly_data: InvoiceHistoryItem[];
}

// ===== MARCAR FATURA COMO PAGA =====
export interface MarkInvoicePaidRequest {
  paid_date?: string;
}

export interface InvoiceMarkPaidResponse {
  card_id: number;
  year: number;
  month: number;
  status: string;
  paid_date: string | null;
}

// ===== MOVER PARCELA ENTRE FATURAS =====
export interface MoveInstallmentRequest {
  target_year: number;
  target_month: number;
}

export interface MoveInstallmentResponse {
  success: boolean;
  message: string;
}

// ===== COMPROMISSOS FUTUROS (CARTÕES) =====
export interface MonthSummary {
  year: number;
  month: number;
  month_name: string;
  amount: number;
}

export interface FutureInstallmentItem {
  description: string;
  amount: number;
  amount_currency?: string | null;
  installment_number: number;
  total_installments: number;
  category_name: string | null;
  category_color: string | null;
}

export interface MonthlyBreakdown {
  year: number;
  month: number;
  month_name: string;
  total_amount: number;
  limit_usage_percent: number | null;
  installments_count: number;
  top_installments: FutureInstallmentItem[];
  installments?: Array<FutureInstallmentItem & {
    transaction_id: number;
    series_id: string | null;
    due_date: string;
    purchase_date: string;
    category_id: string | null;
    /** Total original como a série o guarda; null = não guardado (nunca parcela x N). */
    original_total?: number | null;
    /** Parcelas já liquidadas da série; [] = nenhuma comprovada, null/ausente = não comprovado. */
    paid_installment_numbers?: number[] | null;
    /** Valores da SÉRIE (repetidos em cada parcela): não somar entre itens. */
    linked_refunds_count?: number | null;
    linked_refunds_total?: number | null;
  }> | null;
  recurrences?: Array<{
    series_id: string;
    transaction_id: number | null;
    description: string;
    amount: number;
    amount_currency?: string | null;
    due_date: string;
    projected: boolean;
    /** Só a ocorrência materializada tem alvo para estorno vinculado. */
    refundable?: boolean;
    category_id: string | null;
    category_name: string | null;
    category_color: string | null;
  }> | null;
  installments_truncated?: boolean | null;
  recurrences_truncated?: boolean | null;
}

export interface EndingInstallment {
  description: string;
  purchase_date: string;
  total_value: number;
  monthly_amount: number;
  total_installments: number;
  remaining_installments: number;
  last_installment_date: string;
  last_installment_month: string;
  category_name: string | null;
}

export interface FutureCommitmentsInsight {
  type: 'ending_commitment' | 'best_month' | 'limit_warning' | 'decreasing_trend' | 'no_commitments' | 'card_distribution' | 'total_reduction' | 'best_card_for_purchase';
  icon: string;
  message: string;
}

export interface FutureCommitmentsResponse {
  card_id: number;
  card_name: string;
  card_last4: string;
  credit_limit: number | null;
  current_available_limit: number | null;
  summary: {
    total_committed: number;
    average_monthly: number;
    lowest_month: MonthSummary | null;
    highest_month: MonthSummary | null;
  };
  monthly_breakdown: MonthlyBreakdown[];
  ending_soon: EndingInstallment[];
  insights: FutureCommitmentsInsight[];
  remaining_balance?: {
    complete: boolean;
    gross_amount: number | null;
    gross_amount_currency?: string | null;
    linked_refunds_amount: number | null;
    linked_refunds_amount_currency?: string | null;
    net_amount: number | null;
    net_amount_currency?: string | null;
    series: Array<{
      series_id: string;
      description: string;
      category_name: string | null;
      remaining_installments: number;
      remaining_amount: number;
      remaining_amount_currency?: string | null;
      linked_refunds_amount: number;
      linked_refunds_amount_currency?: string | null;
      last_due_date: string;
      next_amount: number;
      next_amount_currency?: string | null;
    }>;
  };
}

export interface CardCommitmentSummary {
  card_id: number;
  card_name: string;
  card_last4: string;
  credit_limit: number | null;
  total_committed: number;
  percentage_of_total: number;
}

export interface MonthlyTotal {
  year: number;
  month: number;
  month_name: string;
  total_amount: number;
  by_card: { card_id: number; card_name: string; amount: number }[];
}

export interface EndingInstallmentAllCards {
  card_id: number;
  card_name: string;
  description: string;
  monthly_amount: number;
  remaining_installments: number;
  last_installment_month: string;
}

export interface ConsolidatedCommitmentsResponse {
  organization_id: string;
  total_cards: number;
  total_credit_limit: number;
  total_available_limit: number;
  summary: {
    total_committed_all_cards: number;
    average_monthly_all_cards: number;
    lowest_month: MonthSummary | null;
    highest_month: MonthSummary | null;
  };
  by_card: CardCommitmentSummary[];
  monthly_total: MonthlyTotal[];
  ending_soon_all_cards: EndingInstallmentAllCards[];
  global_insights: FutureCommitmentsInsight[];
}

// ===== METAS (GOALS) =====
export interface CreateGoalRequest {
  organization_id: string;
  name: string;
  target_amount: number;
  deadline: string; // ISO date string (YYYY-MM-DD)
  description?: string | null;
}

export interface UpdateGoalRequest {
  name?: string;
  target_amount?: number;
  current_amount?: number;
  deadline?: string;
  status?: 'active' | 'completed' | 'cancelled';
  description?: string | null;
}

export type GoalTerm = 'short' | 'medium' | 'long';

/** M4: resumo de projeção embutido em cada Goal (alimenta o chip). */
export interface GoalProjectionSummary {
  months_to_target: number | null;
  completion_date: string | null;
  on_track: boolean | null;
  months_vs_deadline: number | null; // >0 atrasado, <0 adiantado
}

/** M4: projeção detalhada (endpoint /goals/{id}/projection → modal).
 *
 * Os campos monetários chegam no fio como `{amount, currency}` (fincla-api#134) e
 * saem de `getGoalProjection` já como `number`: `unwrapMoney` desembrulha na
 * fronteira, e é por isso que os tipos aqui seguem numéricos. Ler `response.data`
 * cru destas rotas devolveria objeto onde a tela faz conta.
 */
export interface GoalProjection {
  summary: GoalProjectionSummary;
  /** ISO 4217 — a moeda DA META, não a da organização. Disponível antes de
   *  percorrer a série, inclusive quando ela vem vazia. */
  currency: string;
  monthly_contribution: number;
  annual_return_rate: number; // percentual (0.105 = 10,5%) — NÃO é dinheiro
  /** `null` é "não há prazo a bater"; `0` é "o prazo existe e você já não
   *  precisa aportar mais nada". Não são a mesma coisa. */
  required_monthly: number | null;
  series: number[]; // saldo projetado por mês (0..horizonte, no máximo 361 pontos)
}

export interface Goal {
  id: string;
  organization_id: string;
  name: string;
  target_amount: number;
  current_amount: number; // derivado (read-only)
  deadline: string | null;
  status: 'active' | 'completed' | 'cancelled';
  description: string | null;
  created_at: string;
  updated_at: string | null;
  progress: number; // Porcentagem 0-100
  /** ISO 4217. A meta declara a PRÓPRIA moeda — ela existe com a meta zerada e é
   *  validada contra o registro na criação. Sobrevive ao `unwrapMoney` (que só
   *  descarta a moeda de DENTRO do valor), então é por aqui que a tela lê a
   *  unidade do que está mostrando. */
  currency: string;
  // Campos de planejamento (M1):
  type: string | null;
  term: GoalTerm | null;
  priority: number | null;
  monthly_target: number | null;
  annual_return_rate: string | null; // Decimal serializado: "0.105" = 10,5%
  // Projeção (M4):
  projection: GoalProjectionSummary | null;
}

// ===== CONTRIBUIÇÕES DE METAS =====
export interface CreateGoalContributionRequest {
  amount: number;
  contributed_at?: string | null; // YYYY-MM-DD (default: hoje)
  note?: string | null;
  /** De onde o dinheiro sai. */
  account_id?: string | null;
  /**
   * Para onde ele vai. Ausente ou igual a `account_id`: fica lá, RESERVADO (nada se
   * move no banco). Outra conta: o backend cria a transferência na mesma gravação.
   */
  destination_account_id?: string | null;
}

/** Dinheiro prometido às metas (`GET /goals/reserved`). Nunca somado entre moedas. */
export interface ReservedSummary {
  totals: { currency: string; amount: number }[];
  by_account: { account_id: string | null; currency: string; amount: number }[];
  by_goal: { goal_id: string; name: string; currency: string; amount: number }[];
}

export interface GoalContribution {
  id: string;
  goal_id: string;
  amount: number;
  contributed_at: string;
  created_at: string;
  note: string | null;
  /** A transferência que levou o aporte a `account_id` (null = reservado onde já estava). */
  transfer_id?: string | null;
}

export interface GoalContributionListResponse {
  contributions: GoalContribution[];
  total_contributed: number;
  /** ISO 4217 — a moeda da meta. */
  currency: string;
  page: number;
  limit: number;
  total: number;
  pages: number;
  has_next: boolean;
  has_prev: boolean;
}

// ===== ORÇAMENTOS (BUDGETS) =====
/** Alinhado ao domínio da API (`VALID_PERIOD_TYPES`). */
export type BudgetPeriodType = 'monthly' | 'yearly';

export interface CreateBudgetRequest {
  tag_id: string;
  amount: number;
  period_type?: BudgetPeriodType;
  start_date?: string | null;
  end_date?: string | null;
}

export interface UpdateBudgetRequest {
  amount?: number | null;
  period_type?: BudgetPeriodType | null;
  is_active?: boolean | null;
  start_date?: string | null;
  end_date?: string | null;
}

export interface Budget {
  id: string;
  organization_id: string;
  tag_id: string;
  tag_name: string;
  /** Quando o backend enviar, alinha ícone à UI (Lucide `icon_key`) */
  tag_icon_key?: string | null;
  tag_color: string | null;
  /** Preserved from the canonical amount before unwrapMoney for mixed-currency organizations. */
  currency?: string | null;
  /** Limite EFETIVO do mês corrente (o ajuste do mês vence o normal). */
  amount: number;
  /** Limite normal (sem o ajuste de mês). */
  base_amount?: number;
  month_limit?: { month: string; amount: number } | null;
  period_type: BudgetPeriodType;
  is_active: boolean;
  spent_amount: number;
  remaining_amount: number;
  usage_percent: number;
  status: 'ok' | 'warning' | 'exceeded';
  created_at: string;
  updated_at: string;
  start_date: string | null;
  end_date: string | null;
}

export interface BudgetsSummary {
  total_budgeted: number;
  total_spent: number;
  total_remaining: number;
  budgets_exceeded: number;
  budgets_warning: number;
  budgets_ok: number;
}

export interface BudgetListResponse {
  budgets: Budget[];
  summary: BudgetsSummary;
}

/** POST /v1/budgets/preview-transaction */
export interface PreviewTransactionRequest {
  organization_id: string;
  type: 'expense' | 'income';
  value: number;
  tag_id: string | null;
  date: string;
  payment_method?: string | null;
  installments_count?: number | null;
  card_id?: number | null;
  /** Conta do rascunho: é dela a moeda de `value` (fincla-api#503). */
  account_id?: string | null;
}

export interface PreviewTransactionCategoryBlock {
  tag_id: string | null;
  tag_name: string | null;
  budget_amount: string | null;
  spent_before: string;
  spent_after: string;
  usage_percent_before: number | null;
  usage_percent_after: number | null;
  remaining_before: string | null;
  remaining_after: string | null;
}

export interface PreviewTransactionBudgetsSummary {
  total_budgeted: string;
  total_spent_before: string;
  total_spent_after: string;
  total_remaining_after: string;
  percent_of_total_budget_after: number | null;
}

export interface PreviewTransactionMonthProjection {
  projected_total_expenses_end_of_month: string;
  projected_percent_of_budget: number | null;
  label_context: string;
}

export interface PreviewTransactionResponse {
  category: PreviewTransactionCategoryBlock;
  budgets_summary: PreviewTransactionBudgetsSummary;
  month_projection: PreviewTransactionMonthProjection | null;
  /** Carimbada pelo cliente (`previewTransactionImpact`): a moeda dos valores — a base
   *  da organização. `null` quando a resposta não a declara. */
  currency?: string | null;
  /** O rascunho na moeda DELE (fincla-api#503), desembrulhado. */
  draft_amount?: number | string | null;
  /** Carimbada pelo cliente: a moeda de `draft_amount`. Diferente de `currency` = o
   *  rascunho NÃO entrou no consumo (o orçamento só conta a moeda dele). */
  draft_currency?: string | null;
}

/** GET /v1/analytics/spending-by-day */
export interface SpendingByDayPoint {
  date: string;
  total_expenses: string;
}

export interface SpendingByDayResponse {
  points: SpendingByDayPoint[];
  currency: string;
  period: { start: string; end: string };
}

// ===== TRANSAÇÕES RECORRENTES =====
export interface CreateRecurringTransactionRequest {
  type: 'income' | 'expense';
  description: string;
  value: number;
  payment_method: string;
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  start_date: string;
  tag_ids?: string[];
  day_of_month?: number | null;
  day_of_week?: number | null;
  end_date?: string | null;
  credit_card_id?: number | null;
  notes?: string | null;
}

export interface UpdateRecurringTransactionRequest {
  description?: string | null;
  value?: number | null;
  payment_method?: string | null;
  frequency?: 'daily' | 'weekly' | 'monthly' | 'yearly' | null;
  day_of_month?: number | null;
  day_of_week?: number | null;
  end_date?: string | null;
  credit_card_id?: number | null;
  notes?: string | null;
  tag_ids?: string[] | null;
}

export interface RecurringTransaction {
  id: string;
  organization_id: string;
  type: 'income' | 'expense';
  description: string;
  value: number;
  payment_method: string;
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  start_date: string;
  next_occurrence: string;
  is_active: boolean;
  tags: Array<{
    id: string;
    name: string;
    color: string | null;
    icon_key?: string | null;
    is_default: boolean;
    is_active: boolean;
    organization_id: string;
    tag_type: { id: string; name: string } | null;
  }>;
  day_of_month: number | null;
  day_of_week: number | null;
  end_date: string | null;
  credit_card_id: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecurringTransactionsSummary {
  // `null` quando o valor não é número finito (ver src/api/money.ts) **ou** quando a
  // organização tem mais de uma moeda — aí `by_currency` é a resposta, e o total
  // não existe. Nunca a fatia de uma das moedas rotulada como total.
  total_monthly_income: number | null;
  total_monthly_expense: number | null;
  active_count: number;
  paused_count: number;
  by_currency?: RecurringSeriesCurrencyTotals[];
  /** A moeda do cabeçalho, extraída na fronteira; `null` quando não há cabeçalho. */
  currency?: string | null;
}

export interface RecurringTransactionListResponse {
  recurring_transactions: RecurringTransaction[];
  summary: RecurringTransactionsSummary;
}

export interface GenerateFromRecurringRequest {
  occurrence_date: string;
  value_override?: number | null;
}

export interface GenerateFromRecurringResponse {
  next_occurrence: string;
  /** Presente quando o backend retorna o ID da transação gerada */
  transaction_id?: number;
}

// ===== SÉRIES RECORRENTES (novo modelo; substitui gradualmente recurring-transactions) =====

/** Tag associada a uma série (mesmo perfil das tags em `RecurringTransaction`). */
export interface SeriesTag {
  id: string;
  name: string;
  color: string | null;
  icon_key?: string | null;
  is_default: boolean;
  is_active: boolean;
  organization_id: string;
  tag_type: { id: string; name: string } | null;
}

export type RecurringSeriesFrequency = 'monthly' | 'weekly' | 'biweekly' | 'yearly' | 'custom';
export type RecurringSeriesIntervalUnit = 'day' | 'week' | 'month';
export type RecurringSeriesValueKind = 'exact' | 'approximate';

export interface RecurringSeries {
  id: string;
  organization_id: string;
  type: 'income' | 'expense';
  description: string;
  value: number | null; // `null` quando o valor não é número finito — ver src/api/money.ts
  value_kind: RecurringSeriesValueKind;
  category: string;
  payment_method: string;
  frequency: RecurringSeriesFrequency;
  start_date: string;
  next_occurrence: string;
  is_active: boolean;
  is_low_usage?: boolean;
  created_at: string;
  updated_at: string;
  tags: SeriesTag[];
  day_of_month?: number | null;
  /** 0 = domingo … 6 = sábado (contrato do guia para séries). */
  day_of_week?: number | null;
  end_date?: string | null;
  credit_card_id?: number | null;
  notes?: string | null;
  /** Quantos `interval_unit`s entre ocorrências; sempre 1 quando frequency ≠ 'custom'. */
  interval: number;
  /** Obrigatório quando frequency='custom'; null caso contrário. */
  interval_unit: RecurringSeriesIntervalUnit | null;
  /**
   * A moeda de `value`, preservada na fronteira antes de o número perder o rótulo.
   *
   * `value` chega como `{amount, currency}` e é colapsado num número; sem este
   * campo uma série de € 1.200 vira `1200` e a tela desenha "R$ 1.200,00".
   */
  value_currency?: string | null;
}

/** Resumo da lista de séries; mesmos campos que `RecurringTransactionsSummary`. */
export type RecurringSeriesListSummary = RecurringTransactionsSummary;

/** O equivalente mensal das séries ativas de UMA moeda. */
export interface RecurringSeriesCurrencyTotals {
  currency: string;
  total_monthly_income: number | null;
  total_monthly_expense: number | null;
  active_count: number;
}

/** A projeção do intervalo para UMA moeda. */
export interface RecurringSeriesPeriodCurrencyTotals {
  currency: string;
  total_expense: number | null;
  total_income: number | null;
  series_count_expense: number;
  series_count_income: number;
}

/** Mesma semântica que `TransactionsSummaryResponse.recurring_in_period`. */
export interface RecurringSeriesSummaryForPeriod {
  // `null` quando o valor não é número finito (ver src/api/money.ts) **ou** quando a
  // organização tem mais de uma moeda: aí não existe um total, e a resposta é
  // `by_currency`. O backend deixou de mandar a fatia da moeda base como se fosse o
  // total (fincla-api, smoke de 2026-09-09).
  total_expense: number | null;
  total_income: number | null;
  period: { start_date: string; end_date: string };
  // As contagens NÃO ficam nulas com várias moedas: quantas séries entraram na
  // projeção não tem moeda, e com várias elas são a soma das fatias.
  series_count_expense?: number;
  series_count_income?: number;
  by_currency?: RecurringSeriesPeriodCurrencyTotals[];
  /** A moeda do cabeçalho, extraída na fronteira; `null` quando não há cabeçalho. */
  currency?: string | null;
}

export interface RecurringSeriesListResponse {
  series: RecurringSeries[];
  summary: RecurringSeriesListSummary;
  /** Com date_start + date_end válidos na query. */
  summary_for_period?: RecurringSeriesSummaryForPeriod;
}

/** Parâmetros opcionais de `GET /recurring-series`. */
export interface ListRecurringSeriesParams {
  isActive?: boolean;
  dateStart?: string;
  dateEnd?: string;
}

export interface CreateRecurringSeriesRequest {
  type: 'income' | 'expense';
  description: string;
  value: number;
  payment_method: string;
  frequency: RecurringSeriesFrequency;
  start_date: string;
  tag_ids?: string[];
  value_kind?: RecurringSeriesValueKind;
  category?: string;
  day_of_month?: number | null;
  day_of_week?: number | null;
  end_date?: string | null;
  credit_card_id?: number | null;
  notes?: string | null;
  /** Obrigatório quando frequency='custom' (>=1). */
  interval?: number;
  /** Obrigatório quando frequency='custom'. */
  interval_unit?: RecurringSeriesIntervalUnit | null;
}

export interface UpdateRecurringSeriesRequest {
  description?: string;
  value?: number;
  value_kind?: RecurringSeriesValueKind;
  category?: string;
  payment_method?: string;
  frequency?: RecurringSeriesFrequency;
  start_date?: string;
  day_of_month?: number | null;
  day_of_week?: number | null;
  end_date?: string | null;
  credit_card_id?: number | null;
  notes?: string | null;
  is_low_usage?: boolean;
  tag_ids?: string[] | null;
  interval?: number | null;
  interval_unit?: RecurringSeriesIntervalUnit | null;
}

export interface RecurringSeriesToggleRequest {
  is_active: boolean;
}

export interface ChangeSeriesValueRequest {
  new_value: number;
  value_kind?: RecurringSeriesValueKind;
  notes?: string | null;
}

export interface ChangeSeriesValueResponse {
  series: RecurringSeries;
}

// ===== ANALYTICS =====
export interface MonthDataPoint {
  year: number;
  month: number;
  month_name: string;
  total_income: number;
  total_expenses: number;
  balance: number;
}

export interface MonthlyEvolutionResponse {
  months: MonthDataPoint[];
  period_start: string;
  period_end: string;
}

export interface CategoryDataPoint {
  tag_id: string;
  /** Nome cru do sistema ("Health"): só chave de junção, não exibir. */
  tag_name: string;
  /** Nome exibido: o da organização, senão a tradução, senão o nome (`tag_display_label`). */
  tag_label: string;
  /** Chave estável da categoria do sistema (`null` se criada pela organização): a cor sai dela. */
  tag_system_key?: string | null;
  /** Quando o backend enviar, melhora o mapa PT + Lucide */
  tag_icon_key?: string | null;
  total: number;
  percentage: number;
  transaction_count: number;
  tag_color: string | null;
}

export interface ByCategoryResponse {
  categories: CategoryDataPoint[];
  total_amount: number;
  period_start: string;
  period_end: string;
}

export interface SpendingRhythmCategory {
  tag_id: string;
  /** Nome cru do sistema: só chave de junção, não exibir. */
  tag_name: string;
  /** Nome exibido (`tag_display_label`), como em `CategoryDataPoint`. */
  tag_label: string;
  tag_system_key?: string | null;
  tag_icon_key?: string | null;
  monthly_totals: number[];
  average: number;
  trend: 'up' | 'down' | 'stable';
  tag_color: string | null;
}

export interface SpendingRhythmResponse {
  months: string[];
  categories: SpendingRhythmCategory[];
  monthly_totals: number[];
}

export interface PeriodSummary {
  start: string;
  end: string;
  total_income: number;
  total_expenses: number;
  balance: number;
}

export interface PeriodChanges {
  income_change_pct: number | null;
  expenses_change_pct: number | null;
  balance_change_pct: number | null;
}

export interface PeriodComparisonResponse {
  period_a: PeriodSummary;
  period_b: PeriodSummary;
  changes: PeriodChanges;
}

// ===== NOTIFICAÇÕES =====
export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
  organization_id: string | null;
  data: Record<string, unknown> | null;
  read_at: string | null;
}

export interface NotificationListResponse {
  notifications: Notification[];
  unread_count: number;
  page: number;
  limit: number;
  total: number;
  pages: number;
  has_next: boolean;
  has_prev: boolean;
}

// ===== CHAT/AI =====
export interface ChatRequest {
  message: string;
  session_id?: string | null;
}

export interface TransactionDetails {
  type: string;
  description: string;
  value: number;
  category: string;
  payment_method: string;
  date: string;
  transaction_id?: number | null;
}

export interface TransactionCreatedResult {
  action: 'transaction_created';
  message: string;
  details: TransactionDetails;
  transaction_id: number;
}

export interface GeneralChatResult {
  action: 'general_response';
  message: string;
  content: string;
}

export type ChatResult = TransactionCreatedResult | GeneralChatResult;

export interface ChatResponse {
  result: ChatResult;
  confidence: number;
  processing_time: number;
}

// ===== SIMULAÇÃO FINANCEIRA =====
export interface NewCardCommitment {
  card_last4: string;
  value: number;
  installments_count: number;
  description: string;
}

export interface SavingsGoal {
  target_amount: number;
  current_amount: number;
  target_date: string;
}

export interface SimulateFinancialImpactRequest {
  organization_id: string;
  new_card_commitments?: NewCardCommitment[];
  savings_goals?: SavingsGoal[];
  simulation_months?: number; // 1-60, default: 6
}

export type SimulationVerdict = 'viable' | 'caution' | 'high-risk';
export type SimulationStatus = 'success' | 'warning' | 'danger';

export interface MonthlyProjection {
  month: string;
  projected_income: number;
  base_expenses: number;
  card_commitments: number;
  savings_goal: number;
  total_expenses: number;
  balance: number;
  status: SimulationStatus;
}

export interface SimulateFinancialImpactResponse {
  months: MonthlyProjection[];
  global_verdict: SimulationVerdict;
  summary: {
    income: number;
    base_expenses: number;
    card_commitments: number;
    savings_goal: number;
  };
}

// ===== CONSULTANT DASHBOARD =====
export interface ConsultantSummaryQuery {
  date_start?: string;
  date_end?: string;
}

export interface ConsultantSummaryResponse {
  /** `null` quando faltou cotação para converter a carteira (fincla-api#170). */
  total_income: number | null;
  total_expenses: number | null;
  balance: number | null;
  total_transactions: number;
  organizations_count: number;
  period_start: string | null;
  period_end: string | null;
  /**
   * A moeda de LEITURA do consultor, para a qual os totais acima foram CONVERTIDOS.
   * Vem do rótulo dos totais ou, se eles vieram `null`, de
   * `consolidation.target_currency` (fincla-frontend#314).
   */
  currency: string | null;
}

// Alias for naming consistency
export type ConsultantConsolidatedSummaryResponse = ConsultantSummaryResponse;

export interface ConsultantClient {
  organization_id: string;
  organization_name: string;
  /** Always 'consultant' — the consultant's own org (role owner) is excluded server-side. */
  role: 'consultant';
  membership_created_at: string;
  /** Owner's display name; falls back to organization_name. */
  client_name: string;
  /**
   * Canonical 0–100 financial health score (`financial_health_scores`) — the same
   * number the client's own panel and the AI evaluation report.
   *
   * `null` means "not computed yet", NOT zero. A client that was never evaluated
   * must not be painted green or red, does not belong to any health band, and
   * sorts last. Use `POST /consultant/clients/{id}/health/recompute` to force it.
   */
  health: number | null;
  /** ISO 8601 timestamp of the canonical snapshot, or null when never computed. */
  health_computed_at: string | null;
  /** income − expenses over the trailing 12-month window.
   *  Chega no fio como `{amount, currency}` e sai de `listConsultantClients` já
   *  como número — `unwrapMoney` desembrulha na fronteira. **É rotulado, não
   *  convertido**: a soma dos 12 meses empilha contas de moedas diferentes
   *  (fincla-api#170), então não o apresente como valor convertido. */
  balance: number;
  /** balance / income * 100 (can be negative). */
  savings_pct: number;
  /** unpaid card debt / income * 100. */
  debt_pct: number;
  /**
   * `false` = alguma dívida ficou fora da conta de `debt_pct` (outra moeda ou sem
   * cálculo): o número é um PISO e a tela mostra "≥". `true` ou ausente (resposta
   * antiga): o número é completo.
   */
  debt_pct_complete?: boolean;
  /** last vs previous month balance. */
  trend: 'up' | 'down' | 'flat';
  /** date (YYYY-MM-DD) of the most recent transaction, or null. */
  last_active: string | null;
  /**
   * Patrimônio: total das contas ativas − dívida de cartão em aberto, na moeda
   * base DO CLIENTE. Chega como `{amount, currency}` e sai desembrulhado.
   *
   * `null` quando o cliente tem conta em mais de uma moeda e não houve cotação
   * para consolidar (fincla-api#144). NÃO é zero: zero afirmaria que ele não tem
   * patrimônio, quando nós é que não sabemos lê-lo.
   */
  patrimonio: number | null;
  /**
   * `patrimonio` convertido para a moeda de leitura do consultor (fincla-api#537),
   * para comparar clientes de moedas diferentes. `null` sem patrimônio ou sem cotação.
   */
  patrimonio_converted?: number | null;
  /** true = consultant-created client who hasn't set their password yet. */
  pending_activation?: boolean;
  /**
   * A moeda base DESTE cliente — a de `balance` e `patrimonio`. Extraída do rótulo
   * antes de `unwrapMoney` (fincla-frontend#314): sem ela, um cliente em dólar era
   * desenhado em real. `null` quando a resposta não trouxe rótulo (forma antiga).
   */
  currency: string | null;
}

export interface ConsultantClientsResponse {
  total: number;
  clients: ConsultantClient[];
  /**
   * Clients still without a score in THIS response, because the server-side
   * backfill hit its per-request cap. They are filled in on later visits.
   */
  health_pending: number;
}

/** `POST /consultant/clients/{organization_id}/health/recompute`. */
export interface ClientHealthResponse {
  organization_id: string;
  score: number;
  /** Read back from the persisted snapshot — never the caller's clock. */
  computed_at: string;
}

// Alias for naming consistency
export type ListConsultantClientsResponse = ConsultantClientsResponse;

export interface ActiveGoalsCountQuery {
  as_of_date?: string;
}

export interface TotalCreditCardDebtQuery {
  as_of_date?: string;
}

export interface CashFlowQuery {
  date_start?: string;
  date_end?: string;
}

export interface ExpensesByCategoryQuery {
  date_start?: string;
  date_end?: string;
}

export interface IncomeCommitmentQuery {
  date_start?: string;
  date_end?: string;
}

export interface GoalsProgressByTypeQuery {
  as_of_date?: string;
}

export interface ClientsAtRiskQuery {
  as_of_date?: string;
  limit?: number;
  gasto_maior_renda_meses?: number;
  endividamento_max_percent?: number;
  exigir_reserva_emergencia?: boolean;
}

export interface FinancialHealthIndexResponse {
  /**
   * Mean of the canonical health score of every client that has a snapshot.
   * `null` when nobody has been scored yet — NOT `0`, which would read as
   * "the whole wallet is bankrupt".
   */
  index: number | null;
  /** How many clients entered the mean. */
  clients_scored: number;
  /** Clients without a snapshot: excluded from the mean, never counted as zero. */
  clients_pending: number;
  total_income: number;
  total_expenses: number;
  balance: number;
  total_debt: number;
  organizations_count: number;
  period_start: string;
  period_end: string;
  formula_info: string;
  /**
   * A moeda de LEITURA do consultor em que estes totais estão — extraída do rótulo
   * `{amount, currency}` antes de desembrulhar (fincla-frontend#314). `null` quando
   * nada veio rotulado.
   */
  currency: string | null;
}

export interface ActiveGoalsCountResponse {
  active_goals_count: number;
  organizations_count: number;
  as_of_date: string;
}

/**
 * Os três agregados da carteira que, até a fincla-api#505, só ROTULAVAM uma soma não
 * convertida. Desde a #505 o backend converte para a moeda de leitura e manda o
 * recibo `consolidation`; a fronteira expõe isso como `converted`.
 */
export interface PortfolioAggregateCurrency {
  /**
   * A moeda de leitura do consultor: o rótulo dos valores ou, se eles vieram `null`
   * (faltou cotação), `consolidation.target_currency`.
   */
  currency: string | null;
  /**
   * `true` quando a resposta trouxe o recibo `consolidation` — o backend CONVERTEU,
   * e `currency` vale para a carteira inteira. `false` numa API anterior à #505: a
   * soma é só rotulada, e `trustedPortfolioLabel` decide se o rótulo vale.
   */
  converted: boolean;
  /** O recibo da conversão (taxas e o que faltou), ou `null` numa API anterior à #505. */
  consolidation: Consolidation | null;
}

export interface TotalCreditCardDebtResponse extends PortfolioAggregateCurrency {
  /** SÓ cartões. `null` quando o backend não soube somar ou converter (nunca vire zero). */
  total_debt: number | null;
  /**
   * KPI "Dívidas e cartões" (campos aditivos; ausentes numa API anterior). As dívidas ativas
   * a pagar, o "quanto deve" da tela Dívidas. `0` só quando não há dívida nenhuma; `null` =
   * não se soube (falta de cotação ou nada legível), nunca zero.
   */
  total_loans_debt?: number | null;
  /** Cartões + dívidas. `null` = não se soube. */
  total_debt_with_loans?: number | null;
  /** `false`: alguma dívida ficou fora da conta (sem total, falha de leitura ou sem cotação). */
  loans_complete?: boolean;
  /**
   * Seção "Dívidas" do PDF da carteira (aditivo; ausente numa API anterior). Só clientes com dívida ativa a pagar,
   * `loans_debt` desc, nulos por último. `loans_debt: null` = não se soube (nunca zero); `loans_complete: false` = piso.
   */
  loans_by_client?: Array<{
    organization_id: string;
    client_name: string;
    loans_debt: number | null;
    loans_complete: boolean;
    late_installments: number;
  }>;
  organizations_count: number;
  as_of_date: string;
}

export interface MonthlyCashFlowItem {
  month: string;
  year: number;
  month_number: number;
  /** `null` quando faltou cotação (fincla-api#505): todo mês da série some junto. */
  total_income: number | null;
  total_expenses: number | null;
  balance: number | null;
}

export interface CashFlowResponse extends PortfolioAggregateCurrency {
  monthly_data: MonthlyCashFlowItem[];
  period_start: string;
  period_end: string;
}

export interface CategoryExpenseItem {
  name: string;
  /** `null` (junto com `percentage`) quando faltou cotação (fincla-api#505). */
  total: number | null;
  percentage: number | null;
}

export interface ExpensesByCategoryResponse extends PortfolioAggregateCurrency {
  categories: CategoryExpenseItem[];
  total_expenses: number | null;
  period_start: string;
  period_end: string;
}

export interface MonthlyIncomeCommitmentItem {
  month: string;
  year: number;
  month_number: number;
  income_commitment_percent: number;
  total_income: number;
  total_card_bills: number;
}

export interface IncomeCommitmentResponse {
  monthly_data: MonthlyIncomeCommitmentItem[];
  period_start: string;
  period_end: string;
}

export interface GoalProgressByTypeItem {
  goal_name: string;
  avg_progress: number;
  count: number;
}

export interface GoalsProgressByTypeResponse {
  by_type: GoalProgressByTypeItem[];
  organizations_count: number;
  as_of_date: string;
}

export interface ClientAtRiskItem {
  organization_id: string;
  organization_name: string;
  client_name: string;
  main_situation: string;
  current_balance: number;
  last_invoice_status: string;
  risk_score: number;
  /** `true` = só está na lista porque a conta de dívidas está incompleta (risco não confirmado); `main_situation` vem como `debt_incomplete: ...` (código técnico, nunca mostrar). */
  uncertain: boolean;
  /** Parcelas de dívida atrasadas (definição da tela Dívidas); `>= 1` lista o cliente mesmo com `risk_score` 0. Ausente numa API anterior. */
  late_debt_installments?: number;
  /** A parcela atrasada mais antiga. `main_situation` de quem só está na lista por isso vem como `debt_late: ...` (código técnico, nunca mostrar). */
  first_late_debt?: { debt_id: string; debt_name: string; due_date: string; amount: number } | null;
  /** A moeda base DESTE cliente — a de `current_balance` (fincla-frontend#314). */
  currency: string | null;
}

export interface ClientsAtRiskResponse {
  clients: ClientAtRiskItem[];
  total: number;
  as_of_date: string;
}

// ===== FERRAMENTAS DE TESTE E2E (rotas só em dev/test/staging) =====

export interface ResetTestOrganizationRequest {
  organization_id?: string;
  ensure_fixtures?: boolean;
  owner_user_id?: string;
}

export interface TestResetOrganizationResponse {
  organization_id: string;
  provisioned: {
    organization_created: boolean;
    owner_user_created: boolean;
    membership_created: boolean;
  };
  deleted: Record<string, number>;
  preserved: string[];
  owner_user_id?: string | null;
}

export interface SeedTestOrganizationRequest {
  organization_id: string;
  profile: string;
}

export interface SeedTestOrganizationResponse {
  organization_id: string;
  profile: string;
  seeded: Record<string, number>;
}

// ===== ERROS =====
export interface ApiError {
  detail: string;
  status?: number;
}

// ===== Tipos legados mantidos para compatibilidade (deprecated) =====
/** @deprecated Use SimulateFinancialImpactRequest instead */
export interface FinancialSimulationRequest {
  purchase_amount: number;
  installments: number;
  start_date?: string;
}

/** @deprecated Use SimulateFinancialImpactResponse instead */
export interface FinancialSimulationResponse {
  simulation_id: string;
  summary: {
    verdict: SimulationVerdict;
    verdict_message: string;
    total_impact: number;
    duration_months: number;
  };
  timeline: SimulationTimelineItem[];
}

/** @deprecated Use MonthlyProjection instead */
export interface SimulationTimelineItem {
  month: string;
  year: number;
  month_iso: string;
  financial_data: {
    projected_income: number;
    base_expenses: number;
    existing_commitments: number;
    new_installment: number;
    total_obligations: number;
    savings_goal: number;
  };
  result: {
    projected_balance: number;
    status: SimulationStatus;
    meets_goal: boolean;
  };
}

// ===== CONTAS / SALDO / TRANSFERÊNCIAS (Fase 0 — cash model) =====

export type AccountType = 'checking' | 'savings' | 'investment' | 'wallet' | 'crypto';

export interface Account {
  id: string;
  organization_id: string;
  name: string;
  type: AccountType;
  currency: string;
  initial_balance: number;
  initial_date: string; // YYYY-MM-DD
  is_active: boolean;
  include_in_total: boolean;
  created_at: string;
  institution?: string | null;
  color?: string | null;
  icon_key?: string | null;
  updated_at?: string | null;
  /**
   * `true` = a conta já tem lançamento e a moeda dela não muda mais.
   *
   * **`null`/ausente NÃO é "destravado"** — é "ninguém perguntou". A tela que
   * receber isso não pode prometer nem uma coisa nem outra: mostra o campo e deixa
   * o backend recusar (`422 Moeda travada`), que é o comportamento de sempre.
   * Só `false` autoriza prometer que dá para trocar.
   */
  currency_locked?: boolean | null;
}

/**
 * Resposta crua de `/accounts` — use as funções de `api/accounts.ts`.
 *
 * `initial_balance` chega na forma canônica `{amount, currency}` (fincla-api#130);
 * o `Raw*` existe para o compilador cobrar a normalização, do mesmo jeito que em
 * `RawAccountBalance`. Sem ele, `apiClient.get<Account>` já declararia número na
 * entrada e um `return response.data` cru compilaria — o tipo viraria mentira.
 */
export interface RawAccount extends Omit<Account, "initial_balance"> {
  initial_balance: WireMoney;
}

export interface CreateAccountRequest {
  name: string;
  type: AccountType;
  initial_balance?: number;
  initial_date?: string | null; // YYYY-MM-DD
  currency?: string;
  institution?: string | null;
  color?: string | null;
  icon_key?: string | null;
  include_in_total?: boolean | null;
}

export interface UpdateAccountRequest {
  name?: string;
  type?: AccountType;
  institution?: string | null;
  color?: string | null;
  icon_key?: string | null;
  is_active?: boolean;
  include_in_total?: boolean;
}

/** Saldo realizado de uma conta (caixa). */
export interface AccountBalance {
  account_id: string;
  name: string;
  type: AccountType;
  currency: string;
  initial_balance: number | null; // ver nota em OrgBalances
  balance: number | null;
  include_in_total: boolean;
}

// Declarado uma vez só, em `money.ts`, junto do conversor que o estreita. Duas
// declarações independentes dessincronizam em silêncio: acrescentar uma variante
// numa e não na outra type-checka igual.
export type { WireMoney } from './money';
import type { WireMoney } from './money';

/** Resposta crua de `/recurring-series` — use `listRecurringSeries`, que normaliza. */
export interface RawRecurringSeriesListResponse
  extends Omit<RecurringSeriesListResponse, 'series' | 'summary' | 'summary_for_period'> {
  series?: Array<Omit<RecurringSeries, 'value'> & { value: import('./money').WireMoney }>;
  summary?: Partial<Omit<RecurringSeriesListSummary, 'total_monthly_income' | 'total_monthly_expense'>> & {
    total_monthly_income: import('./money').WireMoney;
    total_monthly_expense: import('./money').WireMoney;
  };
  summary_for_period?: Omit<RecurringSeriesSummaryForPeriod, 'total_expense' | 'total_income'> & {
    total_expense: import('./money').WireMoney;
    total_income: import('./money').WireMoney;
  };
}

/** Resposta crua de `/balances/{id}` — use `getAccountBalance`, que normaliza. */
export interface RawAccountBalance extends Omit<AccountBalance, "balance" | "initial_balance" | "currency"> {
  // Opcional porque o backend parou de mandar o campo solto (fincla-api#130); a moeda
  // agora vem dentro de `balance`/`initial_balance` e `normalizeAccountBalance` a extrai.
  currency?: string;
  initial_balance: WireMoney;
  balance: WireMoney;
}

/** Resposta crua de `/balances/summary` — use `getBalanceSummary`. */
export interface RawBalanceSummary extends Omit<BalanceSummary, "total_available" | "total_all" | "by_type"> {
  total_available: WireMoney;
  total_all: WireMoney;
  by_type: RawTypeBalance[];
}

export interface RawTypeBalance extends Omit<TypeBalance, "balance"> {
  balance: WireMoney;
}

/** Resposta crua de `/balances` — use `getOrgBalances`. */
export interface RawOrgBalances extends Omit<OrgBalances, "total" | "accounts"> {
  total: WireMoney;
  accounts: RawAccountBalance[];
}

/**
 * Campos de dinheiro chegam do backend como STRING (`Decimal` no Pydantic v2 vira
 * `"315.57"` em JSON). `src/api/balances.ts` converte para número na fronteira, e
 * `null` quando o valor não é um número finito — por isso o tipo aqui é `number | null`:
 * ele descreve o que o CHAMADOR recebe, já normalizado. Nunca assuma que o JSON cru
 * traz número.
 */
/** Uma taxa que entrou num total consolidado, com a data que a produziu. */
export interface RateUsed {
  base: string;
  quote: string;
  rate: string;      // string como Money, mas com MAIS casas: taxa não é dinheiro
  quoted_on: string; // YYYY-MM-DD
}

/**
 * O recibo que acompanha um total consolidado (fincla-api#138).
 *
 * `rates` vazio significa que nada foi convertido — organização com tudo na
 * moeda-alvo. `unavailable` preenchido significa que o total veio `null`, e diz
 * por quê: mostre a ausência, nunca um zero.
 */
export interface Consolidation {
  target_currency: string;
  rates: RateUsed[];
  unavailable: string | null;
}

export interface OrgBalances {
  as_of: string;
  total: number | null; // consolidado; null quando não deu para converter
  consolidation: Consolidation;
  accounts: AccountBalance[];
}

export interface TypeBalance {
  type: AccountType;
  balance: number | null; // null junto com os totais quando não houve consolidação
  account_count: number;
}

export interface BalanceSummary {
  as_of: string;
  total_available: number | null; // contas include_in_total — ver nota em OrgBalances
  total_all: number | null;       // soma de by_type, por construção
  account_count: number;
  consolidation: Consolidation;
  by_type: TypeBalance[];
}

export interface CreateTransferRequest {
  from_account_id: string;
  to_account_id: string;
  amount: number;
  /**
   * O valor que de fato ENTROU no destino. **Obrigatório** quando as contas estão
   * em moedas diferentes: o backend não calcula, porque gravar a taxa de mercado
   * deixaria o saldo errado para sempre. Omitido na mesma moeda.
   */
  to_amount?: number;
  date?: string | null;
  note?: string | null;
}

/**
 * Uma transferência guarda DOIS valores: o que saiu e o que entrou. Entre moedas
 * diferentes eles são números diferentes, porque o banco cobra spread e IOF e a
 * taxa de mercado não é o que caiu na conta (fincla-api ADR-0001).
 */
export interface Transfer {
  id: string;
  organization_id: string;
  from_account_id: string;
  to_account_id: string;
  amount: number | null;       // o que saiu, na moeda da origem
  to_amount: number | null;    // o que entrou, na moeda do destino
  from_currency: string;
  to_currency: string;
  date: string;
  created_at: string;
  note?: string | null;
}

/** Resposta crua de `/transfers` — use as funções de `api/transfers.ts`. */
export interface RawTransfer extends Omit<Transfer, "amount" | "to_amount" | "from_currency" | "to_currency"> {
  amount: WireMoney;
  to_amount: WireMoney;
}

/** A taxa que a tela usa para SUGERIR o valor de destino. Nunca para gravar sozinha. */
export interface Quotation {
  base: string;
  quote: string;
  rate: string;      // string: taxa tem mais casas que dinheiro
  quoted_on: string; // YYYY-MM-DD — mostre junto do valor sugerido
}

// ===== AJUSTES DE SALDO (Balance Adjustments) =====

/** Body para criar um ajuste de saldo (reconciliação). */
export interface CreateBalanceAdjustmentRequest {
  /**
   * Delta com sinal. Obrigatório e != 0 APENAS quando `asserted_balance` é omitido.
   * Com `asserted_balance` presente, é só auditoria ("de quanto foi o acerto").
   */
  amount?: number | null;
  reason: string; // justificativa obrigatória (1..500)
  date?: string | null; // "YYYY-MM-DD"; default: agora; futura é rejeitada
  /**
   * Saldo que o usuário AFIRMA ter na conta nessa data — vira a âncora do cálculo.
   * PREFIRA mandá-lo: é exatamente o "Saldo desejado" que a UI já pede. Omitido, o
   * backend deriva de (saldo vigente + amount), que é compatibilidade com clientes
   * antigos — o delta foi calculado contra o saldo que a tela exibia, não contra o
   * saldo daquela data.
   */
  asserted_balance?: number;
  /**
   * O saldo afirmado inclui os lançamentos do PRÓPRIO dia?
   * `true`  = saldo DEPOIS de tudo que aconteceu naquela data (fechamento de extrato)
   * `false` = saldo ANTES dos lançamentos do dia (saldo anterior, ou início de período)
   *
   * NÃO assuma um padrão: os dois casos são frequentes em qualquer data e nada no dado
   * os distingue — transação não guarda hora. Pergunte ao usuário.
   */
  includes_same_day?: boolean;
}

/** Correção de uma âncora. Só os campos enviados mudam; body vazio → 400. */
export interface UpdateBalanceAdjustmentRequest {
  asserted_balance?: number;
  includes_same_day?: boolean;
  reason?: string;
  date?: string; // "YYYY-MM-DD"
}

/** Ajuste de saldo retornado pela API. NÃO é transação (fora de receita/despesa). */
/** Resposta crua dos ajustes de saldo — use as funções de `api/balanceAdjustments.ts`. */
export interface RawBalanceAdjustment extends Omit<BalanceAdjustment, "amount" | "asserted_balance"> {
  amount: WireMoney;
  asserted_balance: WireMoney;
}

export interface BalanceAdjustment {
  id: string;
  account_id: string;
  /** Delta — histórico/auditoria; NÃO participa mais do cálculo do saldo. */
  amount: number;
  /** O saldo afirmado nessa data; é ele que ancora o cálculo daí para frente. */
  asserted_balance: number;
  /** Ver `CreateBalanceAdjustmentRequest.includes_same_day`. */
  includes_same_day: boolean;
  date: string; // datetime
  reason: string;
  created_by: string | null;
  created_at: string;
  /** Diferente de `created_at` => foi editado; a UI mostra "editado em ...". */
  updated_at: string | null;
}

// ===== SAÚDE FINANCEIRA · CAPACIDADE DE ECONOMIA (M3) =====

export interface MonthlyCapacityPoint {
  year: number;
  month: number;
  month_name: string;
  income: number;
  expense: number; // líquido (bruto − estornos)
  surplus: number; // income − expense
}

export interface EconomyCapacity {
  window_months: number;       // tamanho da janela pedida
  months_with_data: number;    // meses da janela que tiveram movimento
  avg_income: number;
  avg_expense: number;
  avg_surplus: number;
  trend: 'increasing' | 'stable' | 'decreasing';
  months: MonthlyCapacityPoint[];        // meses completos, do mais antigo ao mais recente
  current_month: MonthlyCapacityPoint | null; // mês corrente parcial (não entra na média)
}

// ===== M5 — PLANEJADO × REALIZADO (MONTHLY PLANS) =====
export interface MonthlyPlanItemComparison {
  tag_id: string | null;
  tag_name: string | null;
  kind: 'income' | 'expense';
  planned: number;
  actual: number;
  variance: number; // actual - planned
  in_plan: boolean; // false = realizado sem alvo
}
export interface MonthlyPlanComparison {
  year: number;
  month: number;
  has_plan: boolean;
  status: string;
  notes: string | null;
  planned_income: number;
  planned_expense: number;
  actual_income: number;
  actual_expense: number;
  items: MonthlyPlanItemComparison[];
}
export interface MonthlyPlanItemBody {
  tag_id?: string | null;
  kind: 'income' | 'expense';
  planned_amount: number;
  notes?: string | null;
}
export interface MonthlyPlanUpsertBody {
  planned_income: number;
  planned_expense: number;
  notes?: string | null;
  status?: string;
  items: MonthlyPlanItemBody[];
}

// ===== M7 — PAINEL DE SAÚDE FINANCEIRA =====
export interface FinancialHealth {
  reference_month: string;
  ativo: number;
  passivo: number;
  patrimonio_liquido: number;
  avg_income: number;
  avg_expense: number;
  avg_surplus: number;
  income_commitment: number; // despesa/renda (0..1+)
  savings_rate: number; // sobra/renda (0..1)
  /** `null` quando não houve despesa no período: a razão é indefinida, não zero. */
  emergency_fund_months: number | null;
  goals_on_track: number;
  goals_total: number;
  goal_progress_avg: number;
  cash_flow_risk: 'low' | 'medium' | 'high';
  score: number; // 0..100
}

// ===== CONSULTOR IA — A1 ("Avaliar com IA") =====
// Contrato canônico: fincla-api/src/application/ai/contracts.py (`EvaluateClientOutput`).
// O `FRONTEND_API_GUIDE.md` §17 documenta o mesmo contrato — se os dois divergirem,
// o Pydantic ganha. O modelo nunca gera imagens nem hex: só `ChartSpec` com tokens.

/** Tokens do design system que o modelo pode referenciar. Nunca hex. */
export type ChartColor = 'green' | 'red' | 'ink' | 'purple' | 'amber' | 'blue';

/** Conjunto FECHADO: cada tipo exige um renderer correspondente no <AiChart>. */
export type ChartType = 'line' | 'bar' | 'composed' | 'donut';

/** Como a série é desenhada. Relevante sobretudo em `composed`. */
export type ChartSeriesKind = 'bar' | 'line' | 'area';

/** Formatadores que já existem no FE. O backend escolhe; o FE aplica. */
export type ChartValueFormat = 'brl0' | 'pct' | 'int';

export type ActionPriority = 'high' | 'medium' | 'low';

export interface ChartSeries {
  key: string;
  name: string;
  kind: ChartSeriesKind;
  color: ChartColor;
}

export interface ChartAxis {
  key: string;
}

export interface ChartSpec {
  type: ChartType;
  title: string;
  x: ChartAxis;
  series: ChartSeries[];
  data: Array<Record<string, unknown>>;
  value_format: ChartValueFormat;
}

/** Liga um item do plano de ação a uma métrica real de tool (grounding). */
export interface EvidenceItem {
  metric: string;
  value: string | number | boolean | null;
  source_tool: string;
}

export interface ActionPlanItem {
  title: string;
  rationale: string;
  priority: ActionPriority;
  evidence: EvidenceItem[];
}

/** Indicador a acompanhar. É um OBJETO, não uma string. */
export interface WatchPoint {
  metric: string;
  note: string;
}

export interface HealthRead {
  score: number;
  label: string;
  headline: string;
}

export interface EvaluateClientOutput {
  summary: string;
  health_read: HealthRead;
  action_plan: ActionPlanItem[];
  watch_points: WatchPoint[];
  charts: ChartSpec[];
  /** Obrigatório (>= 1) — framing CVM, advisor-facing. */
  disclaimers: string[];
}

export interface AiEvaluationRequest {
  /** Continuidade de sessão Agno. A1 é one-shot — normalmente ausente. */
  session_id?: string;
}

/**
 * Como a tela nomeia uma métrica citada pela IA. `evidence[].metric` e
 * `watch_points[].metric` são a chave da ferramenta (`emergency_fund_months`) e
 * NUNCA vão à tela. Chaves de `metric_labels`: `"<source_tool>/<metric>"` para
 * evidência, o `metric` puro para ponto de atenção. Sem entrada → só o valor.
 */
export interface MetricLabel {
  label: string;
  /** `ratio` = 0..1 (0,61 → 61%); `percent` = 0..100. */
  unit: "money" | "ratio" | "percent" | "months" | "score" | "count" | "bool" | null;
  /** Quando o VALOR é um código (`cash_flow_risk: "low"`): cada código e sua palavra. */
  values: Record<string, string> | null;
  /** ISO da moeda do valor, lida pelo servidor. `null`: mostrar só o número (nunca deduzir do texto da métrica). */
  currency?: string | null;
}

export interface AiEvaluationResponse {
  correlation_id: string;
  session_id: string;
  run_id: string;
  output: EvaluateClientOutput;
  /**
   * `true` => output reaproveitado de uma avaliação recente; nenhum token gasto.
   *
   * Opcional no tipo, e não por preciosismo: um backend anterior ao cache não
   * envia o campo, e declará-lo obrigatório seria uma mentira de tipo que o
   * TypeScript não teria como pegar. Ausente é tratado como "não veio do cache".
   */
  cached?: boolean;
  /**
   * ISO datetime **com offset** de quando a análise foi DE FATO calculada — não
   * é "agora". É o que sustenta o "Avaliação de há N minutos". Sem o offset, o
   * JS leria o timestamp como hora local e a conta daria errado por fusos.
   */
  computed_at?: string | null;
  /** Nome em português de cada métrica citada — ver `MetricLabel`. Ausente em backend anterior. */
  metric_labels?: Record<string, MetricLabel>;
}

/**
 * Estado de uma run já iniciada — o caminho de volta para quem a perdeu de vista.
 *
 * `status` é o `RunStatus` do domínio, não um código HTTP: `queued` enquanto o
 * pedido espera na fila do servidor, `running` enquanto a avaliação roda, `ok` quando ela deu certo, e um dos motivos de falha
 * (`insufficient_data`, `schema_fail`, `blocked`, `tool_error`, `error`,
 * `budget_exceeded`) quando não deu. `output` só vem em `ok`.
 */
export type AiRunStatus =
  | 'queued'
  | 'running'
  | 'ok'
  | 'insufficient_data'
  | 'schema_fail'
  | 'blocked'
  | 'tool_error'
  | 'error'
  | 'budget_exceeded';

/**
 * `202 Accepted` de um POST de IA do consultor: o pedido entrou na fila do servidor e
 * a análise roda em segundo plano. Não traz `output`; a tela acompanha o `run_id`
 * pelo GET da run (o mesmo do 409 `*_in_progress`) até sair de `queued`/`running`.
 * O cliente da API devolve esta forma em vez da resposta completa (ver
 * `isAiRunAccepted`).
 */
export interface AiRunAccepted {
  accepted: true;
  run_id: string;
  correlation_id: string;
}

export interface AiEvaluationRunStatusResponse {
  run_id: string;
  correlation_id: string;
  status: AiRunStatus;
  output?: EvaluateClientOutput | null;
  computed_at?: string | null;
  /** Nome em português de cada métrica citada — ver `MetricLabel`. Ausente em backend anterior. */
  metric_labels?: Record<string, MetricLabel>;
}

// ===== CONSULTOR IA — A2 ("Resumo da base por IA") =====
// Contrato canônico: fincla-api/src/application/ai/contracts.py (`PortfolioSummaryOutput`).
// Mesma regra do A1: se este arquivo divergir do Pydantic, o Pydantic ganha.
// Reusa `ChartSpec` e `EvidenceItem` do bloco A1 acima — o modelo emite os mesmos
// primitivos de gráfico e de evidência nas duas Skills.

/**
 * Os números da carteira, COM a cobertura junto. `clients_scored`/`clients_pending`
 * não são enfeite: uma média de 3 clientes numa base de 200 não é "a saúde da
 * base". `avg_health` é `null` quando ninguém tem score — zero é nota ruim,
 * ausência não é; a UI não deve renderizar `0` no lugar de `null`.
 */
export interface PortfolioRead {
  client_count: number;
  /** `null` quando ninguém foi pontuado. Não é `0`. */
  avg_health: number | null;
  clients_scored: number;
  clients_pending: number;
  at_risk_count: number;
}

/**
 * Um cliente que precisa de atenção, nomeado e ancorado.
 *
 * `organization_id` é obrigatório porque o card do Painel LINKA para o cliente —
 * um nome mascarado ("Ana P.") não identifica ninguém. O backend recusa a
 * resposta se o modelo citar um id que nenhuma tool retornou
 * (`grounding_unknown_client`), então ele sempre existe na carteira.
 */
export interface PortfolioPriority {
  organization_id: string;
  /** Já minimizado ("Ana P."). Não é identificador — use `organization_id`. */
  client_name: string;
  note: string;
  evidence: EvidenceItem[];
}

/** Uma ação AGREGADA sobre a base ("3 clientes prontos para investir"), não sobre um cliente. */
export interface PortfolioOpportunity {
  note: string;
  evidence: EvidenceItem[];
}

export interface PortfolioSummaryOutput {
  summary: string;
  portfolio_read: PortfolioRead;
  priorities: PortfolioPriority[];
  opportunities: PortfolioOpportunity[];
  charts: ChartSpec[];
  /** Obrigatório (>= 1) — framing CVM, advisor-facing. */
  disclaimers: string[];
}

/**
 * Corpo do POST — VAZIO. A carteira é o alvo (vem da sessão), e o backend rejeita
 * qualquer campo (`extra="forbid"`), inclusive `session_id`: o relatório é
 * one-shot, então um id de sessão do cliente só serviria para carimbar a run com
 * a sessão de outra pessoa.
 */
export type AiPortfolioSummaryRequest = Record<string, never>;

export interface AiPortfolioSummaryResponse {
  correlation_id: string;
  session_id: string;
  run_id: string;
  output: PortfolioSummaryOutput;
  /** `true` => reaproveitado de um relatório recente; nenhum token gasto. Ausente = não-cache. */
  cached?: boolean;
  /** ISO datetime COM offset de quando o relatório foi de fato calculado. Nunca "agora". */
  computed_at?: string | null;
  /** Nome em português de cada métrica citada — ver `MetricLabel`. Ausente em backend anterior. */
  metric_labels?: Record<string, MetricLabel>;
}

/**
 * Estado de um relatório já iniciado — o caminho de volta para quem o perdeu de
 * vista (F5, segunda aba). Mesmo `RunStatus` do A1; `output` só vem em `ok`.
 */
export interface AiPortfolioSummaryRunStatusResponse {
  run_id: string;
  correlation_id: string;
  status: AiRunStatus;
  output?: PortfolioSummaryOutput | null;
  computed_at?: string | null;
  /** Nome em português de cada métrica citada — ver `MetricLabel`. Ausente em backend anterior. */
  metric_labels?: Record<string, MetricLabel>;
}

// ===== CONSULTOR IA — A3 ("Tendências detectadas pela IA") =====
// Contrato canônico: fincla-api/src/application/ai/contracts.py (`PortfolioTrendsOutput`).
// Reusa `EvidenceItem` do bloco A1. A seção de Insights auto-dispara a geração ao
// abrir a tela; o cache do backend (1 dia) é o que torna isso viável.

/**
 * O tom de uma tendência. Casa 1:1 com as cores do design:
 * `risk`→vermelho, `opportunity`→verde, `watch`→âmbar. A UI renderiza um card
 * por tendência, com ícone/cor pelo tom.
 */
export type TrendTone = 'risk' | 'opportunity' | 'watch';

/** Uma tendência agregada da carteira, com evidência ancorada num número de tool. */
export interface PortfolioTrend {
  tone: TrendTone;
  title: string;
  description: string;
  evidence: EvidenceItem[];
}

export interface PortfolioTrendsOutput {
  /**
   * De 1 a 6 tendências, contagem DINÂMICA conforme o que o dado sustenta. O piso
   * é 1 (não 3) de propósito: forçar 3 empurraria o modelo a inventar a terceira,
   * e o grounding ancora números, não narrativas.
   */
  trends: PortfolioTrend[];
  /** Obrigatório (>= 1) — framing CVM, advisor-facing. */
  disclaimers: string[];
}

export interface AiPortfolioTrendsResponse {
  correlation_id: string;
  session_id: string;
  run_id: string;
  output: PortfolioTrendsOutput;
  cached?: boolean;
  computed_at?: string | null;
  /** Nome em português de cada métrica citada — ver `MetricLabel`. Ausente em backend anterior. */
  metric_labels?: Record<string, MetricLabel>;
}

export interface AiPortfolioTrendsRunStatusResponse {
  run_id: string;
  correlation_id: string;
  status: AiRunStatus;
  output?: PortfolioTrendsOutput | null;
  computed_at?: string | null;
  /** Nome em português de cada métrica citada — ver `MetricLabel`. Ausente em backend anterior. */
  metric_labels?: Record<string, MetricLabel>;
}

// ===== CONSULTOR IA — A4 ("Copiloto IA", chat escopado) =====
// Contrato canônico: fincla-api/src/application/ai/contracts.py (`CopilotoOutput`).
// Diferente das três Skills de relatório, esta é CONVERSACIONAL e MULTI-TURNO: o
// campo principal é `answer` (markdown), e `blocks`/`suggested_actions` são anexos
// opcionais que a UI renderiza ao lado do texto. Reusa `ChartSpec` (do A1/A2).

/** Um gráfico anexado a uma resposta do Copiloto — reusa o `<AiChart>` do A1/A2. */
export interface CopilotoChartBlock {
  type: 'chart';
  spec: ChartSpec;
}

/** Uma referência a um cliente da carteira — a UI vira um chip que LINKA pelo id. */
export interface CopilotoClientRefBlock {
  type: 'client_ref';
  organization_id: string;
  /** Já mascarado pelo backend. */
  client_name: string;
}

export interface CopilotoMoney {
  amount: string;
  currency: string;
}

export interface CopilotoPortfolioExpenseDistributionBlock {
  type: 'portfolio_expense_distribution';
  version: 1;
  period_start: string;
  period_end: string;
  reading_currency: string;
  total_expenses: CopilotoMoney | null;
  client_count: number;
  clients_with_expenses: number;
  clients_without_expenses: number;
  clients_converted: number;
  clients_not_converted: number;
  categories: {
    name: string;
    total: CopilotoMoney;
    percentage: number;
    client_count: number;
    /** Row identity (two rows can share a `name`). `null`/absent only in old Copilot blocks. */
    category_key?: string | null;
  }[];
  original_currency_slices: {
    organization_id: string;
    category_id: string;
    category_name: string;
    amount: CopilotoMoney;
    included_in_converted_total: boolean;
  }[];
  conversion_issues: { organization_id: string; reason: string }[];
  conversion_rates: { base: string; quote: string; rate: string; quoted_on: string }[];
  converted_cohorts?: {
    base_currency: string;
    reading_currency: string;
    client_count: number;
    original_total: CopilotoMoney;
    converted_total: CopilotoMoney;
  }[];
  highlights: {
    top_categories: { name: string; percentage: number; client_count: number }[];
    combined_percentage: number;
  } | null;
}

/** Resposta REST do mesmo relatório tipado, sem o discriminador do Copiloto. */
export type ConsultantPortfolioExpenseDistributionResponse = Omit<
  CopilotoPortfolioExpenseDistributionBlock,
  'type' | 'version'
>;

export interface ConsultantPortfolioExpenseAnalysisResponse {
  report: ConsultantPortfolioExpenseDistributionResponse;
  comparison: {
    period_start: string;
    period_end: string;
    current_total: CopilotoMoney;
    previous_total: CopilotoMoney;
    delta: CopilotoMoney;
    delta_percentage: number | null;
    comparable_client_count: number;
    current_client_count: number;
    excluded_from_comparison: number;
    quotation_policy: 'same_reading_quotation';
  };
  categories: {
    name: string;
    current_total: CopilotoMoney;
    previous_total: CopilotoMoney;
    delta: CopilotoMoney;
    delta_percentage: number | null;
    share_delta_pp: number;
    client_count: number;
    top_client_share: number;
  }[];
  monthly_trend: {
    period_start: string;
    period_end: string;
    total: CopilotoMoney;
    categories: Record<string, CopilotoMoney>;
  }[];
  insights: {
    kind: string;
    title: string;
    description: string;
    evidence_amount: CopilotoMoney | null;
  }[];
}

export interface ConsultantPortfolioExpenseNarrativeResponse {
  period_start: string;
  period_end: string;
  insights: { title: string; description: string; follow_up: string; evidence_keys: string[] }[];
}

export interface ConsultantPortfolioCategoryContributorsResponse {
  category_name: string;
  category_key?: string | null;
  category_total: CopilotoMoney;
  reading_currency: string;
  period_start: string;
  period_end: string;
  client_count: number;
  clients_not_converted: number;
  clients: {
    organization_id: string;
    client_name: string;
    total: CopilotoMoney;
    percentage_of_category: number;
  }[];
  truncated: boolean;
}

/** União discriminada por `type` — dados financeiros estruturados pelo backend. */
export type CopilotoBlock =
  | CopilotoChartBlock
  | CopilotoClientRefBlock
  | CopilotoPortfolioExpenseDistributionBlock;

/**
 * Um hand-off que a UI vira botão ("Avaliar {cliente} com IA"). Hoje só
 * `evaluate-client`: o clique abre o drawer de avaliação (A1) daquele cliente. O
 * Copiloto não dispara a avaliação sozinho — apenas sugere.
 */
export interface CopilotoSuggestedAction {
  label: string;
  skill: 'evaluate-client';
  organization_id: string;
}

export interface CopilotoOutput {
  /** Resposta conversacional em markdown PT-BR, grounded nas tools. */
  answer: string;
  blocks: CopilotoBlock[];
  suggested_actions: CopilotoSuggestedAction[];
  /** Obrigatório (>= 1) — framing CVM, advisor-facing. */
  disclaimers: string[];
}

/**
 * Corpo do `POST /v1/consultant/ai-copiloto`. Diferente dos relatórios (corpo
 * vazio), o chat carrega a `message` e o `session_id` do THREAD da conversa.
 */
export interface AiCopilotoRequest {
  message: string;
  /**
   * Id da conversa (thread). Passe o mesmo em todas as mensagens de um chat para
   * manter contexto multi-turno. O backend o namespaceia sob o consultor
   * autenticado — um valor forjado nunca lê a conversa de outro consultor.
   */
  session_id?: string;
}

export interface AiCopilotoResponse {
  correlation_id: string;
  /** O `session_id` NAMESPACED que o backend usou (prefixo do consultor + thread). */
  session_id: string;
  run_id: string;
  output: CopilotoOutput;
}

/** Estado de uma mensagem já iniciada — rejoin por F5/segunda aba. `output` só em `ok`. */
export interface AiCopilotoRunStatusResponse {
  run_id: string;
  correlation_id: string;
  status: AiRunStatus;
  output?: CopilotoOutput | null;
  computed_at?: string | null;
}

/** PATCH /v1/transactions/bulk: a mesma categoria para vários lançamentos, tudo ou nada (1 a 200 ids). */
export interface BulkCategorizeResponse {
  updated_ids: number[];
  count: number;
}

export type BulkRejectionReason =
  | 'not_found'
  | 'category_not_allowed_for_type'
  | 'detail_tag_outside_category'
  | 'invalid_category';

/** Corpo do `422` do lote: nada foi alterado; `id: null` é falha do pedido inteiro (categoria inválida). */
export interface BulkRejectedDetail {
  code: 'bulk_rejected';
  message: string;
  failures: Array<{ id: number | null; reason: BulkRejectionReason }>;
}

/** GET /v1/transactions/assistant: observações determinísticas sobre o recorte INTEIRO (só leem; nada é aplicado). */
export interface LedgerAssistantSuggestion {
  category_tag_id: string;
  category_name: string;
  /** Quais lançamentos do item esta sugestão atende. */
  transaction_ids: number[];
  /** Em que a sugestão se baseia (ex.: "a organização já usou esta categoria 3× para a mesma descrição"). */
  basis: string;
}

export interface LedgerAssistantItem {
  kind: 'uncategorized' | 'duplicate' | 'insight';
  title: string;
  detail: string;
  transaction_ids: number[];
  suggestions: LedgerAssistantSuggestion[];
}

export interface LedgerAssistantResponse {
  scanned: number;
  alert_count: number;
  items: LedgerAssistantItem[];
}


// ===== FATURAS VENCIDAS (Hub) =====
export interface OverdueMoney {
  amount: number;
  currency: string;
}

export interface OverdueInvoiceItem {
  credit_card_id: number;
  card_name: string;
  invoice_id: number | null;
  /** Mês de fechamento, `YYYY-MM`: a identidade da fatura. */
  month: string;
  due_date: string;
  amount: OverdueMoney | null;
  days_overdue: number;
}

export interface OverdueInvoicesResponse {
  count: number;
  /** Só preenchido quando tudo está numa moeda; com duas ou mais é `null` e `by_currency` traz a quebra. */
  total_amount: OverdueMoney | null;
  by_currency: OverdueMoney[];
  oldest_due_date: string | null;
  items: OverdueInvoiceItem[];
}

// --- Conector MCP: tela de consentimento OAuth (GET/POST /v1/oauth/consent) ---

export interface OAuthConsentOrganization {
  id: string;
  name: string;
  /** `owner` | `member` (consultoria nunca chega aqui). */
  role: string;
  base_currency: string;
}

export interface OAuthConsent {
  req: string;
  client_id: string;
  client_name: string;
  /** Host para onde o navegador volta depois da decisão (ex.: `claude.ai`). Sempre mostrar. */
  return_domain: string;
  /** O que o app pediu (não muda). A escrita é oferecida mesmo sem `fincla.write` aqui; ver `write_available`. */
  scopes: string[];
  expires_at: string;
  organizations: OAuthConsentOrganization[];
  can_choose_portfolio: boolean;
  /** Quantos clientes a carteira cobriria hoje (0 quando `can_choose_portfolio` é false). */
  portfolio_clients_count?: number;
  terms_version: string;
  /** A tela sempre oferece "criar e editar" (desmarcado por padrão). Ausente em backend antigo: usar `scopes`. */
  write_available?: boolean;
}

export type OAuthConsentDecision = 'allow' | 'deny';

export interface OAuthConsentDecisionRequest {
  req: string;
  decision: OAuthConsentDecision;
  organization_ids?: string[];
  accepted_terms_version?: string | null;
  /** Escolha do usuário de deixar o app escrever; vale mesmo se o app pediu só leitura. */
  allow_write?: boolean;
  /** Consultor expõe a carteira de clientes ao app (só leitura). */
  portfolio_scope?: boolean;
}

export interface OAuthConsentDecisionResponse {
  redirect_url: string;
}

/** `code` estável dos erros do consentimento (ver FRONTEND_API_GUIDE). */
export type OAuthConsentErrorCode =
  | 'consent_request_not_found'
  | 'consent_request_expired'
  | 'consent_request_already_decided'
  | 'consent_no_eligible_organization'
  | 'consent_scope_not_allowed';

// ---------------------------------------------------------------------------
// Conector MCP (apps de IA): /v1/connector/*
// ---------------------------------------------------------------------------

export type ConnectorGrantKind = 'oauth' | 'personal_key';
export type ConnectorGrantStatus = 'active' | 'paused' | 'revoked';

export interface ConnectorGrantOrganization {
  id: string;
  name: string;
}

export interface ConnectorGrant {
  id: string;
  kind: ConnectorGrantKind;
  app_name: string;
  client_id: string | null;
  key_prefix: string | null;
  organizations: ConnectorGrantOrganization[];
  /** A conexão cobre a carteira de clientes do consultor (só leitura). */
  portfolio_scope?: boolean;
  scopes: string[];
  status: ConnectorGrantStatus;
  /** UTC sem fuso (ex.: "2026-12-04T18:00:00"). */
  created_at: string;
  consented_at: string | null;
  last_used_at: string | null;
  paused_at: string | null;
  /** S4: a conexão pode escrever agora (`fincla.write` em `scopes`). */
  write_enabled: boolean;
  /** S4: o usuário consentiu com escrita, então `write_enabled` pode voltar a true. */
  can_enable_write: boolean;
  /** Só em `?status=revoked`: quando foi revogada. */
  revoked_at?: string | null;
  /** Só em `?status=revoked`: quantas escritas ainda dá para desfazer. */
  undoable_writes?: number;
}

export interface ListConnectorGrantsResponse {
  items: ConnectorGrant[];
  personal_keys_allowed: boolean;
}

export interface CreatePersonalKeyRequest {
  label: string;
  organization_ids: string[];
  scopes?: string[];
}

/** `key` só vem nesta resposta: o backend guarda apenas o hash. */
export interface CreatePersonalKeyResponse {
  grant_id: string;
  label: string;
  key: string;
  key_prefix: string;
  scopes: string[];
  organization_ids: string[];
  created_at: string;
}

export type ConnectorWriteTool = 'create_transaction' | 'update_transaction' | 'upsert_budget' | 'create_goal';

export interface ConnectorWrite {
  call_id: number;
  tool: ConnectorWriteTool;
  summary: string;
  organization_id: string;
  created_at: string;
  undone_at: string | null;
  undoable: boolean;
}

export interface ListConnectorWritesResponse {
  items: ConnectorWrite[];
  next_cursor: string | null;
}

export interface UndoConnectorWriteResponse {
  call_id: number;
  tool: ConnectorWriteTool;
  undone: boolean;
  already_undone: boolean;
  summary: string;
}

export interface UndoAllConnectorWritesRequest {
  since?: string;
  before_call_id?: number;
}

export interface UndoAllConnectorWritesResponse {
  undone: number;
  conflicts: number;
  not_undoable: number;
  failed: number;
  remaining: number;
  has_more: boolean;
  next_before_call_id: number | null;
}

/** App de IA conhecido do Fincla (ex.: Muse, Gemini): `client_id` fixo quando o app pede um, e a página para abrir. */
export interface ConnectorApp {
  key: string;
  name: string;
  client_id: string | null;
  open_url: string;
}

export interface ListConnectorAppsResponse {
  items: ConnectorApp[];
}
