import React from "react";

import { SkelBlock } from "../../../components/Skeleton.jsx";
import { SwipeRow } from "../../../components/SwipeRow.jsx";
import { useSwipeActions } from "../../transactions/useSwipeActions.js";
import { RADIUS, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { ABSENT, fmtCurrencyLines } from "../../portfolio/model/portfolioFormat.js";
import { AccountCard } from "./AccountCard.jsx";

const GRID_MIN = 300; // tokens-ok: largura mínima do cartão da grade de contas (R-MC10)

const panel = { background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, overflow: "hidden" };

/** Rótulo da seção (MC18/MC24, MC-M8). */
export function SectionLabel({ children, isMobile }) {
  return <div style={{ ...(isMobile ? TYPE.kpiLabelMobile : TYPE.kpiLabel), color: T.inkLight }}>{children}</div>;
}

/** R-MC-SI: “Sem instituição · {n} investimento(s)” + valor por moeda + “›” (abre `/investments`). */
function WithoutInstitution({ summary, isMobile, onOpen }) {
  const n = summary.position_count;
  return (
    <div role="button" tabIndex={0} data-without-institution onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
      style={{ display: "flex", justifyContent: "space-between", gap: SPACE[12], padding: isMobile ? "14px 16px" : "18px 20px", /* tokens-ok: padding do cartão (MC20) */ cursor: "pointer", background: T.surface }}>
      <span style={{ ...TYPE.rowName, color: T.ink }}>{`Sem instituição · ${n} ${n === 1 ? "investimento" : "investimentos"}`}</span>
      <span style={{ ...TYPE.rowName, color: T.ink }}>{summary.by_currency?.length ? fmtCurrencyLines(summary.by_currency) : ABSENT} ›</span>
    </div>
  );
}

/**
 * Grade de contas de uma seção (B3 MC19, MC-M9). Computador: painel com `repeat(auto-fill, minmax(300px, 1fr))` (R-MC10),
 * entre cartões a borda de 1 `T.border`. Celular: uma lista num painel, uma conta por linha, arrastar abre ações (MC-M10).
 * `items` = visões prontas (cash: `cashAccountsView`; institution: E21 `investment_accounts`).
 */
export function AccountCardGrid({ variant, items, today = null, isMobile = false, onOpen, draftByAccount = {}, onContinueReconciliation = null, swipeActions = null, trailing = null }) {
  const swipe = useSwipeActions();
  const idOf = (a) => a.id ?? a.account_id;
  const cardFor = (a, layout) => (
    <AccountCard
      key={idOf(a)}
      variant={variant}
      account={a}
      today={today}
      isMobile={isMobile}
      layout={layout}
      onOpen={onOpen}
      onContinueReconciliation={variant === "cash" && onContinueReconciliation && draftByAccount[idOf(a)] ? () => onContinueReconciliation(idOf(a), draftByAccount[idOf(a)]) : null}
    />
  );
  if (isMobile) {
    return (
      <div data-grid={variant} style={panel}>
        {items.map((a, i) => (
          <div key={idOf(a)} style={{ borderTop: i ? `1px solid ${T.grayLight}` : "none" }}>
            {swipeActions ? (
              <SwipeRow swipe={swipe} rowId={idOf(a)} actions={swipeActions(a)}>{cardFor(a, "row")}</SwipeRow>
            ) : cardFor(a, "row")}
          </div>
        ))}
        {trailing ? <div style={{ borderTop: `1px solid ${T.grayLight}` }}>{trailing}</div> : null}
      </div>
    );
  }
  return (
    <div data-grid={variant} style={panel}>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${GRID_MIN}px, 1fr))`, margin: "0 -1px -1px 0" /* tokens-ok: sobreposição de 1px das bordas da grade */ }}>
        {items.map((a) => (
          <div key={idOf(a)} style={{ borderRight: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}`, minWidth: 0 }}>{cardFor(a, "card")}</div>
        ))}
        {trailing ? <div style={{ borderRight: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}`, minWidth: 0 }}>{trailing}</div> : null}
      </div>
    </div>
  );
}

export { WithoutInstitution };

/** Esqueleto da grade (B3 §5): 3 cartões com ícone 32 × 32, valor 160 × 31, selo 150 × 22 (celular: 3 linhas). */
export function AccountGridSkeleton({ isMobile = false }) {
  const one = (i) => (
    <div key={i} style={{ padding: isMobile ? "14px 16px" : "18px 20px", /* tokens-ok: padding do cartão */ display: "flex", flexDirection: "column", gap: SPACE[8], background: T.surface }}>
      <SkelBlock width={32} height={32} radius={RADIUS.control} />
      <SkelBlock width={160} height={31} />
      <SkelBlock width={150} height={22} radius={RADIUS.pill} />
    </div>
  );
  return (
    <div data-skeleton="accounts" style={panel}>
      <div style={{ display: isMobile ? "block" : "grid", gridTemplateColumns: "repeat(3, 1fr)" }}>{[0, 1, 2].map(one)}</div>
    </div>
  );
}


