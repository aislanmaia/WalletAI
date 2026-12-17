import { onCreditCardCreated } from "../../../api/creditCardEvents";

/**
 * Cache em memória das respostas de `GET /v1/overview` (stale-while-revalidate): voltar à tela mostra a última
 * resposta completa na hora e o `useOverview` revalida por trás. Sem storage; some ao recarregar a página.
 *
 * Regras:
 *  - A organização faz parte da chave: nunca se lê dado de outra organização.
 *  - Só respostas COMPLETAS (sem `section_errors`) entram. Uma degradada é mostrada, mas não vira "o atual".
 *  - `clearOverviewCache()` (logout, troca de conta em exibição) zera tudo e muda a `generation`: uma resposta
 *    que estava no ar quando o cache foi limpo não o repovoa (`writeOverviewCache` recusa a geração velha).
 *  - O guardado é a última resposta COMPLETA: se depois dela chega uma degradada (com `section_errors`) para a mesma
 *    chave, a completa anterior continua guardada. É de propósito (uma revisita mostra o último bom e revalida), e a
 *    degradada aparece só enquanto a tela está montada.
 *  - Cartão criado derruba as entradas da organização (o card de faturas muda de "sem cartão").
 */
const MAX_ENTRIES = 24;
const entries = new Map();
let generation = 0;

/** `org|date_start|date_end|sections|recent_limit|upcoming_days` */
export const overviewKey = ({ organizationId, dateStart, dateEnd, sections, recentLimit, upcomingDays }) =>
  [organizationId, dateStart, dateEnd, sectionsKey(sections), recentLimit ?? "", upcomingDays ?? ""].join("|");

/** Ordem e espaços não mudam o pedido: `a,b` e `["b","a"]` são a mesma entrada. */
export function sectionsKey(sections) {
  if (sections == null) return "";
  const list = (typeof sections === "string" ? sections.split(",") : [...sections]).map((s) => s.trim()).filter(Boolean);
  return [...new Set(list)].sort().join(",");
}

export const overviewCacheGeneration = () => generation;

export function readOverviewCache(key) {
  const hit = entries.get(key);
  if (!hit) return null;
  // LRU: o lido vira o mais novo.
  entries.delete(key);
  entries.set(key, hit);
  return hit.value;
}

/** `true` se gravou. Resposta com erro de seção, vazia ou de geração anterior não grava. */
export function writeOverviewCache(key, value, atGeneration = generation) {
  if (!value || atGeneration !== generation) return false;
  if (Array.isArray(value.section_errors) && value.section_errors.length > 0) return false;
  entries.delete(key);
  entries.set(key, { value, organizationId: value.organization_id ?? null });
  while (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value);
  return true;
}

/** Tira as entradas de uma organização (a chave começa por `org|`). */
export function invalidateOverviewCache(organizationId) {
  if (!organizationId) return;
  const prefix = `${organizationId}|`;
  for (const k of Array.from(entries.keys())) if (k.startsWith(prefix)) entries.delete(k);
}

export function clearOverviewCache() {
  entries.clear();
  generation += 1;
}

onCreditCardCreated(invalidateOverviewCache);
