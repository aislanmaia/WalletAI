import React from "react";
import { ChevronRight } from "lucide-react";

import { currencyInfo } from "../../../money/currencyRegistry.js";
import { BAR_H, INVESTMENT_CLASS_COLOR, RADIUS, SIZE, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { fmtDate, fmtMoney, fmtParamMoney, signOf } from "../model/portfolioFormat.js";
import { ValueOriginTag } from "./ValueOriginTag.jsx";

export const CLASS_LABEL = Object.freeze({
  fixed_income: "Renda fixa",
  equity: "Renda variável",
  fund: "Fundos",
  crypto: "Cripto",
  other: "Outros",
  unspecified: "Sem detalhe",
});

const CURRENCY_WORD = Object.freeze({ BRL: "reais", USD: "dólar", EUR: "euros" });
const currencyWord = (code) => CURRENCY_WORD[code] ?? currencyInfo(code).name;

const countText = (segment) => {
  if (segment.asset_class === "unspecified" && segment.institution_names?.length) return segment.institution_names.join(", ");
  const n = segment.position_count ?? 0;
  return `${n} ${n === 1 ? "investimento" : "investimentos"}`;
};

/**
 * R-I4, R-G13: as partes da barra (`SegmentedBar`), uma por classe, na ordem que o servidor mandou (a tela não reordena).
 * O dinheiro parado NÃO é parte: entra no total e fica fora da barra. Classe com valor ausente segue `null` (a legenda
 * mostra “—”, nunca zero). Rótulo “Renda fixa · 2 investimentos” (Q-B1-4); “Sem detalhe · {instituição}”.
 */
export function classBarParts(breakdown) {
  return (breakdown?.segments ?? []).map((segment) => ({
    key: segment.asset_class,
    label: `${CLASS_LABEL[segment.asset_class] ?? CLASS_LABEL.unspecified} · ${countText(segment)}`,
    amount: segment.value?.amount ?? null,
    currency: segment.value?.currency ?? breakdown.currency,
    color: INVESTMENT_CLASS_COLOR[segment.asset_class] ?? INVESTMENT_CLASS_COLOR.unspecified,
  }));
}

const barAmount = (part) => (part.amount === null || part.amount === undefined || part.amount === "" || !Number.isFinite(Number(part.amount)) ? null : Number(part.amount));
const partValue = (part) => (barAmount(part) === null ? "—" : (fmtMoney({ amount: part.amount, currency: part.currency }) ?? "—"));
const partName = (part) => `${part.label}, ${partValue(part)}`;

/** Uma linha da legenda: quadradinho, “Classe · contagem”, valor alinhado à direita e “›” (B1 I16/I-M7). */
function LegendRow({ part, isMobile, onClassPress, first }) {
  const [hover, setHover] = React.useState(false);
  const cut = part.label.indexOf(" · ");
  const name = cut < 0 ? part.label : part.label.slice(0, cut);
  // Computador: “· 2” e, com o mouse em cima, “· 2 investimentos” (I16); celular: a contagem inteira (I-M7).
  const full = cut < 0 ? null : part.label.slice(cut);
  const count = full && !isMobile && !hover ? full.replace(/ investimentos?$/, "") : full;
  const row = {
    display: "grid",
    gridTemplateColumns: `${SIZE.swatchMd}px minmax(0, 1fr) auto ${SPACE[12]}px`,
    alignItems: "center",
    gap: SPACE[8],
    width: "100%",
    boxSizing: "border-box",
    padding: isMobile ? `0 ${SPACE[2]}px` : `${SPACE[6]}px ${SPACE[8]}px`,
    ...(isMobile ? null : { margin: `0 -${SPACE[8]}px`, width: `calc(100% + ${SPACE[16]}px)` }), // tokens-ok: o fundo do hover sangra 8 de cada lado, o texto fica na borda da barra
    minHeight: isMobile ? TOUCH_TARGET : undefined,
    border: 0,
    borderTop: isMobile && !first ? `1px solid ${T.grayLight}` : 0,
    borderRadius: isMobile ? 0 : RADIUS.option,
    background: hover ? T.surfaceHov : "transparent",
    cursor: onClassPress ? "pointer" : "default",
    textAlign: "left",
    font: "inherit",
    color: T.ink,
  };
  const content = (
    <>
      <span data-swatch aria-hidden="true" style={{ width: SIZE.swatchMd, height: SIZE.swatchMd, borderRadius: RADIUS.swatch, background: part.color ?? T.categoryNeutral }} />
      <span style={{ ...TYPE.support, color: T.ink, minWidth: 0 }}>{name}<span style={{ color: T.inkGhost }}>{count}</span></span>{" "}
      <span style={{ ...TYPE.supportStrong, color: T.ink, textAlign: "right", whiteSpace: "nowrap" }}>{partValue(part)}</span>
      {onClassPress ? <span data-chevron aria-hidden="true" style={{ ...TYPE.support, color: T.inkGhost }}>›</span> : <span aria-hidden="true" />}
    </>
  );
  if (!onClassPress) return <div style={row}>{content}</div>;
  return (
    <button
      type="button"
      aria-label={partName(part)}
      onClick={() => onClassPress(part.key)}
      onMouseEnter={() => setHover(!isMobile)}
      onMouseLeave={() => setHover(false)}
      style={row}
    >
      {content}
    </button>
  );
}

/**
 * Barra + legenda de UMA moeda (B1 I15/I16, I-M6/I-M7): barra de 12 com vão 2 e trechos proporcionais; no computador a legenda
 * vai em duas colunas com o valor alinhado à direita e “›” depois; no celular, uma coluna de linhas de 44 com divisória.
 * Parte zero some; valor ausente não desenha trecho e a legenda mostra “—”.
 */
function ClassBarLegend({ parts, currency, isMobile, ariaLabel, onClassPress }) {
  const visible = parts.filter((p) => { const a = barAmount(p); return a === null || a > 0; });
  const drawn = visible.filter((p) => barAmount(p) !== null);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>
      {drawn.length ? (
        <div data-bar data-bar-currency={currency ?? ""} role="group" aria-label={ariaLabel} style={{ display: "flex", gap: 2, height: BAR_H.split, borderRadius: RADIUS.pill, overflow: "hidden" }}>{/* tokens-ok: vão de 2 entre trechos (TI.09) */}
          {drawn.map((part) => {
            const Seg = onClassPress && !isMobile ? "button" : "div";
            return (
              <Seg
                key={part.key}
                data-segment={part.key}
                {...(Seg === "button" ? { type: "button", onClick: () => onClassPress(part.key), "aria-label": partName(part) } : { "aria-hidden": true })}
                style={{ flexGrow: barAmount(part), flexShrink: 1, flexBasis: 0, minWidth: 0, padding: 0, border: "none", background: part.color ?? T.categoryNeutral, cursor: Seg === "button" ? "pointer" : "default" }}
              />
            );
          })}
        </div>
      ) : null}
      <ul role="list" style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))", columnGap: SPACE[28], rowGap: 0 }}>
        {visible.map((part, i) => (
          <li key={part.key} style={{ minWidth: 0 }}><LegendRow part={part} isMobile={isMobile} onClassPress={onClassPress} first={i === 0} /></li>
        ))}
      </ul>
    </div>
  );
}

