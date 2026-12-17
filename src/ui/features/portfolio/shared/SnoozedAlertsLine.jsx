import React from "react";

import { SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { snoozedLineText } from "./alertModel.js";

/** R-AV7: a linha discreta “1 aviso adiado · o aviso do CDB volta em 22/12” com “Ver”. Sem adiados (ou sem dado), não existe. */
export function SnoozedAlertsLine({ snoozed, today, onSee }) {
  const text = snoozedLineText(snoozed, today);
  if (!text) return null;
  return (
    <div data-snoozed-line style={{ display: "flex", alignItems: "center", gap: SPACE[8], flexWrap: "wrap" }}>
      <span style={{ ...TYPE.support, color: T.inkMid }}>{text}</span>
      <button type="button" onClick={onSee} style={{ ...TYPE.chipValue, background: "transparent", border: 0, padding: 0, color: T.blue, cursor: "pointer", minHeight: 24 }}>Ver</button> {/* tokens-ok: alvo mínimo de uma linha de texto */}
    </div>
  );
}
