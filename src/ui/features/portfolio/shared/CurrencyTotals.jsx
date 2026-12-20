import React from "react";

import { InfoTip } from "../../../components/primitives.jsx";
import { SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { ABSENT, fmtMoney, fmtParamMoney, fmtQuote, signOf, totalsView } from "../model/portfolioFormat.js";
import { ValueOriginTag } from "./ValueOriginTag.jsx";

const TIP = "Soma do último valor conferido de cada instituição, mais o dinheiro que entrou depois da conferência (estimado). O dólar é convertido pela cotação do dia.";

const noQuoteText = (currency) =>
  `Sem cotação ${currency === "USD" ? "do dólar" : `de ${currency}`} hoje, o Fincla não soma as duas moedas.`;
/** Sem total por outro motivo que a cotação (F30: nunca o código cru): o texto neutro e verdadeiro. */
const NEUTRAL_TEXT = "O Fincla não soma moedas diferentes aqui.";

/**
 * Totais por moeda (R-G2, R-I1, R-I3): o consolidado grande só existe quando o servidor entregou `total` (há cotação);
 * sem ele aparece “—”, uma linha por moeda e o motivo. Nunca soma moedas aqui. `totals` = E1 `AggregatedMoney`;
 * `consolidated` e `quote` (opcionais) mandam sobre o que `totals` traz. `estimatedPart` = E1 `totals_estimated_part`:
 * o trecho “inclui {x} estimado” só aparece com dinheiro novo depois da conferência (nunca “R$ 0,00”). O texto é o mesmo
 * no celular e no computador (Q-C1); muda só o tamanho do número.
 */
export function CurrencyTotals({ totals, consolidated, quote, estimatedPart = [], isMobile = false, today = null, label = "Investido", tip = TIP }) {
  if (!totals) return null;
  const view = totalsView(totals);
  const total = consolidated !== undefined ? consolidated : view.consolidated;
  const quotes = quote !== undefined ? (quote ? [quote] : []) : view.quotes;
  const lines = view.lines;
  const estimated = (estimatedPart ?? []).filter((m) => signOf(m) > 0).map((m) => fmtParamMoney(m)).filter(Boolean);
  const quoteText = quotes.map((rate) => fmtQuote(rate, today)).filter(Boolean).join(" · ");
  const foreign = total == null && lines.length > 1 ? lines.find((m) => m.currency !== totals.consolidation?.target_currency)?.currency ?? lines[1].currency : null;
  const valueStyle = isMobile ? MONEY_SIZES.metric : MONEY_SIZES.display;

  return (
    <div data-currency-totals style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[8] : SPACE[12] }}>
      <div style={{ ...(isMobile ? TYPE.kpiLabelMobile : TYPE.kpiLabel), color: T.inkLight, display: "flex", alignItems: "center", gap: SPACE[6] }}>
        {label}{" "}<InfoTip text={tip} />
      </div>{" "}
      <div style={{ ...valueStyle, color: T.ink }}>{total ? fmtMoney(total) : ABSENT}</div>{" "}
      <div style={{ ...TYPE.support, color: T.inkLight }}>
        {lines.map((money, index) => (
          <React.Fragment key={money.currency}>
            {index ? " + " : null}
            <strong style={{ ...TYPE.supportStrong, color: T.ink }}>{fmtMoney(money)}</strong>
          </React.Fragment>
        ))}
        {quoteText ? ` · ${quoteText}` : null}
        {estimated.length ? <>{` · inclui ${estimated.join(" + ")} `}<ValueOriginTag kind="estimated" /></> : null}
      </div>
      {foreign ? <div style={{ ...TYPE.support, color: T.inkLight }}>{view.unavailable === "quote_unavailable" ? noQuoteText(foreign) : NEUTRAL_TEXT}</div> : null}
    </div>
  );
}
