import React from "react";

import { InfoTip } from "../../../components/primitives.jsx";
import { PILL_PAD, RADIUS, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { NO_DATA_TEXT } from "../model/portfolioFormat.js";
import { gainView } from "../model/portfolioReturns.js";
import { asMoney, reasonText } from "./GainText.jsx";

const TONES = Object.freeze({
  up: { background: T.greenLight, color: T.greenDeep, arrow: "▲" },
  down: { background: T.redLight, color: T.redDeep, arrow: "▼" },
  flat: { background: T.grayLight, color: T.inkMid, arrow: "=" },
});

/**
 * Selo de variação (B3 MC5/MC22/MC27): pílula ▲ verde / ▼ vermelha / “= sem mudança” cinza. `amount` = `Money` (ou texto +
 * `currency`), `period` = “em dezembro”, `verb` = “rendeu”. Variação desconhecida não é selo: texto “sem dados para
 * calcular” `inkGhost` sem seta, com ⓘ (o texto do `reason`, F30). Nunca “R$ 0,00” no lugar de ausência (R-G1, R-G6).
 */
export function ChangeBadge({ amount = null, currency = null, period = null, verb = null, compact = false, reason = null, month = null }) {
  const view = gainView({ gain: asMoney(amount, currency) });
  if (!view.known) {
    return (
      <span data-change-missing style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6] }}>
        <span style={{ ...TYPE.note, color: T.inkGhost }}>{NO_DATA_TEXT}</span>
        <InfoTip text={reasonText(reason, { month })} />
      </span>
    );
  }
  const tone = TONES[view.kind];
  const label = view.kind === "flat"
    ? `= sem mudança${period ? ` ${period}` : ""}`
    : `${tone.arrow} ${verb ? `${verb} ` : ""}${view.amountText}${period ? ` ${period}` : ""}`;
  return (
    <span
      data-change={view.kind}
      style={{ ...(compact ? TYPE.chipLabel : TYPE.chipValue), display: "inline-flex", alignItems: "center", padding: PILL_PAD, borderRadius: RADIUS.pill, whiteSpace: "nowrap", background: tone.background, color: tone.color }}
    >
      {label}
    </span>
  );
}
