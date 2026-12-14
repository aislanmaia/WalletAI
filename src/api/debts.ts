// api/debts.ts
/**
 * Cliente de Dívidas: um função por endpoint de SPEC-backend.md §4 (E1–E23, E25–E29; o E24 `GET /v1/debt-movements` é
 * de Transações, `src/api/debtMovements.ts`, pacote U6). Prefixo `/v1` vem do `apiClient`; `organization_id` vai em
 * query em toda rota (§4.1).
 *
 * O dinheiro fica na forma do fio (`{amount, currency}`): a tela formata com a moeda da dívida (R-G3, R-G19). Nada de
 * `unwrapMoney` aqui — ausência continua `null` (R-G1).
 *
 * Escritas de dinheiro aceitam `Idempotency-Key` (E4, E11, E12, E16, E19, E22). Prévias (E3, E26, E27, E29) e a
 * estimativa (E25) aceitam `signal` para o `AbortController` dos hooks (debounce de 400 ms, B3 §5).
 */
import apiClient from './client';
import { IDEMPOTENCY_KEY_HEADER, newIdempotencyKey } from './idempotency';
import type {
  AdoptionCandidatesQuery,
  DisbursementCandidatesQuery,
  DisbursementCandidatesResponse,
  AdoptionCandidatesResponse,
  AdoptionDismissResponse,
  CompleteTermsBody,
  DebtCreateBody,
  DebtDeleteResponse,
  DebtDetail,
  DebtEventsResponse,
  DebtListResponse,
  DebtLinkOptionsResponse,
  DebtListSort,
  DebtListStatusFilter,
  DebtPaidSplitResponse,
  DebtPreviewResponse,
  DebtScheduleResponse,
  DebtUpdateBody,
  DebtWriteResponse,
  FinancialCapabilitiesResponse,
  InstallmentPaymentBody,
  LinkTransactionBody,
  LinkTransactionResponse,
  InstallmentPaymentResponse,
  InstallmentPaymentUndoResponse,
  ObservedBalanceBody,
  PayoffEstimateResponse,
  PayoffQuoteBody,
  PayoffScenarioBody,
  PayoffScenarioResponse,
  PrepaymentApplication,
  PrepaymentBody,
  PrepaymentPreviewBody,
  PrepaymentPreviewResponse,
  PrepaymentResponse,
  RevolvingPayoffResponse,
  SettleBody,
  SettlePreviewResponse,
  SettleResponse,
  SettleUndoResponse,
  Undo,
} from './debtsTypes';

export interface WriteOptions {
  /** Header `Idempotency-Key` (opcional no contrato; sem ele, sem header). */
  idempotencyKey?: string;
}

export interface ReadOptions {
  signal?: AbortSignal;
}

const org = (organizationId: string, extra: Record<string, unknown> = {}) => ({
  params: { organization_id: organizationId, ...extra },
});

const withKey = (organizationId: string, options?: WriteOptions) =>
  options?.idempotencyKey
    ? { ...org(organizationId), headers: { [IDEMPOTENCY_KEY_HEADER]: options.idempotencyKey } }
    : org(organizationId);

const debtPath = (debtId: string) => `/debts/${encodeURIComponent(debtId)}`;

// ---------------------------------------------------------------- leituras

/** E1 `GET /v1/debts`: ativas (padrão) ou fechadas (`closed` = quitadas + arquivadas), por tipo (padrão) ou mais cara primeiro. */
export const listDebts = async (
  organizationId: string,
  { status = 'active', sort = 'family' }: { status?: DebtListStatusFilter; sort?: DebtListSort } = {},
): Promise<DebtListResponse> => {
  const response = await apiClient.get<DebtListResponse>('/debts', org(organizationId, { status, sort }));
  return response.data;
};

/** E30 `GET /v1/debts/paid-split`: juros × abatimento do que foi pago em dívidas em `[start, end]` (AAAA-MM-DD, inclusivo). Só leitura. */
export const getDebtPaidSplit = async (
  organizationId: string,
  { start, end }: { start: string; end: string },
  options?: ReadOptions,
): Promise<DebtPaidSplitResponse> => {
  const config = options?.signal ? { ...org(organizationId, { start, end }), signal: options.signal } : org(organizationId, { start, end });
  const response = await apiClient.get<DebtPaidSplitResponse>('/debts/paid-split', config);
  return response.data;
};

/** E2 `GET /v1/debts/{id}`: detalhe. 404 `DEBT_NOT_FOUND` para outra org, excluída ou inexistente. */
export const getDebt = async (organizationId: string, debtId: string): Promise<DebtDetail> => {
  const response = await apiClient.get<DebtDetail>(debtPath(debtId), org(organizationId));
  return response.data;
};

