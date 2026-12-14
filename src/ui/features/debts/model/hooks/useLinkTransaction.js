import { useCallback, useRef } from "react";

import { linkTransactionToDebt, newUndoKey, replayUndo } from "../../../../../api/debts";
import { afterWrite, useAction } from "../../../cards/model/hooks/useUndoNotice.js";
import { newIdempotencyKey } from "../../../../../api/idempotency";
import { linkErrorText, linkedNotice } from "../../../transactions/debtLinkCopy.js";
import { notifyDebtChanged } from "./debtInvalidation.js";

/**
 * K4 E34 com o aviso do Desfazer (A4, R-G13). `link({ debtId, debtName, transactionId, as, installmentSeq })` devolve
 * `{ ok, error? }`. A chave de idempotência é uma por intenção (mesma dívida, transação, papel e parcela): repetir o clique
 * reenvia a mesma; mudar a escolha cria outra. O `undo` do BE é reenviado como veio (uma chave só por aviso). Depois de gravar,
 * refaz as leituras de Dívidas (detalhe, lista, cronograma) e chama `onChanged` (Transações: lista e resumo) — também depois
 * de o Desfazer dar certo.
 */
export function useLinkTransaction({ organizationId, notices, onChanged }) {
  const action = useAction();
  const keyRef = useRef({ signature: null, key: null });
  const changedRef = useRef(onChanged);
  changedRef.current = onChanged;

  const link = useCallback(async ({ debtId, debtName, transactionId, as, installmentSeq = null }) => {
    const body = { transaction_id: Number(transactionId), as };
    if (installmentSeq != null) body.installment_seq = installmentSeq;
    const signature = JSON.stringify([organizationId, debtId, body]);
    if (keyRef.current.signature !== signature) keyRef.current = { signature, key: newIdempotencyKey() };
    notices.leave("mutation-started");
    const result = await action.run(
      () => linkTransactionToDebt(organizationId, debtId, body, { idempotencyKey: keyRef.current.key }),
      (error) => ({ text: linkErrorText(error) }),
    );
    if (!result.ok) return result;
    afterWrite(organizationId, [() => notifyDebtChanged(organizationId, debtId), () => changedRef.current?.()]);
    const undo = result.value?.undo ?? null;
    const undoKey = newUndoKey();
    notices.notify({
      id: `debt-link:${debtId}:${Date.now()}`,
      text: linkedNotice(debtName),
      debtId,
      undo: undo ? { run: async () => { await replayUndo(organizationId, undo, { idempotencyKey: undoKey }); changedRef.current?.(); } } : null,
    });
    return result;
  }, [action.run, organizationId, notices]);

  return { link, pending: action.pending, error: action.error };
}
