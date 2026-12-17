import React from "react";
import { ArrowRight } from "lucide-react";
import { RADIUS, SPACE, T } from "../../tokens";
import { G, MONEY, TYPE } from "../../typography";
import { BALANCE_TONES } from "./overviewTones.js";
import { roundWhole } from "./wholeMoney.js";
import { ConversionReceipt } from "./MoneyBits.jsx";
import { moneyWidthEm } from "./moneyWidth.js";
import { useHeadStyle } from "./HeadStyle.jsx";
import { atomicMoney } from "./atomicMoney.jsx";
import { barLayout, daysLeftText, entriesText, monthLabel } from "./overviewDetailFigures.js";
import {
  baselineText,
  moneyRound,
  moneySigned,
  alertReceipt,
  moneyText,
  shortDate,
  signedWhole,
  wholeIn,
} from "./overviewAlertsView.js";

/**
 * Corpo de cada detalhe da gaveta de avisos, como as pranchas A, B, C e D da página "Histórico" do protótipo
 * (estilos medidos em `raw/project/DetalheA/B/C.dc.html` e `AvisoDetalhe.dc.html`). Só leitura e desenho:
 * as contas moram em `overviewDetailFigures.js` e os números vêm do servidor ou do ritmo da tela.
 */

export const LEVEL_TONE = { urgent: "red", attention: "amber", on_track: "green" };
/** Cor do TEXTO que destaca um número (Diferença, Sobra): a versão escura do tom, legível sobre branco. */
const TEXT_TONE = { red: T.redDeep, amber: T.amberDeep, green: T.greenDeep };

const FIGURE_LABEL = { ...G, fontSize: 12, color: T.inkLight };
/** Dinheiro é um bloco só: "R$" nunca fica numa linha e o número na outra. */
const MONEY_ATOM = { ...MONEY, whiteSpace: "nowrap" };
// O tamanho vem de --vg-figure-fit (definido por <Figures>, igual para todos os números da linha); fora dela, 20 px.
const FIGURE_VALUE = { ...MONEY_ATOM, fontSize: "var(--vg-figure-fit, 20px)", fontWeight: 600, color: T.ink };
const SECTION_TITLE = { ...G, margin: 0, fontSize: 14, fontWeight: 700, color: T.ink };
const ROW = { ...G, display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderTop: `1px solid ${T.grayLight}`, fontSize: 14, color: T.ink };

export function Figure({ label, value, color, testId }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
      <span style={FIGURE_LABEL}>{label}</span>
      <span data-testid={testId} style={{ ...FIGURE_VALUE, color: color ?? T.ink }}>{value}</span>
    </div>
  );
}

const FIGURE_MAX = 20;
const FIGURE_MIN = 13;
const FIGURE_GAP = 10;

/**
 * Linha de números grandes: colunas iguais e UM tamanho de fonte (20 px, ou menos até 13 px se o maior valor pedir);
 * se nem 13 px cabe, um número por linha. CSS puro (container query); o tamanho fixo vem antes, para quem não tem.
 */
export function Figures({ columns, children }) {
  const widest = Math.max(0, ...React.Children.toArray(children).map((c) => moneyWidthEm(String(c.props?.value ?? ""))));
  const fit = `clamp(${FIGURE_MIN}px, calc((100cqw - ${(columns - 1) * FIGURE_GAP}px) / ${columns} / ${widest.toFixed(3)}), ${FIGURE_MAX}px)`;
  const stackBelow = Math.ceil(columns * widest * FIGURE_MIN + (columns - 1) * FIGURE_GAP);
  const sc = `vg-fs-${stackBelow}`;
  const css = `.${sc}{--vg-figure-fit:${FIGURE_MAX}px}
@supports (container-type:inline-size){.${sc}{--vg-figure-fit:var(--vg-figure-clamp)}}
@supports not (container-type:inline-size){.${sc}{grid-template-columns:minmax(0,1fr)!important}}
@container vg-figures (max-width:${stackBelow}px){.${sc}{grid-template-columns:minmax(0,1fr)!important;--vg-figure-fit:${FIGURE_MAX}px}}`;
  useHeadStyle(sc, css);
  return (
    <div data-testid="alert-figures" style={{ containerType: "inline-size", containerName: "vg-figures" }}>
      <div className={`vg-figures ${sc}`} style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: FIGURE_GAP, "--vg-figure-clamp": fit }}>{children}</div>
    </div>
  );
}

