import React, { useState } from "react";

import { Btn } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { SectionError } from "../../cardHome/HubTile.jsx";
import { ActionShell } from "../actions/actionsCommon.jsx";
import { useDebtNotices } from "../actions/useDebtNotices.js";
import { DISBURSEMENT_COPY } from "../create/CompleteSteps.jsx";
import { OptionList } from "../create/fields.jsx";
import { ABSENT, fmtDayMonth, fmtMoney } from "../model/debtFormat.js";
import { useDisbursementCandidates } from "../model/hooks/useDisbursementCandidates.js";
import { useLinkTransaction } from "../model/hooks/useLinkTransaction.js";

export const DISBURSE_ACTION = "Registrar o dinheiro que caiu";
export const DISBURSE_NOT_YET = "Não está no Fincla ainda";
export const DISBURSE_HINT = "Lance a receita em Transações e use \"É dinheiro de um empréstimo\".";
const NONE = "none";
const TX = "tx:";

/**
 * Pode oferecer “Registrar o dinheiro que caiu” (K7 bloco 4): dívida ativa, valor financiado e data do contrato conhecidos, e
 * nenhum dinheiro do empréstimo registrado (`has_disbursement`, E2; nunca nulo).
 */
export const canRegisterDisbursement = (debt) =>
  Boolean(debt) && debt.status === "active" && Boolean(debt.original_principal?.amount) && Boolean(debt.terms?.start_date) && debt.has_disbursement === false;

function CandidateLabel({ item, currency }) {
  return `${item.description} · ${[fmtDayMonth(item.date), fmtMoney(item.amount, currency), item.account?.name ?? ABSENT].join(" · ")}`;
}

function DisbursementSheet({ debt, organizationId, isMobile, onClose }) {
  const notices = useDebtNotices({ organizationId, isMobile });
  const writer = useLinkTransaction({ organizationId, notices });
  const candidates = useDisbursementCandidates({ organizationId, amount: debt.original_principal.amount, date: debt.terms.start_date, currency: debt.currency, debounceMs: 0 });
  const items = candidates.status === "ready" ? candidates.data?.items ?? [] : [];
  const searching = candidates.status === "loading" || candidates.status === "idle";
  const choose = async (key) => {
    if (key === NONE) {
      notices.notify({ id: `disburse-hint:${Date.now()}`, text: DISBURSE_HINT, undo: null });
      onClose();
      return;
    }
    const picked = items.find((item) => `${TX}${item.id}` === key);
    if (!picked) return;
    const r = await writer.link({ debtId: debt.id, debtName: debt.name, transactionId: picked.id, as: "disbursement" });
    if (r.ok) onClose();
  };
  return (
    <ActionShell title={DISBURSE_ACTION} isMobile={isMobile} busy={writer.pending} onClose={onClose} dataSpec="K7-DETAIL-DISBURSE-SHEET">
      {searching ? <div aria-busy="true" role="status" aria-label="Procurando a entrada"><SkelBlock height={SPACE[24] * 2} /></div> : null}
      {candidates.status === "error" ? <SectionError message={DISBURSEMENT_COPY.searchError} onRetry={candidates.retry} /> : null}
      <OptionList ariaLabel={DISBURSE_ACTION} value={null} onChange={choose} disabled={writer.pending}
        options={[
          ...items.map((item) => ({ key: `${TX}${item.id}`, label: <CandidateLabel item={item} currency={debt.currency} />, hint: DISBURSEMENT_COPY.helper })),
          { key: NONE, label: DISBURSE_NOT_YET },
        ]} />
      {writer.error?.text ? <div role="alert" style={{ ...TYPE.note, color: T.redDeep }}>{writer.error.text}</div> : null}
    </ActionShell>
  );
}

/** O botão e a folha da ação (K7-DETAIL-DISBURSE). Só aparece quando `canRegisterDisbursement`. */
export function DebtDisbursementAction({ debt, organizationId, isMobile }) {
  const [open, setOpen] = useState(false);
  if (!canRegisterDisbursement(debt)) return null;
  return (
    <div data-spec="K7-DETAIL-DISBURSE" style={{ display: "flex" }}>
      <Btn variant="secondary" size={isMobile ? "xl" : "lg"} full={isMobile} onClick={() => setOpen(true)}>{DISBURSE_ACTION}</Btn>
      {open ? <DisbursementSheet debt={debt} organizationId={organizationId} isMobile={isMobile} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
