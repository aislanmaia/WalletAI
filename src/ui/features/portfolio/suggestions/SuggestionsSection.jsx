import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";

import { dismissSuggestion } from "../../../../api/portfolioSuggestions";
import { SAVE_FAILED_NOTICE } from "../../cards/model/hooks/useUndoNotice.js";
import { SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { useClientView } from "../../clientView/clientViewContext.js";
import { notifyPortfolioChanged } from "../model/portfolioInvalidation.js";
import { usePortfolioSummary } from "../model/usePortfolioSummary.js";
import { showPortfolioNotice } from "../shared/portfolioNotice.jsx";
import { SuggestionCard } from "./SuggestionCard.jsx";
import { SuggestionDoneDialog } from "./SuggestionDoneDialog.jsx";
import { GONE_NOTICE, noticeText, respondFailure, sectionLabel, suggestionIdFromSearch } from "./suggestionModel.js";

const PATH = "/investments";

/**
 * “Sugestão de {nome}” no fim de Meus Investimentos (B15). `suggestions` é o que E1 devolve (só `open`; antes do C9 a chave nem
 * existe: sem sugestão, sem seção). O cartão nunca entra em total, barra, rendeu, lista por instituição ou Minhas Contas (R-S2,
 * R-SC1): esta seção só lê o próprio cartão. Quem responde é a cliente (dono/membro); o consultor dentro do painel dela vê o
 * cartão sem botões (Q-B15-7). “Não vou fazer” some com o cartão na hora e volta com Desfazer; falha devolve o cartão.
 * `institutions` e `today` vêm da tela (E1); sem eles a seção lê a mesma E1 (a leitura já está na memória). O deep link
 * `?suggestion={id}` rola até o cartão aberto e põe o foco nele (R-SC7); id que não está aberto não rola (Q-B15-4).
 */
export function SuggestionsSection({ suggestions = null, organizationId, institutions: given = null, today: givenToday = null, isMobile = false, focusSuggestionId = undefined }) {
  const router = useRouter({ warn: false });
  const clientView = useClientView();
  const open = Array.isArray(suggestions) ? suggestions.filter((card) => card?.status === "open") : [];
  const summary = usePortfolioSummary({ organizationId, enabled: Boolean(organizationId) && open.length > 0 && !given });
  const institutions = given ?? summary.data?.institutions ?? [];
  const today = givenToday ?? summary.data?.today ?? null;

  const [hidden, setHidden] = useState(() => new Set());
  const [busyId, setBusyId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const busyRef = useRef(false);
  const cards = useRef(new Map());

  // Trocar de organização descarta o que era da anterior (B15 §5).
  useEffect(() => { setHidden(new Set()); setDialog(null); setBusyId(null); busyRef.current = false; }, [organizationId]);

  const visible = open.filter((card) => !hidden.has(card.suggestion_id));
  const hide = useCallback((id) => setHidden((prev) => new Set(prev).add(id)), []);
  const show = useCallback((id) => setHidden((prev) => { const next = new Set(prev); next.delete(id); return next; }), []);

  const wanted = focusSuggestionId !== undefined ? focusSuggestionId : suggestionIdFromSearch(router?.state?.location?.search ?? (typeof window !== "undefined" ? window.location.search : ""));
  const focusedFor = useRef(null);
  const wantedVisible = wanted && visible.some((card) => card.suggestion_id === wanted);
  useEffect(() => {
    if (!wantedVisible || focusedFor.current === wanted) return;
    const element = cards.current.get(wanted);
    if (!element) return;
    focusedFor.current = wanted;
    element.scrollIntoView?.({ block: "center" });
    element.focus?.();
  }, [wanted, wantedVisible]);

  const notice = (id, text, extra = {}) => showPortfolioNotice({ id, text, isMobile, router, arrivePath: PATH, ...extra });

  const dismiss = async (card) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(card.suggestion_id);
    hide(card.suggestion_id);
    try {
      const res = await dismissSuggestion(organizationId, card.suggestion_id);
      notifyPortfolioChanged(organizationId, {});
      notice(`suggestion-dismissed:${card.suggestion_id}`, noticeText("dismissed", { card }), { undo: res?.undo ?? null, organizationId, onUndone: () => show(card.suggestion_id) });
    } catch (error) {
      const failure = respondFailure(error);
      if (failure.gone) {
        notifyPortfolioChanged(organizationId, {});
        notice(`suggestion-gone:${card.suggestion_id}`, GONE_NOTICE);
      } else {
        show(card.suggestion_id);
        notice(`suggestion-error:${card.suggestion_id}:${Date.now()}`, SAVE_FAILED_NOTICE);
      }
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  if (!visible.length && !dialog) return null;
  const label = sectionLabel(visible.length ? visible : [dialog.card]);
  const canAnswer = !clientView.isClientView;
  return (
    <>
      {visible.length ? (
        <div data-spec="B15" style={{ display: "flex", flexDirection: "column", gap: SPACE[8], paddingTop: SPACE[8], borderTop: `1px solid ${T.border}` }}>
          <span style={{ ...(isMobile ? TYPE.kpiLabelMobile : TYPE.kpiLabel), color: T.inkLight }}>{label}</span>
          {visible.map((card) => (
            <SuggestionCard
              key={card.suggestion_id}
              ref={(element) => { if (element) cards.current.set(card.suggestion_id, element); else cards.current.delete(card.suggestion_id); }}
              tabIndex={-1}
              card={card} institutions={institutions} today={today} isMobile={isMobile} label={label} busy={busyId === card.suggestion_id}
              onFulfill={canAnswer ? () => setDialog({ card }) : null}
              onDismiss={canAnswer ? () => dismiss(card) : null}
            />
          ))}
        </div>
      ) : null}
      {dialog ? (
        <SuggestionDoneDialog
          organizationId={organizationId} card={dialog.card} institutions={institutions} today={today} isMobile={isMobile} router={router} arrivePath={PATH}
          onClose={() => setDialog(null)}
          onDone={() => hide(dialog.card.suggestion_id)}
          onGone={() => hide(dialog.card.suggestion_id)}
          onUndone={() => show(dialog.card.suggestion_id)}
        />
      ) : null}
    </>
  );
}
