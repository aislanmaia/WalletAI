import React from "react";

import { formatMoney } from "../money/formatMoney.js";
import { BAR_H, RADIUS, SIZE, SPACE, T, TOUCH_TARGET } from "../tokens";
import { MONEY_SIZES, TYPE } from "../typography";

const MISSING = "—";
const num = (v) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** Agrupa por moeda na ordem em que aparecem; uma barra por moeda (T115): nunca se soma entre moedas. */
function groupByCurrency(parts, fallback) {
  const groups = [];
  for (const part of parts) {
    const currency = part.currency ?? fallback ?? null;
    let group = groups.find((g) => g.currency === currency);
    if (!group) groups.push((group = { currency, parts: [] }));
    group.parts.push(part);
  }
  return groups;
}

function valueText(part, currency) {
  const amount = num(part.amount);
  if (amount === null || !currency) return MISSING;
  return formatMoney(amount, currency) ?? MISSING;
}

function accessibleName(part, currency) {
  return [part.label, valueText(part, currency), part.note].filter((x) => x !== undefined && x !== null && x !== "").join(", ");
}

/** Item da legenda: com `onPartPress` é botão (hover pinta o fundo `T.surfaceHov` e há `›` à direita; nunca sublinha). `compact` = nome em cima e valor embaixo (CC.08–CC.10). */
// Foco (anel 2px T.blue, offset 2) só por teclado e pressionado .82 nos itens e trechos que são botão (convenção da SPEC §2).
const focusVisible = (el) => {
  try { return el.matches(":focus-visible"); } catch { return true; }
};
const buttonFeedback = {
  onPointerDown: (e) => { e.currentTarget.style.opacity = "0.82"; },
  onPointerUp: (e) => { e.currentTarget.style.opacity = "1"; },
  onPointerCancel: (e) => { e.currentTarget.style.opacity = "1"; },
  onPointerLeave: (e) => { e.currentTarget.style.opacity = "1"; },
  onFocus: (e) => { if (focusVisible(e.currentTarget)) { e.currentTarget.style.outline = `2px solid ${T.blue}`; e.currentTarget.style.outlineOffset = "2px"; } },
  onBlur: (e) => { e.currentTarget.style.outline = ""; e.currentTarget.style.outlineOffset = ""; },
};

/** O fundo de hover só vale onde há hover de verdade: nunca no celular e não em aparelho de toque (`(hover: hover)`). Sem `matchMedia` (jsdom), vale. */
const canHover = (mobile) => !mobile && (typeof window === "undefined" || typeof window.matchMedia !== "function" || window.matchMedia("(hover: hover)").matches);

function LegendItem({ part, currency, compact, large, mobile, onPartPress }) {
  const [hover, setHover] = React.useState(false);
  const Item = onPartPress ? "button" : "span";
  const swatch = (
    <span data-swatch aria-hidden="true" style={{ flex: "none", width: compact ? SIZE.swatch : SIZE.swatchMd, height: compact ? SIZE.swatch : SIZE.swatchMd, borderRadius: RADIUS.swatch, background: part.color ?? T.categoryNeutral }} />
  );
  const nameStyle = compact ? { ...TYPE.note, color: T.inkLight } : large ? { ...TYPE.rowText, color: T.ink } : { ...TYPE.support, color: T.ink };
  const valueStyle = {
    ...(large || compact ? MONEY_SIZES.row : TYPE.chipValue),
    color: T.ink,
  };
  const value = <span style={valueStyle}>{valueText(part, currency)}</span>;
  const note = part.note ? (
    <span style={part.noteTone === "danger" ? { ...TYPE.chipValue, color: T.redDeep } : { ...TYPE.rowMeta, color: T.inkLight }}>{part.note}</span>
  ) : null;
  const body = compact ? (
    <>
      <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6] }}>{swatch}<span style={nameStyle}>{part.label}</span></span>
      {value}
      {note}
    </>
  ) : (
    <>
      {swatch}
      <span style={nameStyle}>{part.label}</span>
      {" "}
      {value}
      {note ? <>{" "}{note}</> : null}
    </>
  );
  const baseStyle = {
    display: compact ? "flex" : "inline-flex",
    flexDirection: compact ? "column" : "row",
    alignItems: compact ? "flex-start" : "center",
    gap: compact ? SPACE[2] : SPACE[6],
    padding: 0,
    border: "none",
    background: "transparent",
    color: T.ink,
    cursor: "default",
    textAlign: "left",
  };
  if (!onPartPress) return <Item style={baseStyle}>{body}</Item>;
  // Linha clicável: `›` à direita e fundo `T.surfaceHov` no hover, sem sublinhado (SPEC A2). No celular o alvo tem 44.
  return (
    <Item
      type="button"
      onClick={() => onPartPress(part.key)}
      aria-label={accessibleName(part, currency)}
      {...buttonFeedback}
      onMouseEnter={() => setHover(canHover(mobile))}
      onMouseLeave={() => setHover(false)}
      style={{
        ...baseStyle,
        display: compact ? "flex" : "inline-flex",
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE[6],
        padding: `${SPACE[2]}px ${SPACE[6]}px`,
        // O padding dá corpo ao fundo do hover; a margem negativa devolve o quadradinho à borda esquerda da barra.
        marginLeft: -SPACE[6],
        borderRadius: RADIUS.option,
        background: hover ? T.surfaceHov : "transparent",
        cursor: "pointer",
        ...(mobile ? { minHeight: TOUCH_TARGET } : null),
      }}
    >
      <span
        style={{
          display: compact ? "flex" : "inline-flex",
          flexDirection: compact ? "column" : "row",
          alignItems: compact ? "flex-start" : "center",
          justifyContent: compact && mobile ? "center" : undefined,
          gap: compact ? SPACE[2] : SPACE[6],
          flex: "1 1 auto",
          minWidth: 0,
        }}
      >
        {body}
      </span>
      <span data-chevron aria-hidden="true" style={{ flex: "none", fontSize: 18, lineHeight: 1, color: T.inkFaint }}>{/* tokens-ok: › de 18, o mesmo de ListRow (CC.13) */}›</span>
    </Item>
  );
}

