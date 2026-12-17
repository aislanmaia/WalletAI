import React from "react";

import { Card, InfoTip } from "../../../components/primitives.jsx";
import { CARD_PAD, RADIUS, SPACE } from "../../../tokens";
import { CurrencyTotals } from "../shared/CurrencyTotals.jsx";
import { ClassBar } from "../shared/ClassBar.jsx";
import { barTitle, classTip, idleWithShortNames, orderBreakdowns } from "./homeModel.js";

const card = (isMobile) => ({ padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop, borderRadius: RADIUS.card, boxShadow: "none", display: "flex", flexDirection: "column", gap: isMobile ? SPACE[8] : SPACE[12], minWidth: 0 });

/**
 * Cartão “Investido” (B1 I10–I19, I-M5–I-M9, I50): o total (consolidado só com cotação, R-G2), a barra por classe da moeda
 * base com a legenda clicável e o dinheiro parado, e uma barra por outra moeda (nunca soma moedas). Computador: tudo no mesmo
 * cartão, com o título “Em reais · …” acima de cada barra. Celular: a base no cartão do total (sem o título, salvo se a primeira não é a moeda base) e cada outra
 * moeda num cartão próprio.
 */
export function TotalCard({ data, isMobile = false, onClassPress, onIdlePress }) {
  const base = data.totals?.consolidation?.target_currency ?? data.totals?.by_currency?.[0]?.currency ?? null;
  const breakdowns = orderBreakdowns(data.classes_by_currency, base);
  const bar = (breakdown, withTitle, withTip = false) => (
    <ClassBar
      key={breakdown.currency}
      breakdown={breakdown}
      idleCash={idleWithShortNames(breakdown, data.institutions)}
      title={withTitle ? (withTip ? <>{barTitle(breakdown)}<InfoTip text={classTip(breakdown)} width={320} /></> : barTitle(breakdown)) : null}
      today={data.today}
      isMobile={isMobile}
      onClassPress={(assetClass) => onClassPress?.({ currency: breakdown.currency, assetClass })}
      onIdlePress={onIdlePress}
    />
  );
  const totals = (
    <CurrencyTotals totals={data.totals} estimatedPart={isMobile || !data.totals?.total ? [] : data.totals_estimated_part} today={data.today} isMobile={isMobile} />
  );
  if (!isMobile) {
    return (
      <Card data-spec="I10" style={{ ...card(false), gap: SPACE[16] }}>
        {totals}
        {breakdowns.map((breakdown, i) => (i === 0 ? bar(breakdown, true, true) : <div key={breakdown.currency} style={{ marginTop: -SPACE[8] }}>{bar(breakdown, true)}</div>))}
      </Card>
    );
  }
  const [first, ...rest] = breakdowns;
  return (
    <>
      <Card data-spec="I-M5" style={card(true)}>
        {totals}
        {first ? bar(first, first.currency !== base) : null}
      </Card>
      {rest.map((breakdown) => (
        <Card key={breakdown.currency} data-spec="I-M9" style={{ ...card(true), gap: SPACE[6] }}>
          {bar(breakdown, true)}
        </Card>
      ))}
    </>
  );
}
