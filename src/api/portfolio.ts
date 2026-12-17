// api/portfolio.ts
/**
 * Cliente da Carteira de Investimentos: uma função por endpoint de SPEC-servidor.md §4 (E1–E18, E6b, E15p). O prefixo
 * `/v1` vem do `apiClient`; `organization_id` vai em query em toda rota (§4.1). E21/E22/E22b ficam em `accounts.ts`.
 *
 * O dinheiro fica na forma do fio (`{amount, currency}`); ausência continua `null` (R-G1). Nada aqui soma, converte
 * ou calcula rendimento (Q-C18): a tela só lê o que o servidor entrega.
 *
 * Escritas de dinheiro aceitam `Idempotency-Key` (E5, E6, E6b, E10, E13, E16). Prévias (E7, E6b-p, E12, E15p) aceitam
 * `signal` para o `AbortController` dos hooks.
 */
import apiClient from './client';
import { IDEMPOTENCY_KEY_HEADER } from './idempotency';
import type {
  AlertActionBody,
  AlertActionResponse,
  AlertActionUndoResponse,
  BatchUndoResponse,
  BucketDeclarationBody,
  BucketDeclarationPreviewResponse,
  BucketDeclarationResponse,
  ChartRange,
  CheckBatchBody,
  CheckBatchResponse,
  CheckDraftResponse,
  CheckPreviewResponse,
  CreateInstitutionBody,
  CreateInstitutionResponse,
  CreatePositionResponse,
  FlowAnswerBody,
  FlowAnswerResponse,
  FlowAnswerUndoResponse,
  FlowPreviewResponse,
  InstitutionFlowBody,
  InstitutionFlowResponse,
  InstitutionPatchBody,
  InstitutionResponse,
  InstitutionSuggestion,
  InstitutionWriteResponse,
  PortfolioResponse,
  PortfolioSort,
  PositionBody,
  PositionDeleteResponse,
  PositionPatchBody,
  PositionPreviewResponse,
  PositionResponse,
  PositionWriteResponse,
  ExcessAnswer,
  DeclarationUndoResponse,
  ValuationBody,
  ValuationResponse,
  ValuationUndoResponse,
} from './portfolioTypes';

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

const withSignal = (organizationId: string, options?: ReadOptions, extra: Record<string, unknown> = {}) =>
  options?.signal ? { ...org(organizationId, extra), signal: options.signal } : org(organizationId, extra);

const enc = encodeURIComponent;
const institutionPath = (accountId: string) => `/investments/institutions/${enc(accountId)}`;
const positionPath = (positionId: string) => `/investments/positions/${enc(positionId)}`;

// ---------------------------------------------------------------- leituras

/** E1 `GET /v1/investments`: Meus Investimentos inteira. `sort` padrão `value`. */
export const getPortfolio = async (
  organizationId: string,
  { sort = 'value' }: { sort?: PortfolioSort } = {},
  options?: ReadOptions,
): Promise<PortfolioResponse> => {
  const response = await apiClient.get<PortfolioResponse>('/investments', withSignal(organizationId, options, { sort }));
  return response.data;
};

/** E2 `GET /v1/investments/institutions/{account_id}`: detalhe da instituição. 404 `INSTITUTION_NOT_FOUND`. */
export const getInstitution = async (
  organizationId: string,
  accountId: string,
  { chartRange = '6m' }: { chartRange?: ChartRange } = {},
  options?: ReadOptions,
): Promise<InstitutionResponse> => {
  const response = await apiClient.get<InstitutionResponse>(
    institutionPath(accountId),
    withSignal(organizationId, options, { chart_range: chartRange }),
  );
  return response.data;
};

/** E3 `GET /v1/investments/positions/{position_id}`: detalhe do investimento. 404 `POSITION_NOT_FOUND`. */
export const getPosition = async (
  organizationId: string,
  positionId: string,
  options?: ReadOptions,
): Promise<PositionResponse> => {
  const response = await apiClient.get<PositionResponse>(positionPath(positionId), withSignal(organizationId, options));
  return response.data;
};