/** E3 `POST /v1/debts/preview`: prévia do cadastro; nada grava. */
export const previewDebt = async (
  organizationId: string,
  body: DebtCreateBody,
  options?: ReadOptions,
): Promise<DebtPreviewResponse> => {
  const config = options?.signal ? { ...org(organizationId), signal: options.signal } : org(organizationId);
  const response = await apiClient.post<DebtPreviewResponse>('/debts/preview', body, config);
  return response.data;
};

/** E6 `GET /v1/debts/{id}/schedule`: aba Parcelas + série do gráfico. */
export const getDebtSchedule = async (organizationId: string, debtId: string): Promise<DebtScheduleResponse> => {
  const response = await apiClient.get<DebtScheduleResponse>(`${debtPath(debtId)}/schedule`, org(organizationId));
  return response.data;
};

/** E7 `GET /v1/debts/{id}/events`: histórico, mais recente primeiro; `beforeSequence` = cursor de "Ver mais". */
export const listDebtEvents = async (
  organizationId: string,
  debtId: string,
  { limit = 50, beforeSequence = null }: { limit?: number; beforeSequence?: number | null } = {},
): Promise<DebtEventsResponse> => {
  const extra: Record<string, unknown> = { limit };
  if (beforeSequence != null) extra.before_sequence = beforeSequence;
  const response = await apiClient.get<DebtEventsResponse>(`${debtPath(debtId)}/events`, org(organizationId, extra));
  return response.data;
};

/**
 * E8 `GET /v1/debts/adoption-candidates`. `installmentAmount`, `dueDay` e `currency` vão os três juntos ou nenhum (R-A4
 * do BE); `nextDueDate` preenche `stops_on`; `includeDismissed` (o passo do cadastro manda `true`).
 */
export const listAdoptionCandidates = async (
  organizationId: string,
  query: AdoptionCandidatesQuery = {},
): Promise<AdoptionCandidatesResponse> => {
  const extra: Record<string, unknown> = {};
  if (query.installmentAmount != null) extra.installment_amount = query.installmentAmount;
  if (query.dueDay != null) extra.due_day = query.dueDay;
  if (query.currency != null) extra.currency = query.currency;
  if (query.nextDueDate != null) extra.next_due_date = query.nextDueDate;
  if (query.includeDismissed) extra.include_dismissed = true;
  const response = await apiClient.get<AdoptionCandidatesResponse>('/debts/adoption-candidates', org(organizationId, extra));
  return response.data;
};

/** K4 E32 `GET /v1/debts/disbursement-candidates`: entradas já lançadas que podem ser o dinheiro do empréstimo (só data e valor). */
export const listDisbursementCandidates = async (
  organizationId: string,
  query: DisbursementCandidatesQuery,
): Promise<DisbursementCandidatesResponse> => {
  const response = await apiClient.get<DisbursementCandidatesResponse>(
    '/debts/disbursement-candidates',
    org(organizationId, { amount: query.amount, date: query.date, currency: query.currency }),
  );
  return response.data;
};

/** K4 E33 `GET /v1/transactions/{id}/debt-link-options`: as dívidas ativas para onde a transação pode ir, com o papel sugerido. Só leitura. */
export const getTransactionDebtLinkOptions = async (
  organizationId: string,
  transactionId: number | string,
  options?: ReadOptions,
): Promise<DebtLinkOptionsResponse> => {
  const config = options?.signal ? { ...org(organizationId), signal: options.signal } : org(organizationId);
  const response = await apiClient.get<DebtLinkOptionsResponse>(
    `/transactions/${encodeURIComponent(String(transactionId))}/debt-link-options`,
    config,
  );
  return response.data;
};

/** E9 `GET /v1/financial/capabilities`: se Price/SAC calculam (`meets_floor`). */
export const getFinancialCapabilities = async (
  organizationId: string,
  { jurisdiction }: { jurisdiction?: string } = {},
): Promise<FinancialCapabilitiesResponse> => {
  const response = await apiClient.get<FinancialCapabilitiesResponse>(
    '/financial/capabilities',
    org(organizationId, jurisdiction ? { jurisdiction } : {}),
  );
  return response.data;
};

/** E25 `GET /v1/debts/{id}/payoff-estimate?on=`: quitar numa data (data ≥ hoje) e valores da tela Quitar. */
export const getPayoffEstimate = async (
  organizationId: string,
  debtId: string,
  on: string,
  options?: ReadOptions,
): Promise<PayoffEstimateResponse> => {
  const response = await apiClient.get<PayoffEstimateResponse>(`${debtPath(debtId)}/payoff-estimate`, {
    ...org(organizationId, { on }),
    signal: options?.signal,
  });
  return response.data;
};