function Section({ title, children, gap = 4, testId }) {
  return (
    <section data-testid={testId} style={{ display: "flex", flexDirection: "column", gap }}>
      <h4 style={SECTION_TITLE}>{title}</h4>
      {children}
    </section>
  );
}

/** Barra de uso do orçamento: 10 px, cinza por baixo, a cor do nível por cima (trava em 100%). */
function UsageBar({ percent, color, caption, captionTestId }) {
  const pct = Math.max(0, Math.min(100, percent));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ height: 10, borderRadius: 999, background: T.grayLight, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: 10, background: color }} />
      </div>
      <span data-testid={captionTestId} style={{ ...G, fontSize: 12, color: T.inkGhost }}>{atomicMoney(caption)}</span>
    </div>
  );
}

/** Altura do que fica abaixo (rótulo do mês + espaço) e acima (valor + espaço) de cada barra. */
const LABEL_H = 15;
const GAP = 6;
const BAR_MAX_PX = 100;
const BAR_GAP = 12;
const BAR_STEP = 16;
const BAR_LABEL_MAX = 12;
const BAR_LABEL_MIN = 10;

/**
 * Barras por mês (A "Mês a mês", B "Seus últimos meses"): `items` = `[{ key, label, value, text, current }]`, a barra do
 * mês atual na cor do nível e as outras em cinza; `line` = `{ value, text }` é a linha tracejada (média ou orçamento),
 * na MESMA escala das barras.
 */
export function MonthBars({ items, line, currentColor }) {
  const layout = barLayout(items.map((i) => i.value), line.value, BAR_MAX_PX);
  const lineBottom = LABEL_H + GAP + layout.line;
  // Valor sobre cada barra: UM tamanho para todas (12 px, até 10 px se o maior pedir); se nem 10 px cabe lado a lado,
  // as barras pares erguem o rótulo um degrau (nunca dois valores se tocando). Container query; fixo antes, para quem não tem.
  const widest = Math.max(0, ...items.map((i) => moneyWidthEm(i.text)));
  const n = items.length;
  const fit = `clamp(${BAR_LABEL_MIN}px, calc((100cqw - ${(n - 1) * BAR_GAP}px) / ${n} / ${widest.toFixed(3)}), ${BAR_LABEL_MAX}px)`;
  const staggerBelow = Math.ceil(n * widest * BAR_LABEL_MIN + (n - 1) * BAR_GAP);
  const sc = `vg-bs-${staggerBelow}`;
  const stagger = `.${sc} .vg-bars{height:${150 + BAR_STEP}px!important}.${sc} .vg-bar-col:nth-child(even) .vg-bar-label{margin-bottom:${BAR_STEP}px}`;
  const css = `.${sc} .vg-bar-label{font-size:${BAR_LABEL_MAX}px}
@supports (container-type:inline-size){.${sc} .vg-bar-label{font-size:var(--vg-bar-fit)}}
@supports not (container-type:inline-size){${stagger}}
@container vg-bars (max-width:${staggerBelow}px){${stagger}}`;
  useHeadStyle(sc, css);
  return (
    <div data-testid="alert-month-bars" className={sc} style={{ containerType: "inline-size", containerName: "vg-bars", display: "flex", flexDirection: "column", gap: 8, "--vg-bar-fit": fit }}>
      {/* A legenda da linha fica fora do gráfico: dentro dele, o texto caía em cima do valor de uma barra no mesmo nível. */}
      <span data-testid="alert-month-line" style={{ ...G, alignSelf: "flex-end", display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 600, color: T.ink, whiteSpace: "nowrap" }}>
        <span aria-hidden style={{ width: 18, borderTop: `2px dashed ${T.ink}` }} />{line.text}
      </span>
      <div className="vg-bars" style={{ position: "relative", display: "flex", alignItems: "flex-end", gap: BAR_GAP, height: 150 }}>
        {items.map((item, i) => (
          <div key={item.key} className="vg-bar-col" data-testid="alert-month-bar" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: GAP }}>
            <span className="vg-bar-label" style={{ ...MONEY_ATOM, position: "relative", zIndex: 1, background: T.surface, padding: "0 2px", fontWeight: 600, lineHeight: `${LABEL_H}px`, color: T.ink }}>{item.text}</span>
            <div data-testid="alert-month-bar-fill" style={{ width: "100%", height: layout.heights[i], borderRadius: "6px 6px 2px 2px", background: item.current ? currentColor : "#D1D5DB" }} />
            <span style={{ ...G, fontSize: 12, lineHeight: `${LABEL_H}px`, color: T.inkLight }}>{item.label}</span>
          </div>
        ))}
        <div data-testid="alert-month-line-rule" data-px={layout.line} aria-hidden style={{ position: "absolute", left: 0, right: 0, bottom: lineBottom, borderTop: `2px dashed ${T.ink}` }} />
      </div>
    </div>
  );
}

