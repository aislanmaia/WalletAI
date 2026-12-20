import React from "react";

import { Card } from "../../../components/primitives.jsx";
import { SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { conditionRows } from "./investmentDetailModel.js";

/** “Condições” (DI11, DI-M9, DI-M13): rótulo à esquerda, valor à direita; a instituição é link `T.blue`. */
export function InvestmentConditions({ position, today, isMobile = false, onNavigate }) {
  const rows = conditionRows(position, today);
  return (
    <Card data-block="conditions" style={{ padding: isMobile ? `${SPACE[12]}px ${SPACE[16]}px ${SPACE[4]}px` : `${SPACE[14]}px ${SPACE[20]}px ${SPACE[8]}px`, minWidth: 0 }}>
      <h2 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: `0 0 ${SPACE[10]}px`, color: T.ink }}>Condições</h2>
      <dl style={{ margin: 0 }}>
        {rows.map((row, index) => (
          <div key={row.key} data-row={row.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: SPACE[16], padding: `${SPACE[8]}px 0`, borderTop: index === 0 ? "none" : `1px solid ${T.grayLight}` }}>
            <dt style={{ ...TYPE.rowText, color: T.inkMid }}>{row.label}</dt>
            <dd style={{ ...TYPE.rowName, color: T.ink, margin: 0, textAlign: "right", minWidth: 0, overflowWrap: "anywhere" }}>
              {row.link ? (
                <button type="button" onClick={() => onNavigate?.(row.link)} style={{ ...TYPE.rowName, color: T.blue, background: "transparent", border: 0, padding: 0, cursor: "pointer" }}>{`${row.value} ›`}</button>
              ) : row.value}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
