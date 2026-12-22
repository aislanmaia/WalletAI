import { useMemo } from "react";
import { getFutureCommitments } from "../../../../../api/creditCards";
import { forecastEntry } from "../commitments.js";
import { fetchShared, requestKey, useKeyedResource } from "./requestKey.js";

// Uma forma só de pedir os compromissos futuros de um cartão, em toda a tela: 24 meses, com inventário e saldo restante.
// Cada variação seria um pedido pesado a mais ao servidor para o mesmo cartão; com uma forma só, a home, as abas e os
// avisos dividem o mesmo pedido (em voo) e a mesma resposta (memória).
const MONTHS = 24;
export const futureKey = (organizationId, cardId) => requestKey("future", organizationId, cardId, MONTHS, true, true);
const loadFuture = (organizationId, cardId) => () => getFutureCommitments(cardId, organizationId, MONTHS, true, true);

/** Os compromissos futuros de um cartão fora de um hook (os avisos juntam várias fontes): mesmo pedido e memória de `useFutureCommitments`. */
export const fetchFutureCommitments = (organizationId, cardId) => fetchShared(futureKey(organizationId, cardId), loadFuture(organizationId, cardId));

/** O que a tela lê de uma resposta de compromissos futuros (a do hook e a que vem na home de Cartões). */
export function futureView(raw) {
  const byInvoice = Array.isArray(raw?.by_invoice) ? raw.by_invoice : null;
  return {
    raw,
    byInvoice,
    remainingBalance: raw?.remaining_balance ?? null,
    endingSoon: raw?.ending_soon ?? [],
    forecast: byInvoice ? forecastEntry(byInvoice) : null,
  };
}

export const EMPTY_FUTURE_VIEW = { raw: null, byInvoice: null, remainingBalance: null, endingSoon: [], forecast: null };

/**
 * Compromissos futuros do cartão (24 meses): `by_invoice` (fonte única por fatura), `remaining_balance`, `ending_soon`.
 * `byInvoice: null` = a resposta não trouxe `by_invoice` (desconhecido, nunca "nenhuma fatura prevista"); `[]` = trouxe e é vazio.
 * `forecast` = a "já prevista" (N57a) ou `null` (sem entrada depois da aberta: o bloco some).
 */
export function useFutureCommitments({ organizationId, card, enabled = true }) {
  const cardId = card?.id ?? null;
  const resource = useKeyedResource({
    key: organizationId && cardId != null && enabled ? futureKey(organizationId, cardId) : null,
    load: loadFuture(organizationId, cardId),
  });
  const view = useMemo(() => (resource.status === "ready" ? futureView(resource.data) : null), [resource.status, resource.data]);
  return { ...resource, ...(view ?? EMPTY_FUTURE_VIEW) };
}