const linkButton = (isMobile) => ({
  ...TYPE.link,
  color: T.blue,
  background: "transparent",
  border: "none",
  padding: 0,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  ...(isMobile ? { minHeight: TOUCH_TARGET } : null),
});

function IdleLine({ item, acknowledged, today, isMobile, onIdlePress }) {
  const amount = fmtMoney(item.amount);
  const name = item.short_name ?? item.name;
  const entered = signOf(item.pending) > 0 ? fmtParamMoney(item.pending) : null;
  if (acknowledged) {
    return (
      <div data-idle-line style={{ ...TYPE.support, color: T.inkLight, borderTop: `1px solid ${T.grayLight}`, paddingTop: SPACE[10], minHeight: isMobile ? TOUCH_TARGET : undefined }}>
        {`Dinheiro parado em ${name} `}<strong style={{ ...TYPE.supportStrong, color: T.ink }}>{amount}</strong>
      </div>
    );
  }
  const lead = (
    <>
      <strong style={{ ...TYPE.supportStrong, color: T.ink }}>{amount}</strong>
      {` em ${name} ainda sem detalhe · `}
    </>
  );
  const tail = (
    <>
      {" pode estar parado ou aplicado; conte quando quiser · soma no total, fora da barra"}
      {entered ? <>{` · ${entered} entraram em ${fmtDate(item.pending_since, today)} `}<ValueOriginTag kind="estimated" /></> : null}
    </>
  );
  // Celular (I-M8): a linha inteira é o alvo (44 no mínimo), o link vira só o texto “O que tem aqui? ›”.
  if (isMobile) {
    return (
      <button data-idle-line type="button" onClick={() => onIdlePress?.(item.account_id)} style={{ ...TYPE.support, color: T.inkLight, background: "transparent", border: 0, borderTop: `1px solid ${T.grayLight}`, paddingTop: SPACE[10], paddingBottom: 0, paddingLeft: 0, paddingRight: 0, textAlign: "left", cursor: "pointer", width: "100%", minHeight: TOUCH_TARGET, font: "inherit" }}>
        <span style={{ ...TYPE.support, color: T.inkLight }}>{lead}{tail}</span>{" "}
        <span style={{ ...TYPE.link, color: T.blue, display: "inline-flex", alignItems: "center" }}>O que tem aqui?<ChevronRight size={14} aria-hidden="true" /></span>
      </button>
    );
  }
  // Computador: uma frase só (a prancha); o link “O que tem aqui? ›” flutua à direita da 1ª linha, depois de “ainda sem detalhe ·” (ordem da SPEC).
  return (
    <div data-idle-line style={{ ...TYPE.support, color: T.inkLight, borderTop: `1px solid ${T.grayLight}`, paddingTop: SPACE[10] }}>
      {lead}
      <button type="button" onClick={() => onIdlePress?.(item.account_id)} style={{ ...linkButton(false), float: "right", marginLeft: SPACE[12] }}>
        O que tem aqui?<ChevronRight size={14} aria-hidden="true" />
      </button>
      {tail}
    </div>
  );
}