export function LargestTransactions({ items, title }) {
  if (!items?.length) return null;
  return (
    <Section title={title}>
      {items.map((tx) => (
        <div key={tx.id} data-testid="alert-largest-tx" style={ROW}>
          <span>{tx.description} · {shortDate(tx.date)}</span>
          <span style={MONEY_ATOM}>{moneyText(tx.amount)}</span>
        </div>
      ))}
    </Section>
  );
}

/**
 * C e B: orçamento (Gasto, Orçamento, Ainda cabe/Passou) + barra de uso.
 * Base ÚNICA do bloco: a do orçamento (`budget.spent` = o mês inteiro, bruto, sem abater estornos). O "Gasto", a barra,
 * a média por lançamento e a última barra de "Seus últimos meses" leem esse mesmo número; o bloco de tendência
 * (`trend`, líquido e só até hoje) não entra aqui.
 */
export function BudgetBody({ alert }) {
  const b = alert.budget;
  if (!b) return null;
  const exceeded = alert.type === "budget_exceeded";
  const tone = BALANCE_TONES[LEVEL_TONE[alert.level]];
  const usage = Number.isFinite(b.usage_percent) ? `${Math.round(b.usage_percent)}%` : null;
  const count = typeof b.transaction_count === "number" ? b.transaction_count : null;
  const spent = Number(b.spent?.amount);
  const average = count > 0 && Number.isFinite(spent) ? moneyRound({ amount: String(spent / count), currency: b.spent.currency }) : null;
  const perDay = b.per_day ? moneyRound(b.per_day) : null;
  let caption;
  if (exceeded) {
    const detail = entriesText(count, average);
    caption = [usage ? `${usage} do orçamento` : null, detail].filter(Boolean).join(" · ");
  } else {
    caption = [usage ? `${usage} usado` : null, daysLeftText(b.days_remaining, perDay)].filter(Boolean).join(" · ");
  }
  return (
    <>
      <Figures columns={3}>
        <Figure label="Gasto" value={moneyRound(b.spent)} testId="alert-spent" />
        <Figure label="Orçamento" value={moneyRound(b.limit)} testId="alert-limit" />
        {exceeded
          ? <Figure label="Passou" value={moneyRound(b.over_by)} color={T.redDeep} testId="alert-over" />
          : <Figure label="Ainda cabe" value={moneyRound(b.remaining)} color={T.greenDeep} testId="alert-remaining" />}
      </Figures>
      <UsageBar percent={b.usage_percent} color={tone.dot} caption={caption} captionTestId="alert-days" />
    </>
  );
}

/** B: "Seus últimos meses em X": os 3 anteriores (pela regra do orçamento) + o mês atual; some sem histórico. */
export function BudgetHistory({ alert, history, month }) {
  const b = alert.budget;
  if (!b || !history.loaded) return null;
  // Falha de qualquer mês NÃO some calada: erro com nova tentativa.
  if (history.failed) {
    return (
      <Section title={`Seus últimos meses em ${alert.category.name}`} gap={10}>
        <div role="alert" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10 }}>
          <span style={{ ...G, fontSize: 14, color: T.ink }}>Não foi possível carregar os últimos meses.</span>
          <button type="button" onClick={history.retry} style={{ ...G, minHeight: 44, borderRadius: 10, padding: "0 14px", fontSize: 14, fontWeight: 600, cursor: "pointer", border: `1px solid ${T.border}`, background: T.surface, color: T.ink }}>
            Tentar de novo
          </button>
        </div>
      </Section>
    );
  }
  if (history.rows.length === 0) return null;
  const currency = b.spent.currency;
  const text = (value) => moneyRound({ amount: String(value), currency });
  const items = [
    ...history.rows.map((r) => ({ key: r.month, label: monthLabel(r.month), value: r.spent, text: text(r.spent), current: false })),
    { key: "now", label: month, value: Number(b.spent.amount), text: moneyRound(b.spent), current: true },
  ];
  const tone = BALANCE_TONES[LEVEL_TONE[alert.level]];
  return (
    <Section title={`Seus últimos meses em ${alert.category.name}`} gap={10}>
      <MonthBars items={items} line={{ value: Number(b.limit.amount), text: `orçamento ${moneyRound(b.limit)}` }} currentColor={tone.dot} />
    </Section>
  );
}

