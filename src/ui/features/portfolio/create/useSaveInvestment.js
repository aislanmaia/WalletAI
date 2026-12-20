import { useCallback, useRef } from "react";

import { newIdempotencyKey } from "../../../../api/idempotency";
import { afterWrite, useAction } from "../../cards/model/hooks/useUndoNotice.js";
import { notifyPortfolioChanged } from "../model/portfolioInvalidation.js";
import { showPortfolioNotice } from "../shared/portfolioNotice.jsx";
import { INVESTMENTS_PATH } from "./createModel.js";

/** A8 (derivado, §5): a linha acima do rodapé quando a gravação falha sem erro de campo. */
export const SAVE_ERROR_TEXT = "Não foi possível salvar. Seus dados continuam aqui; tente de novo.";

/**
 * Grava um cadastro com `Idempotency-Key` (a mesma chave para o mesmo corpo: reenviar depois de falha não duplica; corpo
 * novo, chave nova). Depois de gravar: esquece a memória da organização, relê quem está montado e mostra o aviso com
 * Desfazer (o `undo` do servidor, reenviado sem mexer; sem `undo`, sem botão). `handled(error)` diz se o erro já tem lugar
 * na tela (campo ou pergunta): então a linha geral não aparece.
 */
export function useSaveInvestment({ organizationId, isMobile = false, router = null, arrivePath = INVESTMENTS_PATH }) {
  const action = useAction();
  const keyRef = useRef({ signature: null, key: null });

  const save = useCallback(async ({ signature, send, notice, handled = () => false }) => {
    if (keyRef.current.signature !== signature) keyRef.current = { signature, key: newIdempotencyKey() };
    const out = await action.run(() => send(keyRef.current.key), (error) => (handled(error) ? null : SAVE_ERROR_TEXT));
    if (!out.ok) return out;
    const response = out.value;
    afterWrite(organizationId, []);
    const view = notice?.(response);
    const accountId = view?.accountId ?? null;
    if (view) {
      showPortfolioNotice({
        id: `created:${view.id ?? Date.now()}`, text: view.text, undo: response?.undo ?? null, isMobile, router, arrivePath, organizationId, accountId,
      });
    }
    notifyPortfolioChanged(organizationId, { accountId });
    return out;
  }, [action, organizationId, isMobile, router, arrivePath]);

  return { save, pending: action.pending, error: action.error };
}
