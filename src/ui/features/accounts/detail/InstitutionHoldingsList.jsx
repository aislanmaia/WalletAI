import React from "react";
import { ChevronRight } from "lucide-react";

import { SwipeRow } from "../../../components/SwipeRow.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { useSwipeActions } from "../../transactions/useSwipeActions.js";
import { INVESTMENT_CLASS_COLOR, PILL_PAD, RADIUS, SIZE, SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { fmtMoney } from "../../portfolio/model/portfolioFormat.js";
import { AuthorMeta } from "../../portfolio/shared/AuthorMeta.jsx";
import { BlockError } from "./AccountChartPanel.jsx";
import { holdingsView } from "./accountDetailModel.js";

function HoldingRow({ row, isMobile, onOpen, onWhatsHere }) {
  const bucket = row.kind === "bucket";
  const swatch = bucket
    ? { background: T.surface, border: `1.5px solid ${T.inkFaint}` }
    : { background: INVESTMENT_CLASS_COLOR[row.assetClass] ?? INVESTMENT_CLASS_COLOR.unspecified };
  return (
    <div
      role="button"
      tabIndex={0}
      data-holding-kind={row.kind}
      onClick={() => (bucket ? onWhatsHere() : onOpen(row))}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (bucket) onWhatsHere(); else onOpen(row); } }}
      style={{ display: "grid", gridTemplateColumns: "10px 1fr auto 14px", gap: SPACE[12], alignItems: "center", minHeight: 60, padding: isMobile ? `${SPACE[8]}px ${SPACE[14]}px` : `${SPACE[8]}px ${SPACE[16]}px`, cursor: "pointer" }}
    >
      <span aria-hidden="true" style={{ width: SIZE.swatchMd, height: SIZE.swatchMd, borderRadius: RADIUS.swatch, boxSizing: "border-box", ...swatch }} />
      <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
        <span style={{ ...TYPE.rowName, color: T.ink, overflowWrap: "anywhere" }}>{row.name}</span>
        {row.meta ? <span style={{ ...TYPE.note, color: T.inkGhost }}>{row.meta}</span> : null}
        {row.author ? <AuthorMeta recordedBy={row.author} /> : null}
      </span>
      <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: SPACE[4] }}>
        <span style={{ ...MONEY_SIZES.row, color: T.ink, whiteSpace: "nowrap" }}>{row.value ? fmtMoney(row.value) : "—"}</span>
        {row.tag ? <span style={{ ...TYPE.stateTag, color: T.amberInk, background: T.amberLight, borderRadius: RADIUS.pill, padding: PILL_PAD, whiteSpace: "nowrap" }}>{row.tag}</span> : null}
        {row.askWhatsHere ? (
          <button type="button" onClick={(e) => { e.stopPropagation(); onWhatsHere(); }} style={{ ...TYPE.chipLabel, color: T.blue, background: "none", border: "none", padding: 0, cursor: "pointer" }}>O que tem aqui?</button>
        ) : null}
      </span>
      <ChevronRight size={14} aria-hidden="true" color={T.inkFaint} />
    </div>
  );
}

/**
 * “Investimentos · {n} + dinheiro parado” (DC23–DC26, DC-M10/M11): maior valor primeiro, o parado por último. Celular:
 * arrastar um investimento mostra “Conferir valor” (abre o B6) e “Editar”; o dinheiro parado não arrasta. Erro e vazio são do bloco.
 */
export function InstitutionHoldingsList({ resource, institution, today, isMobile = false, onOpenPosition, onWhatsHere, onInform, swipeActionsFor = null }) {
  const swipe = useSwipeActions();
  const view = holdingsView(institution, today);
  const loading = resource.status === "loading" || resource.status === "idle";
  return (
    <section data-block="holdings" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, overflow: "hidden", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: SPACE[12], padding: `${SPACE[14]}px ${SPACE[16]}px ${SPACE[8]}px` }}>
        <h2 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>{loading ? "Investimentos" : view.title}</h2>
        {!loading && institution?.value ? <span style={{ ...TYPE.note, color: T.inkGhost, whiteSpace: "nowrap", flexShrink: 0 }}>{fmtMoney(institution.value)}</span> : null}
      </div>
      {loading ? (
        <div aria-hidden="true" data-state="holdings-loading" style={{ display: "flex", flexDirection: "column", gap: SPACE[8], padding: `${SPACE[8]}px ${SPACE[16]}px ${SPACE[16]}px` }}>
          {[0, 1, 2, 3].map((i) => <SkelBlock key={i} height={60} />)}
        </div>
      ) : resource.status === "error" ? (
        <div style={{ padding: `${SPACE[8]}px ${SPACE[16]}px ${SPACE[16]}px` }}><BlockError what="os investimentos" onRetry={resource.retry} /></div>
      ) : view.rows.length === 0 ? (
        <div style={{ ...TYPE.rowText, color: T.inkLight, padding: `${SPACE[8]}px ${SPACE[16]}px ${SPACE[16]}px`, display: "flex", flexDirection: "column", gap: SPACE[8], alignItems: "flex-start" }}>
          <span>Ainda não há nada declarado aqui.</span>
          <button type="button" onClick={onInform} style={{ ...TYPE.link, color: T.blue, background: "none", border: "none", padding: 0, cursor: "pointer" }}>+ Informar um investimento</button>
        </div>
      ) : (
        <div>
          {view.rows.map((row) => {
            const el = <HoldingRow row={row} isMobile={isMobile} onOpen={onOpenPosition} onWhatsHere={onWhatsHere} />;
            const actions = isMobile && row.kind === "position" && swipeActionsFor ? swipeActionsFor(row) : null;
            return (
              <div key={row.id} style={{ borderTop: `1px solid ${T.grayLight}` }}>
                {actions ? <SwipeRow swipe={swipe} rowId={row.id} actions={actions}>{el}</SwipeRow> : el}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