/** E31 `GET /v1/debts/{id}/revolving-payoff?monthly_payment=`: quanto custa pagar X por mês um cheque especial. Só leitura. `monthlyPayment` = texto decimal do fio. */
export const getRevolvingPayoff = async (
  organizationId: string,
  debtId: string,
  monthlyPayment: string,
  options?: ReadOptions,
): Promise<RevolvingPayoffResponse> => {
  const response = await apiClient.get<RevolvingPayoffResponse>(`${debtPath(debtId)}/revolving-payoff`, {
    ...org(organizationId, { monthly_payment: monthlyPayment }),
    signal: options?.signal,
  });
  return response.data;
};

// ---------------------------------------------------------------- cadastro e metadados

/** E4 `POST /v1/debts`: cria (rápido ou completo); `undo` = DELETE da dívida. */
export const createDebt = async (
  organizationId: string,
  body: DebtCreateBody,
  options?: WriteOptions,
): Promise<DebtWriteResponse> => {
  const response = await apiClient.post<DebtWriteResponse>('/debts', body, withKey(organizationId, options));
  return response.data;
};

/** E5 `PATCH /v1/debts/{id}`: só os campos que mudaram (R-A14). */
export const updateDebt = async (organizationId: string, debtId: string, body: DebtUpdateBody): Promise<DebtWriteResponse> => {
  const response = await apiClient.patch<DebtWriteResponse>(debtPath(debtId), body, org(organizationId));
  return response.data;
};

/** E10 `POST /v1/debts/{id}/complete-terms`: "Usar essa taxa" (`implied_rate` + `offer_rate`) ou "Completar termos". */
export const completeDebtTerms = async (
  organizationId: string,
  debtId: string,
  body: CompleteTermsBody,
): Promise<DebtWriteResponse> => {
  const response = await apiClient.post<DebtWriteResponse>(`${debtPath(debtId)}/complete-terms`, body, org(organizationId));
  return response.data;
};

/** E11 `POST /v1/debts/{id}/observed-balances`: saldo do banco; nunca cria transação. */
export const recordObservedBalance = async (
  organizationId: string,
  debtId: string,
  body: ObservedBalanceBody,
  options?: WriteOptions,
): Promise<DebtWriteResponse> => {
  const response = await apiClient.post<DebtWriteResponse>(`${debtPath(debtId)}/observed-balances`, body, withKey(organizationId, options));
  return response.data;
};

/** E12 `POST /v1/debts/{id}/payoff-quotes`: valor para quitar que o banco passou. */
export const recordPayoffQuote = async (
  organizationId: string,
  debtId: string,
  body: PayoffQuoteBody,
  options?: WriteOptions,
): Promise<DebtWriteResponse> => {
  const response = await apiClient.post<DebtWriteResponse>(`${debtPath(debtId)}/payoff-quotes`, body, withKey(organizationId, options));
  return response.data;
};

/** E13 `POST /v1/debts/{id}/events/{event_id}/reverse` (normalmente chega pronto no `undo`). */
export const reverseDebtEvent = async (organizationId: string, debtId: string, eventId: string): Promise<DebtWriteResponse> => {
  const response = await apiClient.post<DebtWriteResponse>(
    `${debtPath(debtId)}/events/${encodeURIComponent(eventId)}/reverse`,
    {},
    org(organizationId),
  );
  return response.data;
};

/** E14 arquivar. */
export const archiveDebt = async (organizationId: string, debtId: string): Promise<DebtWriteResponse> => {
  const response = await apiClient.post<DebtWriteResponse>(`${debtPath(debtId)}/archive`, {}, org(organizationId));
  return response.data;
};

/** E14 desarquivar. */
export const unarchiveDebt = async (organizationId: string, debtId: string): Promise<DebtWriteResponse> => {
  const response = await apiClient.post<DebtWriteResponse>(`${debtPath(debtId)}/unarchive`, {}, org(organizationId));
  return response.data;
};

/** E15 excluir (200 com `undo` = restore); 409 `DEBT_HAS_LINKED_PAYMENTS`. */
export const deleteDebt = async (organizationId: string, debtId: string): Promise<DebtDeleteResponse> => {
  const response = await apiClient.delete<DebtDeleteResponse>(debtPath(debtId), org(organizationId));
  return response.data;
};

