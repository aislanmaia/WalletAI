import React from "react";
import { ChevronRight } from "lucide-react";

import { SegmentedBar } from "../../../components/SegmentedBar.jsx";
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { INVESTMENT_CLASS_COLOR, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { TYPE } from "../../../typography";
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
  return (
    <div data-idle-line style={{ ...TYPE.support, color: T.inkLight, borderTop: `1px solid ${T.grayLight}`, paddingTop: SPACE[10], display: "flex", flexDirection: "column", gap: SPACE[2] }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: `0 ${SPACE[12]}px` }}>
        <span><strong style={{ ...TYPE.supportStrong, color: T.ink }}>{amount}</strong>{` em ${name} ainda sem detalhe · `}</span>
        <button type="button" onClick={() => onIdlePress?.(item.account_id)} style={linkButton(isMobile)}>
          O que tem aqui?<ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>{" "}
      <div style={{ ...TYPE.rowMeta, color: T.inkGhost }}>
        {"pode estar parado ou aplicado; conte quando quiser · soma no total, fora da barra"}
        {entered ? <>{` · ${entered} entraram em ${fmtDate(item.pending_since, today)} `}<ValueOriginTag kind="estimated" /></> : null}
      </div>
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
        <div style={{ ...TYPE.chipLabel, color: T.inkLight, display: "flex", alignItems: "center", gap: SPACE[8] }}>
          {title}{estimated ? <ValueOriginTag kind="estimated" /> : null}
        </div>
      ) : null}
      {parts.length ? (
        <SegmentedBar parts={parts} currency={breakdown.currency} variant="home" isMobile={isMobile} ariaLabel={`Divisão por classe, em ${word}`} onPartPress={onClassPress} />
      ) : null}
      {idleLines.map((item) => (
        <IdleLine key={item.account_id} item={item} acknowledged={acknowledgedIds.includes(item.account_id) || item.acknowledged === true} today={today} isMobile={isMobile} onIdlePress={onIdlePress} />
      ))}
    </div>
  );
}
