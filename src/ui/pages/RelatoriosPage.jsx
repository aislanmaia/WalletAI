import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DESKTOP_PAD_X, SIDEBAR_BASE_WIDTH } from "../layouts/mainScroll.js";
import { Download, X } from "lucide-react";
import {
  BarChart as ReBarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  ComposedChart,
  Area,
  AreaChart,
  PieChart,
  Pie,
  Cell,
  Line,
} from "recharts";
import { T } from "../tokens";
import { G, S, NUM } from "../typography";
import { PageTitle } from "../components/primitives";
import {
  buildReportKpis,
  velocityPressureVsIdealAtDay,
} from "../data/reportsAdapter.js";
import { M_MONO } from "../features/moodV4";
import { BudgetFillCard } from "../components/charts/BudgetFillCard.jsx";
import { ModernDonut } from "../components/charts/ModernDonut.jsx";
import { useBudgetsData } from "../features/budgets/useBudgetsData.js";
import { useReportsData } from "../features/reports/useReportsData.js";
import { EmptyState } from "../features/shellExtras";
import { formatMoney } from "../features/accounts/accountMeta.js";
import { UNKNOWN_MONEY, useBaseCurrencyMoney } from "../money/useBaseCurrencyMoney.js";
import { listRecurringSeries } from "../../api/recurringSeries";
import { shouldUseRealData as shouldUseRealDataForMode } from "../dataMode.js";
import { DebtPaidSplitCard } from "../features/debts/paidSplit/DebtPaidSplitCard.jsx";
import { ExportPanel } from "../features/export/ExportPanel.jsx";
import { reportsExportScope } from "../features/export/reportsExport.js";
import { useOrganizationToday } from "../time/useOrganizationToday.js";
import { useExportSummary } from "../features/export/useExportSummary.js";

/**
 * Insight da composição — cópia de DEMONSTRAÇÃO, com números inventados ("R$ 3.300",
 * "Março"). Só aparece fora dos dados reais: com dados reais a página não tem esse
 * cálculo, e o insight some em vez de afirmar números de outra pessoa (#315).
 */
const COMPOSITION_DEMO_INSIGHT_MOBILE = `<strong>R$\u00a03.300 (38% da receita)</strong> comprometidos antes de gastar — fixo e recorrências. Margem discricionária real: <strong>R$\u00a01.081</strong> em Março.`;
const COMPOSITION_DEMO_INSIGHT = `<strong>R$\u00a03.300 (38% da receita)</strong> comprometidos antes do primeiro gasto — fixo e recorrências. Margem discricionária real em Março: <strong>R$\u00a01.081</strong>.`;

/*
 * Demais insights de DEMONSTRAÇÃO (#320): categorias, meses e percentuais inventados
 * para os dados de exemplo. Com dados reais a página mostra só o que calculou a
 * partir dos mesmos números dos gráficos — ou nada. Nunca estas frases.
 */
const VELOCITY_DEMO_INSIGHT = `Gasto <strong>35% mais rápido que o ideal</strong> nos primeiros 5 dias. Distribuir compras grandes ao longo do mês pode economizar pressão no orçamento.`;
const CASCADE_DEMO_INSIGHT = `Moradia + Alimentação = <strong>${Math.round((1500 + 1046) / 8600 * 100)}% da receita</strong> de Março. Lazer e Outros são as maiores alavancas de economia potencial.`;
const DRIFT_DEMO_INSIGHT_MOBILE = "Lazer e Outros foram os principais drivers de variação no período.";
const DRIFT_DEMO_INSIGHT = "Lazer e Outros variaram +134% em Nov–Dez vs set.";

/* ─── RELATÓRIOS DATA — 12 meses ────────────────────────── */
const REL_MONTHLY = [
  { mes:"Abr'25", receita:7800, gasto:6200, budget:6000, score:72, fixo:3100, disc:3100 },
  { mes:"Mai'25", receita:7900, gasto:5800, budget:6000, score:79, fixo:3100, disc:2700 },
  { mes:"Jun'25", receita:8000, gasto:6800, budget:6000, score:61, fixo:3100, disc:3700 },
  { mes:"Jul'25", receita:8100, gasto:5600, budget:6000, score:83, fixo:3100, disc:2500 },
  { mes:"Ago'25", receita:8100, gasto:6100, budget:6000, score:76, fixo:3200, disc:2900 },
  { mes:"Set'25", receita:8200, gasto:5900, budget:6000, score:81, fixo:3200, disc:2700 },
  { mes:"Out'25", receita:8100, gasto:5100, budget:6000, score:85, fixo:3200, disc:1900 },
  { mes:"Nov'25", receita:8100, gasto:6300, budget:6000, score:68, fixo:3200, disc:3100 },
  { mes:"Dez'25", receita:9400, gasto:7200, budget:6200, score:55, fixo:3200, disc:4000 },
  { mes:"Jan'26", receita:8400, gasto:5800, budget:6500, score:89, fixo:3300, disc:2500 },
  { mes:"Fev'26", receita:8400, gasto:5400, budget:6500, score:92, fixo:3300, disc:2100 },
  { mes:"Mar'26", receita:8600, gasto:4381, budget:6500, score:96, fixo:3300, disc:1081, current:true },
];

const REL_DAILY = Array.from({ length: 13 }, (_, i) => {
  const d = i + 1;
  const ideal = Math.round(6500 / 31 * d);
  const real  = d <= 5  ? Math.round(ideal * 1.35) :
                d <= 10 ? Math.round(ideal * 1.18) : Math.round(ideal * 1.05);
  return { dia: `D${d}`, ideal, real };
});

const REL_DRIFT = [
  { mes:"Abr'25", Moradia:1500, "Alimentação":1100, Transporte:620, "Saúde":400, Lazer:900, Outros:1680 },
  { mes:"Mai'25", Moradia:1500, "Alimentação":980,  Transporte:520, "Saúde":350, Lazer:680, Outros:1770 },
  { mes:"Jun'25", Moradia:1500, "Alimentação":1180, Transporte:480, "Saúde":280, Lazer:1100, Outros:2260 },
  { mes:"Jul'25", Moradia:1500, "Alimentação":960,  Transporte:540, "Saúde":310, Lazer:620, Outros:1670 },
  { mes:"Ago'25", Moradia:1500, "Alimentação":1020, Transporte:510, "Saúde":290, Lazer:780, Outros:2000 },
  { mes:"Set'25", Moradia:1500, "Alimentação":990,  Transporte:490, "Saúde":320, Lazer:720, Outros:1880 },
  { mes:"Out'25", Moradia:1500, "Alimentação":980,  Transporte:520, "Saúde":350, Lazer:680, Outros:1070 },
  { mes:"Nov'25", Moradia:1500, "Alimentação":1120, Transporte:480, "Saúde":200, Lazer:1200, Outros:1800 },
  { mes:"Dez'25", Moradia:1500, "Alimentação":1380, Transporte:420, "Saúde":180, Lazer:1600, Outros:2120 },
  { mes:"Jan'26", Moradia:1500, "Alimentação":1050, Transporte:580, "Saúde":310, Lazer:740, Outros:1620 },
  { mes:"Fev'26", Moradia:1500, "Alimentação":970,  Transporte:540, "Saúde":280, Lazer:620, Outros:1490 },
  { mes:"Mar'26", Moradia:1500, "Alimentação":1046, Transporte:320, "Saúde":180, Lazer:388, Outros:947  },
];

const REL_COMPOSICAO = [
  { name:"Fixo / recorrente", value:3300, color:"#0F0F0D" },
  { name:"Alimentação",       value:1046, color:"#2563EB" },
  { name:"Lazer",             value:388,  color:"#7C3AED" },
  { name:"Transporte",        value:320,  color:"#D97706" },
  { name:"Saúde",             value:180,  color:"#059669" },
  { name:"Outros",            value:947,  color:"#9CA3AF" },
];

const REL_WATERFALL = [
  { nome:"Receita",      val:8600,  tipo:"receita" },
  { nome:"Moradia",      val:-1500, tipo:"despesa" },
  { nome:"Alimentação",  val:-1046, tipo:"despesa" },
  { nome:"Transporte",   val:-320,  tipo:"despesa" },
  { nome:"Saúde",        val:-180,  tipo:"despesa" },
  { nome:"Lazer",        val:-388,  tipo:"despesa" },
  { nome:"Recorrências", val:-867,  tipo:"despesa" },
  { nome:"Saldo",        val:4299,  tipo:"saldo"   },
];

const DRIFT_COLORS = {
  Moradia:"#0F0F0D", "Alimentação":"#2563EB", Transporte:"#D97706",
  "Saúde":"#059669", Lazer:"#7C3AED", Outros:"#9CA3AF"
};

/** Layout desktop: altura baseada na largura da coluna (não na viewport height) + colunas responsivas. */
function getDesktopLayout() {
  if (typeof window === "undefined") return { h: 240, cols: 2 };
  const w = window.innerWidth;
  const cols = w >= 1600 ? 3 : 2;
  const contentW = w - SIDEBAR_BASE_WIDTH - 2 * DESKTOP_PAD_X; // sidebar + padding lateral (2 × 32)
  const colW = (contentW - (cols - 1) * 16) / cols;
  const h = Math.max(200, Math.min(300, Math.round(colW * 0.35)));
  return { h, cols };
}

function truncateWaterfallCategory(nome, maxLen) {
  const s = nome == null ? "" : String(nome);
  if (s.length <= maxLen) return s;
  if (maxLen <= 1) return "…";
  return `${s.slice(0, maxLen - 1)}…`;
}

