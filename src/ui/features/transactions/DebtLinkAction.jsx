import React, { useEffect, useState } from "react";

import { T } from "../../tokens";
import { TYPE } from "../../typography";
import { ActionShell, DialogFooter } from "../debts/actions/actionsCommon.jsx";
import { useDebtNotices } from "../debts/actions/useDebtNotices.js";
import { InfoBox, OptionList } from "../debts/create/fields.jsx";
import { useLinkTransaction } from "../debts/model/hooks/useLinkTransaction.js";
import { useTransactionDebtLinkOptions } from "../debts/model/hooks/useTransactionDebtLinkOptions.js";
import { LINK_CANCEL, LINK_CONFIRM, linkActionLabel, linkEffectLine, linkRoleLabel } from "./debtLinkCopy.js";

/**
 * Pode oferecer o vínculo (K7 bloco 1): transação paga, sem vínculo de dívida, fora de cartão, receita ou despesa.
 * `tx.settleable` é falso no cartão (a liquidação vem da fatura).
 */
export const canLinkToDebt = (tx) => Boolean(tx) && tx.settled === true && tx.settleable !== false && !tx.debtLink && (tx.type === "income" || tx.type === "expense");

/** A folha: uma linha por dívida do E33, o efeito da escolhida numa linha, “Vincular” e “Cancelar”. */
export function DebtLinkSheet({ title, options, tx, organizationId, isMobile, onClose, onChanged }) {
  const notices = useDebtNotices({ organizationId, isMobile });
  const writer = useLinkTransaction({ organizationId, notices, onChanged });
  const [choice, setChoice] = useState(null);
  const chosen = options.find((o) => o.debt_id === choice) ?? null;
  const effect = chosen ? linkEffectLine(chosen) : null;
  const confirm = async () => {
    if (!chosen) return;
    const r = await writer.link({ debtId: chosen.debt_id, debtName: chosen.debt_name, transactionId: tx.id, as: chosen.suggested_as, installmentSeq: chosen.suggested_as === "installment" ? chosen.installment_seq : null });
    if (r.ok) onClose();
  };
  return (
    <ActionShell title={title} isMobile={isMobile} busy={writer.pending} onClose={onClose} dataSpec="K7-LINK-SHEET">
      <OptionList ariaLabel={title} value={choice} onChange={setChoice} disabled={writer.pending}
        options={options.map((o) => ({ key: o.debt_id, label: o.debt_name, hint: linkRoleLabel(o) }))} />
      {effect ? <InfoBox dataSpec="K7-LINK-EFFECT">{effect}</InfoBox> : null}
      {writer.error?.text ? <div role="alert" data-spec="K7-LINK-ERROR" style={{ ...TYPE.note, color: T.redDeep }}>{writer.error.text}</div> : null}
      <DialogFooter keepCancelOnMobile isMobile={isMobile} busy={writer.pending} onCancel={onClose} cancelLabel={LINK_CANCEL} confirmLabel={LINK_CONFIRM} disabled={!chosen} onConfirm={confirm} />
    </ActionShell>
  );
}

/**
 * O botão do detalhe da transação (K7 bloco 1). Só aparece quando a transação pode ser vinculada E o E33 trouxe ao menos uma
 * dívida; a espera, o erro do E33 e a lista vazia não mostram nada (a ação é um atalho, nunca um beco). `Button` é o botão de
 * ação do painel (a página passa o dela); `onChanged` refaz Transações (lista e resumo).
 */
export function DebtLinkAction({ tx, organizationId, isMobile = false, enabled = true, Button, onChanged }) {
  const eligible = enabled && Boolean(organizationId) && canLinkToDebt(tx);
  const resource = useTransactionDebtLinkOptions({ organizationId, transactionId: tx?.id, enabled: eligible });
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [organizationId, tx?.id]);
  const items = eligible && resource.status === "ready" ? resource.data?.items ?? [] : [];
  if (!items.length) return null;
  const label = linkActionLabel(tx.type);
  return (
    <>
      <Button dataSpec="K7-LINK-ACTION" onClick={(e) => { e.stopPropagation(); setOpen(true); }}>{label}</Button>
      {open ? (
        // A folha sai por portal, mas os eventos dela sobem pela árvore do React até a linha: um toque dentro dela não abre nem fecha a linha.
        <span style={{ display: "contents" }} onClick={(e) => e.stopPropagation()}>
          <DebtLinkSheet title={label} options={items} tx={tx} organizationId={organizationId} isMobile={isMobile} onClose={() => setOpen(false)} onChanged={onChanged} />
        </span>
      ) : null}
    </>
  );
}
