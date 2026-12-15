import React from "react";

import { SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { graceRateLines } from "../model/graceRates.js";
import { InfoBox } from "./fields.jsx";

/** Carência e taxas do contrato × usada (K6). Não renderiza nada quando não há carência nem taxa calculada pela parcela. */
export function GraceRateLines({ source, currency, isMobile = false }) {
  const lines = graceRateLines(source, { currency, isMobile });
  if (!lines.grace && lines.rates.length === 0) return null;
  const line = { ...TYPE.rowText, color: T.inkMid };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
      {lines.grace ? <span data-spec="K6-GRACE" style={line}>{lines.grace}</span> : null}
      {lines.rates.map((r) => <span key={r.key} data-spec={r.dataSpec} style={line}>{r.text}</span>)}
      {lines.info ? <InfoBox dataSpec="K6-RATE-INFO">{lines.info}</InfoBox> : null}
    </div>
  );
}
