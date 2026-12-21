// api/push.ts — notificações push de fatura (Web Push). Contrato: GET /push/config, POST/DELETE /push/subscriptions, GET /push/badge.
import apiClient from './client';

export interface PushConfig {
  enabled: boolean;
  vapid_public_key: string | null;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  user_agent: string;
}

export const getPushConfig = async (): Promise<PushConfig> => {
  const response = await apiClient.get<Partial<PushConfig>>('/push/config');
  return { enabled: response.data?.enabled === true, vapid_public_key: response.data?.vapid_public_key ?? null };
};

/** Upsert por endpoint. */
export const registerPushSubscription = async (payload: PushSubscriptionPayload): Promise<{ id: string }> => {
  const response = await apiClient.post<{ id: string }>('/push/subscriptions', payload);
  return response.data;
};

/**
 * Idempotente. `token` serve ao logout: o token é lido antes de ser apagado e enviado explicitamente,
 * para o pedido sair autenticado mesmo depois do `localStorage` limpo.
 */
export const removePushSubscription = async (endpoint: string, options: { token?: string | null } = {}): Promise<void> => {
  await apiClient.delete('/push/subscriptions', {
    data: { endpoint },
    ...(options.token ? { headers: { Authorization: `Bearer ${options.token}` }, skipAuthExpired: true } : {}),
  });
};

/** Faturas vencendo em até 3 dias + vencidas, não pagas. */
export const getPushBadge = async (): Promise<{ count: number }> => {
  const response = await apiClient.get<{ count?: number }>('/push/badge');
  const count = Number(response.data?.count);
  return { count: Number.isFinite(count) && count > 0 ? Math.floor(count) : 0 };
};

export type PushNotificationType =
  | 'invoice' | 'recurring_due' | 'budget' | 'goal' | 'debt' | 'weekly_summary' | 'idle'
  | 'investment_maturity' | 'investment_check';
/**
 * As nove chaves de hoje são obrigatórias. `advisor_suggestion` (NT3, T10) e `has_consultant` (R-NT2) só existem depois do C9:
 * opcionais, para a tela não sumir em produção se o FE subir antes do servidor. `has_consultant` é só leitura: nunca vai no PUT (R63).
 */
export type PushPreferences = Record<PushNotificationType, boolean> & { advisor_suggestion?: boolean; has_consultant?: boolean };
/** O que o PUT aceita: qualquer chave de aviso, nunca `has_consultant`. */
export type PushPreferencesPatch = Partial<Record<PushNotificationType | 'advisor_suggestion', boolean>>;

const PUSH_TYPES: PushNotificationType[] = [
  'invoice', 'recurring_due', 'budget', 'goal', 'debt', 'weekly_summary', 'idle', 'investment_maturity', 'investment_check',
];
const OPTIONAL_KEYS = ['advisor_suggestion', 'has_consultant'] as const;

/**
 * Qualquer chave de PUSH_TYPES ausente ou não booleana no corpo vira erro: a tela não mostra interruptores inventados.
 * `advisor_suggestion` e `has_consultant` entram só quando vêm booleanas (nunca viram `false` por ausência); outras chaves a mais são ignoradas.
 */
const parsePreferences = (data: Partial<PushPreferences> | undefined): PushPreferences => {
  const result = {} as PushPreferences;
  for (const key of PUSH_TYPES) {
    const value = data?.[key];
    if (typeof value !== 'boolean') throw new Error(`Invalid push preferences: ${key}`);
    result[key] = value;
  }
  for (const key of OPTIONAL_KEYS) {
    const value = data?.[key];
    if (typeof value === 'boolean') result[key] = value;
  }
  return result;
};

/** Escolha por tipo de aviso (vale para todos os aparelhos). Tudo ligado por padrão. */
export const getPushPreferences = async (): Promise<PushPreferences> => {
  const response = await apiClient.get<Partial<PushPreferences>>('/push/preferences');
  return parsePreferences(response.data);
};

/** Aceita objeto parcial; devolve o objeto completo. */
export const updatePushPreferences = async (patch: PushPreferencesPatch): Promise<PushPreferences> => {
  const response = await apiClient.put<Partial<PushPreferences>>('/push/preferences', patch);
  return parsePreferences(response.data);
};
