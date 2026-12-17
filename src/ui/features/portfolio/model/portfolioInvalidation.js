import { useEffect, useRef } from "react";
import { forgetOrganization } from "../../cards/model/hooks/requestKey.js";

/**
 * Atualização entre instâncias das leituras da Carteira (molde `debtInvalidation.js`). Uma escrita que não navega (ou
 * um Desfazer feito no aviso, que vive fora da tela) chama `notifyPortfolioChanged(organizationId, {accountId?, positionId?})`;
 * todo hook de leitura montado da MESMA organização refaz o pedido no lugar (`reload`, sem esqueleto). Outra organização
 * nunca é tocada. Fonte ÚNICA: nenhum pacote de tela invalida por conta própria.
 *
 * Escopo: sem `accountId`/`positionId` vale para tudo da organização. Um hook de instituição pula a notificação de
 * OUTRA instituição; um hook de investimento pula a de OUTRO investimento; o resumo e a Minhas Contas (hooks sem id)
 * reagem a qualquer uma. Mexer num investimento muda o valor da instituição: quem escreve passa os dois ids.
 */
const listeners = new Set();

/** Avisa que dados da Carteira da organização mudaram (da instituição/investimento informados, se houver). */
export function notifyPortfolioChanged(organizationId, { accountId = null, positionId = null } = {}) {
  if (!organizationId) return;
  // Antes dos assinantes: uma tela montada depois nunca revê a memória de antes da mudança (os montados recarregam no lugar).
  forgetOrganization(organizationId);
  for (const listener of [...listeners]) listener(organizationId, { accountId, positionId });
}

/**
 * Faz `reload()` quando `notifyPortfolioChanged` dispara para esta organização. `accountId`/`positionId` informados =
 * hook de uma instituição/investimento: só reage ao dele (ou à notificação sem aquele id); sem id = hook de lista.
 */
export function useRefetchOnPortfolioChange({ organizationId, accountId = null, positionId = null, reload, enabled = true }) {
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    if (!enabled || !organizationId) return undefined;
    const listener = (org, changed) => {
      if (org !== organizationId) return;
      if (accountId && changed.accountId && changed.accountId !== accountId) return;
      if (positionId && changed.positionId && changed.positionId !== positionId) return;
      reloadRef.current?.();
    };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, [organizationId, accountId, positionId, enabled]);
}
