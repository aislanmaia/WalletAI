import { useCallback, useRef } from "react";

import { createDebt, newUndoKey, replayUndo } from "../../../../api/debts";
import { afterWrite, useAction } from "../../cards/model/hooks/useUndoNotice.js";
import { errorMessage } from "../model/debtMessages.js";
import { createErrorText } from "./createModel.js";
import { showDebtNotice } from "../shared/debtNotice.jsx";
import { linkErrorText } from "../../transactions/debtLinkCopy.js";

/** E4 recusou o vínculo da entrada (`disbursement.transaction_id`): o motivo é o do K7, não o texto genérico de cadastro. */
const isLinkRefused = (error) => (error?.response?.data?.detail ?? error?.detail)?.error === "DEBT_LINK_REFUSED";

const newKey = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `debt-${Date.now()}-${Math.random().toString(16).slice(2)}`);

/**
 * Grava o cadastro (E4) com `Idempotency-Key`: a mesma chave para o mesmo corpo (reenviar depois de falha não duplica),
 * chave nova quando o corpo muda. Depois de gravar: esquece a memória da organização, mostra o aviso com Desfazer (que
 * reenvia o `undo` do BE sem mexer nele, R-G13) e leva ao detalhe da dívida nova.
 * `navigate(path)` é de quem chama; `router` deixa o aviso sair na próxima mudança de rota.
 */
export function useSaveDebt({ organizationId, isMobile, navigate, router = null, currency = "BRL", dataSpec = "CR10" }) {
  const action = useAction();
  const keyRef = useRef({ body: null, key: null });

  const save = useCallback(async (body, { noticeText }) => {
    const signature = JSON.stringify(body);
    if (keyRef.current.body !== signature) keyRef.current = { body: signature, key: newKey() };
    const out = await action.run(
      () => createDebt(organizationId, body, { idempotencyKey: keyRef.current.key }),
      (error) => (isLinkRefused(error) ? linkErrorText(error) : createErrorText(errorMessage(error, { currency }).text)),
    );
    if (!out.ok) return out;
    const debt = out.value;
    afterWrite(organizationId, []);
    const undoKey = newUndoKey(); // nasce com o aviso e vale para todo toque (toque duplo não repete o efeito)
    const undo = debt?.undo
      ? { run: async () => { await replayUndo(organizationId, debt.undo, { idempotencyKey: undoKey }); afterWrite(organizationId, []); } }
      : null;
    const path = `/debts/${debt.id}`;
    showDebtNotice({ id: `created:${debt.id}`, text: noticeText, undo, isMobile, dataSpec, organizationId, debtId: debt.id, onUndone: () => navigate("/debts"), router, arrivePath: path });
    navigate(path);
    return out;
  }, [action, organizationId, isMobile, navigate, router, currency]);

  return { save, pending: action.pending, error: action.error };
}
