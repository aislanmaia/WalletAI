// api/portfolioSuggestions.ts
/**
 * Cliente das sugestões do consultor (SPEC-servidor.md §4.4, E19a–E19h). O prefixo `/v1` vem do `apiClient`;
 * `organization_id` vai em query em toda rota. Sugestão nunca entra em total: aqui nada soma nada (R-S2).
 * Escritas de dinheiro/criação aceitam `Idempotency-Key` (E19b e E19d). A linha legal (`legal_line`,
 * `legal_line_preview`) é do servidor (R-S8): a tela só a mostra.
 */
import apiClient from './client';
import { IDEMPOTENCY_KEY_HEADER } from './idempotency';
import type { Undo } from './debtsTypes';
import type { ExcessAnswer, Money, PositionSummary } from './portfolioTypes';

export type SuggestionStatus = 'open' | 'done' | 'dismissed';
export type SuggestionAssetClass = 'fixed_income' | 'equity' | 'fund' | 'crypto';

export interface SuggestionAuthor {
  name: string | null;
  role: string;
  user_id: string;
  via: string;
}

/** E19a `SuggestionCard`. A prévia (E19g) devolve o mesmo cartão sem `suggestion_id`. */
export interface SuggestionCard {
  suggestion_id?: string;
  asset_class: SuggestionAssetClass;
  name: string;
  account_id: string | null;
  institution_name: string | null;
  amount: Money | null;
  message: string | null;
  status: SuggestionStatus;
  sent_on: string | null;
  status_changed_on: string | null;
  suggested_by: SuggestionAuthor | null;
  /** Nome de quem sugeriu; `null` = consultor sem nome (Q-C9). */
  badge_name: string | null;
  /** A linha legal pronta (R-S8). */
  legal_line: string | null;
  fulfilled: { position_id: string; amount: Money; on: string } | null;
  idle_hint: { account_id: string; idle: Money } | null;
}

/** E19b / E19g: instituição da cliente (`account_id`) OU nome livre (`institution_name`). */
export interface SuggestionBody {
  asset_class: SuggestionAssetClass;
  name: string;
  account_id?: string | null;
  institution_name?: string | null;
  amount: string;
  currency?: string;
  message?: string;
}

/** E19d: corpo mínimo; os demais campos de E6 são opcionais (o servidor completa, R-S4). */
export interface FulfillBody {
  value: string;
  as_of: string;
  source_bucket?: string | null;
  excess_answer?: ExcessAnswer | null;
  name?: string;
  account_id?: string;
  [extra: string]: unknown;
}

export interface SuggestionCreated { suggestion: SuggestionCard; undo: Undo | null }
export interface SuggestionPreview { card: SuggestionCard; legal_line_preview: string | null }
export interface SuggestionWithdrawn { suggestion_id: string; deleted: boolean; undo: Undo | null }
export interface SuggestionRestored { suggestion: SuggestionCard }
export interface SuggestionAnswered { suggestion: SuggestionCard; undo: Undo | null }
export interface SuggestionFulfilled { suggestion: SuggestionCard; position: PositionSummary; institution: unknown; undo: Undo | null }

export interface WriteOptions { idempotencyKey?: string }
export interface ReadOptions { signal?: AbortSignal }

const org = (organizationId: string, extra: Record<string, unknown> = {}) => ({ params: { organization_id: organizationId, ...extra } });
const withKey = (organizationId: string, options?: WriteOptions) =>
  options?.idempotencyKey ? { ...org(organizationId), headers: { [IDEMPOTENCY_KEY_HEADER]: options.idempotencyKey } } : org(organizationId);
const path = (id?: string) => (id === undefined ? '/investments/suggestions' : `/investments/suggestions/${encodeURIComponent(id)}`);

/** E19a. `status` padrão `all` (a lista do consultor); `open` serve à carteira da cliente. */
export const listSuggestions = async (
  organizationId: string,
  { status = 'all' }: { status?: SuggestionStatus | 'all' } = {},
  options?: ReadOptions,
): Promise<SuggestionCard[]> => {
  const config = options?.signal ? { ...org(organizationId, { status }), signal: options.signal } : org(organizationId, { status });
  const response = await apiClient.get<SuggestionCard[]>(path(), config);
  return response.data;
};

/** E19b (consultor). 201 `{suggestion, undo}`; 403 `SUGGESTION_REQUIRES_CONSULTANT`. */
export const createSuggestion = async (organizationId: string, body: SuggestionBody, options?: WriteOptions): Promise<SuggestionCreated> => {
  const response = await apiClient.post<SuggestionCreated>(path(), body, withKey(organizationId, options));
  return response.data;
};

/** E19g: a prévia “Como a {Nome} vai ver”; nada grava. */
export const previewSuggestion = async (organizationId: string, body: SuggestionBody, options?: ReadOptions): Promise<SuggestionPreview> => {
  const config = options?.signal ? { ...org(organizationId), signal: options.signal } : org(organizationId);
  const response = await apiClient.post<SuggestionPreview>(`${path()}/preview`, body, config);
  return response.data;
};

/** E19c: retirar (e desfazer o envio). 409 `SUGGESTION_NOT_OPEN`; 403 `SUGGESTION_ACTION_NOT_ALLOWED`. */
export const withdrawSuggestion = async (organizationId: string, suggestionId: string): Promise<SuggestionWithdrawn> => {
  const response = await apiClient.delete<SuggestionWithdrawn>(path(suggestionId), org(organizationId));
  return response.data;
};

/** E19h: desfazer a retirada; idempotente. */
export const restoreSuggestion = async (organizationId: string, suggestionId: string): Promise<SuggestionRestored> => {
  const response = await apiClient.post<SuggestionRestored>(`${path(suggestionId)}/restore`, undefined, org(organizationId));
  return response.data;
};

/** E19d “Fiz este investimento” (dono/membro). 422 `EXCESS_ANSWER_REQUIRED`; 409 `SUGGESTION_NOT_OPEN`. */
export const fulfillSuggestion = async (organizationId: string, suggestionId: string, body: FulfillBody, options?: WriteOptions): Promise<SuggestionFulfilled> => {
  const response = await apiClient.post<SuggestionFulfilled>(`${path(suggestionId)}/fulfill`, body, withKey(organizationId, options));
  return response.data;
};

/** E19e “Não vou fazer”. */
export const dismissSuggestion = async (organizationId: string, suggestionId: string): Promise<SuggestionAnswered> => {
  const response = await apiClient.post<SuggestionAnswered>(`${path(suggestionId)}/dismiss`, undefined, org(organizationId));
  return response.data;
};

/** E19f: desfazer o “Fiz” e o “Não vou fazer”. */
export const reopenSuggestion = async (organizationId: string, suggestionId: string): Promise<SuggestionAnswered> => {
  const response = await apiClient.post<SuggestionAnswered>(`${path(suggestionId)}/reopen`, undefined, org(organizationId));
  return response.data;
};
