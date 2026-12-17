import React from "react";

import { Card } from "../../../components/primitives.jsx";
import { SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { NO_DATA_TEXT } from "../model/portfolioFormat.js";
import { AuthorMeta } from "../shared/AuthorMeta.jsx";
import { GainText } from "../shared/GainText.jsx";
import { InfoButton } from "./InvestmentKpis.jsx";
import { checkRows, reasonExplain } from "./investmentDetailModel.js";

const FORMULA = "rendeu = valor − anterior − o que você colocou";

/** O ganho de uma conferência: “▲ +R$ 197,10 · 0,58%” ou “sem dados para calcular ⓘ” (DI12, DI13, R-G1). */
function RowGain({ row, position, today }) {
  if (!row.known) {
    return (
      <span data-gain="missing" style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6] }}>
        <span style={{ ...TYPE.note, color: T.inkGhost }}>{NO_DATA_TEXT}</span>
        <InfoButton text={reasonExplain(position, row.reason, today).tip} />
      </span>
    );
  }
  return <GainText amount={row.gain} pct={row.percent} size="row" arrow />;
}

/** “Conferências” (DI12, DI-M10, R-DI9): mais recente primeiro, cada linha com o ganho do mês dela. */
export function InvestmentChecks({ position, today, isMobile = false }) {
  const rows = checkRows(position, today);
  return (
    <Card data-block="checks" style={{ padding: isMobile ? `${SPACE[12]}px ${SPACE[16]}px ${SPACE[4]}px` : `${SPACE[14]}px ${SPACE[20]}px ${SPACE[8]}px`, minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: SPACE[12], flexWrap: "wrap", marginBottom: SPACE[10] }}>
        <h2 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>Conferências</h2>
        {isMobile ? null : <span style={{ ...TYPE.note, color: T.inkGhost }}>{FORMULA}</span>}
      </div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {rows.map((row, index) => (
          <li
            key={row.id}
            data-check-row
            style={{
              display: "grid",
              boxSizing: "content-box", // a linha mínima de 52 (DI12) não inclui o respiro de cima e de baixo
              gridTemplateColumns: isMobile ? "1fr auto" : "minmax(80px, auto) 1fr 1.4fr",
              alignItems: "center",
              columnGap: isMobile ? SPACE[16] : SPACE[12],
              rowGap: SPACE[2],
              minHeight: isMobile ? undefined : 52, // tokens-ok: linha mínima 52 (DI12)
              padding: isMobile ? `${SPACE[10]}px ${SPACE[2]}px` : `${SPACE[8]}px ${SPACE[16]}px`,
              borderTop: index === 0 ? "none" : `1px solid ${T.grayLight}`,
            }}
          >
            <span style={{ ...TYPE.rowText, color: T.inkMid }}>{row.dateText}<AuthorMeta recordedBy={row.authorLabel} variant="after" /></span>
            <span style={{ ...MONEY_SIZES.row, color: T.ink, textAlign: isMobile ? "right" : "left" }}>{row.valueText}</span>
            <span style={{ gridColumn: isMobile ? "1 / -1" : "auto", justifySelf: isMobile ? "end" : "start", textAlign: isMobile ? "right" : "left" }}><RowGain row={row} position={position} today={today} /></span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
