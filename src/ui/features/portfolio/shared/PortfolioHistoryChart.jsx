import React from "react";

import { currencyInfo } from "../../../money/currencyRegistry.js";
import { OPACITY, RADIUS, SIZE, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { amountOf, fmtDate } from "../model/portfolioFormat.js";

const VIEW_W = 1000;
const VIEW_H = 100;
const DOT = 8; // tokens-ok: ponto do último valor, `SIZE.swatch`
const WHOLE = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

const dayOf = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 864e5 : null;
};

const valueOf = (point) => {
  const text = amountOf(point?.value);
  return text == null ? null : Number(text);
};

const path = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");

/**
 * Gráfico de valor ao longo das conferências (B4/B6, DC7; molde `DebtBalanceChart`): UMA linha sólida `T.blue`, sem área e
 * sem listras. O trecho até o ponto estimado (hoje) e o próprio ponto usam `OPACITY.forecast`. Eixo Y só com o topo e a
 * base (o maior e o menor valor); valores iguais viram linha reta no meio. Ponto sem valor é pulado (ausência não é
 * zero); menos de 2 pontos não desenha nada. `points[{date, value, label?, estimated?}]`, `estimatedPoint = {date, value}`.
 */
export function PortfolioHistoryChart({ points = [], estimatedPoint = null, currency = null, isMobile = false, height, heightMobile, ariaLabel, today = null }) {
  const raw = [...points, ...(estimatedPoint ? [{ ...estimatedPoint, estimated: true }] : [])]
    .map((p) => ({ t: dayOf(p.date), v: valueOf(p), date: p.date, label: p.label ?? null, estimated: Boolean(p.estimated), money: p.value }))
    .filter((p) => p.t != null && p.v != null);
  if (raw.length < 2) return null;

  const h = (isMobile ? heightMobile : height) ?? (isMobile ? SIZE.historyChart.hMobile : SIZE.historyChart.h);
  const code = currency ?? raw.find((p) => p.money?.currency)?.money.currency ?? null;
  const tMin = Math.min(...raw.map((p) => p.t));
  const span = Math.max(...raw.map((p) => p.t)) - tMin || 1;
  const dataMax = Math.max(...raw.map((p) => p.v));
  const dataMin = Math.min(...raw.map((p) => p.v));
  // R-DC4: topo e base arredondados (passo de mil; passo menor quando a faixa é pequena), para o rótulo do eixo ser redondo
  // e a linha usar a mesma escala que ele mostra. Valores iguais ficam como estão (linha reta no meio).
  const spread = dataMax - dataMin;
  const step = spread >= 1000 ? 1000 : spread >= 100 ? 100 : spread >= 10 ? 10 : 1;
  const vMax = spread === 0 ? dataMax : Math.ceil(dataMax / step) * step;
  const vMin = spread === 0 ? dataMin : Math.floor(dataMin / step) * step;
  const range = vMax - vMin;
  const pad = VIEW_H * 0.08; // respiro para a linha não colar no topo e na base
  const fx = (t) => ((t - tMin) / span) * VIEW_W;
  const fy = (v) => (range === 0 ? VIEW_H / 2 : VIEW_H - pad - ((v - vMin) / range) * (VIEW_H - 2 * pad));
  const drawn = raw.map((p) => ({ ...p, x: fx(p.t), y: fy(p.v) }));

  // O trecho sólido vai até o último ponto conferido; o que vem depois (estimado) fica claro, ligado ao último sólido.
  const firstEstimated = drawn.findIndex((p) => p.estimated);
  const solid = firstEstimated === -1 ? drawn : drawn.slice(0, firstEstimated);
  const ahead = firstEstimated === -1 ? [] : drawn.slice(Math.max(firstEstimated - 1, 0));
  const symbol = code ? currencyInfo(code).symbol : "";
  const axisY = (v) => `${symbol} ${WHOLE.format(v)}`.trim();
  const axisText = { ...TYPE.caption, color: T.inkGhost, whiteSpace: "nowrap" };

  const labelOf = (p) => (p.estimated ? "hoje" : p.label ?? fmtDate(p.date, today));
  // Todos os meses no eixo X (conta de dinheiro: jun … nov · hoje); só com muito mais pontos que isso sobram as três marcas.
  const ticks = drawn.length <= 13 ? drawn : [drawn[0], drawn[Math.floor(drawn.length / 2)], drawn[drawn.length - 1]];

  return (
    <div style={{ display: "flex", gap: SPACE[12] }}>
      <div data-axis-y aria-hidden="true" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: h, textAlign: "right" }}>
        <span style={axisText}>{axisY(vMax)}</span>
        <span style={axisText}>{axisY(vMin)}</span>
      </div>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: SPACE[4] }}>
        <div role="img" aria-label={ariaLabel} data-chart-plot style={{ position: "relative", height: h, borderBottom: `1px solid ${T.border}` }}>
          <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true" style={{ display: "block", overflow: "visible" }}>
            {[0.5, VIEW_H / 2, VIEW_H - 0.5].map((y) => (
              <line key={y} x1={0} y1={y} x2={VIEW_W} y2={y} stroke={T.grayLight} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {solid.length >= 2 ? (
              <path data-part="past" d={path(solid)} fill="none" stroke={T.blue} strokeOpacity={1} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            ) : null}
            {ahead.length >= 2 ? (
              <path data-part="forecast" d={path(ahead)} fill="none" stroke={T.blue} strokeOpacity={OPACITY.forecast} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            ) : null}
          </svg>
          {isMobile ? drawn.filter((p) => !p.estimated).map((p) => (
            <span
              key={`dot-${p.date}`}
              data-point-dot
              aria-hidden="true"
              style={{ position: "absolute", left: `${(p.x / VIEW_W) * 100}%`, top: `${p.y}%`, width: DOT, height: DOT, borderRadius: RADIUS.pill, background: T.surface, border: `1.5px solid ${T.blue}`, boxSizing: "border-box", transform: "translate(-50%, -50%)", pointerEvents: "none" }}
            />
          )) : null}
          {drawn.filter((p) => p.estimated).map((p) => (
            <span
              key={p.date}
              data-estimated-dot
              aria-hidden="true"
              style={{ position: "absolute", left: `${(p.x / VIEW_W) * 100}%`, top: `${p.y}%`, width: DOT, height: DOT, borderRadius: RADIUS.pill, background: T.blue, opacity: OPACITY.forecast, transform: "translate(-50%, -50%)", pointerEvents: "none" }}
            />
          ))}
        </div>
        <div data-axis-x aria-hidden="true" style={{ position: "relative" }}>
          <span style={{ ...axisText, visibility: "hidden" }}>{" "}</span>
          {ticks.map((p, i) => (
            <span
              key={`${p.date}-${i}`}
              style={{
                ...(p.estimated ? { ...TYPE.axisLabelActive, color: T.ink, whiteSpace: "nowrap" } : axisText),
                position: "absolute",
                top: 0,
                left: `${(p.x / VIEW_W) * 100}%`,
                transform: p.x === 0 ? "none" : p.x === VIEW_W ? "translateX(-100%)" : "translateX(-50%)",
              }}
            >
              {labelOf(p)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
