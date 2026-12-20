import React from "react";

import { InfoTip } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { CONTROL_H, RADIUS, SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { fmtMoney } from "../../portfolio/model/portfolioFormat.js";
import { AuthorMeta } from "../../portfolio/shared/AuthorMeta.jsx";
import { GainText, reasonText } from "../../portfolio/shared/GainText.jsx";
import { BlockError } from "./AccountChartPanel.jsx";
import { checksView, cumulativeView } from "./accountDetailModel.js";

const GRID = "96px 1fr 1fr 1.3fr";

/** DC20 / rodapé DC-M12: “Rendeu desde {1ª}, quando você começou a conferir: +3,38% · ganho R$ 2.080,00”; corrente quebrada: “sem dados para calcular”. */
export function CumulativeLine({ cumulative, today, onAnswer = null, short = false }) {
  const view = cumulativeView(cumulative, today);
  if (!cumulative) return null;
  if (!view.known) {
    return (
      <div data-cumulative="missing" style={{ ...TYPE.note, color: T.inkMid, display: "flex", alignItems: "center", gap: SPACE[6], flexWrap: "wrap" }}>
        <span>{short ? "acumulado: sem dados para calcular" : "Acumulado: sem dados para calcular"}</span>
        {view.reason ? <InfoTip text={reasonText(view.reason)} /> : null}
        {onAnswer ? <button type="button" onClick={onAnswer} style={{ ...TYPE.link, color: T.blue, background: "none", border: "none", padding: 0, cursor: "pointer" }}>Responder</button> : null}
      </div>
    );
  }
  const negative = view.percentText?.startsWith("−");
  const lead = short ? `acumulado desde ${view.since}: ` : `Rendeu desde ${view.since}, quando você começou a conferir: `;
  return (
    <div data-cumulative="known" style={{ ...TYPE.note, color: T.inkMid }}>
      {lead}
      {view.percentText ? <strong style={{ color: negative ? T.redDeep : T.greenDeep, fontWeight: 600 /* tokens-ok: % 600 (DC20) */ }}>{view.percentText}</strong> : null}
      {view.percentText ? " · " : ""}ganho <strong style={{ color: T.ink, fontWeight: 700 /* tokens-ok: ganho 700 (DC20) */ }}>{fmtMoney(view.gain)}</strong>
    </div>
  );
}

function PendingRow({ row, isMobile, onCheck }) {
  return (
    <div data-check-kind="pending" style={{ background: T.surfaceHov, display: "grid", gridTemplateColumns: isMobile ? "1fr" : GRID, gap: isMobile ? SPACE[6] : SPACE[12], alignItems: "center", padding: isMobile ? `${SPACE[12]}px ${SPACE[14]}px` : `${SPACE[8]}px ${SPACE[16]}px`, minHeight: 52 }}>
      <span style={{ ...TYPE.rowName, fontWeight: 600 /* tokens-ok: mês pendente 600 (DC29) */, color: T.ink }}>{row.dateLabel}</span>
      <span style={{ ...TYPE.note, color: T.inkMid }}>{row.status}</span>
      <span style={{ ...TYPE.note, color: T.inkMid }}>{row.flow}</span>
      <span>
        <button
          type="button"
          onClick={onCheck}
          style={{ ...TYPE.button, height: isMobile ? CONTROL_H.lg : CONTROL_H.sm, width: isMobile ? "100%" : "auto", padding: `0 ${SPACE[14]}px`, borderRadius: RADIUS.control, border: `1.5px solid ${T.blue}`, background: T.surface, color: T.blueDeep, cursor: "pointer" }}
        >
          Conferir valor
        </button>
      </span>
    </div>
  );
}

function CheckRow({ row, isMobile, onAnswer }) {
  const gain = <GainText amount={row.gain} pct={row.percent} size="row" arrow reason={row.reason} missing="text" />;
  if (isMobile) {
    return (
      <div data-check-kind="check" style={{ padding: `${SPACE[10]}px ${SPACE[14]}px`, display: "flex", flexDirection: "column", gap: SPACE[4] }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: SPACE[12] }}>
          <span style={{ ...TYPE.rowName, color: T.ink }}>{row.dateLabel}</span>
          <span style={{ ...MONEY_SIZES.row, color: T.ink }}>{fmtMoney(row.value)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: SPACE[12], ...TYPE.note, color: T.inkMid }}>
          <span>{row.flow}</span>
          {gain}
        </div>
        {row.author ? <AuthorMeta recordedBy={row.author} /> : null}
        {row.canAnswer && onAnswer ? <button type="button" onClick={onAnswer} style={{ ...TYPE.link, alignSelf: "flex-start", color: T.blue, background: "none", border: "none", padding: 0, cursor: "pointer" }}>Responder</button> : null}
      </div>
    );
  }
  return (
    <div data-check-kind="check" style={{ display: "grid", gridTemplateColumns: GRID, gap: SPACE[12], alignItems: "center", minHeight: 52, padding: `${SPACE[8]}px ${SPACE[16]}px` }}>
      <span style={{ display: "flex", flexDirection: "column" }}>
        <span style={{ ...TYPE.rowName, color: T.ink }}>{row.dateLabel}</span>
        {row.author ? <AuthorMeta recordedBy={row.author} /> : null}
      </span>
      <span style={{ ...MONEY_SIZES.row, color: T.ink }}>{fmtMoney(row.value)}</span>
      <span style={{ ...TYPE.note, color: T.inkMid, display: "flex", alignItems: "center", gap: SPACE[6], flexWrap: "wrap" }}>
        {row.flow}
        {row.canAnswer && onAnswer ? <button type="button" onClick={onAnswer} style={{ ...TYPE.link, color: T.blue, background: "none", border: "none", padding: 0, cursor: "pointer" }}>Responder</button> : null}
      </span>
      <span>{gain}</span>
    </div>
  );
}