/** E15 restaurar (o desfazer da exclusão). */
export const restoreDebt = async (organizationId: string, debtId: string): Promise<DebtWriteResponse> => {
  const response = await apiClient.post<DebtWriteResponse>(`${debtPath(debtId)}/restore`, {}, org(organizationId));
  return response.data;
};

// ---------------------------------------------------------------- parcelas

/**
 * E16 `POST /v1/debts/{id}/installments/{seq}/payments`: marcar paga (inteira, parcial ou acima, P18).
 * O corpo vai como veio: `excess_application: null` ("não sei") é enviado; ausente continua ausente (o BE distingue).
 */
export const payInstallment = async (
  organizationId: string,
  debtId: string,
  seq: number,
  body: InstallmentPaymentBody,
  options?: WriteOptions,
): Promise<InstallmentPaymentResponse> => {
  const response = await apiClient.post<InstallmentPaymentResponse>(
    `${debtPath(debtId)}/installments/${seq}/payments`,
    body,
    withKey(organizationId, options),
  );
  return response.data;
};

/** E17 desfazer o pagamento (desfaz também o extra do excesso, P18). */
export const undoInstallmentPayment = async (
  organizationId: string,
  debtId: string,
  seq: number,
  transactionId: number | string,
): Promise<InstallmentPaymentUndoResponse> => {
  const response = await apiClient.post<InstallmentPaymentUndoResponse>(
    `${debtPath(debtId)}/installments/${seq}/payments/${encodeURIComponent(String(transactionId))}/undo`,
    {},
    org(organizationId),
  );
  return response.data;
};

/** E18 "Não paguei" de parcela "a confirmar" (Q10). */
export const dismissInstallmentConfirmation = async (
  organizationId: string,
  debtId: string,
  seq: number,
): Promise<DebtWriteResponse> => {
  const response = await apiClient.post<DebtWriteResponse>(
    `${debtPath(debtId)}/installments/${seq}/dismiss-confirmation`,
    {},
    org(organizationId),
  );
  return response.data;
};

// ---------------------------------------------------------------- pagamento extra

/** E19 pagamento extra (`application: null` = "não sei"). */
export const registerPrepayment = async (
  organizationId: string,
  debtId: string,
  body: PrepaymentBody,
  options?: WriteOptions,
): Promise<PrepaymentResponse> => {
  const response = await apiClient.post<PrepaymentResponse>(`${debtPath(debtId)}/prepayments`, body, withKey(organizationId, options));
  return response.data;
};

/** E20 confirmar depois o que foi escolhido no banco (A14). */
export const confirmPrepaymentApplication = async (
  organizationId: string,
  debtId: string,
  movementId: string,
  application: PrepaymentApplication,
): Promise<DebtWriteResponse> => {
  const response = await apiClient.post<DebtWriteResponse>(
    `${debtPath(debtId)}/prepayments/${encodeURIComponent(movementId)}/application`,
    { application },
    org(organizationId),
  );
  return response.data;
};

/** E21 desfazer o pagamento extra. */
export const reverseDebtMovement = async (organizationId: string, debtId: string, movementId: string): Promise<DebtWriteResponse> => {
  const response = await apiClient.post<DebtWriteResponse>(
    `${debtPath(debtId)}/movements/${encodeURIComponent(movementId)}/reverse`,
    {},
    org(organizationId),
  );
  return response.data;
};

/** E29 prévia das opções do banco (data ≤ hoje; com `installment_seq` é a prévia do E16 com excesso). Nada grava. */
export const previewPrepayment = async (
  organizationId: string,
  debtId: string,
  body: PrepaymentPreviewBody,
  options?: ReadOptions,
): Promise<PrepaymentPreviewResponse> => {
  const response = await apiClient.post<PrepaymentPreviewResponse>(`${debtPath(debtId)}/prepayments/preview`, body, {
    ...org(organizationId),
    signal: options?.signal,
  });
  return response.data;
};

// ---------------------------------------------------------------- quitação

/** E22 quitar. */
export const settleDebt = async (
  organizationId: string,
  debtId: string,
  body: SettleBody,
  options?: WriteOptions,
): Promise<SettleResponse> => {
  const response = await apiClient.post<SettleResponse>(`${debtPath(debtId)}/settle`, body, withKey(organizationId, options));
  return response.data;
};

/** E27 prévia da quitação ("Confirmar quitação"); mesmo corpo do E22; nada grava. */
export const previewSettlement = async (
  organizationId: string,
  debtId: string,
  body: SettleBody,
  options?: ReadOptions,
): Promise<SettlePreviewResponse> => {
  const response = await apiClient.post<SettlePreviewResponse>(`${debtPath(debtId)}/settle/preview`, body, {
    ...org(organizationId),
    signal: options?.signal,
  });
  return response.data;
};

