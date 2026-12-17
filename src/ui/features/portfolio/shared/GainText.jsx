import React from "react";

import { InfoTip } from "../../../components/primitives.jsx";
import { SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { ABSENT, NO_DATA_TEXT, amountOf, fmtPercent, monthName } from "../model/portfolioFormat.js";
import { gainView } from "../model/portfolioReturns.js";

/**
 * F30: o texto da ⓘ por código de motivo (rascunho de 17/12; o Owner revê nas telas). `{mês}` = nome do mês por
 * extenso, minúsculo. Mapa ÚNICO: toda peça que explica um “sem dados” lê daqui. Código sem texto → `reasonText`
 * devolve “Sem dados para calcular.”, nunca o código cru.
 */
export const reasonCopy = Object.freeze({
  FIRST_CHECK: "A primeira conferência é o ponto de partida: ainda não há o que comparar.",
  FIRST_VALUATION: "Você informou o valor uma vez só. Com o próximo valor dá para calcular.",
  FLOW_ANSWER_MISSING: "Falta dizer se você colocou ou tirou dinheiro em {mês}.",
  NOT_CHECKED_IN_MONTH: "{mês} não foi conferido.",
  CHAIN_BROKEN: "Faltou conferir um mês no caminho, então o ano não fecha.",
  NON_POSITIVE_BASE: "O valor de partida era zero, então não dá para calcular a porcentagem.",
  MISSING_COST: "Falta o valor aplicado para saber quanto rendeu desde o começo.",
  GAIN_ONLY_FROM_CONVERSION: "Este valor vem só das receitas que você contou como rendimento. Confira o valor para ver a porcentagem.",
  NO_INSTITUTION_IN_CURRENCY: "Você não tem instituição nesta moeda.",
  NO_DECLARATION: "Ainda não há valor informado aqui.",
  BUCKET_HAS_NO_RETURN: "Dinheiro parado não tem rendimento calculado.",
});

const GENERIC_REASON = "Sem dados para calcular.";

/**
 * O texto da ⓘ de um `Reason {code, params}` do servidor. O mês vem de `params.month` (ou de `month`, quando o motivo
 * não o traz). Sem mês, “em {mês}” sai da frase; frase que começa pelo mês cai no texto geral (nunca um buraco).
 */
export function reasonText(reason, { month = null } = {}) {
  const template = reasonCopy[reason?.code];
  if (!template) return GENERIC_REASON;
  if (!template.includes("{mês}")) return template;
  const name = monthName(reason?.params?.month ?? month);
  if (name) return template.replace("{mês}", template.startsWith("{mês}") ? name[0].toUpperCase() + name.slice(1) : name);
  return template.startsWith("{mês}") ? GENERIC_REASON : template.replace(" em {mês}", "");
}

/** `{amount, currency}` do fio, ou texto decimal + `currency`; sem número (ou texto sem moeda), `null`. */
export const asMoney = (amount, currency) => {
  if (amount == null) return null;
  if (typeof amount === "object") return amount;
  return currency ? { amount, currency } : null;
};

const SIZES = Object.freeze({
  kpi: { value: MONEY_SIZES.kpi, pct: MONEY_SIZES.kpiMobile, tonePct: true },
  row: { value: MONEY_SIZES.row, pct: TYPE.rowMeta, tonePct: false },
  inline: { value: TYPE.chipLabel, pct: TYPE.chipLabel, tonePct: false },
});

/**
 * Ganho com sinal, cor e % (R-G1, R-G6, R-G8). `amount` = `Money` do servidor (ou texto + `currency`), `pct` = `Percent`.
 * Positivo `greenDeep`, negativo `redDeep` (“−” U+2212), zero conhecido “= sem mudança”, ausente `inkGhost` sem seta
 * e NUNCA “R$ 0,00”: `missing="text"` → “sem dados para calcular”, `"dash"` → “—”. Com `verb` (“rendeu”) e `period`
 * (“em novembro”) a seta aparece: “▼ rendeu −R$ 28,40 em novembro”. `reason` põe a ⓘ com o texto da F30. `pct` omitido = sem trecho de %; `pct={null}` = “· —” (porcentagem desconhecida).
 */
export function GainText({ amount = null, pct, currency = null, size = "row", missing = "text", verb = null, period = null, arrow, reason = null }) {
  const spec = SIZES[size] ?? SIZES.row;
  const view = gainView({ gain: asMoney(amount, currency), percent: pct ?? null }, { missing });
  const showArrow = arrow ?? Boolean(verb);
  const explain = reason ? <InfoTip text={reasonText(reason)} /> : null;

  if (!view.known) {
    const dashOnBig = view.missingText === ABSENT && size === "kpi";
    return (
      <span data-gain="missing" style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6] }}>
        <span style={{ ...(view.missingText === ABSENT ? spec.value : TYPE.rowMeta), color: dashOnBig ? T.ink : T.inkGhost }}>{view.missingText}</span>
        {explain}
      </span>
    );
  }
  if (view.kind === "flat") {
    return (
      <span data-gain="flat" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{`= sem mudança${period ? ` ${period}` : ""}`}</span>
    );
  }
  const tone = T[view.tone];
  const lead = `${showArrow ? `${view.kind === "up" ? "▲" : "▼"} ` : ""}${verb ? `${verb} ` : ""}`;
  return (
    <span data-gain={view.kind} style={{ display: "inline-flex", alignItems: "baseline", flexWrap: "wrap", gap: `0 ${SPACE[4]}px` }}>
      <span style={{ ...spec.value, color: tone, whiteSpace: "nowrap" }}>{lead}{view.amountText}</span>
      {period ? <>{" "}<span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{period}</span></> : null}
      {pct !== undefined ? (
        <span style={{ ...TYPE.rowMeta, color: T.inkGhost, display: "inline-flex", alignItems: "baseline", gap: SPACE[4] }}>
          {" · "}
          <span style={{ ...spec.pct, color: spec.tonePct && view.hasPercent ? tone : T.inkGhost }}>{view.hasPercent ? fmtPercent(pct) : ABSENT}</span>
          {!view.hasPercent ? explain : null}
        </span>
      ) : null}
    </span>
  );
}

export { NO_DATA_TEXT, amountOf };
