import React, { useMemo, useState } from "react";
import {
  Search,
  ChevronDown,
  Plus,
  Sparkles,
  Pause,
  Play,
  Pencil,
  CalendarDays,
  Trash2,
} from "lucide-react";
import { BarChart as ReBarChart, Bar, XAxis, Tooltip, ResponsiveContainer } from "recharts";
import { T } from "../tokens";
import { G, NUM } from "../typography";
import { fmtAbs as fmtAbsIn } from "../formatters";
import { baseMoneyFormatters, useBaseCurrencyMoney } from "../money/useBaseCurrencyMoney.js";
import {
  Badge,
  Breadcrumb,
  Btn,
  Card,
  CollapsibleSection,
  PageTitle,
  ProgBar,
} from "../components/primitives";
import { RECORRENCIAS } from "../data/mockFinance";
import { CategoryLucideIcon } from "../components/CategoryLucideIcon.jsx";
import {
  buildUpcomingRecurringSummary,
  resumirRecorrenciasLocalmente,
} from "../data/recurringTransactionsAdapter.js";
import { useRecurringTransactionsData } from "../features/recurringTransactions/useRecurringTransactionsData.js";
import { formatMoney } from "../features/accounts/accountMeta.js";
import { resolveLocalData, shouldUseRealData as shouldUseRealDataForMode } from "../dataMode.js";
import { RecurringEmptyState } from "../features/recurringTransactions/RecurringEmptyState.jsx";
import { weekdayLabelsShort, formatCalendarNavMonth } from "../components/finclaCalendarI18n.js";
import {
  FINCLA_CAL_DAY_PX,
  finclaCalendarWeekdayCellStyle,
} from "../components/finclaCalendarStyles.js";
import { APP_UI_LOCALE } from "../appLocale.js";
import { ConfirmDialog } from "../features/accounts/ConfirmDialog.jsx";
import { useClientView } from "../features/clientView/clientViewContext.js";
import { PendingToday, useBlockToday } from "../features/cardHub/useToday.js";

/** Ausência de dinheiro na tela: um travessão, nunca um zero. */
const SEM_NUMERO = "—";

/**
 * Um total NA MOEDA DELE, ou um travessão quando ele não existe.
 *
 * `fmtAbs` fazia duas coisas erradas de uma vez com o novo contrato: carimbava
 * "R$" em qualquer moeda, e `Math.abs(null)` é `0`, então "não existe total"
 * (organização com mais de uma moeda) virava "R$ 0,00" — a afirmação exatamente
 * oposta.
 */
const dinheiro = (valor, moeda) =>
  valor === null || valor === undefined
    ? SEM_NUMERO
    : (formatMoney(Math.abs(valor), moeda || "BRL") ?? SEM_NUMERO);

/** O mesmo, com sinal — para saldos, onde o sinal é a informação. */
const dinheiroComSinal = (valor, moeda) =>
  valor === null || valor === undefined
    ? SEM_NUMERO
    : (valor >= 0 ? "+" : "−") + (formatMoney(Math.abs(valor), moeda || "BRL") ?? SEM_NUMERO);

/**
 * A quebra por moeda em uma linha: "R$ 800,00 · € 50,00".
 *
 * É o que responde quando o cabeçalho é `—`. Sem ela a pessoa vê o travessão e
 * conclui que não há recorrência nenhuma, quando na verdade há duas — só não
 * existe um número que represente as duas juntas.
 */
const quebraEmLinha = (porMoeda, campo) =>
  (porMoeda ?? [])
    .map((fatia) => formatMoney(fatia[campo], fatia.currency || "BRL"))
    .filter(Boolean)
    .join(" · ");

