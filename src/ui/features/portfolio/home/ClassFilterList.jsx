import React from "react";
import { ChevronRight } from "lucide-react";

import { FilterChip } from "../../../components/FilterChip.jsx";
import { Card } from "../../../components/primitives.jsx";
import { CARD_PAD, INVESTMENT_CLASS_COLOR, RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { fmtMoney } from "../model/portfolioFormat.js";

function FilterRow({ row, isMobile, onOpen }) {
  const [hover, setHover] = React.useState(false);
  return (
    <button
      type="button"
      data-filter-row={row.id}
      aria-label={`${row.name}, ${fmtMoney(row.value)}`}
      onClick={() => onOpen(row.target)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ display: "grid", gridTemplateColumns: "1fr auto 16px", gap: SPACE[16], alignItems: "center", width: "100%", textAlign: "left", font: "inherit", color: T.ink, padding: `${SPACE[10]}px ${SPACE[12]}px`, borderTop: `1px solid ${T.grayLight}`, borderLeft: 0, borderRight: 0, borderBottom: 0, borderRadius: RADIUS.control, background: hover ? T.surfaceHov : "transparent", cursor: "pointer", minHeight: isMobile ? TOUCH_TARGET : 60 /* tokens-ok: altura mínima da linha do filtro (prancha) */ }}
    >
      <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <span style={{ ...TYPE.rowName, color: T.ink }}>{row.name}</span>
        <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{row.meta}</span>
      </span>
      <span style={{ ...MONEY_SIZES.row, color: T.ink }}>{fmtMoney(row.value)}</span>
      <ChevronRight size={16} aria-hidden="true" color={hover ? T.ink : T.inkGhost} />
    </button>
  );
}

/**
 * Lista filtrada por classe (B1 I53–I54, R-I16, estado 4): a etiqueta com ✕ à direita (`FilterChip` de produção, Q-C6),
 * “n investimentos · soma” e as linhas da classe de todas as instituições. Tirar o filtro (✕ ou Esc na etiqueta) volta
 * para “Por instituição”; o filtro não é guardado no endereço.
 */
export function ClassFilterList({ view, assetClass, isMobile = false, onClear, onOpen }) {
  return (
    <Card data-spec="I53" style={{ padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop, borderRadius: isMobile ? RADIUS.panel : RADIUS.card, boxShadow: "none", display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      <div
        style={{ display: "flex", alignItems: "center", gap: SPACE[8], flexWrap: "wrap" }}
        onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClear(); } }}
      >
        <FilterChip label={view.label} swatchColor={INVESTMENT_CLASS_COLOR[assetClass]} onRemove={onClear} isMobile={isMobile} />
        <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{view.summary}</span>
      </div>
      <div>
        {view.rows.map((row) => <FilterRow key={row.id} row={row} isMobile={isMobile} onOpen={onOpen} />)}
      </div>
    </Card>
  );
}