/** E4 `GET /v1/investments/institution-suggestions`: passo 1 do cadastro rápido; `q` filtra por prefixo. */
export const listInstitutionSuggestions = async (
  organizationId: string,
  { q }: { q?: string } = {},
  options?: ReadOptions,
): Promise<InstitutionSuggestion[]> => {
  const extra: Record<string, unknown> = {};
  if (q) extra.q = q;
  const response = await apiClient.get<InstitutionSuggestion[]>(
    '/investments/institution-suggestions',
    withSignal(organizationId, options, extra),
  );
  return response.data;
};

/** E11 `GET /v1/investments/checks/draft`: "Conferir valores" pré-preenchido; `accountId` abre a linha de uma instituição. */
export const getCheckDraft = async (
  organizationId: string,
  { accountId }: { accountId?: string } = {},
  options?: ReadOptions,
): Promise<CheckDraftResponse> => {
  const extra: Record<string, unknown> = {};
  if (accountId) extra.account_id = accountId;
  const response = await apiClient.get<CheckDraftResponse>('/investments/checks/draft', withSignal(organizationId, options, extra));
  return response.data;
};

// ---------------------------------------------------------------- cadastro (E5–E10, E17)

/** E5 `POST /v1/investments/institutions`: cadastro rápido. Em instituição já declarada vira conferência (`undo` null). */
export const createInstitution = async (
  organizationId: string,
  body: CreateInstitutionBody,
  options?: WriteOptions,
): Promise<CreateInstitutionResponse> => {
  const response = await apiClient.post<CreateInstitutionResponse>('/investments/institutions', body, withKey(organizationId, options));
  return response.data;
};

/** E5 undo `DELETE …/institutions/{account_id}/declaration`: desfaz a declaração inteira (idempotente). */
export const undoInstitutionDeclaration = async (organizationId: string, accountId: string): Promise<DeclarationUndoResponse> => {
  const response = await apiClient.delete<DeclarationUndoResponse>(`${institutionPath(accountId)}/declaration`, org(organizationId));
  return response.data;
};

/** E6 `POST /v1/investments/positions`: cadastro completo. 422 `EXCESS_ANSWER_REQUIRED` se passa do disponível sem `excess_answer`. */
export const createPosition = async (
  organizationId: string,
  body: PositionBody,
  options?: WriteOptions,
): Promise<CreatePositionResponse> => {
  const response = await apiClient.post<CreatePositionResponse>('/investments/positions', body, withKey(organizationId, options));
  return response.data;
};

/** E7 `POST /v1/investments/positions/preview`: mesma entrada de E6, nada grava. */
export const previewPosition = async (
  organizationId: string,
  body: PositionBody,
  options?: ReadOptions,
): Promise<PositionPreviewResponse> => {
  const response = await apiClient.post<PositionPreviewResponse>('/investments/positions/preview', body, withSignal(organizationId, options));
  return response.data;
};

/** E6b `POST …/institutions/{account_id}/bucket-declarations`: "O que tem aqui?" com vários itens e um Desfazer. */
export const declareBucket = async (
  organizationId: string,
  accountId: string,
  body: BucketDeclarationBody,
  options?: WriteOptions,
): Promise<BucketDeclarationResponse> => {
  const response = await apiClient.post<BucketDeclarationResponse>(
    `${institutionPath(accountId)}/bucket-declarations`,
    body,
    withKey(organizationId, options),
  );
  return response.data;
};

/** E6b-p `POST …/bucket-declarations/preview`: "Continua sem detalhe"; a tela nunca subtrai. */
export const previewBucketDeclaration = async (
  organizationId: string,
  accountId: string,
  body: BucketDeclarationBody,
  options?: ReadOptions,
): Promise<BucketDeclarationPreviewResponse> => {
  const response = await apiClient.post<BucketDeclarationPreviewResponse>(
    `${institutionPath(accountId)}/bucket-declarations/preview`,
    body,
    withSignal(organizationId, options),
  );
  return response.data;
};

