import React, { useState } from "react";

import { Btn } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { SectionError } from "../../cardHome/HubTile.jsx";
import { ActionShell } from "../actions/actionsCommon.jsx";
import { useDebtNotices } from "../actions/useDebtNotices.js";
import { CandidateLabel, DISBURSEMENT_COPY } from "../create/CompleteSteps.jsx";
import { OptionList } from "../create/fields.jsx";
import { updateDebt } from "../../../../api/debts";
import { afterWrite, useAction } from "../../cards/model/hooks/useUndoNotice.js";
import { errorMessage } from "../model/debtMessages.js";
import { notifyDebtChanged } from "../model/hooks/debtInvalidation.js";
import { useDisbursementCandidates } from "../model/hooks/useDisbursementCandidates.js";
import { useLinkTransaction } from "../model/hooks/useLinkTransaction.js";

export const DISBURSE_ACTION = "Registrar o dinheiro que caiu";
export const DISBURSE_NOT_YET = "Não está no Fincla ainda";
export const DISBURSE_HINT = "Lance a receita em Transações e use \"É dinheiro de um empréstimo\".";
export const DISBURSE_VENDOR = "Foi direto para o vendedor";
export const DISBURSE_VENDOR_HINT = "carro ou imóvel: o banco pagou a loja";
export const DISBURSE_VENDOR_NOTICE = "Anotado: o dinheiro foi direto para o vendedor.";
const NONE = "none";
const VENDOR = "vendor";
const TX = "tx:";

/**
 * Pode oferecer “Registrar o dinheiro que caiu” (K7 bloco 4): dívida ativa, valor financiado e data do contrato conhecidos, e
 * nenhum dinheiro do empréstimo registrado (`has_disbursement`, E2; nunca nulo).
 */
export const canRegisterDisbursement = (debt) =>
  Boolean(debt) && debt.status === "active" && Boolean(debt.original_principal?.amount) && Boolean(debt.terms?.start_date) && debt.has_disbursement === false && debt.disbursement_to_vendor !== true;

function DisbursementSheet({ debt, organizationId, isMobile, onClose }) {
  const notices = useDebtNotices({ organizationId, isMobile });
  const writer = useLinkTransaction({ organizationId, notices });
  const vendorAction = useAction();
  // O alerta mostra o erro da última tentativa: um erro velho do vínculo nunca esconde o do vendedor (e vice-versa).
  const [lastTried, setLastTried] = useState(null);
  const busy = writer.pending || vendorAction.pending;
  const candidates = useDisbursementCandidates({ organizationId, amount: debt.original_principal?.amount, date: debt.terms?.start_date, currency: debt.currency, debounceMs: 0 });
  const items = candidates.status === "ready" ? candidates.data?.items ?? [] : [];
  const searching = candidates.status === "loading" || candidates.status === "idle";
  const choose = async (key) => {
    if (key === NONE) {
      notices.notify({ id: `disburse-hint:${Date.now()}`, text: DISBURSE_HINT, undo: null });
      onClose();
      return;
    }
    if (busy) return;
    if (key === VENDOR) {
      setLastTried(VENDOR);
      notices.leave("mutation-started");
      const r = await vendorAction.run(
        () => updateDebt(organizationId, debt.id, { disbursement_to_vendor: true }),
        (error) => errorMessage(error, { currency: debt.currency }),
      );
      if (!r.ok) {
        // Recusa por dinheiro já registrado: a dívida daqui está velha; recarrega para o botão sumir ao fechar a folha.
        if (r.error?.response?.data?.detail?.params?.reason === "disbursement_exists") notifyDebtChanged(organizationId, debt.id);
        return;
      }
      afterWrite(organizationId, [() => notifyDebtChanged(organizationId, debt.id)]);
      // O Desfazer é desta tela (o PATCH não manda `undo`): volta a escolha e o botão reaparece.
      notices.notify({
        id: `debt-vendor:${debt.id}:${Date.now()}`,
        text: DISBURSE_VENDOR_NOTICE,
        debtId: debt.id,
        undo: { run: async () => { await updateDebt(organizationId, debt.id, { disbursement_to_vendor: false }); } },
      });
      onClose();
      return;
    }
    const picked = items.find((item) => `${TX}${item.id}` === key);
    if (!picked) return;
    setLastTried(TX);
    const r = await writer.link({ debtId: debt.id, debtName: debt.name, transactionId: picked.id, as: "disbursement" });
    if (r.ok) onClose();
    else if (r.error?.response?.data?.detail?.params?.reason === "disbursement_exists") notifyDebtChanged(organizationId, debt.id);
  };
  const errorText = lastTried === VENDOR ? vendorAction.error?.text : lastTried === TX ? writer.error?.text : null;
  return (
    <ActionShell title={DISBURSE_ACTION} isMobile={isMobile} busy={busy} onClose={onClose} dataSpec="K7-DETAIL-DISBURSE-SHEET">
      {searching ? <div aria-busy="true" role="status" aria-label="Procurando a entrada"><SkelBlock height={SPACE[24] * 2} /></div> : null}
      {candidates.status === "error" ? <SectionError message={DISBURSEMENT_COPY.searchError} onRetry={candidates.retry} /> : null}
      <OptionList ariaLabel={DISBURSE_ACTION} value={null} onChange={choose} disabled={busy}
        options={[
          ...items.map((item) => ({ key: `${TX}${item.id}`, label: <CandidateLabel item={item} currency={debt.currency} isMobile={isMobile} />, hint: DISBURSEMENT_COPY.helper })),
          { key: VENDOR, label: DISBURSE_VENDOR, hint: DISBURSE_VENDOR_HINT },
          { key: NONE, label: DISBURSE_NOT_YET },
        ]} />
      {errorText ? <div role="alert" style={{ ...TYPE.note, color: T.redDeep }}>{errorText}</div> : null}
    </ActionShell>
  );
}

/** O botão e a folha da ação (K7-DETAIL-DISBURSE). O botão só aparece quando `canRegisterDisbursement`. */
export function DebtDisbursementAction({ debt, organizationId, isMobile }) {
  const [open, setOpen] = useState(false);
  const available = canRegisterDisbursement(debt);
  // A folha aberta fica até a pessoa fechar: uma recusa recarrega a dívida (que pode deixar de oferecer a ação), e a
  // mensagem da recusa não pode sumir junto. Só o botão segue `canRegisterDisbursement`.
  if (!available && !open) return null;
  return (
    <div data-spec="K7-DETAIL-DISBURSE" style={{ display: "flex" }}>
      {available ? <Btn variant="secondary" size={isMobile ? "xl" : "lg"} full={isMobile} onClick={() => setOpen(true)}>{DISBURSE_ACTION}</Btn> : null}
      {open ? <DisbursementSheet debt={debt} organizationId={organizationId} isMobile={isMobile} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
