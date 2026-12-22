import { useMemo } from "react";
import { getOverdueInvoices } from "../../../../../api/creditCards";
import { toCents } from "../format.js";
import { toInvoice } from "../invoiceStatus.js";
import { focusInvoice } from "../payable.js";
import { isActiveCard } from "../wallet.js";
import { buildAttention } from "../attention.js";
import { fetchShared, requestKey, useKeyedResource } from "./requestKey.js";
import { fetchCurrentInvoice } from "./useCardInvoice.js";
import { fetchFutureCommitments } from "./useFutureCommitments.js";

/** As vencidas da organização, um pedido só para a tela inicial inteira (a carteira e os avisos pediam cada um o seu). */
export const fetchOverdueInvoices = (organizationId) => fetchShared(requestKey("overdue", organizationId), () => getOverdueInvoices(organizationId));

/**
 * Os avisos a partir das fontes já lidas (o hook abaixo e a home de Cartões, que traz tudo num pedido só). `got` = por fonte
 * (`overdue`, `invoice:<id>`, `future:<id>`) a resposta, ou `undefined` quando aquela fonte falhou (listada em `failedSources`).
 * A home manda, no lugar de `future:<id>`, `ending:<id>` = `{ ending_soon, open_invoice }` do resumo do cartão: o mesmo
 * `ending_soon` dos compromissos futuros e a fatura aberta (a de status "open" do `by_invoice`).
 */
export function alertsFrom({ active, got, failedSources, today }) {
  const overdueItems = got.overdue?.items ?? [];
  const entries = active.map((card) => {
    const overdueOfCard = overdueItems.filter((i) => String(i.credit_card_id) === String(card.id));
    const currentRaw = got[`invoice:${card.id}`];
    const current = currentRaw ? toInvoice(currentRaw, card.currency ?? null, { today }) : null;
    const focus = focusInvoice([...overdueOfCard.map((i) => toInvoice(i, card.currency ?? null, { today })), ...(current ? [current] : [])]);
    const future = got[`future:${card.id}`];
    const ending = got[`ending:${card.id}`];
    const byInvoice = Array.isArray(future?.by_invoice) ? future.by_invoice : null;
    const open = ending ? ending.open_invoice : byInvoice?.find((e) => e.status === "open")?.invoice ?? null;
    const complete = got.overdue !== undefined && currentRaw !== undefined;
    return {
      card,
      focus,
      overdue: overdueOfCard,
      // Composição do limite (N8): só com todas as partes conhecidas; senão fica só a linha do limite.
      usage: complete ? { overdueCents: overdueOfCard.map((i) => toCents(i.amount)), openCents: current && current.status === "open" ? current.totalCents : 0, futureCents: toCents(card.future_installments?.amount) } : null,
      endingSoon: (ending ?? future)?.ending_soon ?? [],
      currentInvoice: open,
      byInvoice,
    };
  });
  return { alerts: buildAttention(entries, today), failedSources };
}

/** O que o hook devolve a partir do recurso (o da home usa o mesmo formato). */
export function alertsView(resource, { waiting = false } = {}) {
  const failedSources = resource.data?.failedSources ?? [];
  if (waiting) return { ...resource, status: "loading", alerts: [], failedSources: [], partial: false, isEmpty: false };
  return { ...resource, alerts: resource.data?.alerts ?? [], failedSources, partial: failedSources.length > 0, isEmpty: resource.status === "ready" && failedSources.length === 0 && (resource.data?.alerts ?? []).length === 0 };
}

/**
 * "O que precisa da sua atenção" (N43a): junta as fontes (vencidas da organização; por cartão a fatura atual e os compromissos
 * futuros), monta os avisos com `buildAttention` e diz o que falhou.
 *
 * - Uma fonte falhou: os avisos das outras saem e `partial` fica `true` (`failedSources` diz quais): nunca "nada pedindo atenção".
 * - Todas falharam: `status: "error"`.
 * - Fonte que falhou nunca vira "sem aviso": o aviso daquela fonte simplesmente não existe e `partial` avisa.
 * `cards` = cartões da organização (os ativos entram); a ordem é a da carteira.
 */
export function useCardAlerts({ organizationId, cards, today, enabled = true }) {
  const active = useMemo(() => (cards ?? []).filter(isActiveCard), [cards]);
  const ids = active.map((c) => c.id).join(",");
  const resource = useKeyedResource({
    key: organizationId && cards && enabled && today ? requestKey("alerts", organizationId, ids, today) : null,
    load: async () => {
      const tasks = [
        { source: "overdue", run: () => fetchOverdueInvoices(organizationId) },
        ...active.flatMap((card) => [
          { source: `invoice:${card.id}`, run: () => fetchCurrentInvoice(organizationId, card.id) },
          { source: `future:${card.id}`, run: () => fetchFutureCommitments(organizationId, card.id) },
        ]),
      ];
      const settled = await Promise.allSettled(tasks.map((t) => t.run()));
      const failedSources = tasks.filter((_, i) => settled[i].status === "rejected").map((t) => t.source);
      if (failedSources.length === tasks.length) {
        const first = settled.find((s) => s.status === "rejected");
        throw first.reason;
      }
      const got = Object.fromEntries(tasks.map((t, i) => [t.source, settled[i].status === "fulfilled" ? settled[i].value : undefined]));
      return alertsFrom({ active, got, failedSources, today });
    },
  });
  // F-H2: sem o hoje da organização o aviso não é calculado: Carregando (nunca o dia do aparelho).
  return alertsView(resource, { waiting: Boolean(enabled && organizationId && cards && !today) });
}