/** E6b undo `POST /v1/investments/bucket-declarations/{batch_id}/undo`. 404 `CHECK_BATCH_NOT_FOUND`. */
export const undoBucketDeclaration = async (organizationId: string, batchId: string): Promise<BatchUndoResponse> => {
  const response = await apiClient.post<BatchUndoResponse>(`/investments/bucket-declarations/${enc(batchId)}/undo`, {}, org(organizationId));
  return response.data;
};

/** E8 `PATCH /v1/investments/positions/{position_id}`: só atributos; `value` é proibido (422). */
export const updatePosition = async (
  organizationId: string,
  positionId: string,
  body: PositionPatchBody,
): Promise<PositionWriteResponse> => {
  const response = await apiClient.patch<PositionWriteResponse>(positionPath(positionId), body, org(organizationId));
  return response.data;
};

/** E9 `DELETE /v1/investments/positions/{position_id}`: exclusão suave; devolve o valor ao balde. */
export const deletePosition = async (organizationId: string, positionId: string): Promise<PositionDeleteResponse> => {
  const response = await apiClient.delete<PositionDeleteResponse>(positionPath(positionId), org(organizationId));
  return response.data;
};

/** E9 `POST …/positions/{position_id}/restore`: o corpo opcional `excess_answer` responde a 422 `EXCESS_ANSWER_REQUIRED`. */
export const restorePosition = async (
  organizationId: string,
  positionId: string,
  body: { excess_answer?: ExcessAnswer } = {},
): Promise<PositionDeleteResponse> => {
  const response = await apiClient.post<PositionDeleteResponse>(`${positionPath(positionId)}/restore`, body, org(organizationId));
  return response.data;
};

/** E10 `POST …/positions/{position_id}/valuations`: "Valor de hoje deste investimento". Não é conferência nem dinheiro novo. */
export const addValuation = async (
  organizationId: string,
  positionId: string,
  body: ValuationBody,
  options?: WriteOptions,
): Promise<ValuationResponse> => {
  const response = await apiClient.post<ValuationResponse>(`${positionPath(positionId)}/valuations`, body, withKey(organizationId, options));
  return response.data;
};

/** E10 undo `POST …/valuations/{valuation_id}/undo`. 404 `VALUATION_NOT_FOUND`. */
export const undoValuation = async (organizationId: string, positionId: string, valuationId: string): Promise<ValuationUndoResponse> => {
  const response = await apiClient.post<ValuationUndoResponse>(
    `${positionPath(positionId)}/valuations/${enc(valuationId)}/undo`,
    {},
    org(organizationId),
  );
  return response.data;
};

/** E17 `PATCH /v1/investments/institutions/{account_id}`: `kind`, `idle_acknowledged`, `detail_invite_dismissed`. */
export const updateInstitution = async (
  organizationId: string,
  accountId: string,
  body: InstitutionPatchBody,
): Promise<InstitutionWriteResponse> => {
  const response = await apiClient.patch<InstitutionWriteResponse>(institutionPath(accountId), body, org(organizationId));
  return response.data;
};

// ---------------------------------------------------------------- conferência e fluxo (E12–E16)

/** E12 `POST /v1/investments/checks/preview`: "rendeu na hora" e contagem. Só o servidor calcula (Q-C18). */
export const previewChecks = async (
  organizationId: string,
  body: CheckBatchBody,
  options?: ReadOptions,
): Promise<CheckPreviewResponse> => {
  const response = await apiClient.post<CheckPreviewResponse>('/investments/checks/preview', body, withSignal(organizationId, options));
  return response.data;
};

/** E13 `POST /v1/investments/checks`: salva o lote (só linhas completas). Conferir muda o valor; não é depósito. */
export const saveChecks = async (
  organizationId: string,
  body: CheckBatchBody,
  options?: WriteOptions,
): Promise<CheckBatchResponse> => {
  const response = await apiClient.post<CheckBatchResponse>('/investments/checks', body, withKey(organizationId, options));
  return response.data;
};

