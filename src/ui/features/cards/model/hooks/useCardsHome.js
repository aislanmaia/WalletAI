import { getCardsHome } from "../../../../../api/creditCards";
import { invoiceKey } from "./useCardInvoice.js";
import { futureKey } from "./useFutureCommitments.js";
import { memoryGeneration, rememberAll, requestKey, useKeyedResource } from "./requestKey.js";

/**
 * A tela inicial de Cartões num pedido só (`GET /credit-cards/home`): a lista (arquivados inclusive), as vencidas e, por cartão
 * ativo, a fatura aberta, a anterior e os compromissos futuros. Antes eram 11 pedidos e cada um pagava o mesmo custo fixo no servidor.
 *
 * Cada parte que veio entra também na memória sob a chave da rota individual (a mesma de `useCards`, `useCardInvoice`,
 * `useFutureCommitments` e das vencidas): o painel do cartão e as outras telas já nascem prontos. Parte que falhou não entra.
 * A chave leva o dia: virou o dia, a fatura aberta e as vencidas mudam e a home é pedida de novo.
 */
export const homeKey = (organizationId, today) => requestKey("cards-home", organizationId, today);

async function loadCardsHome(organizationId, today) {
  const generation = memoryGeneration(homeKey(organizationId, today));
  const home = await getCardsHome(organizationId);
  const parts = [[requestKey("cards", organizationId, true), home.cards]];
  if (!home.failed.includes("overdue")) parts.push([requestKey("overdue", organizationId), home.overdue]);
  for (const entry of home.entries) {
    const failed = new Set(entry.failed);
    const { year, month } = entry.previous_invoice_month;
    if (!failed.has("current_invoice")) parts.push([invoiceKey(organizationId, entry.card_id, "current", false, false), entry.current_invoice]);
    if (!failed.has("previous_invoice")) parts.push([invoiceKey(organizationId, entry.card_id, `${year}-${month}`, false, false), entry.previous_invoice]);
    if (!failed.has("future_commitments")) parts.push([futureKey(organizationId, entry.card_id), entry.future_commitments]);
  }
  rememberAll(generation, parts);
  return home;
}

export function useCardsHome({ organizationId, today, enabled = true }) {
  return useKeyedResource({
    key: organizationId && today && enabled ? homeKey(organizationId, today) : null,
    load: () => loadCardsHome(organizationId, today),
  });
}

