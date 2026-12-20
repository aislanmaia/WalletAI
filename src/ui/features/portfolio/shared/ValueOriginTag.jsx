import React from "react";

import { PILL_PAD, RADIUS, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";

const KINDS = Object.freeze({
  estimated: { label: "estimado", amber: false },
  unspecified: { label: "sem detalhe", amber: true },
  idle: { label: "sem detalhe", amber: true },
  stale: { label: "falta conferir", amber: true },
  missing_answer: { label: "sem resposta", amber: true },
});

/**
 * Selo de origem do valor (R-I13): cinza só informa (“estimado”); âmbar pede ação (“sem detalhe”, “falta conferir”,
 * “sem resposta”, “sem dados para calcular”). O texto sempre vem escrito: a cor não é o único sinal. `label` troca o
 * texto padrão (“R$ 5.000,00 sem detalhe”, “outubro sem resposta”). Receita do selo de Dívidas (`TYPE.stateTag`).
 */
export function ValueOriginTag({ kind, label = null }) {
  const spec = KINDS[kind];
  if (!spec) return null;
  const palette = spec.amber ? { color: T.amberInk, background: T.amberLight } : { color: T.inkMid, background: T.grayLight };
  return (
    <span
      data-origin-tag={kind}
      style={{ ...TYPE.stateTag, display: "inline-flex", alignItems: "center", gap: SPACE[6], padding: PILL_PAD, borderRadius: RADIUS.pill, whiteSpace: "nowrap", ...palette }}
    >
      {spec.amber ? <span data-dot aria-hidden="true" style={{ width: SPACE[6], height: SPACE[6], borderRadius: RADIUS.pill, background: T.amber, flex: "none" }} /> : null}
      {label ?? spec.label}
    </span>
  );
}