/** C: "Efeito no mês": o resultado sem o excedente e o de hoje. Sem o primeiro (moeda diferente da base), a seção some. */
export function OverageEffect({ alert, monthResult }) {
  const without = alert.budget?.result_without_overage;
  if (alert.type !== "budget_exceeded" || !without || !monthResult?.result) return null;
  return (
    <Section title="Efeito no mês">
      <div data-testid="alert-effect-without" style={ROW}>
        <span>Resultado sem o excedente</span>
        <span style={MONEY_ATOM}>{moneySigned(without)}</span>
      </div>
      <div data-testid="alert-effect-today" style={ROW}>
        <span>Resultado hoje</span>
        <b style={MONEY_ATOM}>{moneySigned(monthResult.result)}</b>
      </div>
      <ConversionReceipt testId="alert-receipt" text={alertReceipt(monthResult) ?? alertReceipt(alert)} />
    </Section>
  );
}

/** A: Este mês, Média 3 meses, Diferença; "Mês a mês" e "Onde subiu". */
export function TrendBody({ alert, month }) {
  const t = alert.trend;
  if (!t) return null;
  const tone = BALANCE_TONES[LEVEL_TONE[alert.level]];
  const spent = Number(t.spent?.amount);
  const average = Number(t.average?.amount);
  const currency = t.spent?.currency;
  const diff = Number.isFinite(spent) && Number.isFinite(average) ? spent - average : null;
  // Cronológico por MÊS ("2026-08"): a ordem em que a API manda não é confiada.
  const months = Array.isArray(t.baseline_totals) ? [...t.baseline_totals].sort((a, b) => String(a.month).localeCompare(String(b.month))) : [];
  const items = [
    ...months.map((m) => ({ key: m.month, label: monthLabel(m.month), value: Number(m.total?.amount), text: moneyRound(m.total), current: false })),
    { key: "now", label: month, value: spent, text: moneyRound(t.spent), current: true },
  ];
  const base = baselineText(t.baseline_months);
  const details = (t.top_details ?? []).slice(0, 3); // até 3 (a API já corta; o FE não passa disso)
  return (
    <>
      <Figures columns={3}>
        <Figure label="Este mês" value={moneyRound(t.spent)} testId="alert-spent" />
        <Figure label={base ? "Média 3 meses" : "Média"} value={moneyRound(t.average)} testId="alert-average" />
        <Figure label="Diferença" value={signedWhole(diff, currency)} color={TEXT_TONE[LEVEL_TONE[alert.level]]} testId="alert-diff" />
      </Figures>
      {months.length > 0 && items.every((i) => Number.isFinite(i.value)) ? (
        <Section title="Mês a mês" gap={10}>
          <MonthBars items={items} line={{ value: average, text: `média ${moneyRound(t.average)}` }} currentColor={tone.dot} />
        </Section>
      ) : null}
      {details.length > 0 ? (
        <Section title="Onde subiu">
          {details.map((d) => (
            <div key={d.tag_id} data-testid="alert-top-detail" style={ROW}>
              <span>{d.name}</span>
              <b style={MONEY_ATOM}>{signedWhole(Number(d.increase?.amount), d.increase?.currency)}</b>
            </div>
          ))}
        </Section>
      ) : null}
    </>
  );
}

export function IncomeBody({ alert }) {
  const i = alert.income;
  if (!i) return null;
  return (
    <>
      <Figures columns={3}>
        <Figure label="Renda mensal" value={moneyRound(i.declared_monthly_income)} testId="alert-income" />
        <Figure label="Gasto no mês" value={moneyRound(i.spent)} testId="alert-spent" />
        <Figure label="Passou" value={moneyRound(i.over_by)} color={T.red} testId="alert-over" />
      </Figures>
      {/* O gasto só foi convertido nas moedas com despesa: um euro só na receita não entra no recibo daqui. */}
      <ConversionReceipt testId="alert-receipt" text={alertReceipt({ consolidation: alert.expense_consolidation ?? alert.consolidation })} />
    </>
  );
}