const MONTH_NAMES_PT = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function MiniCalendar({ recorrencias = [], selectedDay, onSelectDay, today }) {
  // O mês mostrado é o de hoje da organização (F-H1), nunca o do relógio do aparelho.
  const ano = Number(today.slice(0, 4));
  const mes = Number(today.slice(5, 7)) - 1;
  const daysInMonth = new Date(ano, mes + 1, 0).getDate();
  const firstDow = new Date(ano, mes, 1).getDay();
  const diasVenc = new Set(recorrencias.filter((r) => r.ativa).map((r) => r.dia));
  const wkLabels = weekdayLabelsShort(APP_UI_LOCALE);

  const handleDayClick = (day) => {
    if (onSelectDay) onSelectDay(selectedDay === day ? null : day);
  };

  const monthTitle = formatCalendarNavMonth(ano, mes, APP_UI_LOCALE);

  return (
    <div style={{ background: T.surface, borderRadius: 12, border: `1px solid ${T.border}`, padding: "12px 14px" }}>
      <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.ink, marginBottom: 10 }}>{monthTitle}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", marginBottom: 4 }}>
        {wkLabels.map((d, i) => (
          <div key={i} style={{ ...G, ...finclaCalendarWeekdayCellStyle, fontSize: 11 }}>
            {d}
          </div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: "2px 0" }}>
        {Array.from({ length: firstDow }).map((_, i) => (
          <div key={`e${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = i + 1;
          const isHoje = day === hoje.getDate() && mes === hoje.getMonth() && ano === hoje.getFullYear();
          const isVenc = diasVenc.has(day);
          const isSel = selectedDay === day;
          return (
            <div
              key={day}
              role="presentation"
              onClick={() => handleDayClick(day)}
              style={{ textAlign: "center", cursor: "pointer", padding: "1px 0" }}
            >
              <div
                style={{
                  width: FINCLA_CAL_DAY_PX,
                  height: FINCLA_CAL_DAY_PX,
                  borderRadius: "50%",
                  margin: "0 auto",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  background: isSel ? T.purple : isHoje && !isSel ? "transparent" : isVenc ? T.blueLight : "transparent",
                  border: isSel
                    ? "none"
                    : isHoje && !isSel
                      ? `1.5px solid ${T.ink}`
                      : isVenc && !isHoje && !isSel
                        ? `1px solid ${T.blue}33`
                        : "none",
                  boxSizing: "border-box",
                  transition: "background 0.12s, color 0.12s",
                }}
              >
                <span
                  style={{
                    ...G,
                    fontSize: 11,
                    fontWeight: isVenc || isHoje || isSel ? 700 : 500,
                    color: isSel || isHoje ? (isSel ? "#fff" : T.ink) : isVenc ? T.blue : T.inkMid,
                    lineHeight: 1,
                  }}
                >
                  {day}
                </span>
                {isVenc && !isHoje && !isSel && (
                  <div style={{ width: 3, height: 3, borderRadius: "50%", background: T.blue, marginTop: 1 }} />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <div style={{ width: 8, height: 8, borderRadius: 2, background: T.ink }} />
          <span style={{ ...G, fontSize: 11, color: T.inkGhost }}>Hoje</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <div style={{ width: 8, height: 8, borderRadius: 2, background: T.blueLight, border: `1px solid ${T.blue}` }} />
          <span style={{ ...G, fontSize: 11, color: T.inkGhost }}>Vencimento</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <div style={{ width: 8, height: 8, borderRadius: 2, background: T.purple }} />
          <span style={{ ...G, fontSize: 11, color: T.inkGhost }}>Selecionado</span>
        </div>
      </div>
      {selectedDay && (
        <button onClick={() => onSelectDay(null)} style={{ ...G, fontSize: 11, fontWeight: 600, color: T.purple, background: "none", border: "none", cursor: "pointer", marginTop: 8, padding: 0 }}>
          ✕ Limpar seleção
        </button>
      )}
    </div>
  );
}

/* ── Loading Skeleton ── */
const shimmerKeyframes = `@keyframes fincla-rec-shimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}`;
const shimmerBg = { background: `linear-gradient(90deg, ${T.grayLight} 25%, ${T.border} 50%, ${T.grayLight} 75%)`, backgroundSize: "200% 100%", animation: "fincla-rec-shimmer 1.4s ease-in-out infinite" };
const Skel = ({ h = 16, w = "100%", r = 6, style }) => (
  <div style={{ height: h, width: w, borderRadius: r, ...shimmerBg, ...style }} />
);

/* ── Empty State ── */
function RecEmptyState({ onNovaRec }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 400, gap: 24 }}>
      <div style={{ width: 64, height: 64, borderRadius: 18, background: T.blueLight, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 0 0 8px ${T.blue}0D` }}>
        <CalendarDays size={28} color={T.blue} />
      </div>
      <div style={{ textAlign: "center", maxWidth: 400 }}>
        <div style={{ ...G, fontSize: 20, fontWeight: 800, color: T.ink, letterSpacing: "-0.02em", marginBottom: 8 }}>Nenhuma recorrência cadastrada</div>
        <div style={{ ...G, fontSize: 13, color: T.inkMid, lineHeight: 1.7 }}>
          Cadastre suas despesas fixas e receitas recorrentes para acompanhar compromissos mensais e ter controle do seu fluxo.
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, width: "100%", maxWidth: 520 }}>
        {[
          { emoji: "🏠", titulo: "Moradia", desc: "Aluguel, condomínio, contas de luz e água." },
          { emoji: "💼", titulo: "Salário", desc: "Receitas fixas que entram todo mês." },
          { emoji: "📱", titulo: "Assinaturas", desc: "Streaming, plano celular, apps." },
        ].map((c, i) => (
          <div key={i} style={{ ...G, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6, padding: 14, background: T.surface, border: `1.5px solid ${T.border}`, borderRadius: 12, textAlign: "left" }}>
            <span style={{ fontSize: 22 }}>{c.emoji}</span>
            <div style={{ fontSize: 12, fontWeight: 700, color: T.ink }}>{c.titulo}</div>
            <div style={{ fontSize: 11, color: T.inkMid, lineHeight: 1.5 }}>{c.desc}</div>
          </div>
        ))}
      </div>
      <button onClick={onNovaRec} style={{ ...G, display: "flex", alignItems: "center", gap: 8, height: 42, padding: "0 24px", background: T.ink, border: "none", borderRadius: 11, fontSize: 13, fontWeight: 700, color: "#fff", cursor: "pointer", boxShadow: `0 4px 14px rgba(0,0,0,0.15)` }}>
        <Plus size={15} /> Criar primeira recorrência
      </button>
    </div>
  );
}

/** `money`: a recorrência simulada não tem moeda própria — é lida na base (#310). */
function SimRow({ item, isExp, onToggle, isMuted, onToggleMute, onNav, isMobile, money = baseMoneyFormatters(null) }) {
  const isReceita = !!item.isReceita;
  const valColor = isReceita ? T.green : T.purple;
  const sign = isReceita ? "+" : "−";

  return (
    <div style={{ background: isMuted ? T.grayLight : T.surface, borderRadius: 12, border: `1px solid ${isMuted ? T.border : T.purple}40`, overflow: "hidden", opacity: isMuted ? 0.5 : 1, transition: "opacity 0.18s" }}>
      <div onClick={onToggle} className="fincla-row"
        style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 14px", cursor: "pointer" }}>
        <div style={{ width: 34, height: 34, borderRadius: 10, background: T.purpleLight, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}>
          <Sparkles size={14} color={T.purple} />
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 2, flexWrap: "wrap" }}>
            <span style={{ ...G, fontSize: 13, fontWeight: 600, color: isMuted ? T.inkGhost : T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {item.nome}
            </span>
            <span style={{ ...G, fontSize: 11, fontWeight: 700, color: T.purple, background: T.purpleLight, borderRadius: 99, padding: "2px 6px", whiteSpace: "nowrap" }}>
              Simulada
            </span>
          </div>
          <div style={{ ...G, fontSize: 11, color: T.inkGhost }}>
            {item.cat} · {item.badge || (item.meses ? `${item.meses} meses` : "recorrente")} · {item.cenarioNome}
          </div>
        </div>

        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ ...G, ...NUM, fontSize: 14, fontWeight: 700, color: isMuted ? T.inkGhost : valColor }}>
            {sign} {money.fmtAbs(item.valParcela)}
          </div>
          <div style={{ ...G, fontSize: 11, color: T.inkGhost, marginTop: 1 }}>por mês</div>
        </div>

        <div style={{ marginLeft: 4, transition: "transform 0.2s", transform: isExp ? "rotate(180deg)" : "rotate(0deg)", flexShrink: 0 }}>
          <ChevronDown size={14} color={T.inkGhost} />
        </div>
      </div>

      <CollapsibleSection open={isExp}>
        <div style={{ borderTop: `1px solid ${T.border}`, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[
              { label: "Cenário", val: item.cenarioNome },
              { label: "Categoria", val: item.cat },
              { label: "Duração", val: item.badge || `${item.meses || "∞"} meses` },
              { label: "Tipo", val: isReceita ? "Receita" : "Despesa" },
            ].map(({ label, val }) => (
              <div key={label}>
                <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkGhost, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 2 }}>{label}</div>
                <div style={{ ...G, fontSize: 12, fontWeight: 600, color: T.inkMid }}>{val}</div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 7, marginTop: 4 }}>
            <button onClick={(e) => { e.stopPropagation(); onToggleMute && onToggleMute(); }}
              style={{ ...G, fontSize: 11, fontWeight: 600, color: isMuted ? T.purple : T.inkMid, background: isMuted ? T.purpleLight : T.grayLight, border: "none", borderRadius: 7, padding: "6px 12px", cursor: "pointer" }}>
              {isMuted ? "Restaurar" : "Silenciar"}
            </button>
            <button onClick={(e) => { e.stopPropagation(); onNav && onNav("simulation"); }}
              style={{ ...G, fontSize: 11, fontWeight: 600, color: T.purple, background: T.purpleLight, border: "none", borderRadius: 7, padding: "6px 12px", cursor: "pointer" }}>
              Ver simulação →
            </button>
          </div>
        </div>
      </CollapsibleSection>
    </div>
  );
}