/**
 * Barra por classe de UMA moeda (B1 I14–I17): `SegmentedBar variant="home"` com `INVESTMENT_CLASS_COLOR`, legenda com
 * valor (`onClassPress(asset_class)` abre o filtro; sem sublinhado) e, abaixo, uma linha de dinheiro parado por instituição
 * (`onIdlePress(account_id)` abre “O que tem aqui?”). `breakdown` = um item de E1 `classes_by_currency`. `title` é o texto
 * do bloco (“Em reais · R$ 98.100,95 na barra, por classe”). Parado reconhecido (`acknowledgedIds`) vira “Dinheiro parado
 * em …”, sem link e sem selo. Parado zero ou ausente: a linha some. `composition_status = "estimated"` marca a barra.
 */
export function ClassBar({ breakdown, title = null, idleCash, acknowledgedIds = [], today = null, isMobile = false, onClassPress = null, onIdlePress = null }) {
  if (!breakdown) return null;
  const parts = classBarParts(breakdown);
  const idle = (idleCash !== undefined ? idleCash : breakdown.idle_cash)?.by_institution ?? [];
  const idleLines = idle.filter((item) => signOf(item.amount) > 0);
  const estimated = breakdown.composition_status === "estimated";
  const word = currencyWord(breakdown.currency);
  return (
    <div data-class-bar={breakdown.currency} style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>
      {title || estimated ? (
        <div style={{ ...(isMobile ? TYPE.chipValue : TYPE.chipLabel), color: T.inkLight, display: "flex", alignItems: "center", gap: SPACE[8] }}>
          {title}{estimated ? <ValueOriginTag kind="estimated" /> : null}
        </div>
      ) : null}
      {parts.length ? (
        <ClassBarLegend parts={parts} currency={breakdown.currency} isMobile={isMobile} ariaLabel={`Divisão por classe, em ${word}`} onClassPress={onClassPress} />
      ) : null}
      {idleLines.map((item) => (
        <IdleLine key={item.account_id} item={item} acknowledged={acknowledgedIds.includes(item.account_id) || item.acknowledged === true} today={today} isMobile={isMobile} onIdlePress={onIdlePress} />
      ))}
    </div>
  );
}