export function ResultBody({ alert }) {
  const r = alert.result;
  if (!r) return null;
  return (
    <>
      <Figures columns={3}>
        <Figure label="Entrou" value={moneyRound(r.income)} testId="alert-entrou" />
        <Figure label="Saiu" value={moneyRound(r.expenses)} testId="alert-saiu" />
        <Figure label="Resultado" value={moneyRound(r.result)} color={T.green} testId="alert-resultado" />
      </Figures>
      <ConversionReceipt testId="alert-receipt" text={alertReceipt(alert)} />
    </>
  );
}

const VIEW_W = 400;
const X0 = 10;
const X1 = 390;
const BASE_Y = 130;
const TOP_Y = 22.75;
const r1 = (n) => Math.round(n * 100) / 100;

/**
 * Gráfico do ritmo (D): o gasto acumulado até hoje (sólida, a curva real) e a previsão repetindo a média diária até o fim
 * (tracejada, a partir de hoje), sob a linha da renda. Escala da prancha: o maior valor (previsão, renda ou gasto) vai ao topo.
 */
function ForecastChart({ series, forecast, spent, periodIncome, elapsedDays, periodDays, startDay, color, currency }) {
  // A curva REAL: o gasto acumulado dia a dia até hoje (a mesma série do gráfico de ritmo). Sem série diária do
  // período, cai na reta da média diária.
  const daily = Array.isArray(series) && series.length === periodDays
    ? series.filter((p) => p.dia >= 1 && p.dia <= elapsedDays && Number.isFinite(p.real))
    : [];
  // A série do gráfico de ritmo é escalada pelo gasto BRUTO; o ponto de hoje, a previsão e a barra usam o LÍQUIDO
  // (descontados os estornos). Reescala pela razão para o fim da curva cair no ponto de hoje.
  const atToday = daily.find((p) => p.dia === elapsedDays)?.real;
  const factor = Number.isFinite(atToday) && atToday > 0 ? spent / atToday : null;
  const real = factor === null ? [] : daily.map((p) => ({ dia: p.dia, real: p.real * factor }));
  const useReal = real.length >= 2;
  const max = Math.max(forecast.projected, periodIncome, spent, ...(useReal ? real.map((p) => p.real) : []), 1);
  const y = (v) => r1(BASE_Y - (v / max) * (BASE_Y - TOP_Y));
  const x = (day) => r1(periodDays > 1 ? X0 + ((day - 1) / (periodDays - 1)) * (X1 - X0) : X0);
  const xToday = x(elapsedDays);
  const yToday = y(spent);
  const yIncome = y(periodIncome);
  const todayDay = startDay + elapsedDays - 1;
  const endDay = startDay + periodDays - 1;
  const label = `Gasto acumulado até o dia ${todayDay} (${wholeIn(spent, currency)}) e previsão até o dia ${endDay} (${wholeIn(forecast.projected, currency)}), ${forecast.projected > periodIncome ? "acima" : "dentro"} da linha da renda`;
  return (
    <svg data-testid="alert-forecast-chart" viewBox={`0 0 ${VIEW_W} 150`} role="img" aria-label={label} style={{ width: "100%", height: "auto", display: "block" }}>
      <line x1={X0} y1={BASE_Y} x2={X1} y2={BASE_Y} stroke={T.border} />
      <line x1={X0} y1={yIncome} x2={X1} y2={yIncome} stroke={T.ink} strokeWidth={1.5} />
      <text x={12} y={r1(yIncome - 6.5)} fontFamily="Geist, system-ui, sans-serif" fontSize={11} fontWeight={600} fill={T.ink}>{`Renda ${wholeIn(periodIncome, currency)}`}</text>
      <path
        data-testid="alert-forecast-solid"
        data-points={useReal ? real.length : 2}
        d={useReal ? real.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.dia)} ${y(p.real)}`).join(" ") : `M${X0} ${y(spent / elapsedDays)} L${xToday} ${yToday}`}
        fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"
      />
      {elapsedDays < periodDays ? (
        <path data-testid="alert-forecast-dashed" d={`M${xToday} ${yToday} L${X1} ${y(forecast.projected)}`} fill="none" stroke={color} strokeWidth={2} strokeDasharray="5 5" />
      ) : null}
      <circle data-testid="alert-forecast-dot" cx={xToday} cy={yToday} r={4.5} fill={color} stroke={T.surface} strokeWidth={2} />
      <g fontFamily="Geist, system-ui, sans-serif" fontSize={11} fill={T.inkLight}>
        <text x={X0} y={146}>{`dia ${startDay}`}</text>
        <text x={xToday} y={146} textAnchor="middle" fontWeight={600} fill={T.ink}>hoje</text>
        {/* Hoje colado no fim do período (a prancha nunca mostra os dois juntos): o rótulo do fim cede. */}
        {xToday < X1 - 36 ? <text x={X1} y={146} textAnchor="end">{`dia ${endDay}`}</text> : null}
      </g>
    </svg>
  );
}

const startDayOf = (range) => Number(/^\d{4}-\d{2}-(\d{2})/.exec(String(range?.start ?? ""))?.[1]) || 1;

/**
 * Ritmo (D), em qualquer cor. Os números vêm do MESMO `pace` da barra "da sua renda" (renda do período, gasto,
 * dias): previsão = gasto ÷ dias passados × dias do período. "Para fechar dentro da renda" só no âmbar e no
 * vermelho; "Onde mais cresceu" some quando nada cresceu.
 */
export function RhythmBody({ rhythm, alerts }) {
  const d = rhythm.detail;
  if (!d || !d.currency) return null;
  const forecast = d.forecast;
  if (!forecast) return null;
  const tone = LEVEL_TONE[rhythm.level];
  const green = tone === "green";
  const noun = d.fullMonth ? "mês" : "período";
  const endDay = startDayOf(d.range) + d.periodDays - 1;
  const growth = d.growth ?? [];
  const chartColor = BALANCE_TONES[tone].dot;
  // Sobra (verde) = renda − previsão; Diferença = previsão − renda: sempre dos valores exibidos.
  const gap = green ? forecast.surplus : forecast.diff;
  return (
    <>
      <Figures columns={3}>
        <Figure label={`Previsão do ${noun}`} value={wholeIn(forecast.projectedRound, d.currency)} testId="alert-forecast" />
        <Figure label="Sua renda" value={wholeIn(forecast.incomeRound, d.currency)} testId="alert-income" />
        <Figure label={green ? "Sobra" : "Diferença"} value={gap < 0 ? `−${wholeIn(-gap, d.currency)}` : wholeIn(gap, d.currency)} color={TEXT_TONE[tone]} testId="alert-diff" />
      </Figures>
      <ForecastChart series={d.series} forecast={forecast} spent={d.spent} periodIncome={d.periodIncome} elapsedDays={d.elapsedDays} periodDays={d.periodDays} startDay={startDayOf(d.range)} color={chartColor} currency={d.currency} />
      <ConversionReceipt testId="alert-receipt" text={d.receipt} />
      {!green && roundWhole(forecast.overIncome) > 0 ? (
        // O gasto de hoje já passou da renda: não existe meta que feche dentro dela; o aviso toma o lugar do bloco "Para fechar".
        <div data-testid="alert-over-income" style={{ ...G, ...TYPE.rowText, background: T.grayLight, borderRadius: RADIUS.control, padding: `${SPACE[12]}px ${SPACE[14]}px`, color: T.redDeep }}>
          Você já gastou <b style={MONEY_ATOM}>{wholeIn(forecast.overIncome, d.currency)}</b> acima da sua renda deste {noun}. Daqui até o fim do {noun}, cada novo gasto aumenta essa diferença.
        </div>
      ) : !green && forecast.target !== null ? (
        <Section title="Para fechar dentro da renda" gap={10}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, background: T.grayLight, borderRadius: 10, padding: "12px 14px" }}>
            <div data-testid="alert-per-day" style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ ...G, fontSize: 11, color: T.inkLight }}>Gasto por dia hoje</span>
              <span style={{ ...MONEY, fontSize: 18, fontWeight: 600, color: T.redDeep }}>{wholeIn(forecast.spentPerDay, d.currency)}</span>
            </div>
            <ArrowRight size={18} color={T.inkLight} strokeWidth={2} aria-hidden />
            <div data-testid="alert-target" style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ ...G, fontSize: 11, color: T.inkLight }}>{`Meta até o dia ${endDay}`}</span>
              <span style={{ ...MONEY, fontSize: 18, fontWeight: 600, color: T.greenDeep }}>{wholeIn(forecast.target, d.currency)}</span>
            </div>
          </div>
        </Section>
      ) : null}
      {growth.length > 0 ? (
        <Section title="Onde mais cresceu">
          {growth.map((g) => (
            <div key={g.tagId} data-testid="alert-growth" style={ROW}>
              <span>{g.name}</span>
              <span><b style={MONEY_ATOM}>{signedWhole(g.increase, g.currency)}</b> <span style={{ color: T.inkGhost }}>vs média</span></span>
            </div>
          ))}
        </Section>
      ) : null}
    </>
  );
}