/** E23 desfazer quitação. */
export const undoDebtSettlement = async (organizationId: string, debtId: string): Promise<SettleUndoResponse> => {
  const response = await apiClient.post<SettleUndoResponse>(`${debtPath(debtId)}/settle/undo`, {}, org(organizationId));
  return response.data;
};

// ---------------------------------------------------------------- vínculo de transação (K4)

/** K4 E34 vincular uma transação já lançada à dívida. 422 `DEBT_LINK_REFUSED{reason}`. Aceita `Idempotency-Key`. */
export const linkTransactionToDebt = async (
  organizationId: string,
  debtId: string,
  body: LinkTransactionBody,
  options?: WriteOptions,
): Promise<LinkTransactionResponse> => {
  const response = await apiClient.post<LinkTransactionResponse>(`${debtPath(debtId)}/link-transaction`, body, withKey(organizationId, options));
  return response.data;
};

// ---------------------------------------------------------------- simulador

/** E26 simular (Hoje × Com o extra); nada grava. 503 `DEBT_SIMULATION_TIMEOUT` acima de 8 s. */
export const simulatePayoff = async (
  organizationId: string,
  debtId: string,
  body: PayoffScenarioBody,
  options?: ReadOptions,
): Promise<PayoffScenarioResponse> => {
  const response = await apiClient.post<PayoffScenarioResponse>(`${debtPath(debtId)}/payoff-scenarios`, body, {
    ...org(organizationId),
    signal: options?.signal,
  });
  return response.data;
};

// ---------------------------------------------------------------- adoção (E28)

/** E28 "Agora não" das candidatas. */
export const dismissAdoptionCandidates = async (organizationId: string, seriesIds: string[]): Promise<AdoptionDismissResponse> => {
  const response = await apiClient.post<AdoptionDismissResponse>(
    '/debts/adoption-candidates/dismiss',
    { series_ids: seriesIds },
    org(organizationId),
  );
  return response.data;
};

/** E28 desfazer a dispensa. */
export const undismissAdoptionCandidates = async (organizationId: string, seriesIds: string[]): Promise<AdoptionDismissResponse> => {
  const response = await apiClient.post<AdoptionDismissResponse>(
    '/debts/adoption-candidates/undismiss',
    { series_ids: seriesIds },
    org(organizationId),
  );
  return response.data;
};

// ---------------------------------------------------------------- desfazer (R-G13)

export interface UndoRequest {
  method: Undo['method'];
  url: string;
  data: Record<string, unknown> | undefined;
  params: { organization_id: string } | undefined;
  /** Só em POST com corpo (o Desfazer que cria algo, como "desfazer a dispensa"): `Idempotency-Key`. */
  headers?: Record<string, string>;
}

/** Chave de um Desfazer: crie UMA vez quando o aviso/Desfazer nasce e reuse no retry e no toque duplo. */
export const newUndoKey = (): string => newIdempotencyKey();

/**
 * O `undo{method, path, body}` de toda gravação vira o pedido que o Desfazer reenvia, sem interpretar nada (R-G13).
 * O caminho do BE começa em `/v1` (o `apiClient` já o tem). Quando o caminho não traz `organization_id`, vai o da tela.
 * POST com corpo leva `Idempotency-Key` (`idempotencyKey`), para o toque duplo não repetir o efeito.
 */
export function undoToRequest(undo: Undo, organizationId: string, idempotencyKey?: string): UndoRequest {
  const url = String(undo.path).replace(/^\/v1(?=\/)/, '');
  const hasOrg = /[?&]organization_id=/.test(url);
  const request: UndoRequest = {
    method: undo.method,
    url,
    data: undo.body ?? undefined,
    params: hasOrg ? undefined : { organization_id: organizationId },
  };
  if (undo.method === 'POST' && undo.body != null) {
    request.headers = { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey ?? newUndoKey() };
  }
  return request;
}

/**
 * Reenvia o `undo` de uma gravação (o "Desfazer" do aviso). Passe a mesma `idempotencyKey` em toda tentativa do mesmo
 * Desfazer (criada por `newUndoKey()` quando o aviso nasce); sem ela, cada chamada leva uma chave nova.
 */
export const replayUndo = async <T = unknown>(organizationId: string, undo: Undo, options?: WriteOptions): Promise<T> => {
  const response = await apiClient.request<T>(undoToRequest(undo, organizationId, options?.idempotencyKey));
  return response.data;
};
