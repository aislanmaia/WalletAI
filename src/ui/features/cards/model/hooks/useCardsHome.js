import { getCardsHome } from "../../../../../api/creditCards";
import { memoryGeneration, rememberAll, requestKey, useKeyedResource } from "./requestKey.js";

/**
 * A tela inicial de Cartões num pedido só (`GET /credit-cards/home`): a lista (arquivados inclusive), as vencidas e o resumo de
 * cada cartão ativo (cabeçalho da fatura aberta e da anterior, compras que terminam em breve), com o mesmo custo para 1 ou 10
 * cartões. O detalhe do cartão escolhido (fatura com compras, compromissos futuros) vem das rotas dele, só para ele.
 *
 * A lista entra também na memória sob a chave de `useCards`: as telas que a leem já nascem prontas. O resumo NÃO entra sob a
 * chave da fatura: é só o cabeçalho dela, sem as compras. Se os resumos não puderam ser lidos, `summaries` é `null` e
 * `failed` traz "summaries": a lista ainda vem.
 * A chave leva o dia: virou o dia, a fatura aberta e as vencidas mudam e a home é pedida de novo.
 */
export const homeKey = (organizationId, today) => requestKey("cards-home", organizationId, today);

async function loadCardsHome(organizationId, today) {
  const generation = memoryGeneration(homeKey(organizationId, today));
  const home = await getCardsHome(organizationId);
  rememberAll(generation, [[requestKey("cards", organizationId, true), home.cards]]);
  return home;
}

export function useCardsHome({ organizationId, today, enabled = true }) {
  return useKeyedResource({
    key: organizationId && today && enabled ? homeKey(organizationId, today) : null,
    load: () => loadCardsHome(organizationId, today),
  });
}