/**
 * “Conferências” (DC27–DC32, DC-M12): o mês pendente primeiro (“Conferir valor”), depois as conferências, mais nova primeiro,
 * com “colocou ou tirou” e o rendeu do servidor; “sem dados para calcular” na primeira. No celular o acumulado fecha a lista.
 */
export function InstitutionChecksTable({ resource, institution, today, isMobile = false, onCheck, onAnswer }) {
  const loading = resource.status === "loading" || resource.status === "idle";
  const { rows } = checksView(institution, today);
  const head = ["mês", "valor", "colocou ou tirou", "rendeu"];
  return (
    <section data-block="checks" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, overflow: "hidden", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: SPACE[12], flexWrap: "wrap", padding: `${SPACE[14]}px ${SPACE[16]}px ${SPACE[8]}px` }}>
        <h2 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>Conferências</h2>
        <span style={{ ...TYPE.note, color: T.inkGhost }}>rendeu = valor − anterior − dinheiro que entrou</span>
      </div>
      {loading ? (
        <div aria-hidden="true" data-state="checks-loading" style={{ display: "flex", flexDirection: "column", gap: SPACE[8], padding: `${SPACE[8]}px ${SPACE[16]}px ${SPACE[16]}px` }}>
          {[0, 1, 2, 3].map((i) => <SkelBlock key={i} height={52} />)}
        </div>
      ) : resource.status === "error" ? (
        <div style={{ padding: `${SPACE[8]}px ${SPACE[16]}px ${SPACE[16]}px` }}><BlockError what="as conferências" onRetry={resource.retry} /></div>
      ) : (
        <div>
          {isMobile ? null : (
            <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: GRID, gap: SPACE[12], alignItems: "center", height: 32 /* tokens-ok: cabeçalho da tabela 32 (DC28) */, padding: `0 ${SPACE[16]}px` }}>
              {head.map((h) => <span key={h} style={{ ...TYPE.kpiLabelMobile, textTransform: "uppercase", color: T.inkLight }}>{h}</span>)}
            </div>
          )}
          {rows.map((row) => (
            <div key={row.key} style={{ borderTop: `1px solid ${T.grayLight}` }}>
              {row.kind === "pending"
                ? <PendingRow row={row} isMobile={isMobile} onCheck={onCheck} />
                : <CheckRow row={row} isMobile={isMobile} onAnswer={row.canAnswer ? () => onAnswer?.(row.checkId) : null} />}
            </div>
          ))}
          {isMobile && institution?.cumulative ? <div style={{ borderTop: `1px solid ${T.grayLight}`, padding: `${SPACE[10]}px ${SPACE[14]}px` }}><CumulativeLine cumulative={institution.cumulative} today={today} short /></div> : null}
        </div>
      )}
    </section>
  );
}