function RecRow({ r, isExp, onToggle, onTogglePause, onExcluir, onNav, onEditar, isMobile }) {
  const isReceita = r.tipo === "receita";
  const valColor = isReceita ? T.green : T.ink;
  const sign = isReceita ? "+" : "−";

  return (
    <div style={{ background: T.surface, borderRadius: 12, border: `1px solid ${T.border}`, overflow: "hidden", opacity: r.ativa ? 1 : 0.55, transition: "opacity 0.18s" }}>
      <div onClick={onToggle} className="fincla-row"
        style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 14px", cursor: "pointer" }}>
        <div style={{ width: 34, height: 34, borderRadius: 10, background: isReceita ? T.greenLight : T.redLight, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <CategoryLucideIcon
            iconKey={r.categoryIconKey}
            labelPt={r.cat}
            size={18}
            color={isReceita ? T.green : T.red}
          />
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
            <span style={{ ...G, fontSize: 13, fontWeight: 600, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {r.desc}
            </span>
            {!r.ativa && (
              <span style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkGhost, background: T.grayLight, borderRadius: 99, padding: "2px 6px" }}>
                PAUSADA
              </span>
            )}
            {r.urgente && r.ativa && (
              <span style={{ ...G, fontSize: 11, fontWeight: 700, color: T.amber, background: T.amberLight, borderRadius: 99, padding: "2px 6px" }}>
                {r.diasUrg}d
              </span>
            )}
          </div>
          <div style={{ ...G, fontSize: 11, color: T.inkGhost }}>
            {r.freq} · {r.cat}
          </div>
        </div>

        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ ...G, ...NUM, fontSize: 14, fontWeight: 700, color: valColor }}>
            {sign} {dinheiro(r.val, r.moeda)}
          </div>
          <div style={{ ...G, fontSize: 11, color: r.pago ? T.green : T.inkGhost, marginTop: 1 }}>
            {r.pago ? "✓ pago" : `dia ${r.dia}`}
          </div>
        </div>

        <div style={{ marginLeft: 4, transition: "transform 0.2s", transform: isExp ? "rotate(180deg)" : "rotate(0deg)", flexShrink: 0 }}>
          <ChevronDown size={14} color={T.inkGhost} />
        </div>
      </div>

      <CollapsibleSection open={isExp}>
        <div style={{ borderTop: `1px solid ${T.border}`, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
          {r.progPct !== undefined && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ ...G, fontSize: 11, color: T.inkGhost }}>Progresso do mês</span>
                <span style={{ ...G, ...NUM, fontSize: 11, fontWeight: 600, color: r.progPct >= 100 ? T.green : T.inkMid }}>{r.progPct}%</span>
              </div>
              <ProgBar pct={r.progPct} color={r.progPct >= 100 ? T.green : isReceita ? T.green : T.blue} h={4} />
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[
              { label: "Próximo", val: r.proximo },
              { label: "Método", val: r.metodo },
              { label: "Início", val: r.inicio },
              { label: "Encerra", val: r.enc },
            ].map(({ label, val }) => (
              <div key={label}>
                <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkGhost, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 2 }}>{label}</div>
                <div style={{ ...G, fontSize: 12, fontWeight: 600, color: T.inkMid }}>{val}</div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginTop: 2 }}>
            <button onClick={(e) => { e.stopPropagation(); onEditar && onEditar(r); }}
              style={{ ...G, fontSize: 11, fontWeight: 600, color: T.ink, background: T.grayLight, border: "none", borderRadius: 7, padding: "6px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
              <Pencil size={11} /> Editar
            </button>
            <button onClick={(e) => { e.stopPropagation(); onTogglePause && onTogglePause(); }}
              style={{ ...G, fontSize: 11, fontWeight: 600, color: r.ativa ? T.amber : T.green, background: r.ativa ? T.amberLight : T.greenLight, border: "none", borderRadius: 7, padding: "6px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
              {r.ativa ? <><Pause size={11} /> Pausar</> : <><Play size={11} /> Reativar</>}
            </button>
            {onExcluir && (
              <button onClick={(e) => { e.stopPropagation(); onExcluir(r); }}
                style={{ ...G, fontSize: 11, fontWeight: 600, color: T.red, background: T.redLight, border: "none", borderRadius: 7, padding: "6px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                <Trash2 size={11} /> Excluir
              </button>
            )}
          </div>
        </div>
      </CollapsibleSection>
    </div>
  );
}

/** Dias entre o hoje da organização (`today`, dia civil) e `dateIso`; contado em UTC (aritmética de dias civis, sem fuso do aparelho). */
function daysUntil(dateIso, today) {
  if (!dateIso || !today) return null;
  const target = Date.parse(`${String(dateIso).slice(0, 10)}T00:00:00Z`);
  const base = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(target) || Number.isNaN(base)) return null;
  return Math.round((target - base) / 86400000);
}

export function RecorrenciasPage(props) {
  if (props.dataMode === "empty" && (props.extraRecs ?? []).length === 0) {
    return <RecurringEmptyState isMobile={props.isMobile} onNew={(tipo) => props.onNovaRec?.(tipo)} />;
  }
  return <RecorrenciasPageGate {...props} />;
}

function RecorrenciasPageGate(props) {
  // F-H2: os vencimentos contam a partir de hoje da organização; sem o dia ainda, Carregando/Erro (nunca o relógio do aparelho).
  const block = useBlockToday();
  if (!block.today) return <PendingToday state={block.state} onRetry={block.retry} />;
  return <RecorrenciasPageBody {...props} today={block.today} />;
}

function RecorrenciasPageBody({ today, onNav, cenarios = [], onNovaRec, onEditar, isMobile = false, dataMode = "live", extraRecs = [], organizationId = null, recurringRefreshToken = 0 }) {
  const [list, setList] = useState(() => resolveLocalData({
    dataMode,
    mockData: RECORRENCIAS,
    emptyData: extraRecs,
  }));
  const [expanded, setExp] = useState(null);
  const [activeTab, setTab] = useState("todos");
  const [search, setSearch] = useState("");
  const [secOpen, setSecOpen] = useState({ sim: true, desp: true, rec: true });
  const PAGE_SIZE = 5;
  const [shown, setShown] = useState({ sim: PAGE_SIZE, desp: PAGE_SIZE, rec: PAGE_SIZE });
  const [mutedItems, setMuted] = useState(new Set());
  const [calendarDay, setCalendarDay] = useState(null);
  const shouldUseRealData = shouldUseRealDataForMode(organizationId, dataMode);
  // As simuladas (cenários) não têm moeda própria: são lidas na base da organização (#310).
  const money = useBaseCurrencyMoney(organizationId, { live: shouldUseRealData });
  const { fmtAbs } = money;
  const recurringData = useRecurringTransactionsData({
    organizationId,
    enabled: shouldUseRealData,
    refreshKey: recurringRefreshToken,
  });

  const toggleSec = (key) => setSecOpen((s) => ({ ...s, [key]: !s[key] }));
  const showMore = (key) => setShown((s) => ({ ...s, [key]: s[key] + PAGE_SIZE }));
  const toggleMute = (uid) =>
    setMuted((prev) => {
      const next = new Set(prev);
      next.has(uid) ? next.delete(uid) : next.add(uid);
      return next;
    });
  const toggle = (id, nextActive) => {
    if (shouldUseRealData) {
      recurringData.toggleRecurring(id, nextActive).catch(() => {});
      return;
    }
    setList((l) => l.map((r) => (r.id === id ? { ...r, ativa: nextActive } : r)));
  };

  // In a client's panel the question is our own dialog (it carries the account strip, R11); a native
  // `window.confirm` cannot. Everyone else keeps the native question.
  const { isClientView } = useClientView();
  const [pendingDelete, setPendingDelete] = useState(null);
  const handleExcluirRec = (r) => {
    if (isClientView) { setPendingDelete(r); return; }
    if (!window.confirm(`Excluir permanentemente "${r.desc}"?`)) return;
    deleteRecurring(r);
  };
  const deleteRecurring = (r) => {
    if (shouldUseRealData) {
      recurringData.deleteRecurring(r.id).catch(() => {});
      return;
    }
    setList((l) => l.filter((row) => row.id !== r.id));
  };

  const simRecorrencias = useMemo(() => {
    const items = [];
    cenarios.forEach((c) => {
      c.items
        .filter((it) => it.tipo === "despesa_recorrente" || it.tipo === "receita_recorrente")
        .forEach((it) => items.push({ ...it, cenarioId: c.id, cenarioNome: c.nome, uid: `${c.id}-${it.id}` }));
    });
    return items;
  }, [cenarios]);

  const visibleSim = simRecorrencias.filter((it) => !mutedItems.has(it.uid));
  const totalSimVal =
    visibleSim.filter((it) => !it.isReceita).reduce((s, it) => s + it.valParcela, 0) -
    visibleSim.filter((it) => it.isReceita).reduce((s, it) => s + it.valParcela, 0);
  const simCenCount = new Set(visibleSim.map((x) => x.cenarioId)).size;

  const hasRealRecurringData = shouldUseRealData && recurringData.hasRealData;
  const isLoading = shouldUseRealData && recurringData.isLoading;
  const apiError = recurringData.error;
  const baseList = shouldUseRealData ? recurringData.list : list;
  const filteredList = useMemo(() => {
    const term = search.trim().toLowerCase();
    return baseList.filter((item) => {
      if (activeTab === "despesas" && item.tipo !== "despesa") return false;
      if (activeTab === "receitas" && item.tipo !== "receita") return false;
      if (activeTab === "pausados" && item.ativa) return false;
      if (!term) return true;
      return item.desc.toLowerCase().includes(term) || item.cat.toLowerCase().includes(term);
    });
  }, [activeTab, baseList, search]);
  const despesas = filteredList.filter((r) => r.tipo === "despesa");
  const receitas = filteredList.filter((r) => r.tipo === "receita");
  // A mesma regra do backend, aplicada ao recorte da tela: soma dentro de cada
  // moeda, cabeçalho só quando existe UMA. O `reduce((s, r) => s + r.val, 0)` que
  // estava aqui empilhava euro com real assim que o usuário filtrava ou buscava.
  const resumoLocal = resumirRecorrenciasLocalmente(filteredList);
  const totalDesp = resumoLocal.totalDesp;
  const totalRec = resumoLocal.totalRec;
  const saldoFixo = resumoLocal.saldoFixo;
  const summary = hasRealRecurringData && !search && activeTab === "todos"
    ? recurringData.summary
    : resumoLocal;
  const moedaLocal = resumoLocal.moeda;
  const semSaldoFixo = saldoFixo === null || saldoFixo === undefined;
  const upcomingSummary = buildUpcomingRecurringSummary(filteredList, today);
  const upcomingNext7 = upcomingSummary.items.sort((a, b) => (daysUntil(a.nextOccurrenceIso, today) || 0) - (daysUntil(b.nextOccurrenceIso, today) || 0));
  const next7Amount = upcomingSummary.total;
  const next7Moeda = upcomingSummary.moeda;

  // ── Derive "Próximos vencimentos" from real data ──
  const proximosVencimentos = useMemo(() => {
    const all = baseList.filter((r) => r.ativa && r.dia);
    if (calendarDay !== null) {
      return all.filter((r) => r.dia === calendarDay).map((r) => ({
        dia: r.dia,
        mes: MONTH_NAMES_PT[Number(today.slice(5, 7)) - 1].slice(0, 3).toUpperCase(),
        desc: r.desc,
        tipo: r.tipo,
        metodo: r.metodo,
        val: r.tipo === "receita" ? r.val : -r.val,
        moeda: r.moeda,
      }));
    }
    const sorted = [...all].sort((a, b) => {
      const da = daysUntil(a.nextOccurrenceIso, today);
      const db = daysUntil(b.nextOccurrenceIso, today);
      return (da ?? 999) - (db ?? 999);
    });
    return sorted.slice(0, 6).map((r) => {
      const d = r.nextOccurrenceIso ? new Date(`${r.nextOccurrenceIso}T00:00:00`) : null;
      return {
        dia: r.dia || (d ? d.getDate() : "—"),
        mes: d ? MONTH_NAMES_PT[d.getMonth()].slice(0, 3).toUpperCase() : "—",
        desc: r.desc,
        tipo: r.tipo,
        metodo: r.metodo,
        val: r.tipo === "receita" ? r.val : -r.val,
        moeda: r.moeda,
      };
    });
  }, [baseList, calendarDay, today]);

  // ── Derive "Fluxo fixo mensal" chart from real data ──
  const fluxoMensal = useMemo(() => {
    const MON = ["jan", "fev", "mar", "abr", "mai", "jun"];
    // Barras empilhadas exigem uma unidade só. Com mais de uma moeda a lista sai
    // vazia e o card desenha a quebra no lugar do gráfico — uma barra que soma
    // euro com real tem altura de coisa nenhuma.
    const resumo = resumirRecorrenciasLocalmente(baseList);
    if (resumo.totalDesp === null || resumo.totalRec === null) return [];
    const simVal = visibleSim.filter((it) => !it.isReceita).reduce((s, it) => s + it.valParcela, 0);
    return MON.map((mes) => ({ mes, desp: resumo.totalDesp, rec: resumo.totalRec, sim: simVal }));
  }, [baseList, visibleSim]);
  // O gráfico só existe com UMA moeda nas recorrências — é nela que o tooltip escreve.
  const fluxoMoeda = useMemo(
    () => resumirRecorrenciasLocalmente(baseList).moeda ?? money.currency,
    [baseList, money.currency],
  );

  const isEmpty = !isLoading && baseList.length === 0 && simRecorrencias.length === 0;

  const SectionHeader = ({ label, count, total, color, secKey, open }) => (
    <div onClick={() => toggleSec(secKey)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 2px", cursor: "pointer", userSelect: "none", marginTop: 6 }}>
      <div style={{ width: 3, height: 16, borderRadius: 99, background: color, flexShrink: 0 }} />
      <span style={{ ...G, fontSize: 11, fontWeight: 700, color: T.ink, textTransform: "uppercase", letterSpacing: "0.07em", flex: 1 }}>{label}</span>
      <span style={{ ...G, fontSize: 11, color: T.inkMid }}>{count}</span>
      <span style={{ ...G, ...NUM, fontSize: 11, fontWeight: 700, color }}>{total}</span>
      <div style={{ width: 18, height: 18, borderRadius: 6, background: T.grayLight, display: "flex", alignItems: "center", justifyContent: "center", transition: "transform 0.28s cubic-bezier(0.4,0,0.2,1)", transform: open ? "rotate(0deg)" : "rotate(-90deg)" }}>
        <ChevronDown size={11} color={T.inkMid} />
      </div>
    </div>
  );

  const VerMais = ({ total, shown: s, secKey }) =>
    s < total ? (
      <button onClick={() => showMore(secKey)} style={{ ...G, width: "100%", padding: "9px", background: "none", border: `1px dashed ${T.border}`, borderRadius: 9, fontSize: 11, fontWeight: 600, color: T.inkMid, cursor: "pointer", marginTop: 4 }}>
        Ver mais {Math.min(PAGE_SIZE, total - s)} de {total - s} restantes
      </button>
    ) : null;

  const RightPanel = () => (
    <div style={{ width: isMobile ? "100%" : 260, flexShrink: 0, display: "flex", flexDirection: "column", gap: 14 }}>
      {visibleSim.length > 0 && (
        <div style={{ background: T.darkBg, borderRadius: 14, padding: 16, boxShadow: T.dark }}>
          <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.darkPurple, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 12 }}>Recorrências em simulação</div>
          {isMobile ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
              {[
                { label: "Custo adicional", val: `−${fmtAbs(totalSimVal)}`, color: T.darkRed },
                { label: "Saldo fixo atual", val: dinheiro(saldoFixo, moedaLocal), color: T.darkText },
                { label: "Saldo simulado", val: semSaldoFixo ? SEM_NUMERO : dinheiro(saldoFixo - totalSimVal, moedaLocal), color: T.darkText },
                { label: "Redução", val: !semSaldoFixo && saldoFixo > 0 ? `−${((totalSimVal / saldoFixo) * 100).toFixed(1)}%` : SEM_NUMERO, color: T.darkRed },
              ].map((m, i) => (
                <div key={i} style={{ background: "rgba(255,255,255,0.06)", borderRadius: 8, padding: "8px 10px" }}>
                  <div style={{ ...G, fontSize: 11, fontWeight: 600, color: T.darkMuted, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 3 }}>{m.label}</div>
                  <div style={{ ...G, ...NUM, fontSize: 13, fontWeight: 700, color: m.color }}>{m.val}</div>
                </div>
              ))}
            </div>
          ) : (
            [
              { label: "Custo mensal adicional", val: `−${fmtAbs(totalSimVal)}`, color: T.darkRed },
              { label: "Saldo fixo atual", val: dinheiro(saldoFixo, moedaLocal), color: T.darkText },
              { label: "Saldo fixo simulado", val: semSaldoFixo ? SEM_NUMERO : dinheiro(saldoFixo - totalSimVal, moedaLocal), color: T.darkText },
              { label: "Redução", val: !semSaldoFixo && saldoFixo > 0 ? `−${((totalSimVal / saldoFixo) * 100).toFixed(1)}%` : SEM_NUMERO, color: T.darkRed },
            ].map((m, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ ...G, fontSize: 11, color: T.darkMuted }}>{m.label}</span>
                <span style={{ ...G, ...NUM, fontSize: 12, fontWeight: 700, color: m.color }}>{m.val}</span>
              </div>
            ))
          )}
          <div style={{ marginTop: isMobile ? 0 : 12, marginBottom: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ ...G, fontSize: 11, color: T.darkMuted, textTransform: "uppercase", letterSpacing: "0.08em" }}>saldo comprometido</span>
              <span style={{ ...G, ...NUM, fontSize: 11, color: T.darkPurple, fontWeight: 700 }}>{totalRec > 0 && totalDesp !== null ? Math.round((totalDesp / totalRec) * 100) + "%" : SEM_NUMERO}</span>
            </div>
            <div style={{ height: 6, background: "rgba(255,255,255,0.12)", borderRadius: 99, overflow: "hidden" }}>
              <div style={{ width: `${Math.min(100, totalRec > 0 && totalDesp !== null ? (totalDesp / totalRec) * 100 : 0)}%`, height: "100%", background: T.darkPurple, borderRadius: 99 }} />
            </div>
          </div>
          <button onClick={() => onNav("simulation")} style={{ ...G, marginTop: 14, width: "100%", padding: "9px", background: T.purple, color: "#fff", border: "none", borderRadius: 9, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
            Abrir simulação completa
          </button>
        </div>
      )}
      <Card style={{ padding: 16 }}>
        <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.ink, marginBottom: 4 }}>Fluxo fixo mensal</div>
        <div style={{ ...G, ...NUM, fontSize: 14, fontWeight: 700, color: T.green, marginBottom: 12 }}>Saldo comprometido {dinheiroComSinal(saldoFixo, moedaLocal)}</div>
        {fluxoMensal.length === 0 ? (
          // Sem uma unidade comum não há barra a desenhar; o que existe são os
          // totais de cada moeda, e é isso que o card mostra no lugar do gráfico.
          <div style={{ marginBottom: 6 }}>
            {(resumoLocal.porMoeda ?? []).map((fatia) => (
              <div key={fatia.currency ?? "—"} style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ ...G, fontSize: 11, color: T.inkMid }}>{fatia.currency ?? SEM_NUMERO}</span>
                <span style={{ ...G, ...NUM, fontSize: 12, fontWeight: 700, color: T.ink }}>
                  {dinheiro(fatia.total_monthly_income - fatia.total_monthly_expense, fatia.currency)}
                </span>
              </div>
            ))}
          </div>
        ) : (
        <ResponsiveContainer width="100%" height={80}>
          <ReBarChart data={fluxoMensal} margin={{ top: 0, right: 0, left: -30, bottom: 0 }}>
            <XAxis dataKey="mes" tick={{ ...G, fontSize: 11, fill: T.inkLight }} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{ ...G, fontSize: 11, background: T.surface, border: `1px solid ${T.border}`, borderRadius: 8 }}
              formatter={(v, n) => [fmtAbsIn(v, fluxoMoeda), n === "rec" ? "Receitas" : n === "desp" ? "Despesas" : "Simulado"]}
            />
            <Bar dataKey="desp" stackId="a" fill={T.redBar} radius={[0, 0, 0, 0]} />
            <Bar dataKey="sim" stackId="a" fill={T.purpleBar} radius={[3, 3, 0, 0]} />
            <Bar dataKey="rec" fill={T.greenBar} radius={[3, 3, 0, 0]} />
          </ReBarChart>
        </ResponsiveContainer>
        )}
        <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
          {[
            { c: T.redBar, l: "Despesas" },
            { c: T.greenBar, l: "Receitas" },
            { c: T.purpleBar, l: "Simulado" },
          ].map((x, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <div style={{ width: 7, height: 7, borderRadius: 9999, background: x.c }} />
              <span style={{ ...G, fontSize: 11, color: T.inkMid }}>{x.l}</span>
            </div>
          ))}
        </div>
      </Card>
      {!isMobile && (
        <Card style={{ padding: 16 }}>
          <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.ink, marginBottom: 12 }}>
            {calendarDay !== null ? `Vencimentos do dia ${calendarDay}` : "Próximos vencimentos"}
          </div>
          <MiniCalendar recorrencias={baseList} selectedDay={calendarDay} onSelectDay={setCalendarDay} today={today} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
            {proximosVencimentos.length === 0 && (
              <div style={{ ...G, fontSize: 11, color: T.inkMid, textAlign: "center", padding: "12px 0" }}>
                {calendarDay !== null ? `Nenhum vencimento no dia ${calendarDay}.` : "Sem vencimentos próximos."}
              </div>
            )}
            {proximosVencimentos.map((p, i) => {
              const col = p.tipo === "receita" ? T.green : p.tipo === "simulada" ? T.purple : T.inkMid;
              const bg = p.tipo === "receita" ? T.greenLight : p.tipo === "simulada" ? T.purpleLight : T.grayLight;
              return (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <div style={{ background: bg, borderRadius: 6, padding: "3px 6px", textAlign: "center", flexShrink: 0 }}>
                    <div style={{ ...G, ...NUM, fontSize: 12, fontWeight: 800, color: col }}>{p.dia}</div>
                    <div style={{ ...G, fontSize: 11, fontWeight: 600, color: col, textTransform: "uppercase", letterSpacing: "0.06em" }}>{p.mes}</div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ ...G, fontSize: 11, fontWeight: 600, color: T.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.desc}</div>
                    <div style={{ ...G, fontSize: 11, color: T.inkMid }}>{p.metodo}</div>
                  </div>
                  <div style={{ ...G, ...NUM, fontSize: 11, fontWeight: 700, color: p.val > 0 ? T.green : p.tipo === "simulada" ? T.purple : T.ink, flexShrink: 0 }}>
                    {p.val > 0 ? "+" : "−"}{dinheiro(p.val, p.moeda)}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, minHeight: 0 }}>
      <style>{shimmerKeyframes}</style>
      {pendingDelete && (
        <ConfirmDialog
          titleSans="Excluir"
          titleSerif="recorrência"
          message={`Excluir permanentemente "${pendingDelete.desc}"?`}
          confirmLabel="Excluir"
          danger
          onClose={() => setPendingDelete(null)}
          onConfirm={() => { const r = pendingDelete; setPendingDelete(null); deleteRecurring(r); }}
        />
      )}
      <div style={{ paddingTop: 4, display: "flex", justifyContent: "space-between", alignItems: isMobile ? "center" : "flex-end", flexWrap: isMobile ? "nowrap" : "wrap", gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <Breadcrumb label="Planejar" />
          <PageTitle sans="Recorrências &" serif="Compromissos" />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: isMobile ? "nowrap" : "wrap", flexShrink: 0 }}>
          {!isMobile && (
            <Btn variant="outPurp" onClick={() => onNav("simulation", { autoOpenModal: true, autoTipo: "despesa_recorrente" })}>
              <Sparkles size={12} /> Simular recorrência
            </Btn>
          )}
          <button onClick={onNovaRec} aria-label="Nova recorrência" title="Nova recorrência"
            style={{ ...G, display: "flex", alignItems: "center", justifyContent: "center", gap: 5, background: T.ink, border: "none", borderRadius: 9, padding: isMobile ? 0 : "8px 14px", width: isMobile ? 40 : undefined, height: isMobile ? 40 : undefined, fontSize: 12, fontWeight: 700, color: "#fff", cursor: "pointer", flexShrink: 0 }}>
            <Plus size={isMobile ? 18 : 13} />
            {!isMobile && "Nova Recorrência"}
            {!isMobile && <span style={{ width: 5, height: 5, background: T.purple, borderRadius: 9999, display: "inline-block", marginLeft: 2 }} />}
          </button>
        </div>
      </div>

      {/* ── Loading state ── */}
      {isLoading && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(4,1fr)", gap: 10 }}>
            {[1, 2, 3, 4].map(i => <Card key={i} style={{ padding: 16 }}><Skel h={12} w="60%" style={{ marginBottom: 8 }} /><Skel h={24} w="50%" style={{ marginBottom: 6 }} /><Skel h={10} w="80%" /></Card>)}
          </div>
          <Skel h={40} />
          {[1, 2, 3].map(i => <Skel key={i} h={60} r={12} />)}
        </div>
      )}

      {/* ── Empty state ── */}
      {isEmpty && !isLoading && <RecEmptyState onNovaRec={onNovaRec} />}

      {/* ── Error banner ── */}
      {apiError && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: T.redLight, border: `1px solid ${T.red}22`, borderRadius: 10 }}>
          <span style={{ ...G, fontSize: 12, color: T.red, flex: 1 }}>{apiError}</span>
        </div>
      )}

      {/* ── Main content (only when not loading and not empty) ── */}
      {!isLoading && !isEmpty && (<>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(4,1fr)", gap: 10 }}>
        {[
          {
            label: "Compromissos mensais",
            val: dinheiro(summary.totalDesp, summary.moeda),
            // Com mais de uma moeda o total não existe, e o rodapé do card passa a
            // ser a quebra: sem ela o travessão diz "não há nada", que é falso.
            sub:
              summary.totalDesp === null
                ? quebraEmLinha(summary.porMoeda, "total_monthly_expense")
                : `${despesas.filter((r) => r.ativa).length} ativas · ${despesas.filter((r) => r.ativa && r.valorTipo === "estimado").length} estimadas`,
            color: T.red,
          },
          {
            label: "Receitas recorrentes",
            val: dinheiro(summary.totalRec, summary.moeda),
            sub:
              summary.totalRec === null
                ? quebraEmLinha(summary.porMoeda, "total_monthly_income")
                : `${receitas.filter((r) => r.ativa).length} ativas · ${receitas.filter((r) => r.ativa && r.valorTipo === "estimado").length} estimadas`,
            color: T.green,
          },
          {
            label: "Saldo fixo mensal",
            val: dinheiroComSinal(summary.saldoFixo, summary.moeda),
            sub:
              summary.saldoFixo === null
                ? "sem total: mais de uma moeda"
                : "após todos compromissos",
            color: summary.saldoFixo > 0 ? T.green : T.red,
          },
          {
            label: "Próximos 7 dias",
            val: dinheiro(next7Amount, next7Moeda),
            sub:
              next7Amount === null
                ? upcomingSummary.porMoeda
                    .map((f) => formatMoney(f.total, f.currency || "BRL"))
                    .filter(Boolean)
                    .join(" · ")
                : `${upcomingNext7.length} vencimentos chegando`,
            color: T.amber,
          },
        ].map((k, i) => (
          <Card key={i} style={{ padding: isMobile ? "12px 14px" : "14px 16px" }}>
            <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 5 }}>{k.label}</div>
            <div style={{ ...G, ...NUM, fontSize: isMobile ? 17 : 22, fontWeight: 700, color: k.color }}>{k.val}</div>
            <div style={{ ...G, fontSize: 11, color: T.inkMid, marginTop: 3 }}>{k.sub}</div>
          </Card>
        ))}
      </div>

      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", gap: isMobile ? 8 : 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, background: T.surface, border: `1px solid ${T.border}`, borderRadius: 9, padding: "7px 13px", flex: isMobile ? undefined : 1, maxWidth: isMobile ? undefined : 280 }}>
          <Search size={12} color={T.inkLight} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar recorrência..." style={{ ...G, border: "none", outline: "none", fontSize: 12, color: T.ink, background: "transparent", flex: 1 }} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 6 : 10 }}>
          <div style={{ display: "flex", gap: 2, background: T.grayLight, borderRadius: 9, padding: 3, flex: isMobile ? 1 : undefined }}>
            {["todos", "despesas", "receitas", "pausados"].map((tab) => (
              <button
                key={tab}
                onClick={() => setTab(tab)}
                style={{
                  ...G,
                  flex: isMobile ? 1 : undefined,
                  padding: isMobile ? "6px 8px" : "6px 12px",
                  borderRadius: 7,
                  border: "none",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: activeTab === tab ? T.surface : "transparent",
                  color: activeTab === tab ? T.ink : T.inkMid,
                  boxShadow: activeTab === tab ? T.sm : "none",
                  transition: "all 0.12s",
                  whiteSpace: "nowrap",
                }}
              >
                {isMobile
                  ? tab === "todos"
                    ? "Todos"
                    : tab === "despesas"
                      ? "Desp."
                      : tab === "receitas"
                        ? "Rec."
                        : "Pausa."
                  : tab === "todos"
                    ? "Todos"
                    : tab === "despesas"
                      ? "Despesas"
                      : tab === "receitas"
                        ? "Receitas"
                        : "Pausados"}
              </button>
            ))}
          </div>
          {!isMobile && (
            <Btn variant="outGray" small>
              <ChevronDown size={11} /> Próx. vencimento
            </Btn>
          )}
        </div>
      </div>

      {visibleSim.length > 0 && (
        <div style={{ background: T.purpleLight, border: `1px solid ${T.purple}33`, borderRadius: 12, padding: "12px 16px", display: "flex", alignItems: isMobile ? "flex-start" : "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ fontSize: 16 }}>✦</div>
          <div style={{ flex: 1, minWidth: isMobile ? "100%" : 0 }}>
            <div style={{ ...G, fontSize: isMobile ? 12 : 13, fontWeight: 700, color: T.purple }}>
              {visibleSim.length} {visibleSim.length === 1 ? "recorrência simulada" : "recorrências simuladas"} · {simCenCount} {simCenCount === 1 ? "cenário" : "cenários"} · {fmtAbs(Math.abs(totalSimVal))}/mês
            </div>
            <div style={{ ...G, fontSize: 11, color: `${T.purple}99`, marginTop: 2 }}>
              Impacto no saldo fixo: {dinheiro(saldoFixo, moedaLocal)} → {semSaldoFixo ? SEM_NUMERO : dinheiro(saldoFixo - totalSimVal, moedaLocal)}
              {mutedItems.size > 0 && (
                <span style={{ marginLeft: 8, color: T.inkLight }}>
                  · {mutedItems.size} muted
                </span>
              )}
            </div>
          </div>
          <Btn variant="purple" small onClick={() => onNav("simulation")}>
            Abrir simulação completa
          </Btn>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: 16, alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
          {simRecorrencias.length > 0 && (
            <>
              <SectionHeader label="Simuladas" count={`${visibleSim.length} de ${simRecorrencias.length}`} total={`${fmtAbs(Math.abs(totalSimVal))}/mês`} color={T.purple} secKey="sim" open={secOpen.sim} />
              <CollapsibleSection open={secOpen.sim}>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingBottom: 8 }}>
                  {simRecorrencias.slice(0, shown.sim).map((item) => (
                    <SimRow
                      key={item.uid}
                      item={item}
                      isExp={expanded === item.uid}
                      onToggle={() => setExp(expanded === item.uid ? null : item.uid)}
                      isMuted={mutedItems.has(item.uid)}
                      onToggleMute={() => toggleMute(item.uid)}
                      money={money}
                      onNav={onNav}
                      isMobile={isMobile}
                    />
                  ))}
                  <VerMais total={simRecorrencias.length} shown={shown.sim} secKey="sim" />
                </div>
              </CollapsibleSection>
            </>
          )}

          <SectionHeader label="Despesas Fixas" count={`${despesas.filter((r) => r.ativa).length} ativas`} total={totalDesp === null ? `${quebraEmLinha(resumoLocal.porMoeda, "total_monthly_expense")}/mês` : `−${dinheiro(totalDesp, moedaLocal)}/mês`} color={T.red} secKey="desp" open={secOpen.desp} />
          <CollapsibleSection open={secOpen.desp}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingBottom: 8 }}>
              {despesas.slice(0, shown.desp).map((r) => (
                <RecRow key={r.id} r={r} isExp={expanded === r.id} onToggle={() => setExp(expanded === r.id ? null : r.id)} onTogglePause={() => toggle(r.id, !r.ativa)} onExcluir={handleExcluirRec} onNav={onNav} onEditar={onEditar} isMobile={isMobile} />
              ))}
              <VerMais total={despesas.length} shown={shown.desp} secKey="desp" />
            </div>
          </CollapsibleSection>

          <SectionHeader label="Receitas Fixas" count={`${receitas.filter((r) => r.ativa).length} ativas`} total={totalRec === null ? `${quebraEmLinha(resumoLocal.porMoeda, "total_monthly_income")}/mês` : `+${dinheiro(totalRec, moedaLocal)}/mês`} color={T.green} secKey="rec" open={secOpen.rec} />
          <CollapsibleSection open={secOpen.rec}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingBottom: 8 }}>
              {receitas.slice(0, shown.rec).map((r) => (
                <RecRow key={r.id} r={r} isExp={expanded === r.id} onToggle={() => setExp(expanded === r.id ? null : r.id)} onTogglePause={() => toggle(r.id, !r.ativa)} onExcluir={handleExcluirRec} onNav={onNav} onEditar={onEditar} isMobile={isMobile} />
              ))}
              <VerMais total={receitas.length} shown={shown.rec} secKey="rec" />
            </div>
          </CollapsibleSection>
        </div>
        <RightPanel />
      </div>
      </>)}
    </div>
  );
}
