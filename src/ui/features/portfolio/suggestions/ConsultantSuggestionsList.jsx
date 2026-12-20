import React, { useCallback, useRef, useState } from "react";

import { listSuggestions, withdrawSuggestion } from "../../../../api/portfolioSuggestions";
import { Btn, Card } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { SAVE_FAILED_NOTICE } from "../../cards/model/hooks/useUndoNotice.js";
import { useKeyedResource } from "../../cards/model/hooks/requestKey.js";
import { RADIUS, SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { firstNameOf } from "../../clientView/viewedAccount.js";
import { portfolioRequestKey } from "../model/portfolioFormat.js";
import { notifyPortfolioChanged, useRefetchOnPortfolioChange } from "../model/portfolioInvalidation.js";
import { usePortfolioSummary } from "../model/usePortfolioSummary.js";
import { showPortfolioNotice } from "../shared/portfolioNotice.jsx";
import { SuggestFormDialog } from "./SuggestFormDialog.jsx";
import { SuggestionCard } from "./SuggestionCard.jsx";
import { noticeText, orderForConsultant, withdrawFailure } from "./suggestionModel.js";

/** E19a: as sugestões da cliente (todas as situações). Relê quando a carteira muda (envio, retirada, Desfazer, resposta). */
function useSuggestionList(organizationId) {
  const resource = useKeyedResource({
    key: portfolioRequestKey("suggestions", organizationId),
    load: async () => {
      const cards = await listSuggestions(organizationId, { status: "all" });
      if (!Array.isArray(cards)) throw new Error("unexpected suggestions body"); // outro corpo (rota desconhecida) é erro da lista, não queda da aba
      return cards;
    },
    enabled: Boolean(organizationId),
  });
  useRefetchOnPortfolioChange({ organizationId, reload: resource.reload, enabled: Boolean(organizationId) });
  return resource;
}

/**
 * “Suas sugestões para a {Nome}” (B13 AI12–AI15, último bloco da aba Investimentos do consultor) e o formulário B14. Mostra o
 * valor SUGERIDO de cada linha, sem somar nada: sugestão fica fora de todo total (R-AI9, R-S2). “Retirar sugestão” só na linha
 * aberta (P14); sem botão de editar. `open`/`onOpenChange` = a janela “Sugerir investimento” (os dois botões abrem a mesma).
 */
export function ConsultantSuggestionsList({ organizationId, clientName = "", today = null, narrow = false, open = false, onOpenChange = () => {} }) {
  const first = firstNameOf(clientName) || null;
  const list = useSuggestionList(organizationId);
  const summary = usePortfolioSummary({ organizationId });
  const institutions = summary.data?.institutions ?? [];
  const baseCurrency = summary.data?.totals?.consolidation?.target_currency ?? "BRL";
  const dayToday = today ?? summary.data?.today ?? null;
  const [busyId, setBusyId] = useState(null);
  const busyRef = useRef(false);
  const notice = useCallback((id, text, extra = {}) => showPortfolioNotice({ id, text, isMobile: narrow, ...extra }), [narrow]);

  const withdraw = async (card) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(card.suggestion_id);
    try {
      const res = await withdrawSuggestion(organizationId, card.suggestion_id);
      notifyPortfolioChanged(organizationId, {});
      notice(`suggestion-withdrawn:${card.suggestion_id}`, noticeText("withdrawn"), { undo: res?.undo ?? null, organizationId });
    } catch (error) {
      const failure = withdrawFailure(error);
      if (failure.reload) {
        notifyPortfolioChanged(organizationId, {});
        notice(`suggestion-changed:${card.suggestion_id}`, failure.text);
      } else {
        notice(`suggestion-error:${card.suggestion_id}:${Date.now()}`, SAVE_FAILED_NOTICE);
      }
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  const rows = list.status === "ready" ? orderForConsultant(list.data ?? []) : [];
  let body = null;
  if (list.status === "error") {
    body = (
      <div role="alert" style={{ ...TYPE.rowText, color: T.inkMid, display: "flex", flexWrap: "wrap", alignItems: "center", gap: SPACE[8], padding: `${SPACE[8]}px ${SPACE[16]}px ${SPACE[14]}px` }}>
        <span>Não foi possível carregar as sugestões.</span>
        <Btn variant="secondary" size="md" onClick={list.retry}>Tentar de novo</Btn>
      </div>
    );
  } else if (list.status === "loading" || list.status === "idle") {
    body = <div style={{ padding: `${SPACE[8]}px ${SPACE[16]}px ${SPACE[14]}px` }}><SkelBlock height={SPACE[24]} width="60%" /></div>;
  } else {
    body = rows.map((card) => (
      <SuggestionCard
        key={card.suggestion_id} card={card} institutions={institutions} today={dayToday} variant="consultantRow" isMobile={narrow} clientName={first}
        busy={busyId === card.suggestion_id} onWithdraw={() => withdraw(card)}
      />
    ));
  }

  const title = `Suas sugestões para ${first ? `a ${first}` : "o cliente"}`;
  const sub = `ficam fora do total e do quanto rendeu até ${first ? `a ${first}` : "o cliente"} dizer que fez`;
  return (
    <>
      <Card data-spec="AI12" style={{ padding: 0, borderRadius: RADIUS.card, boxShadow: "none", display: "flex", flexDirection: "column", minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE[12], flexWrap: "wrap", padding: `${SPACE[14]}px ${SPACE[16]}px ${SPACE[8]}px` }}>
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2], minWidth: 0 }}>
            <span style={{ ...TYPE.cardTitle, color: T.ink }}>{title}</span>
            <span style={{ ...TYPE.rowMeta, color: T.inkMid }}>{sub}</span>
          </div>
          <Btn variant="outGray" size="md" onClick={() => onOpenChange(true)}>Sugerir investimento</Btn>
        </div>
        {body}
      </Card>
      {open ? (
        <SuggestFormDialog
          organizationId={organizationId} clientName={clientName} baseCurrency={baseCurrency} isMobile={narrow}
          institutions={{ status: summary.status, data: institutions, retry: summary.retry }}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </>
  );
}
