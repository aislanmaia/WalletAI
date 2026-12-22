import { useMemo } from "react";
import { getCreditCardInvoice, getCurrentCreditCardInvoice } from "../../../../../api/creditCards";
import { toInvoice } from "../invoiceStatus.js";
import { fetchShared, requestKey, useKeyedResource } from "./requestKey.js";

// Uma chave e um pedido por fatura em toda a área de Cartões: a carteira, os avisos e o painel do cartão dividem o mesmo pedido
// (em voo) e a mesma resposta (memória). A tela inicial pedia a fatura atual de cada cartão duas vezes (carteira e avisos).
export const invoiceKey = (organizationId, cardId, target, includeMetrics, includeChanges) => requestKey("invoice", organizationId, cardId, target, includeMetrics, includeChanges);
const loadCurrentInvoice = (organizationId, cardId) => () => getCurrentCreditCardInvoice(cardId, organizationId, { emptyAsNull: true });
const loadMonthInvoice = (organizationId, cardId, year, month, { includeMetrics = false, includeChanges = false } = {}) => () =>
  getCreditCardInvoice(cardId, year, month, organizationId, { includeMetrics, includeChanges, emptyAsNull: true });

/** A fatura atual de um cartão fora de um hook (a carteira e os avisos juntam várias fontes): mesmo pedido e memória de `useCardInvoice`. */
export const fetchCurrentInvoice = (organizationId, cardId) => fetchShared(invoiceKey(organizationId, cardId, "current", false, false), loadCurrentInvoice(organizationId, cardId));

/** A fatura de um mês, sem métricas nem mudanças, fora de um hook: mesmo pedido e memória de `useCardInvoice`. */
export const fetchMonthInvoice = (organizationId, cardId, year, month) => fetchShared(invoiceKey(organizationId, cardId, `${year}-${month}`, false, false), loadMonthInvoice(organizationId, cardId, year, month));

/**
 * Uma fatura do cartão: a atual (`current`), a de um mês, ou a anterior (o chamador passa o mês anterior). Métricas e mudanças
 * vêm no mesmo pedido (§5: um erro para todos os blocos do painel). A chave é organização + cartão + fatura (+ o que muda a resposta):
 * resposta atrasada de outra fatura, cartão ou organização é descartada.
 *
 * `invoice` é a fatura normalizada com a situação derivada de `today` (data local); `null` = sem lançamento (vazio, não erro).
 * `lastReconciliation`: `null` = nunca conferida; `undefined` = a resposta não traz o campo (desconhecido, nunca "não conferida").
 */
export function useCardInvoice({ organizationId, card, year = null, month = null, current = false, includeMetrics = false, includeChanges = false, today, enabled = true }) {
  const cardId = card?.id ?? null;
  const target = current ? "current" : year && month ? `${year}-${month}` : null;
  const resource = useKeyedResource({
    key: organizationId && cardId != null && target && enabled && today ? invoiceKey(organizationId, cardId, target, current ? false : includeMetrics, current ? false : includeChanges) : null,
    load: async () => (current
      ? loadCurrentInvoice(organizationId, cardId)()
      : loadMonthInvoice(organizationId, cardId, year, month, { includeMetrics, includeChanges })()),
  });
  const view = useMemo(() => {
    if (resource.status !== "ready" || !today) return null;
    const raw = resource.data;
    return {
      raw,
      invoice: raw ? toInvoice(raw, card?.currency ?? null, { today }) : null,
      lastReconciliation: raw ? raw.last_reconciliation : undefined,
      reconciled: raw ? raw.reconciled : undefined,
      paidAccountId: raw ? raw.paid_account_id : undefined,
      isEmpty: raw == null,
    };
  }, [resource.status, resource.data, card?.currency, today]);
  // F-H2: sem o hoje da organização a situação da fatura não é derivada: Carregando (nunca o dia do aparelho).
  const waitingToday = Boolean(organizationId && cardId != null && target && enabled && !today);
  return { ...resource, ...(waitingToday ? { status: "loading" } : {}), ...(view ?? { raw: null, invoice: null, lastReconciliation: undefined, reconciled: undefined, paidAccountId: undefined, isEmpty: false }) };
}