function layoutWaterfallBars(innerW, n, compact) {
  const minBar = compact ? 14 : 20;
  const maxBar = compact ? 44 : 92;
  const minGap = 4;
  if (n <= 0) return { barW: 0, gap: 0, totalW: 0 };
  if (n === 1) {
    const barW = Math.min(maxBar, Math.max(minBar, innerW));
    return { barW, gap: 0, totalW: barW };
  }
  let gap = Math.min(18, Math.max(minGap, Math.round(innerW / (n * 4.5))));
  let barW = (innerW - (n - 1) * gap) / n;
  barW = Math.min(maxBar, Math.max(minBar, barW));
  gap = (innerW - n * barW) / (n - 1);
  if (gap < minGap) {
    gap = minGap;
    barW = (innerW - (n - 1) * minGap) / n;
    barW = Math.max(minBar, barW);
    gap = (innerW - n * barW) / (n - 1);
    gap = Math.max(minGap, gap);
  }
  const totalW = n * barW + (n - 1) * gap;
  return { barW, gap, totalW };
}

/**
 * Cascata: largura das barras derivada do container (ResizeObserver) + rótulos truncados com tooltip nativo (<title>).
 */
function WaterfallChart({ compact = false, plotHeight, rows, fmtK }) {
  const wrapRef = useRef(null);
  const [containerW, setContainerW] = useState(0);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setContainerW(Math.max(0, Math.floor(r.width)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (!rows?.length) {
    return (
      <div style={{ ...G, fontSize:12, color:T.inkLight, padding:"20px 8px", textAlign:"center" }}>
        Sem dados de cascata para o mês de referência.
      </div>
    );
  }

  let running = 0;
  const data = rows.map((item) => {
    let base;
    let height;
    if (item.tipo === "receita") {
      base = 0;
      height = Math.abs(item.val);
    } else if (item.tipo === "saldo") {
      base = 0;
      height = Math.max(0, running);
    } else {
      base = running + item.val;
      height = Math.abs(item.val);
    }
    if (item.tipo !== "saldo") running += item.val;
    return { ...item, base, height };
  });

  const chartH = compact ? 110 : (plotHeight != null ? plotHeight : 155);
  const maxVal = Math.max(1, ...data.map((d) => d.base + d.height));
  // Piso WCAG de 11px (era 7/8/10 conforme compact — texto vivo em atributo
  // SVG `fontSize`, fora do alcance do scan de `style={{ fontSize: ... }}`).
  const valSize = 11;
  const gapAboveBar = 5;
  const labelClearance = gapAboveBar + Math.ceil(valSize * 0.82) + 3;
  // `marginTop` fixo de 14 no compact era calibrado para valSize=8; com o
  // piso de 11px o rótulo de valor passava do topo do viewBox. Usa a mesma
  // fórmula de clearance nos dois modos, com o mínimo antigo como piso.
  const marginTop = Math.max(compact ? 14 : 20, labelClearance);
  const padBottom = compact ? 22 : 28;
  const baseY = marginTop + chartH;
  const nomeFs = 11;

  const sidePad = 10;
  const fallbackInner = compact ? 280 : 360;
  const innerW = Math.max(160, (containerW > 0 ? containerW : fallbackInner) - sidePad * 2);
  const n = data.length;
  let { barW, gap, totalW } = layoutWaterfallBars(innerW, n, compact);
  const slack = innerW - totalW;
  if (slack > 0.5 && n > 0) {
    barW += slack / n;
    totalW = innerW;
  }
  const vbW = totalW + sidePad * 2;
  const vbH = marginTop + chartH + padBottom;

  const charUnit = nomeFs * 0.52;
  const maxChars = Math.max(3, Math.floor(barW / charUnit));

  return (
    <div ref={wrapRef} style={{ width: "100%", minWidth: 0 }}>
      <svg
        width="100%"
        height={vbH}
        viewBox={`0 0 ${vbW} ${vbH}`}
        preserveAspectRatio="none"
        style={{ overflow: "hidden", display: "block", maxWidth: "100%" }}
      >
        {data.map((d, i) => {
          const x = sidePad + i * (barW + gap);
          const barH = Math.max(2, Math.round((d.height / maxVal) * chartH));
          const y = baseY - Math.round(((d.base + d.height) / maxVal) * chartH);
          const color = d.tipo === "receita" ? T.green : d.tipo === "saldo" ? T.blue : T.red;
          const labelBaseline = y - gapAboveBar;
          const shortNome = truncateWaterfallCategory(d.nome, maxChars);
          return (
            <g key={`${d.nome}-${i}`}>
              <title>{d.nome}</title>
              <rect x={x} y={y} width={barW} height={barH} rx={3} fill={color} fillOpacity={0.88} />
              {i < data.length - 1 && d.tipo !== "saldo" && (
                <line
                  x1={x + barW}
                  y1={y + (d.tipo === "receita" ? 0 : barH)}
                  x2={x + barW + gap}
                  y2={y + (d.tipo === "receita" ? 0 : barH)}
                  stroke={T.border}
                  strokeWidth={1}
                  strokeDasharray="3 2"
                />
              )}
              <text
                x={x + barW / 2}
                y={labelBaseline}
                textAnchor="middle"
                fontSize={valSize}
                fontWeight={700}
                fill={color}
                fontFamily="Geist,sans-serif"
              >
                {d.tipo === "receita" ? "+" : d.tipo === "saldo" ? "" : "-"}
                {fmtK(d.tipo === "saldo" ? d.height : d.val)}
              </text>
              <text
                x={x + barW / 2}
                y={baseY + (compact ? 12 : 16)}
                textAnchor="middle"
                fontSize={nomeFs}
                fill={T.inkMid}
                fontFamily="Geist,sans-serif"
              >
                {shortNome}
              </text>
            </g>
          );
        })}
        <line x1={sidePad} y1={baseY} x2={sidePad + totalW} y2={baseY} stroke={T.border} strokeWidth={1} />
      </svg>
    </div>
  );
}

/**
 * Cascata no celular: uma linha por item (nome · barra flutuante · valor). Nomes ganham a largura que
 * precisam (reticências + tooltip nativo) em vez de dividir uma coluna de ~30px com 9 barras, e a escala
 * cobre também acumulados negativos (gasto maior que a receita).
 */
export function WaterfallRows({ rows, fmtK }) {
  if (!rows?.length) {
    return (
      <div style={{ ...G, fontSize:12, color:T.inkLight, padding:"20px 8px", textAlign:"center" }}>
        Sem dados de cascata para o mês de referência.
      </div>
    );
  }
  let running = 0;
  const spans = rows.map((item) => {
    let from;
    let to;
    if (item.tipo === "receita") { from = 0; to = item.val; }
    else if (item.tipo === "saldo") { from = 0; to = running; }
    else { from = running; to = running + item.val; }
    if (item.tipo !== "saldo") running += item.val;
    return { ...item, lo: Math.min(from, to), hi: Math.max(from, to) };
  });
  const lo = Math.min(0, ...spans.map((d) => d.lo));
  const hi = Math.max(1, ...spans.map((d) => d.hi));
  const range = hi - lo;
  const pct = (v) => ((v - lo) / range) * 100;
  const zeroAt = pct(0);
  return (
    <div data-testid="waterfall-rows" style={{ display:"flex", flexDirection:"column", gap:6 }}>
      {spans.map((d, i) => {
        const color = d.tipo === "receita" ? T.green : d.tipo === "saldo" ? (d.hi - d.lo === 0 || d.lo >= 0 ? T.blue : T.red) : T.red;
        const sign = d.tipo === "receita" ? "+" : d.tipo === "saldo" ? (d.lo < 0 ? "-" : "") : "-";
        const amount = d.tipo === "saldo" ? Math.abs(d.lo < 0 ? d.lo : d.hi) : d.val;
        return (
          <div key={`${d.nome}-${i}`} data-testid="waterfall-row" style={{ display:"grid", gridTemplateColumns:"minmax(72px,30%) 1fr auto", alignItems:"center", columnGap:10, minHeight:28 }}>
            <span title={d.nome} style={{ ...G, fontSize:12, color:T.inkMid, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", fontWeight: d.tipo === "despesa" ? 400 : 700 }}>{d.nome}</span>
            <div style={{ position:"relative", height:14, background:T.grayLight, borderRadius:7 }}>
              {lo < 0 && <div style={{ position:"absolute", top:-2, bottom:-2, left:`${zeroAt}%`, width:1, background:T.border }} />}
              <div style={{ position:"absolute", top:0, height:"100%", left:`${pct(d.lo)}%`, width:`${Math.max(((d.hi - d.lo) / range) * 100, 1.5)}%`, background:color, opacity:0.88, borderRadius:7 }} />
            </div>
            <span style={{ ...G, fontSize:11, fontWeight:700, color, minWidth:44, textAlign:"right" }}>{sign}{fmtK(amount)}</span>
          </div>
        );
      })}
    </div>
  );
}


/** Hover do donut isolado aqui — evita re-render da página inteira ao passar o mouse. */
function ComposicaoDonutSection({ compositionData, compact = false, fmtBase, desktopPieSize }) {
  const [activeKey, setActiveKey] = useState(null);
  const size = compact ? 140 : (desktopPieSize ?? 176);
  const totalComp = compositionData.reduce((s, c) => s + (Number(c.value) || 0), 0);
  let offset = 0;
  const arcs = totalComp > 0
    ? compositionData.map((entry, i) => {
        const fraction = (Number(entry.value) || 0) / totalComp;
        const arc = { key: `${entry.name}-${i}`, color: entry.color, fraction, offset };
        offset += fraction;
        return arc;
      })
    : [];
  const activeIndex = activeKey ? arcs.findIndex((a) => a.key === activeKey) : -1;
  const activeItem = activeIndex >= 0 ? compositionData[activeIndex] : null;
  const activePct = activeItem && totalComp > 0 ? Math.round(((Number(activeItem.value) || 0) / totalComp) * 100) : null;

  return (
    <div style={{ display:"grid", gridTemplateColumns:`${size}px 1fr`, gap:14, alignItems:"center" }}>
      <ModernDonut
        arcs={arcs}
        size={size}
        activeKey={activeKey}
        onActiveChange={setActiveKey}
        defaultLabel="Total"
        defaultValue={fmtBase(totalComp)}
        activeLabel={activeItem?.name ?? null}
        activeValue={activeItem ? fmtBase(activeItem.value) : null}
        activeSub={activePct !== null ? `${activePct}%` : null}
        activeColor={activeItem?.color ?? null}
        ariaLabel="Composição de despesas por categoria"
      />
      <div style={{ display:"flex", flexDirection:"column", gap:compact?4:5 }}>
        {compositionData.map((c, i) => {
          const key = `${c.name}-${i}`;
          const isActive = activeKey === key;
          const isDimmed = Boolean(activeKey && !isActive);
          return (
            <div key={key} onMouseEnter={() => setActiveKey(key)} onMouseLeave={() => setActiveKey(null)}
              style={{ display:"flex", alignItems:"center", gap:7, padding:compact?"4px 6px":"5px 8px",
                borderRadius:8, background:isActive?T.bg:"transparent", opacity:isDimmed?0.45:1,
                transition:"background 0.12s, opacity 0.16s", cursor:"pointer" }}>
              <div style={{ width:8, height:8, borderRadius:"50%", background:c.color, flexShrink:0, transform:isActive?"scale(1.2)":"scale(1)", transition:"transform 0.15s" }} />
              <span data-testid="composition-legend-name" style={{ ...G, fontSize: 11.5, fontWeight:isActive?700:500, color:isActive?T.ink:T.inkMid, flex:1 }}>{c.name}</span>
              <span style={{ ...G, ...NUM, fontSize: 11.5, fontWeight:700, color:T.ink }}>{fmtBase(c.value)}</span>
              <span style={{ ...G, ...NUM, fontSize: 11, color:T.inkGhost, minWidth:28, textAlign:"right" }}>
                {totalComp > 0 ? Math.round((Number(c.value) || 0)/totalComp*100) : 0}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Seletor de período (3m/6m/12m) do relatório. Componente de módulo, não da página: definido lá dentro,
 *  remontaria a cada render. Serve à tela normal e à tela sem cotação, onde ele decide o recorte do arquivo. */
function PeriodSelector({ compact = false, value, onChange }) {
  return (
    <div style={{ display:"flex", background:T.grayLight, borderRadius:10, padding:3, gap:2, flexShrink:0 }}>
      {["3m","6m","12m"].map(p => (
        <button key={p} type="button" aria-pressed={value===p} onClick={() => onChange(p)}
          style={{ ...G, padding:compact?"5px 11px":"6px 14px", borderRadius:7, border:"none",
            background:value===p ? T.surface : "transparent",
            color:value===p ? T.ink : T.inkMid,
            fontSize:12, fontWeight:700, cursor:"pointer",
            boxShadow:value===p ? T.sm : "none", transition:"all 0.15s" }}>
          {p}
        </button>
      ))}
    </div>
  );
}

/** Cores do "Exportar" por superfície: fundo claro (cabeçalho da página) ou o cabeçalho escuro do celular. */
const EXPORT_BUTTON_TONES = {
  light: { border:`1px solid ${T.border}`, background:T.surface, color:T.inkMid },
  dark: { border:"1px solid rgba(255,255,255,0.18)", background:"rgba(255,255,255,0.06)", color:"#fff" },
};

/** "Exportar": com nome no desktop, só o ícone (nome acessível) no celular. Uma regra só de habilitação e dica
 *  para todos os cabeçalhos. Componente de módulo, não da página: definido lá dentro, remontaria a cada render. */
function ExportButton({ compact = false, tone = "light", enabled, hint, onClick }) {
  return (
    <button
      type="button"
      aria-label={compact ? "Exportar" : undefined}
      disabled={!enabled}
      title={enabled ? undefined : hint}
      onClick={onClick}
      style={{ ...G, display:"flex", alignItems:"center", justifyContent:"center", gap:5, flexShrink:0,
        ...(compact ? { width:36, height:36, borderRadius:10 } : { padding:"7px 12px", borderRadius:8 }),
        ...EXPORT_BUTTON_TONES[tone], fontSize:11, fontWeight:600,
        cursor:enabled ? "pointer" : "not-allowed", opacity:enabled ? 1 : 0.5 }}>
      <Download size={compact ? 16 : 11} aria-hidden={compact ? "true" : undefined} />
      {compact ? null : " Exportar"}
    </button>
  );
}

/* ─── RELATÓRIOS PAGE ────────────────────────────────────── */
export function RelatoriosPage({
  onNav,
  isMobile = false,
  extraRecs = [],
  dataMode = "live",
  organizationId = null,
  /** Sobe a cada transação salva no app (#272): os relatórios são feitos delas. */
  transactionsRefreshToken = 0,
}) {
  const { today: orgToday } = useOrganizationToday(); // o recorte da exportação e das dívidas conta do hoje da organização
  const [periodo,     setPeriodo]     = useState("6m");
  const [relTab,      setRelTab]      = useState("resumo");
  const [selectedCat, setSelectedCat] = useState(null);
  const [scoreDetail, setScoreDetail] = useState(null);
  const [desktopChartH, setDesktopChartH] = useState(240);
  const [desktopCols,   setDesktopCols]   = useState(2);
  /** Séries recorrentes ativas — alimentam o card "Compromissos Fixos". */
  const [activeRecurringSeries, setActiveRecurringSeries] = useState([]);

  const PERIODO_N = { "3m":3, "6m":6, "12m":12 };
  const mockScoreData = useMemo(() => REL_MONTHLY.slice(-PERIODO_N[periodo]), [periodo]);
  const shouldUseRealData = shouldUseRealDataForMode(organizationId, dataMode);
  // Os relatórios são agregados pela API na moeda base da organização (#310).
  const money = useBaseCurrencyMoney(organizationId, { live: shouldUseRealData });
  const reportsData = useReportsData({
    organizationId,
    periodo,
    enabled: shouldUseRealData,
    refreshKey: transactionsRefreshToken,
  });
  // Orçamento vs realizado do mês corrente: mesma leitura da tela de Orçamentos.
  const budgetsData = useBudgetsData({
    organizationId,
    enabled: shouldUseRealData && !isMobile, // a seção só existe no desktop
    refreshKey: transactionsRefreshToken,
  });
  const budgetCats = shouldUseRealData ? (budgetsData.data?.cats || []) : [];
  const budgetTone = (p) => (p >= 100 ? [T.red, T.redLight] : p >= 75 ? [T.amber, T.amberLight] : [T.green, T.greenLight]);
  // "Exportar" abre o painel compartilhado com os lançamentos do período do relatório, de todas as contas
  // (fincla-api#526). Os gráficos não vão para o arquivo; os totais vêm do resumo do mesmo recorte.
  const canExport = shouldUseRealData && !!organizationId;
  const [exportScope, setExportScope] = useState(null);
  const exportParams = exportScope
    ? { organization_id: organizationId, date_start: exportScope.dateStart, date_end: exportScope.dateEnd }
    : null;
  const exportSummary = useExportSummary(exportParams);
  /* O painel é o mesmo nos dois layouts (no celular ele mesmo vira tela cheia abaixo de 700 px, #527). É um
     elemento, não um componente definido aqui dentro: componente aninhado remontaria a cada render e perderia
     o formato escolhido e o foco. Vale também para a tela sem cotação (BUG-01 dos smokes): os gráficos
     somem, mas a exportação continua, com "indisponível" e o Resultado de cada moeda. */
  const exportUnavailableHint = "Disponível com os dados da sua organização";
  const openExport = () => {
    const scope = reportsExportScope(periodo, orgToday);
    if (scope) setExportScope(scope);
  };
  // "Dívidas no período": o MESMO recorte dos gráficos (do 1º dia do mês mais antigo ao último do mês atual).
  const debtsPeriod = useMemo(() => {
    const scope = reportsExportScope(periodo, orgToday);
    return scope ? { start: scope.dateStart, end: scope.dateEnd } : { start: null, end: null };
  }, [periodo, orgToday]);
  const debtPaidSplit = (
    <DebtPaidSplitCard organizationId={organizationId} start={debtsPeriod.start} end={debtsPeriod.end}
      enabled={shouldUseRealData && !!organizationId && Boolean(debtsPeriod.start)} narrow={isMobile} />
  );
  const choosePeriod = (p) => { setPeriodo(p); setScoreDetail(null); };
  const exportPanel = exportScope && exportParams ? (
    <ExportPanel
      title={exportScope.title}
      filePrefix={exportScope.filePrefix}
      filtersText={exportScope.filtersText}
      filterParams={exportParams}
      summary={exportSummary.data}
      summaryError={exportSummary.error}
      onClose={() => setExportScope(null)}
    />
  ) : null;
  const activeData = shouldUseRealData ? reportsData.monthlyData : (dataMode === "mock" ? mockScoreData : []);
  const scoreData = activeData;
  const activeDrift = shouldUseRealData
    ? reportsData.driftData
    : (dataMode === "mock" ? REL_DRIFT.slice(-PERIODO_N[periodo]) : []);
  const driftColors = shouldUseRealData
    ? reportsData.driftColors
    : (dataMode === "mock" ? DRIFT_COLORS : {});
  /** Isolar só vale enquanto a categoria existir na resposta atual: trocar o
   *  período muda a lista de categorias, e um selectedCat órfão deixaria o
   *  gráfico vazio (dataKey que não casa com campo nenhum das linhas). */
  const isolatedCat = selectedCat && driftColors[selectedCat] ? selectedCat : null;
  const compositionData = shouldUseRealData
    ? reportsData.compositionData
    : (dataMode === "mock" ? REL_COMPOSICAO : []);
  const compositionWindowLabel = shouldUseRealData
    ? reportsData.compositionWindowLabel
    : (dataMode === "mock" ? "Mar'26" : "");
  const waterfallRows = shouldUseRealData
    ? reportsData.waterfallRows
    : (dataMode === "mock" ? REL_WATERFALL : []);
  const velocityDaily = shouldUseRealData
    ? reportsData.velocityDaily
    : (dataMode === "mock" ? REL_DAILY : []);

  /** Categoria isolada que sumiu da resposta: limpa a seleção para o card não
   *  ficar preso num destaque sem chip aceso. */
  useEffect(() => {
    if (!selectedCat) return;
    if (Object.keys(driftColors).length === 0) return;
    if (!driftColors[selectedCat]) setSelectedCat(null);
  }, [selectedCat, driftColors]);

  useEffect(() => {
    if (isMobile) return;
    const sync = () => {
      const { h, cols } = getDesktopLayout();
      setDesktopChartH(h);
      setDesktopCols(cols);
    };
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [isMobile]);

  /** Carrega séries ativas para o card "Compromissos Fixos". */
  useEffect(() => {
    if (!shouldUseRealData || !organizationId) {
      setActiveRecurringSeries([]);
      return undefined;
    }
    let cancelled = false;
    listRecurringSeries(organizationId, { isActive: true })
      .then((res) => { if (!cancelled) setActiveRecurringSeries(res.series || []); })
      .catch(() => { if (!cancelled) setActiveRecurringSeries([]); });
    return () => { cancelled = true; };
  }, [shouldUseRealData, organizationId]);

  const financialKpis = useMemo(() => buildReportKpis(activeData), [activeData]);
  const scoreKpis = useMemo(() => {
    if (scoreData.length === 0) {
      return { avgScore: 0, bestScore: 0, worstScore: 0 };
    }
    const scores = scoreData.map((m) =>
      typeof m.score === "number" && Number.isFinite(m.score) ? m.score : 0,
    );
    const avgScore = Math.round(scores.reduce((s, v) => s + v, 0) / scores.length);
    const bestScore = Math.max(...scores);
    const worstScore = Math.min(...scores);
    return { avgScore, bestScore, worstScore };
  }, [scoreData]);
  const kpis = { ...financialKpis, ...scoreKpis };
  const kpiRefLabel = compositionWindowLabel || kpis.last?.mes || periodo;
  const expensePctOfIncome = kpis.totalR > 0
    ? Math.round(kpis.totalG / kpis.totalR * 100)
    : 0;

  /** Agrega despesas recorrentes ativas por categoria + total + share vs gasto médio. */
  const compromissosFixos = useMemo(() => {
    const expenseSeries = activeRecurringSeries.filter((s) => s.type === "expense");
    const totalMonthly = expenseSeries.reduce(
      (sum, s) => sum + (Number.parseFloat(s.value) || 0),
      0,
    );
    const byCategory = new Map();
    for (const s of expenseSeries) {
      const cat = s.category || "Sem categoria";
      const val = Number.parseFloat(s.value) || 0;
      byCategory.set(cat, (byCategory.get(cat) || 0) + val);
    }
    const categories = Array.from(byCategory.entries())
      .map(([name, val]) => ({ name, val, pct: totalMonthly > 0 ? (val / totalMonthly) * 100 : 0 }))
      .sort((a, b) => b.val - a.val);
    const monthlyAvgExpense = kpis.totalG && scoreData.length > 0 ? kpis.totalG / scoreData.length : 0;
    // Só mostra "X% do gasto médio" quando o gasto médio é compatível com o total comprometido
    // (≥ 1.5x). Senão a fração explode (ex: gasto médio R$ 1, comprometido R$ 290 → 29000%).
    const rawShare = monthlyAvgExpense > 0 ? (totalMonthly / monthlyAvgExpense) * 100 : null;
    const shareOfAvgExpense = rawShare != null && monthlyAvgExpense >= totalMonthly / 1.5 && rawShare <= 100
      ? rawShare
      : null;
    return {
      totalMonthly,
      activeCount: expenseSeries.length,
      categories,
      shareOfAvgExpense,
    };
  }, [activeRecurringSeries, kpis.totalG, scoreData.length]);

  const velocityInsightPct = useMemo(
    () => (shouldUseRealData ? velocityPressureVsIdealAtDay(velocityDaily) : null),
    [shouldUseRealData, velocityDaily],
  );

  const cascadeTopShare = useMemo(() => {
    if (!waterfallRows.length) return null;
    const rec = waterfallRows.find((r) => r.tipo === "receita");
    const inc = Number(rec?.val) || 0;
    if (inc <= 0) return null;
    const top2 = waterfallRows.filter((r) => r.tipo === "despesa").slice(0, 2);
    if (!top2.length) return null;
    const sum = top2.reduce((s, r) => s + Math.abs(Number(r.val) || 0), 0);
    return {
      pct: Math.round((sum / inc) * 100),
      names: top2.map((r) => r.nome).join(" + "),
    };
  }, [waterfallRows]);

  /** Com dados reais: o cálculo, ou `null` (sem insight). Nunca a cópia de demonstração. */
  const velocityInsightHtml = useMemo(() => {
    if (!shouldUseRealData) return VELOCITY_DEMO_INSIGHT;
    if (velocityInsightPct != null) {
      const abs = Math.abs(velocityInsightPct);
      const cmp =
        velocityInsightPct > 0
          ? `${abs}% acima do ritmo ideal`
          : velocityInsightPct < 0
            ? `${abs}% abaixo do ritmo ideal`
            : "alinhado ao ritmo ideal";
      return `Nos primeiros dias do mês, o gasto acumulado ficou <strong>${cmp}</strong> em relação a um ritmo linear até o total de despesas do mês. Distribuir compras ao longo do período ajuda na aderência ao orçamento.`;
    }
    return null;
  }, [shouldUseRealData, velocityInsightPct]);

  /** Com dados reais: o cálculo, ou `null` (sem insight). Nunca a cópia de demonstração. */
  const cascadeInsightHtml = useMemo(() => {
    if (!shouldUseRealData) return CASCADE_DEMO_INSIGHT;
    if (cascadeTopShare) {
      return `<strong>${cascadeTopShare.names}</strong> ≈ <strong>${cascadeTopShare.pct}% da receita</strong> no mês de referência. Ajuste categorias com maior peso para melhorar o saldo final.`;
    }
    return null;
  }, [shouldUseRealData, cascadeTopShare]);

  const rec0 = extraRecs && extraRecs[0];
  if (dataMode === "empty") {
    const fmtR = (v) => (money.currency ? formatMoney(Math.abs(v), money.currency) : UNKNOWN_MONEY);
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
        <PageTitle sans="Relatórios &" serif="Análises"/>
        {rec0 ? (
          <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:16, padding:"28px 28px" }}>
            <div style={{ ...G, fontSize:11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:16 }}>Projeção mensal — baseada na receita registrada</div>
            <div style={{ display:"grid", gridTemplateColumns:isMobile?"1fr 1fr":"repeat(3,1fr)", gap:12, marginBottom:20 }}>
              {[
                { label:"Receita projetada", val:fmtR(rec0.val), color:T.green, sub:`Todo dia ${rec0.dia} · ${rec0.valorTipo==="estimado"?"≈ estimado":"valor fixo"}` },
                { label:"Despesas",          val:money.fmtAbs(0), color:T.inkLight, sub:"Nenhuma registrada" },
                { label:"Saldo projetado",   val:fmtR(rec0.val), color:T.green,   sub:"Sem despesas lançadas" },
              ].map((k,i)=>(
                <div key={i} style={{ background:T.bg, borderRadius:12, padding:"14px 16px" }}>
                  <div style={{ ...G, fontSize:11, color:T.inkLight, marginBottom:6 }}>{k.label}</div>
                  <div style={{ ...G, ...NUM, fontSize:22, fontWeight:800, color:k.color }}>{k.val}</div>
                  <div style={{ ...G, fontSize:11, color:T.inkLight, marginTop:4 }}>{k.sub}</div>
                </div>
              ))}
            </div>
            <div style={{ ...G, fontSize:13, color:T.inkMid, lineHeight:1.7, paddingTop:16, borderTop:`1px solid ${T.border}` }}>
              Os gráficos e análises completas aparecem após as primeiras transações. Registre uma despesa para começar.
            </div>
            <button onClick={()=>onNav("_nova_transacao")}
              style={{ ...G, marginTop:14, background:T.ink, color:"#fff", border:"none", borderRadius:11, padding:"10px 20px", fontSize:13, fontWeight:700, cursor:"pointer" }}>
              + Registrar primeira transação
            </button>
          </div>
        ) : (
          <EmptyState icon="📈" title="Sem dados para exibir"
            sub="Os relatórios aparecem após as primeiras transações. Registre uma para começar."
            cta="+ Nova transação" onCta={()=>onNav("_nova_transacao")} />
        )}
      </div>
    );
  }

  if (shouldUseRealData && reportsData.isLoading && !reportsData.hasRealData) {
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
        <PageTitle sans="Meus" serif="Relatórios" />
        <div style={{ ...G, fontSize:14, color:T.inkMid, background:T.surface, border:`1px solid ${T.border}`, borderRadius:16, padding:"28px 24px" }}>
          Carregando relatórios...
        </div>
      </div>
    );
  }

  if (shouldUseRealData && reportsData.error && !reportsData.hasRealData) {
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
        <PageTitle sans="Meus" serif="Relatórios" />
        <div style={{ ...G, fontSize:14, color:T.red, background:T.redLight, border:`1px solid ${T.red}22`, borderRadius:16, padding:"28px 24px" }}>
          {reportsData.error}
        </div>
      </div>
    );
  }

  /* A organização tem contas em mais de uma moeda e faltou cotação: o backend
     devolveu os totais como `null` de propósito, em vez de somar euro com real.
     Esta tela inteira é feita de somas e percentuais desses totais — desenhar os
     gráficos com `Number(null)` afirmaria um período de receita e gasto zero.
     Então ela mostra o que REALMENTE há: a quebra por moeda, que não depende de
     cotação nenhuma. */
  if (shouldUseRealData && reportsData.currencyUnavailable) {
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:12 }}>
          <PageTitle sans="Relatórios &" serif="Análises"/>
          {/* O período continua escolhível aqui: sem ele a pessoa ficaria presa no período que perdeu a cotação, e
              é ele que decide o recorte do arquivo (G3-D-01). */}
          <div style={{ display:"flex", alignItems:"center", gap:isMobile ? 8 : 10 }}>
            <PeriodSelector compact={isMobile} value={periodo} onChange={choosePeriod} />
            <ExportButton compact={isMobile} enabled={canExport} hint={exportUnavailableHint} onClick={openExport} />
          </div>
        </div>
        {exportPanel}
        <div style={{ ...G, background:T.surface, border:`1px solid ${T.border}`, borderRadius:16, padding:"24px" }}>
          <div style={{ ...G, fontSize:14, fontWeight:700, color:T.ink, marginBottom:6 }}>
            Não foi possível converter para uma moeda só
          </div>
          <div style={{ ...G, fontSize:13, color:T.inkMid, marginBottom:16 }}>
            {reportsData.currencyUnavailable}
          </div>
          {reportsData.byCurrency.length ? (
            <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
              {reportsData.byCurrency.map((f) => (
                <div key={f.currency} style={{ display:"flex", justifyContent:"space-between", gap:12, fontSize:13 }}>
                  <span style={{ ...G, fontWeight:700, color:T.inkMid }}>{f.currency}</span>
                  <span style={{ ...G, color:T.green }}>+{formatMoney(f.income, f.currency)}</span>
                  <span style={{ ...G, color:T.red }}>−{formatMoney(f.expenses, f.currency)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (shouldUseRealData && !reportsData.hasRealData) {
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
        <PageTitle sans="Relatórios &" serif="Análises"/>
        <EmptyState icon="📈" title="Sem dados para exibir"
          sub="Os relatórios aparecem após as primeiras transações. Registre uma para começar."
          cta="+ Nova transação" onCta={()=>onNav("_nova_transacao")} />
      </div>
    );
  }

  /* Casas da moeda pelo registro, sempre completas: "US$ 2.499,60", nunca "US$ 2.499,6" (fincla-api#534). */
  const fmtBase = (v) => {
    if (!money.currency) return UNKNOWN_MONEY;
    const n = Number(v);
    if (!Number.isFinite(n)) return `${money.symbol}\u00a0—`;
    return formatMoney(Math.abs(n), money.currency);
  };
  const fmtK = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return "0";
    const a = Math.abs(n);
    return a >= 1000 ? (a / 1000).toFixed(1) + "k" : String(a);
  };

  /** Tick do eixo de categorias: com uma categoria isolada o eixo desce para a
   *  casa das centenas, faixa em que fmtK imprimiria a dízima do valor cru. */
  const fmtDriftTick = (v) => {
    const n = Math.abs(Number(v));
    if (!Number.isFinite(n)) return "0";
    return n >= 1000 ? fmtK(n) : String(Math.round(n * 10) / 10);
  };

  /* ── Reusable UI atoms ───────────────────────────────────── */
  const CustomTip = ({ active, payload, label, fmt=fmtBase }) => {
    if (!active||!payload?.length) return null;
    return (
      <div style={{ ...G, background:T.ink, borderRadius:10, padding:"8px 12px", boxShadow:T.dark }}>
        <div style={{ fontSize: 11, color:"rgba(255,255,255,0.55)", marginBottom:5 }}>{label}</div>
        {payload.map((p,i) => (
          <div key={i} style={{ display:"flex", alignItems:"center", gap:6, marginBottom:i<payload.length-1?3:0 }}>
            <div style={{ width:6, height:6, borderRadius:2, background:p.color||p.stroke, flexShrink:0 }} />
            <span style={{ fontSize:11, color:"rgba(255,255,255,0.7)" }}>{p.name||p.dataKey}</span>
            <span style={{ fontSize:11, fontWeight:700, color:"#fff", marginLeft:"auto", fontVariantNumeric:"tabular-nums" }}>{fmt(p.value)}</span>
          </div>
        ))}
      </div>
    );
  };

  const InsightChip = ({ color=T.blue, icon, text }) => (
    <div style={{ display:"flex", alignItems:"flex-start", gap:8,
      background:color+"18", border:`1px solid ${color}28`, borderRadius:10, padding:"9px 12px" }}>
      <span style={{ fontSize:14, flexShrink:0, marginTop:1 }}>{icon}</span>
      <span style={{ ...G, fontSize:11, color:T.ink, lineHeight:1.6 }}
        dangerouslySetInnerHTML={{ __html:text }} />
    </div>
  );

  const Section = ({ title, serifWord, insight, children, style }) => (
    <div style={{
      background:T.surface, border:`1px solid ${T.border}`, borderRadius:16, overflow:"hidden",
      display:"flex", flexDirection:"column", height:"100%", minHeight:0,
      ...style,
    }}>
      <div style={{ padding:"16px 20px 14px", borderBottom:`1px solid ${T.border}`, background:T.bg, flexShrink:0 }}>
        <div style={{ ...G, fontSize:15, fontWeight:800, color:T.ink, marginBottom:insight?10:0 }}>
          {title} <span style={{ ...S, fontWeight:400, fontSize:15 }}>{serifWord}</span>
        </div>
        {insight && <InsightChip {...insight} />}
      </div>
      <div style={{
        padding:"16px 20px", flex:1, display:"flex", flexDirection:"column", minHeight:0, gap:0,
      }}>
        {children}
      </div>
    </div>
  );

  /* ── Charts (data-driven, shared mobile+desktop) ─────────── */
  const ReceitaGastoChart = ({ height=200 }) => (
    <ResponsiveContainer width="100%" height={height}>
      <ReBarChart data={activeData} margin={{ top:4, right:4, left:-22, bottom:0 }} barGap={2} barCategoryGap="32%">
        <CartesianGrid strokeDasharray="3 3" stroke={T.border} vertical={false} />
        <XAxis dataKey="mes" tick={{ ...G, fontSize: 11, fill:T.inkLight }} axisLine={false} tickLine={false} />
        <YAxis tick={{ ...G, fontSize: 11, fill:T.inkLight }} axisLine={false} tickLine={false} tickFormatter={v=>fmtK(v)} />
        <Tooltip content={<CustomTip />} />
        <Bar dataKey="receita" name="Receita" fill={T.green} fillOpacity={0.85} radius={[3,3,0,0]} maxBarSize={22} />
        <Bar dataKey="gasto"   name="Gasto"   fill={T.red}   fillOpacity={0.85} radius={[3,3,0,0]} maxBarSize={22} />
      </ReBarChart>
    </ResponsiveContainer>
  );

  const VelocidadeChart = ({ height=170, data: velocitySeries }) => {
    const series = velocitySeries?.length ? velocitySeries : [];
    if (!series.length) {
      return (
        <div style={{ ...G, fontSize:12, color:T.inkLight, padding:"20px 8px", textAlign:"center", minHeight:height }}>
          Sem série diária de gastos para o mês (ou ainda a carregar).
        </div>
      );
    }
    return (
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={series} margin={{ top:8, right:4, left:-22, bottom:0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={T.border} vertical={false} />
          <XAxis dataKey="dia" tick={{ ...G, fontSize: 11, fill:T.inkLight }} axisLine={false} tickLine={false} />
          <YAxis tick={{ ...G, fontSize: 11, fill:T.inkLight }} axisLine={false} tickLine={false} tickFormatter={v=>fmtK(v)} />
          <Tooltip content={<CustomTip />} />
          <Area dataKey="ideal" name="Ritmo ideal" type="monotone" fill={T.blueLight} stroke={T.blue}
            strokeWidth={1.5} strokeDasharray="5 3" dot={false} fillOpacity={0.35} />
          <Area dataKey="real"  name="Gasto real"  type="monotone" fill={T.red+"20"}  stroke={T.red}
            strokeWidth={2.5} dot={false} fillOpacity={0.45} />
        </ComposedChart>
      </ResponsiveContainer>
    );
  };

  const DriftChart = ({ height=190 }) => (
    <div data-testid="reports-drift-chart" style={{ width:"100%", height }}>
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={activeDrift} margin={{ top:8, right:4, left:-22, bottom:0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={T.border} vertical={false} />
          <XAxis dataKey="mes" tick={{ ...G, fontSize: 11, fill:T.inkLight }} axisLine={false} tickLine={false} />
          <YAxis tick={{ ...G, fontSize: 11, fill:T.inkLight }} axisLine={false} tickLine={false}
            tickFormatter={v=>fmtDriftTick(v)} />
          <Tooltip content={<CustomTip />} />
          {/* Isolar = mostrar só a categoria, sem empilhar: no stack a linha fica na
              posição acumulada e o eixo continua na escala do total, o que faz uma
              categoria de R$ 100 parecer um gasto de R$ 34 mil. */}
          {isolatedCat ? (
            <Area key={isolatedCat} type="monotone" dataKey={isolatedCat}
              stroke={driftColors[isolatedCat]} fill={driftColors[isolatedCat]}
              fillOpacity={0.3} strokeWidth={2} />
          ) : (
            Object.entries(driftColors).map(([cat,color]) => (
              <Area key={cat} type="monotone" dataKey={cat} stackId="1"
                stroke={color} fill={color} fillOpacity={0.72} strokeWidth={0} />
            ))
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );

  const ScoreChart = ({ height=155 }) => (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={scoreData} margin={{ top:8, right:4, left:-22, bottom:0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={T.border} vertical={false} />
        <XAxis dataKey="mes" tick={{ ...G, fontSize: 11, fill:T.inkLight }} axisLine={false} tickLine={false} />
        <YAxis domain={[0,100]} tick={{ ...G, fontSize: 11, fill:T.inkLight }} axisLine={false} tickLine={false} tickFormatter={v=>v+"%"} />
        <Tooltip content={<CustomTip fmt={v=>v+"%"} />} />
        <ReferenceLine y={80} stroke={T.green} strokeDasharray="4 3" strokeWidth={1.5} />
        <Bar dataKey="score" name="Score" radius={[4,4,0,0]} maxBarSize={32}
          onClick={(d) => setScoreDetail(scoreDetail?.mes===d.mes ? null : d)}>
          {scoreData.map((entry,i) => (
            <Cell key={i}
              fill={entry.score>=80?T.green:entry.score>=65?T.amber:T.red}
              fillOpacity={scoreDetail?.mes===entry.mes ? 1 : entry.current ? 1 : 0.6}
              stroke={scoreDetail?.mes===entry.mes ? T.ink : "none"} strokeWidth={2} />
          ))}
        </Bar>
        <Line dataKey="score" name="Tendência" type="monotone" stroke={T.inkGhost}
          strokeWidth={1.5} dot={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );

  const CatLegend = ({ compact=false }) => (
    <div style={{ display:"flex", gap:compact?5:7, flexWrap:"wrap" }}>
      {Object.entries(driftColors).map(([cat,color]) => (
        <button key={cat} onClick={() => setSelectedCat(selectedCat===cat ? null : cat)}
          style={{ display:"flex", alignItems:"center", gap:5, padding:compact?"4px 9px":"5px 11px",
            borderRadius:20, border:`1.5px solid ${selectedCat===cat ? color : T.border}`,
            background:selectedCat===cat ? color+"18" : T.surface,
            cursor:"pointer", transition:"all 0.15s" }}>
          <div style={{ width:7, height:7, borderRadius:2, background:color, flexShrink:0,
            opacity:selectedCat&&selectedCat!==cat ? 0.3 : 1 }} />
          <span style={{ ...G, fontSize: 11, fontWeight:selectedCat===cat?700:400,
            color:selectedCat===cat ? color : T.inkMid }}>{cat}</span>
        </button>
      ))}
      {/* Ação, não categoria: a pílula com borda no meio da fileira de chips era
          lida como mais uma tag. Botão de texto, como o "✕ Limpar seleção" das
          Recorrências — sem divisor, que ficaria pendurado quando a fileira
          quebra a linha e o botão cai sozinho na de baixo. */}
      {isolatedCat && (
        <button onClick={() => setSelectedCat(null)}
          aria-label="Limpar categoria em destaque"
          style={{ ...G, display:"flex", alignItems:"center", gap:4, fontSize: 11, fontWeight:600,
            color:T.purple, background:"none", border:"none",
            padding:"4px 8px", marginLeft:2, cursor:"pointer" }}>
          <X size={11} strokeWidth={2.5} /> Limpar
        </button>
      )}
    </div>
  );

  const ScoreDetailCard = () => {
    if (!scoreDetail) return null;
    const saldo = scoreDetail.receita - scoreDetail.gasto;
    const taxa  = scoreDetail.receita > 0 ? Math.round(saldo/scoreDetail.receita*100) : 0;
    const sColor = scoreDetail.score>=80?T.green:scoreDetail.score>=65?T.amber:T.red;
    return (
      <div style={{ background:T.bg, border:`1.5px solid ${sColor}40`, borderRadius:12, padding:"14px 16px" }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:10 }}>
          <div style={{ ...G, fontSize:13, fontWeight:700, color:T.ink }}>{scoreDetail.mes}</div>
          <button onClick={() => setScoreDetail(null)} style={{ background:"none", border:"none", cursor:"pointer", padding:2 }}>
            <X size={13} color={T.inkLight} />
          </button>
        </div>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:8 }}>
          {[
            { label:"Score",    val:scoreDetail.score+"/100", color:sColor },
            { label:"Receita",  val:fmtBase(scoreDetail.receita), color:T.green },
            { label:"Gasto",    val:fmtBase(scoreDetail.gasto),   color:T.red },
            { label:"Poupança", val:taxa+"%",                     color:T.blue },
          ].map((k,i) => (
            <div key={i}>
              <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.07em", marginBottom:3 }}>{k.label}</div>
              <div style={{ ...G, ...NUM, fontSize:13, fontWeight:800, color:k.color }}>{k.val}</div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const VelocLegend = () => (
    <div style={{ display:"flex", gap:14, marginTop:8 }}>
      {[["─ ─","Ritmo ideal",T.blue],["───","Gasto real",T.red]].map(([dash,label,color]) => (
        <div key={label} style={{ display:"flex", alignItems:"center", gap:5 }}>
          <span style={{ ...G, fontSize:11, color, fontWeight:700 }}>{dash}</span>
          <span style={{ ...G, fontSize: 11, color:T.inkLight }}>{label}</span>
        </div>
      ))}
    </div>
  );

  /* ══════════════════════════════════════════════════════════
     MOBILE — Native app layout
  ══════════════════════════════════════════════════════════ */
  const TABS_REL = [
    { id:"resumo",     icon:"📊", label:"Resumo"     },
    { id:"fluxo",      icon:"💸", label:"Fluxo"      },
    { id:"categorias", icon:"📂", label:"Categorias" },
    { id:"score",      icon:"🎯", label:"Score"      },
    { id:"composicao", icon:"🥧", label:"Composição" },
  ];


  if (isMobile) {
    const saldoPositivo = kpis.saldo >= 0;
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:0, paddingBottom:40 }}>
        <style>{`
          @keyframes relIn { from{opacity:0;transform:translateY(10px)} to{opacity:1;transform:translateY(0)} }
          @keyframes relFade { from{opacity:0} to{opacity:1} }
        `}</style>

        {/* ── Dark hero ── */}
        <div style={{ background:T.darkBg, borderRadius:20, padding:"18px 18px 16px", marginBottom:16, position:"relative", overflow:"hidden" }}>
          <div style={{ position:"absolute", top:-30, right:-30, width:140, height:140, borderRadius:"50%",
            background: saldoPositivo?"rgba(5,150,105,0.12)":"rgba(220,38,38,0.12)", pointerEvents:"none" }} />
          {/* Title row */}
          <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between", marginBottom:16 }}>
            <div>
              <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.darkMuted, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:2 }}>Meus</div>
              <div style={{ ...S, fontSize:22, fontStyle:"italic", color:"#fff", lineHeight:1.1 }}>Relatórios</div>
            </div>
            {/* Ações do cabeçalho no celular: período e Exportar (ícone com nome acessível, como a barra do cartão). */}
            <div style={{ display:"flex", alignItems:"center", gap:8, flexShrink:0 }}>
              <PeriodSelector compact value={periodo} onChange={choosePeriod} />
              <ExportButton compact tone="dark" enabled={canExport} hint={exportUnavailableHint} onClick={openExport} />
            </div>
          </div>
          {/* Saldo hero */}
          <div style={{ marginBottom:14 }}>
            <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.darkMuted, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:4 }}>
              Saldo · {kpiRefLabel}
            </div>
            <div style={{ display:"flex", alignItems:"baseline", gap:6, flexWrap:"wrap" }}>
              <span style={{ ...M_MONO, ...NUM, fontSize:26, fontWeight:800, letterSpacing:"-0.02em",
                color: saldoPositivo ? "#86EFAC" : "#FCA5A5" }}>
                {saldoPositivo?"+":"−"}{fmtBase(kpis.saldo)}
              </span>
              <span style={{ ...G, fontSize:12, color:T.darkMuted }}>
                {kpis.taxa}% guardado
              </span>
            </div>
          </div>
          {/* Mini KPI row */}
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", borderTop:"1px solid rgba(255,255,255,0.07)", paddingTop:12 }}>
            {[
              { label:"Receita",    val:fmtBase(kpis.totalR), color:"#86EFAC" },
              { label:"Gasto",      val:fmtBase(kpis.totalG), color:"#FCA5A5" },
              { label:"Score médio",val:`${kpis.avgScore}/100`,
                color:kpis.avgScore>=80?"#86EFAC":kpis.avgScore>=65?"#FCD34D":"#FCA5A5" },
            ].map((k,i) => (
              <div key={i} style={{ paddingLeft:i>0?12:0, borderLeft:i>0?"1px solid rgba(255,255,255,0.07)":"none" }}>
                <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.darkMuted, textTransform:"uppercase", letterSpacing:"0.07em", marginBottom:2 }}>{k.label}</div>
                <div style={{ ...G, ...NUM, fontSize:12, fontWeight:700, color:k.color }}>{k.val}</div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Tab strip (horizontally scrollable) ── */}
        <div style={{ display:"flex", gap:6, overflowX:"auto", paddingBottom:6, marginBottom:14, scrollbarWidth:"none" }}>
          {TABS_REL.map(tab => (
            <button key={tab.id} onClick={() => setRelTab(tab.id)}
              style={{ ...G, display:"flex", alignItems:"center", gap:6, padding:"8px 16px",
                borderRadius:22, border:`1.5px solid ${relTab===tab.id ? T.ink : T.border}`,
                background:relTab===tab.id ? T.ink : T.surface,
                color:relTab===tab.id ? "#fff" : T.inkMid,
                fontSize:12, fontWeight:700, cursor:"pointer", flexShrink:0, transition:"all 0.15s" }}>
              <span style={{ fontSize:13 }}>{tab.icon}</span>{tab.label}
            </button>
          ))}
        </div>

        {/* ── Tab content ── */}
        <div key={relTab+periodo} style={{ display:"flex", flexDirection:"column", gap:12, animation:"relIn 0.22s ease-out" }}>

          {/* RESUMO */}
          {relTab==="resumo" && (<>
            {debtPaidSplit}
            <InsightChip
              color={saldoPositivo?T.green:T.red} icon="💡"
              text={`Último mês (<strong>${kpiRefLabel}</strong>): ${saldoPositivo?"saldo positivo":"saldo negativo"} <strong>${fmtBase(Math.abs(kpis.saldo))}</strong> (${kpis.taxa}% da receita). Acumulado em <strong>${periodo}</strong>: <strong>${fmtBase(Math.abs(kpis.periodSaldo))}</strong> (${kpis.periodTaxa}% da receita do período). Score médio: <strong>${kpis.avgScore}/100</strong>.`}
            />
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 16px 12px" }}>
              <div style={{ ...G, fontSize:12, fontWeight:700, color:T.ink, marginBottom:12 }}>Receita vs Gasto</div>
              <ReceitaGastoChart height={170} />
              <div style={{ display:"flex", gap:12, marginTop:8, justifyContent:"center" }}>
                {[["Receita",T.green],["Gasto",T.red]].map(([label,color]) => (
                  <div key={label} style={{ display:"flex", alignItems:"center", gap:5 }}>
                    <div style={{ width:9, height:9, borderRadius:2, background:color }} />
                    <span style={{ ...G, fontSize: 11, color:T.inkLight }}>{label}</span>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 16px 12px" }}>
              <div style={{ ...G, fontSize:12, fontWeight:700, color:T.ink, marginBottom:4 }}>
                Cascata{compositionWindowLabel ? ` · ${compositionWindowLabel}` : ""}
              </div>
              <div style={{ ...G, fontSize: 11, color:T.inkLight, marginBottom:12 }}>Breakdown de onde foi cada real</div>
              <WaterfallRows rows={waterfallRows} fmtK={fmtK} />
            </div>
          </>)}

          {/* FLUXO */}
          {relTab==="fluxo" && (<>
            {velocityInsightHtml && <InsightChip color={T.red} icon="⚡" text={velocityInsightHtml} />}
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 16px 12px" }}>
              <div style={{ ...G, fontSize:12, fontWeight:700, color:T.ink, marginBottom:3 }}>
                Velocidade de gasto{compositionWindowLabel ? ` · ${compositionWindowLabel}` : ""}
              </div>
              <div style={{ ...G, fontSize: 11, color:T.inkLight, marginBottom:12 }}>Gasto real acumulado vs ritmo ideal diário</div>
              <VelocidadeChart height={155} data={velocityDaily} />
              <VelocLegend />
            </div>
          </>)}

          {/* CATEGORIAS */}
          {relTab==="categorias" && (<>
            <InsightChip
              color={T.purple} icon="📊"
              text={isolatedCat
                ? `<strong>${isolatedCat}</strong> em destaque. Toque novamente para ver todas.`
                : `${shouldUseRealData ? "" : `${DRIFT_DEMO_INSIGHT_MOBILE} `}Toque em uma categoria para isolar.`}
            />
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 16px 12px" }}>
              <div style={{ ...G, fontSize:12, fontWeight:700, color:T.ink, marginBottom:12 }}>Evolução por categoria</div>
              <CatLegend compact />
              <div style={{ marginTop:12 }}><DriftChart height={170} /></div>
            </div>
          </>)}

          {/* SCORE */}
          {relTab==="score" && (<>
            <InsightChip
              color={kpis.avgScore>=80?T.green:kpis.avgScore>=65?T.amber:T.red} icon="🏆"
              text={`Score médio em ${periodo}: <strong>${kpis.avgScore}/100</strong>. Melhor mês: <strong>${kpis.bestScore}</strong> · Pior: <strong>${kpis.worstScore}</strong>. Toque em uma barra para detalhar.`}
            />
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 16px 12px" }}>
              <div style={{ ...G, fontSize:12, fontWeight:700, color:T.ink, marginBottom:3 }}>Score de aderência</div>
              <div style={{ ...G, fontSize: 11, color:T.inkLight, marginBottom:12 }}>Linha verde = meta 80%</div>
              <ScoreChart height={155} />
              {scoreDetail && <div style={{ marginTop:12 }}><ScoreDetailCard /></div>}
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:8 }}>
              {scoreData.map(m => {
                const sC = m.score>=80?T.green:m.score>=65?T.amber:T.red;
                return (
                  <button key={m.mes} onClick={() => setScoreDetail(scoreDetail?.mes===m.mes ? null : m)}
                    style={{ background:m.score>=80?T.greenLight:m.score>=65?T.amberLight:T.redLight,
                      borderRadius:10, padding:"9px 10px", textAlign:"left",
                      border:`1.5px solid ${scoreDetail?.mes===m.mes ? sC : "transparent"}`,
                      cursor:"pointer", transition:"border-color 0.15s" }}>
                    <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid }}>{m.mes}</div>
                    <div style={{ ...G, ...NUM, fontSize:16, fontWeight:800, color:sC }}>{m.score}</div>
                  </button>
                );
              })}
            </div>
          </>)}

          {/* COMPOSIÇÃO */}
          {relTab==="composicao" && (<>
            {/* Cópia de DEMONSTRAÇÃO, com números inventados: só fora dos dados reais.
                Com dados reais não há este cálculo — o insight some (#315). */}
            {!shouldUseRealData && (
              <InsightChip
                color={T.amber} icon="🔒"
                text={COMPOSITION_DEMO_INSIGHT_MOBILE}
              />
            )}
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 16px 14px" }}>
              <div style={{ ...G, fontSize:12, fontWeight:700, color:T.ink, marginBottom:14 }}>
                Composição{compositionWindowLabel ? ` · ${compositionWindowLabel}` : ""}
              </div>
              <div style={{ ...G, fontSize: 11, color:T.inkLight, marginBottom:12 }}>{compositionWindowLabel}</div>
              <ComposicaoDonutSection compact compositionData={compositionData} fmtBase={fmtBase} />
            </div>
          </>)}

        </div>
        {exportPanel}
      </div>
    );
  }

  /* ══════════════════════════════════════════════════════════
     DESKTOP — 2-col grid + full-width sections
  ══════════════════════════════════════════════════════════ */
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>

      {/* Header */}
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:12 }}>
        <PageTitle sans="Meus" serif="Relatórios" />
        <div style={{ display:"flex", alignItems:"center", gap:10 }}>
          <PeriodSelector value={periodo} onChange={choosePeriod} />
          <ExportButton enabled={canExport} hint={exportUnavailableHint} onClick={openExport} />
        </div>
      </div>
      {exportPanel}

      {/* KPI strip — último mês da série (alinhado a cascata / composição / velocidade); totais do período em insights */}
      {shouldUseRealData && reportsData.error && (
        <div style={{ ...G, fontSize:13, color:T.red, background:T.redLight, border:`1px solid ${T.red}22`, borderRadius:12, padding:"12px 14px" }}>
          {reportsData.error}
        </div>
      )}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12 }}>
        {[
          { label:`Receita · ${kpiRefLabel}`, val:fmtBase(kpis.totalR),
            sub: kpis.tendR>=0 ? `↑ ${kpis.tendR}% vs mês ant.` : `↓ ${Math.abs(kpis.tendR)}% vs mês ant.`, color:T.green },
          { label:`Gasto · ${kpiRefLabel}`,   val:fmtBase(kpis.totalG),
            sub:`${expensePctOfIncome}% da receita do mês`,                                                    color:T.red   },
          { label:`Saldo · ${kpiRefLabel}`,   val:fmtBase(kpis.saldo),
            sub:kpis.saldo>=0?"superávit no mês":"déficit no mês",
            color:kpis.saldo>=0?T.blue:T.red },
          { label:`Taxa · ${kpiRefLabel}`,    val:`${kpis.taxa}%`,
            sub:`acum. ${periodo}: ${kpis.periodTaxa}% · score médio ${kpis.avgScore}/100`,                   color:T.purple },
        ].map((k,i) => (
          <div key={i} style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:12, padding:"14px 16px" }}>
            <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:6 }}>{k.label}</div>
            <div style={{ ...G, ...NUM, fontSize:20, fontWeight:800, color:k.color, letterSpacing:"-0.01em" }}>{k.val}</div>
            <div style={{ ...G, fontSize: 11, color:T.inkLight, marginTop:3 }}>{k.sub}</div>
          </div>
        ))}
      </div>

      {debtPaidSplit}

      {/* Charts — grid responsivo: 2-col < 1600px, 3-col ≥ 1600px (full-width, sem max-width) */}
      <div style={{ display:"grid", gridTemplateColumns:`repeat(${desktopCols},1fr)`, gap:16, alignItems:"stretch" }}>

        {/* col1 row1 — auto em ambos os modos */}
        <Section title="Receita vs" serifWord="Gasto"
          insight={{ color:kpis.saldo>=0?T.green:T.red, icon:"💡",
            text:`Último mês (<strong>${kpiRefLabel}</strong>): saldo <strong>${fmtBase(kpis.saldo)}</strong> (${kpis.taxa}% da receita). Acumulado em <strong>${periodo}</strong>: <strong>${fmtBase(kpis.periodSaldo)}</strong> (${kpis.periodTaxa}% da receita). ${kpis.tendR>0?`Receita subiu ${kpis.tendR}% vs o mês anterior.`:`Receita caiu ${Math.abs(kpis.tendR)}% vs o mês anterior.`}` }}>
          <div style={{ flex:1, display:"flex", flexDirection:"column", justifyContent:"center", minHeight:0 }}>
            <ReceitaGastoChart height={desktopChartH} />
          </div>
          <div style={{ display:"flex", gap:12, marginTop:10, justifyContent:"center", flexShrink:0 }}>
            {[["Receita",T.green],["Gasto",T.red]].map(([l,c]) => (
              <div key={l} style={{ display:"flex", alignItems:"center", gap:5 }}>
                <div style={{ width:9, height:9, borderRadius:2, background:c }} />
                <span style={{ ...G, fontSize: 11, color:T.inkLight }}>{l}</span>
              </div>
            ))}
          </div>
        </Section>

        {/* col2 row1 — auto em ambos os modos */}
        <Section title="Cascata de" serifWord="caixa"
          insight={cascadeInsightHtml ? { color:T.green, icon:"🔍", text: cascadeInsightHtml } : undefined}>
          <div style={{ flex:1, minHeight:0, width:"100%", overflow:"hidden", display:"flex", flexDirection:"column" }}>
            <div style={{ flex:1, minHeight:0, width:"100%" }}>
              <WaterfallChart plotHeight={desktopChartH} rows={waterfallRows} fmtK={fmtK} />
            </div>
          </div>
        </Section>

        {/* 3-col: col3 row1 explícito | 2-col: col2 row2 auto */}
        <Section title="Score de" serifWord="aderência"
          style={desktopCols===3 ? { gridColumn:3, gridRow:1 } : undefined}
          insight={{ color:kpis.avgScore>=80?T.green:kpis.avgScore>=65?T.amber:T.red, icon:"🏆",
            text:`Score médio em ${periodo}: <strong>${kpis.avgScore}/100</strong>. Melhor: <strong>${kpis.bestScore}</strong> · Pior: <strong>${kpis.worstScore}</strong>. Clique em uma barra para detalhar.` }}>
          <div style={{ flex:1, display:"flex", flexDirection:"column", justifyContent:"center", minHeight:0 }}>
            <ScoreChart height={desktopChartH} />
          </div>
          {scoreDetail && <div style={{ marginTop:12, flexShrink:0 }}><ScoreDetailCard /></div>}
          <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:6, marginTop:12, flexShrink:0 }}>
            {scoreData.map(m => {
              const sC=m.score>=80?T.green:m.score>=65?T.amber:T.red;
              return (
                <button key={m.mes} onClick={() => setScoreDetail(scoreDetail?.mes===m.mes?null:m)}
                  style={{ background:m.score>=80?T.greenLight:m.score>=65?T.amberLight:T.redLight,
                    borderRadius:8, padding:"6px 8px", textAlign:"left",
                    border:`1.5px solid ${scoreDetail?.mes===m.mes?sC:"transparent"}`, cursor:"pointer" }}>
                  <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid }}>{m.mes}</div>
                  <div style={{ ...G, ...NUM, fontSize:14, fontWeight:800, color:sC }}>{m.score}</div>
                </button>
              );
            })}
          </div>
        </Section>

        {/* 3-col: col1-2 row2 (span 2) | 2-col: col1 row2 auto */}
        <Section title="Evolução por" serifWord="categoria"
          style={desktopCols===3 ? { gridColumn:"1 / span 2", gridRow:2 } : undefined}
          insight={{ color:T.purple, icon:"📊",
            text:`Clique nas categorias abaixo para isolar. ${isolatedCat ? `<strong>${isolatedCat}</strong> em destaque.` : (shouldUseRealData ? "" : DRIFT_DEMO_INSIGHT)}`.trim()}}>
          <div style={{ marginBottom:10, flexShrink:0 }}><CatLegend /></div>
          <div style={{ flex:1, display:"flex", flexDirection:"column", justifyContent:"center", minHeight:0 }}>
            <DriftChart height={desktopChartH} />
          </div>
        </Section>

        {/* 3-col: col3 row2 | 2-col: full-width (span 2) */}
        <Section title="Composição dos" serifWord="gastos"
          style={desktopCols===3 ? { gridColumn:3, gridRow:2 } : { gridColumn:"1 / -1" }}
          insight={shouldUseRealData ? undefined : { color:T.amber, icon:"🔒", text: COMPOSITION_DEMO_INSIGHT }}>
          <div style={{ ...G, fontSize: 11, color:T.inkLight, marginBottom:12 }}>{compositionWindowLabel}</div>
          <ComposicaoDonutSection
            compositionData={compositionData}
            fmtBase={fmtBase}
            desktopPieSize={Math.min(210, Math.max(176, Math.round(desktopChartH * 0.78)))}
          />
        </Section>

        {/* 3-col: span 3 row3 | 2-col: full-width (span 2) */}
        <Section title="Velocidade de" serifWord="gasto"
          style={{ gridColumn: desktopCols===3 ? "1 / span 3" : "1 / -1", gridRow: desktopCols===3 ? 3 : undefined }}
          insight={velocityInsightHtml ? { color:T.red, icon:"⚡", text: velocityInsightHtml } : undefined}>
          <VelocidadeChart height={desktopChartH} data={velocityDaily} />
          <div style={{ marginTop:8 }}><VelocLegend /></div>
        </Section>

        {/* Orçamento vs realizado — só com dados reais e ao menos um orçamento */}
        {budgetCats.length > 0 && (
          <Section title="Orçamento vs" serifWord="realizado"
            style={{ gridColumn: desktopCols===3 ? "1 / span 3" : "1 / -1" }}>
            <div style={{ ...G, fontSize:11, color:T.inkLight, marginBottom:8 }}>Mês atual — não muda com o período escolhido acima</div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(260px, 1fr))", gap:8 }}>
              {budgetCats.map((c) => {
                const p = c.limite > 0 ? (c.gasto / c.limite) * 100 : 0; // sem teto: o selo mostra o estouro real; o card limita só o preenchimento
                const [color, bg] = budgetTone(p);
                return (
                  <BudgetFillCard key={c.id} name={c.nome}
                    spentLabel={formatMoney(c.gasto, c.moeda)}
                    goalLabel={formatMoney(c.limite, c.moeda)}
                    percent={p} color={color} badgeBg={bg} />
                );
              })}
            </div>
          </Section>
        )}

        {/* Compromissos Fixos — span total */}
        <Section title="Compromissos" serifWord="fixos"
          style={{ gridColumn: desktopCols===3 ? "1 / span 3" : "1 / -1" }}
          insight={{ color:T.purple, icon:"🔁",
            text: compromissosFixos.activeCount === 0
              ? `Nenhuma recorrência ativa. Cadastre despesas fixas para acompanhar quanto do seu orçamento já está comprometido.`
              : `<strong>${fmtBase(compromissosFixos.totalMonthly)}/mês</strong> em ${compromissosFixos.activeCount} ${compromissosFixos.activeCount === 1 ? "recorrência ativa" : "recorrências ativas"}${compromissosFixos.shareOfAvgExpense != null ? ` — equivalente a <strong>${compromissosFixos.shareOfAvgExpense.toFixed(0)}%</strong> do gasto médio mensal em ${periodo}.` : "."}` }}>
          {compromissosFixos.activeCount === 0 ? (
            <div style={{ ...G, fontSize: 12, color: T.inkLight, padding: "16px 0", textAlign: "center" }}>
              Sem dados de recorrências para o relatório.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18, flex: 1 }}>
              <div>
                <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Total comprometido / mês</div>
                <div style={{ ...G, ...NUM, fontSize: 28, fontWeight: 800, color: T.purple, letterSpacing: "-0.01em", marginBottom: 6 }}>{fmtBase(compromissosFixos.totalMonthly)}</div>
                <div style={{ ...G, fontSize: 11, color: T.inkLight }}>
                  {compromissosFixos.activeCount} {compromissosFixos.activeCount === 1 ? "recorrência ativa" : "recorrências ativas"}
                </div>
              </div>
              <div>
                <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Por categoria</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {compromissosFixos.categories.slice(0, 6).map((c) => (
                    <div key={c.name} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ minWidth: 140, ...G, fontSize: 11, color: T.ink }}>{c.name}</div>
                      <div style={{ flex: 1, height: 8, background: T.bg, borderRadius: 99, overflow: "hidden" }}>
                        <div style={{ width: `${Math.max(2, Math.min(100, c.pct))}%`, height: "100%", background: T.purple, borderRadius: 99 }} />
                      </div>
                      <div style={{ minWidth: 84, textAlign: "right", ...G, ...NUM, fontSize: 11, fontWeight: 700, color: T.ink }}>
                        {fmtBase(c.val)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </Section>

      </div>

    </div>
  );

}