/**
 * Barra dividida + legenda. `parts[{key,label,amount,color}]` (opcional por parte: `currency`, `note`, `noteTone="danger"`).
 * A parte zero (ou negativa) some da barra e da legenda; valor ausente (`null`) não desenha trecho e aparece como "—" na
 * legenda. Largura do trecho = valor / total da MESMA moeda; com duas moedas saem duas barras, cada uma com a sua legenda.
 * Sem moeda conhecida o valor é "—" (nunca BRL suposto).
 *
 * `variant="home"` (TI.09/TI.10): barra `BAR_H.split` 12, vão 2, legenda em linha (nome · valor · nota). `variant="compact"`
 * (CC.08–CC.10, CP.07): barra 8 sem vão, legenda em grade (colunas = partes visíveis até 3; 4 ou mais → 2 colunas, CC.09), nome `TYPE.note` `T.inkLight` e valor
 * `MONEY_SIZES.row` embaixo. `legendSize="large"` (TI.12) usa nome `rowText` 14 e valor 14/600. Barra → legenda: 10.
 * A nota "vencida" (`noteTone="danger"`) é 13/600 `T.redDeep`; as outras (data) 12 `T.inkLight`.
 *
 * `legendColumns` (opcional): número fixo de colunas da legenda (ex.: 2 no celular); sem ele vale o comportamento acima.
 *
 * Com `onPartPress(key)` o item da legenda é botão (hover: fundo `T.surfaceHov` e `›` à direita, nunca sublinhado) e, no computador, o trecho também; no celular
 * (`isMobile`) os alvos tocáveis são os itens da legenda (mínimo 44) e os trechos não são botões nem focáveis. O nome
 * acessível de item e trecho inclui a nota ("Loja, R$ 315,76, vencida"). `ariaLabel` nomeia a barra (role=group).
 */
export function SegmentedBar({ parts, currency = null, variant = "home", height, legendSize = "default", isMobile = false, ariaLabel, onPartPress = null, legendColumns = null }) {
  const compact = variant === "compact";
  const barHeight = height ?? (compact ? BAR_H.category : BAR_H.split);
  const visible = parts.filter((p) => {
    const a = num(p.amount);
    return a === null || a > 0;
  });
  const groups = groupByCurrency(visible, currency);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[12] }}>
      {groups.map((group) => {
        const drawn = group.parts.filter((p) => num(p.amount) !== null);
        const groupLabel = ariaLabel ? (groups.length > 1 && group.currency ? `${ariaLabel} (${group.currency})` : ariaLabel) : undefined;
        return (
          <div key={group.currency ?? "none"} style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>
            {drawn.length ? (
              <div
                data-bar
                data-bar-currency={group.currency ?? ""}
                role="group"
                aria-label={groupLabel}
                style={{ display: "flex", ...(compact ? null : { gap: 2 }), height: barHeight, borderRadius: RADIUS.pill, overflow: "hidden" }} // tokens-ok: vão de 2 entre trechos (TI.09)
              >
                {drawn.map((part) => {
                  const Seg = onPartPress && !isMobile ? "button" : "div";
                  return (
                    <Seg
                      key={part.key}
                      data-segment={part.key}
                      {...(Seg === "button" ? { type: "button", onClick: () => onPartPress(part.key), "aria-label": accessibleName(part, group.currency), ...buttonFeedback } : { "aria-hidden": true })}
                      style={{ flexGrow: num(part.amount), flexShrink: 1, flexBasis: 0, minWidth: 0, padding: 0, border: "none", background: part.color ?? T.categoryNeutral, cursor: Seg === "button" ? "pointer" : "default" }}
                    />
                  );
                })}
              </div>
            ) : null}
            <ul
              role="list"
              style={{
                margin: 0,
                padding: 0,
                listStyle: "none",
                ...(compact || legendColumns
                  ? { display: "grid", gridTemplateColumns: `repeat(${legendColumns ?? (group.parts.length > 3 ? 2 : group.parts.length)}, 1fr)`, gap: compact ? SPACE[8] : `${SPACE[8]}px ${SPACE[20]}px` }
                  : { display: "flex", flexWrap: "wrap", gap: `${SPACE[8]}px ${SPACE[20]}px` }),
              }}
            >
              {group.parts.map((part) => (
                <li key={part.key} style={{ display: "block", minWidth: 0 }}>
                  <LegendItem part={part} currency={group.currency} compact={compact} large={legendSize === "large"} mobile={isMobile} onPartPress={onPartPress} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