/** E14 `POST /v1/investments/checks/batches/{batch_id}/undo`: desfaz o lote (idempotente). */
export const undoChecks = async (organizationId: string, batchId: string): Promise<BatchUndoResponse> => {
  const response = await apiClient.post<BatchUndoResponse>(`/investments/checks/batches/${enc(batchId)}/undo`, {}, org(organizationId));
  return response.data;
};

/** E15 `PUT /v1/investments/checks/{check_id}/flow`: responde "colocou ou tirou?" de um mês. 409 `FIRST_CHECK_HAS_NO_FLOW`. */
export const answerFlow = async (organizationId: string, checkId: string, body: FlowAnswerBody): Promise<FlowAnswerResponse> => {
  const response = await apiClient.put<FlowAnswerResponse>(`/investments/checks/${enc(checkId)}/flow`, body, org(organizationId));
  return response.data;
};

/** E15 undo `POST …/checks/{check_id}/flow/answers/{answer_id}/undo`. 404 `FLOW_ANSWER_NOT_FOUND`. */
export const undoFlowAnswer = async (organizationId: string, checkId: string, answerId: string): Promise<FlowAnswerUndoResponse> => {
  const response = await apiClient.post<FlowAnswerUndoResponse>(
    `/investments/checks/${enc(checkId)}/flow/answers/${enc(answerId)}/undo`,
    {},
    org(organizationId),
  );
  return response.data;
};

/** E15p `POST …/checks/{check_id}/flow/preview`: prévia de "Responder outubro" (o rendeu na hora vem do servidor). */
export const previewFlowAnswer = async (
  organizationId: string,
  checkId: string,
  body: FlowAnswerBody,
  options?: ReadOptions,
): Promise<FlowPreviewResponse> => {
  const response = await apiClient.post<FlowPreviewResponse>(
    `/investments/checks/${enc(checkId)}/flow/preview`,
    body,
    withSignal(organizationId, options),
  );
  return response.data;
};

/** E16 `POST …/institutions/{account_id}/flows`: "Colocou ou tirou dinheiro?" sem conferir. Não existe "Não mexi" aqui. */
export const addInstitutionFlow = async (
  organizationId: string,
  accountId: string,
  body: InstitutionFlowBody,
  options?: WriteOptions,
): Promise<InstitutionFlowResponse> => {
  const response = await apiClient.post<InstitutionFlowResponse>(`${institutionPath(accountId)}/flows`, body, withKey(organizationId, options));
  return response.data;
};

/** E16 undo `POST …/institutions/{account_id}/flows/{flow_id}/undo`. */
export const undoInstitutionFlow = async (organizationId: string, accountId: string, flowId: string): Promise<Record<string, unknown>> => {
  const response = await apiClient.post<Record<string, unknown>>(`${institutionPath(accountId)}/flows/${enc(flowId)}/undo`, {}, org(organizationId));
  return response.data;
};

// ---------------------------------------------------------------- avisos (E18)

/** E18 `POST /v1/investments/alerts/actions`: adiar ou dispensar. 409 `ALERT_NOT_ACTIVE`, 422 `SNOOZE_DATE_INVALID`. */
export const actOnAlert = async (organizationId: string, body: AlertActionBody): Promise<AlertActionResponse> => {
  const response = await apiClient.post<AlertActionResponse>('/investments/alerts/actions', body, org(organizationId));
  return response.data;
};

/** E18 undo `POST …/alerts/actions/{action_id}/undo` (também é o "Trazer de volta"). Idempotente. */
export const undoAlertAction = async (organizationId: string, actionId: string): Promise<AlertActionUndoResponse> => {
  const response = await apiClient.post<AlertActionUndoResponse>(`/investments/alerts/actions/${enc(actionId)}/undo`, {}, org(organizationId));
  return response.data;
};
