import React from "react";

import { SegmentedControl } from "../../../components/SegmentedControl.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { CARD_PAD, RADIUS, SIZE, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { fmtMoney } from "../../portfolio/model/portfolioFormat.js";
import { PortfolioHistoryChart } from "../../portfolio/shared/PortfolioHistoryChart.jsx";

/** Erro de um bloco (B4 §5): frase + “Tentar de novo” que refaz só ele. */
export function BlockError({ what, onRetry }) {
  return (
    <div role="alert" data-state="block-error" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[6] }}>
      <div style={{ ...TYPE.rowText, color: T.inkLight }}>{`Não foi possível carregar ${what}.`}</div>
      <button type="button" onClick={onRetry} style={{ ...TYPE.link, color: T.blue, background: "none", border: "none", padding: 0, cursor: "pointer" }}>Tentar de novo</button>
    </div>
  );
}

const panel = (isMobile) => ({
  background: T.surface,
  border: `1px solid ${T.border}`,
  borderRadius: RADIUS.card,
  padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop,
  display: "flex",
  flexDirection: "column",
  gap: SPACE[10],
  minWidth: 0,
});

/**
 * Painel do gráfico (DC5–DC8, DC-M5), o mesmo para a conta de dinheiro e a instituição: título + seletor de período,
 * o `PortfolioHistoryChart` e a nota. Trocar o período só refaz o gráfico (`loading` = `SkelBlock` do tamanho dele).
 * Menos de 2 pontos: “Ainda sem histórico para desenhar.”; um ponto só: o valor, sem linha.
 */
export function AccountChartPanel({ title, ranges, range, onRange, view, status, onRetry, currency, today, isMobile = false, ariaLabel = "Gráfico de linha do valor mês a mês" }) {
  const height = isMobile ? SIZE.historyChart.hMobile : SIZE.historyChart.h;
  const points = view?.points ?? [];
  const solid = points.filter((p) => !p.estimated);
  const estimated = points.find((p) => p.estimated) ?? null;
  const first = points[0];
  const last = points.at(-1);
  const summary = points.length >= 2 ? `de ${fmtMoney(first.value)} a ${fmtMoney(last.value)}` : null;
  return (
    <section data-block="chart" style={panel(isMobile)}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], flexWrap: "wrap" }}>
        <h2 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>{title}</h2>
        <SegmentedControl options={ranges} value={range} onChange={onRange} size={isMobile ? "mobile" : "desktop"} ariaLabel="Período do gráfico" />
      </div>
      {status === "loading" ? (
        <SkelBlock height={height} />
      ) : status === "error" ? (
        <BlockError what="o gráfico" onRetry={onRetry} />
      ) : points.length === 0 ? (
        <div style={{ ...TYPE.rowText, color: T.inkLight }}>Ainda sem histórico para desenhar.</div>
      ) : points.length === 1 ? (
        <div style={{ ...TYPE.rowText, color: T.inkLight }}>{`${fmtMoney(points[0].value)} — só há um ponto, ainda não dá para desenhar a linha.`}</div>
      ) : (
        <PortfolioHistoryChart points={estimated ? solid : points} estimatedPoint={estimated} currency={currency} isMobile={isMobile} today={today} ariaLabel={`${ariaLabel}, ${summary}`} />
      )}
      {view?.note && status === "ready" ? <div style={{ ...TYPE.note, color: T.inkGhost }}>{view.note}</div> : null}
    </section>
  );
}
