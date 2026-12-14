import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { T } from "../tokens";
import { G, NUM } from "../typography";
import { PageTitle, PageEnter, Card } from "../components/primitives";
import { CardEmptyWithCta } from "../features/shellExtras.jsx";
import { useCalendarData } from "../features/calendar/useCalendarData.js";
import {
  monthMatrix,
  weekMatrix,
  monthLabel,
  monthTotals,
  dayLongLabel,
  partsOfYmd,
  pad2,
  ymd,
  WEEKDAYS,
} from "../features/calendar/calendarModel.js";

const MONTHS_ABBR = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
function weekLabel(ymdStr) {
  const base = new Date(`${ymdStr}T00:00:00`);
  if (Number.isNaN(base.getTime())) return "";
  const start = new Date(base);
  start.setDate(base.getDate() - base.getDay());
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const sm = MONTHS_ABBR[start.getMonth()];
  const em = MONTHS_ABBR[end.getMonth()];
  return start.getMonth() === end.getMonth()
    ? `${start.getDate()}–${end.getDate()} ${sm}`
    : `${start.getDate()} ${sm} – ${end.getDate()} ${em}`;
}
import { shouldUseRealData } from "../dataMode.js";
import { FC, editTransactionSearch } from "../routing/searchContract.js";
import { baseMoneyFormatters, useBaseCurrencyMoney } from "../money/useBaseCurrencyMoney.js";
import { formatMoney } from "../money/formatMoney.js";
import { PendingToday, useBlockToday } from "../features/cardHub/useToday.js";

/**
 * Os formatadores na moeda BASE da organização (#315), para os totais do mês e do
 * dia — antes um `Intl.NumberFormat(..., "BRL")` de módulo, que escrevia "R$" em
 * qualquer base. Contexto e não prop porque KPIs, lista do dia e grade (em mais de
 * um lugar cada) escrevem dinheiro; o padrão é "moeda desconhecida" → travessão.
 */
const CalendarMoney = createContext(baseMoneyFormatters(null));

/** Um lançamento na moeda DELE (a da conta em que caiu); sem moeda declarada, a base. */
function fmtEvent(e, money) {
  const abs = Math.abs(Number(e.value) || 0);
  return e.currency ? formatMoney(abs, e.currency) : money.fmtIntl(abs);
}
const fmtShort = (v) => `${v < 0 ? "−" : "+"}${Math.round(Math.abs(Number(v || 0))).toLocaleString("pt-BR")}`;
const ghost = { ...G, fontSize: 11, color: T.inkGhost };

const PAY_LABELS = { pix: "Pix", credit: "Cartão de crédito", credit_card: "Cartão de crédito", debit: "Débito", debit_card: "Débito", cash: "Dinheiro", boleto: "Boleto", transfer: "Transferência", bank_transfer: "Transferência bancária", money: "Dinheiro" };
const payLabel = (m) => {
  if (!m) return "Outros";
  const key = String(m).toLowerCase();
  return PAY_LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " ");
};

function useIsWide(bp = 1024) {
  const [wide, setWide] = useState(() => (typeof window !== "undefined" ? window.innerWidth >= bp : true));
  useEffect(() => {
    const on = () => setWide(window.innerWidth >= bp);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [bp]);
  return wide;
}

const KIND = {
  income: { color: T.green, bg: T.greenLight, border: T.greenBorder, dot: T.green },
  refund: { color: T.green, bg: T.greenLight, border: T.greenBorder, dot: T.green },
  expense: { color: T.red, bg: T.redLight, border: T.redBorder || "#FECACA", dot: T.red },
  invoice: { color: T.amber, bg: T.amberLight, border: T.amberBorder || "#FDE68A", dot: T.amber },
  adjustment: { color: T.purple, bg: T.purpleLight, border: T.purpleBorder || "#DDD6FE", dot: T.purple },
};
function evColors(e) {
  const base = KIND[e.kind] || KIND.expense;
  if (e.kind === "expense" && !e.paid) return { color: T.inkLight, bg: "transparent", border: T.border, dot: T.inkFaint };
  return base;
}

function mockByDay(todayYmd) {
  const { year, month } = partsOfYmd(todayYmd);
  const d = (day) => `${year}-${pad2(month)}-${pad2(day)}`;
  const exp = (id, desc, value, cat, pm) => ({ id, kind: "expense", type: "expense", desc, value, paid: true, paymentMethod: pm, category: cat });
  return {
    [d(5)]: [{ id: "m1", kind: "income", type: "income", desc: "Salário", value: 7500, paid: true, paymentMethod: "pix", category: "Salário" }],
    [d(10)]: [
      exp("m2", "iFood", -68, "Alimentação", "credit"),
      exp("m3", "Padaria", -24, "Alimentação", "pix"),
      exp("m4", "Mercado", -380, "Mercado", "credit"),
      exp("m5", "Internet", -150, "Casa", "pix"),
      exp("m6", "Uber", -32, "Transporte", "debit"),
      exp("m7", "Pet shop", -130, "Pets", "debit"),
    ],
    [d(12)]: [{ id: null, kind: "invoice", type: "expense", desc: "Fatura Nubank", value: -2340, paid: false, paymentMethod: "credit", category: "Fatura de cartão" }],
  };
}

function filterByDay(byDay, filters) {
  const out = {};
  for (const [day, evs] of Object.entries(byDay)) {
    const kept = evs.filter((e) => {
      // Ajustes de saldo não são entrada/saída nem têm forma de pagamento:
      // não são afetados pelos filtros de tipo/forma.
      if (e.kind === "adjustment") return true;
      const typeOk = e.value >= 0 ? filters.income : filters.expense;
      const m = e.paymentMethod || "outros";
      return typeOk && !filters.hiddenPays.has(m);
    });
    if (kept.length) out[day] = kept;
  }
  return out;
}

function groupByCategory(events) {
  const map = new Map();
  for (const e of events) {
    const k = e.category || "Sem categoria";
    if (!map.has(k)) map.set(k, { name: k, items: [], total: 0 });
    const g = map.get(k);
    g.items.push(e);
    g.total += e.value;
  }
  return [...map.values()].sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
}

/** Calendário Financeiro v2 — workspace, estado no URL (deep-linkável). */
export function CalendarPage(props) {
  // F-H2: o mês aberto, o dia marcado e o "Hoje" são os da organização; sem o dia ainda, Carregando/Erro (nunca o relógio do aparelho).
  const block = useBlockToday();
  if (!block.today) return <PendingToday state={block.state} onRetry={block.retry} />;
  return <CalendarPageContent {...props} todayYmd={block.today} />;
}

function CalendarPageContent({ organizationId = null, dataMode = "live", isMobile = false, onNewTransaction, transactionsRefreshToken = 0, todayYmd }) {
  const live = shouldUseRealData(organizationId, dataMode);
  const money = useBaseCurrencyMoney(organizationId, { live });
  const navigate = useNavigate();
  const search = useSearch({ strict: false });
  const today = useMemo(() => partsOfYmd(todayYmd), [todayYmd]);
  const isWide = useIsWide(1024);

  // Estado derivado do URL (fonte de verdade).
  const cursor = useMemo(() => {
    const m = search?.[FC.CAL_MONTH];
    if (m && /^\d{4}-\d{2}$/.test(m)) {
      const [y, mo] = m.split("-").map(Number);
      return { year: y, month: mo };
    }
    return { year: today.year, month: today.month };
  }, [search, today]);
  const selected = search?.[FC.CAL_DAY] && /^\d{4}-\d{2}-\d{2}$/.test(search[FC.CAL_DAY]) ? search[FC.CAL_DAY] : today.ymd;
  const view = search?.[FC.CAL_VIEW] === "week" ? "week" : "month";
  const hiddenTypes = useMemo(() => new Set((search?.[FC.CAL_HIDE] || "").split(",").filter(Boolean)), [search]);
  const hiddenPays = useMemo(() => new Set((search?.[FC.CAL_PAY] || "").split(",").filter(Boolean)), [search]);
  const filters = useMemo(
    () => ({ income: !hiddenTypes.has("income"), expense: !hiddenTypes.has("expense"), hiddenPays }),
    [hiddenTypes, hiddenPays],
  );

  const patch = useCallback((p) => navigate({ search: (prev) => ({ ...prev, ...p }), replace: true }), [navigate]);
  const shiftMonth = useCallback(
    (delta) => {
      let { year, month } = cursor;
      month += delta;
      if (month < 1) { year -= 1; month = 12; }
      if (month > 12) { year += 1; month = 1; }
      patch({ [FC.CAL_MONTH]: `${year}-${pad2(month)}` });
    },
    [cursor, patch],
  );
  const shiftWeek = useCallback(
    (delta) => {
      const d = new Date(`${selected}T00:00:00`);
      d.setDate(d.getDate() + delta * 7);
      const y = d.getFullYear();
      const mo = d.getMonth() + 1;
      patch({ [FC.CAL_DAY]: ymd(y, mo, d.getDate()), [FC.CAL_MONTH]: `${y}-${pad2(mo)}` });
    },
    [selected, patch],
  );
  const shiftPeriod = useCallback((delta) => (view === "week" ? shiftWeek(delta) : shiftMonth(delta)), [view, shiftWeek, shiftMonth]);
  // Na visão Semana, a semana pode atravessar a virada do mês — as células dos
  // dias do mês vizinho são clicáveis (ver Grid/`week`). Sem mover `fc_cal_m`
  // junto, o hook segue buscando só o mês do cursor: selecionar um desses dias
  // renderizava o card de "vazio confiante" inteiro (o mês certo nunca foi
  // buscado). Achado #4 da 2ª rodada de revisão da PR #94.
  const pick = useCallback(
    (ymdStr) => {
      const [y, mo] = ymdStr.split("-").map(Number);
      const monthChanged = y !== cursor.year || mo !== cursor.month;
      patch(monthChanged ? { [FC.CAL_DAY]: ymdStr, [FC.CAL_MONTH]: `${y}-${pad2(mo)}` } : { [FC.CAL_DAY]: ymdStr });
    },
    [patch, cursor.year, cursor.month],
  );
  const setView = useCallback((v) => patch({ [FC.CAL_VIEW]: v === "week" ? "week" : undefined }), [patch]);
  const goToday = useCallback(() => patch({ [FC.CAL_MONTH]: `${today.year}-${pad2(today.month)}`, [FC.CAL_DAY]: today.ymd }), [patch, today]);
  const toggleType = useCallback(
    (k) => {
      const next = new Set(hiddenTypes);
      next.has(k) ? next.delete(k) : next.add(k);
      patch({ [FC.CAL_HIDE]: [...next].join(",") || undefined });
    },
    [hiddenTypes, patch],
  );
  const toggleMethod = useCallback(
    (m) => {
      const next = new Set(hiddenPays);
      next.has(m) ? next.delete(m) : next.add(m);
      patch({ [FC.CAL_PAY]: [...next].join(",") || undefined });
    },
    [hiddenPays, patch],
  );
  const openEdit = useCallback(
    (e, ev) => {
      ev?.stopPropagation();
      if (!e?.id) return;
      navigate({ search: (prev) => editTransactionSearch(prev, e.id) });
    },
    [navigate],
  );
  const seeExtrato = useCallback(() => navigate({ to: "/transactions", search: { [FC.DATE]: selected } }), [navigate, selected]);

  // Painel de Transação aberto (overlay) → o popover deve "resistir" ao dismiss.
  const txModalOpen = Boolean(search?.[FC.MODAL] || search?.[FC.TX]);
  // Popover do dia ancorado à célula (desktop). Fecha ao trocar período.
  const [popover, setPopover] = useState(null);
  const pickCell = useCallback((ymdStr, rect) => { pick(ymdStr); setPopover(rect ? { rect } : null); }, [pick]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setPopover(null); }, [view, cursor.year, cursor.month]);

  const liveData = useCalendarData({
    organizationId,
    year: cursor.year,
    month: cursor.month,
    enabled: live,
    // Mesmo token de invalidação usado por Cartões/Recorrências (App.jsx): sem ele
    // o calendário nunca soube que uma transação nova tinha sido criada em outra tela.
    transactionsRefreshToken,
  });
  const mock = useMemo(() => (dataMode === "mock" ? mockByDay(todayYmd) : {}), [dataMode, todayYmd]);
  const rawByDay = live ? liveData.byDay : mock;

  const payMethods = useMemo(() => {
    const set = new Set();
    // Ajustes de saldo não têm forma de pagamento e bypassam o filtro — fora da lista.
    for (const evs of Object.values(rawByDay)) for (const e of evs) if (e.kind !== "adjustment") set.add(e.paymentMethod || "outros");
    return [...set];
  }, [rawByDay]);

  const byDay = useMemo(() => filterByDay(rawByDay, filters), [rawByDay, filters]);
  const totals = useMemo(() => monthTotals(rawByDay), [rawByDay]);
  const grid = useMemo(
    () => (view === "week" ? weekMatrix(selected, cursor.year, cursor.month) : monthMatrix(cursor.year, cursor.month)),
    [view, selected, cursor],
  );
  const selectedEvents = byDay[selected] || [];
  // Convenção do repo (ver AccountsPage): "carregando" só cobre o 1º carregamento
  // do período (`!hasLoaded`) — uma revalidação em segundo plano (token bumpado
  // com o mesmo mês) já tem dados válidos pra mostrar via stale-while-revalidate,
  // então não deve regredir a lista pro estado de loading.
  //
  // `!liveData.hasLoaded` (agora que só vira true no sucesso — ver useCalendarData)
  // significa "nunca carregamos este período com sucesso": enquanto isso for
  // verdade, um `byDay` vazio é uma LACUNA de informação, não o fato "não há
  // lançamentos" — daí periodLoading/periodLoadFailed cobrirem KPIs, cabeçalho do
  // dia e o "vazio" do DayList.
  const periodNeverLoaded = live && !liveData.hasLoaded;
  const periodLoading = periodNeverLoaded && liveData.loading;
  const periodLoadFailed = periodNeverLoaded && Boolean(liveData.error);
  // Já carregamos com sucesso ao menos uma vez, mas a ÚLTIMA revalidação falhou
  // (ex.: token bumpado por uma transação nova, e o refetch deu erro). Os dados
  // na tela continuam válidos (stale-while-revalidate) — não escondemos nada —,
  // mas o usuário precisa de uma pista LOCAL disso, mesmo quando o dia
  // selecionado tem eventos (senão a falha fica invisível — achado #2 da 2ª
  // rodada de revisão; no mobile a faixa vermelha do topo pode estar fora da
  // tela).
  const periodStaleError = live && liveData.hasLoaded && Boolean(liveData.error);

  const navBtn = { ...G, width: 32, height: 32, borderRadius: 9, border: `1px solid ${T.border}`, background: T.surface, cursor: "pointer", fontSize: 15, color: T.inkMid, display: "inline-grid", placeItems: "center" };

  return (
    <CalendarMoney.Provider value={money}>
    <PageEnter>
      <div style={{ ...G, fontSize: 11, color: T.inkLight, marginBottom: 6 }}>Planejamento · Rotina</div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <PageTitle sans="Calendário" serif="Financeiro" />
        <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
          <button style={{ ...navBtn, width: "auto", padding: "0 12px", fontSize: 13, fontWeight: 600 }} onClick={goToday}>Hoje</button>
          <button style={navBtn} onClick={() => shiftPeriod(-1)} aria-label={view === "week" ? "Semana anterior" : "Mês anterior"}>‹</button>
          <span style={{ ...G, fontWeight: 700, fontSize: 15, minWidth: 130, textAlign: "center" }}>{view === "week" ? weekLabel(selected) : monthLabel(cursor.year, cursor.month)}</span>
          <button style={navBtn} onClick={() => shiftPeriod(1)} aria-label={view === "week" ? "Próxima semana" : "Próximo mês"}>›</button>
          <Segmented value={view} onChange={setView} />
        </div>
      </div>

      {/* Feedback de busca: carregando e erro são mutuamente exclusivos (o hook nunca
          liga os dois ao mesmo tempo) e distintos do estado "vazio" — evita a ambiguidade
          que já mordeu o app antes de confundir ausência de dados com falha/espera. */}
      {live && liveData.loading ? (
        <div style={{ ...G, fontSize: 12, color: T.blue, background: T.blueLight, borderRadius: 9, padding: "9px 12px", marginBottom: 12 }}>Carregando lançamentos do mês…</div>
      ) : null}
      {live && liveData.error ? (
        <div style={{ ...G, fontSize: 12, color: T.red, background: T.redLight, borderRadius: 9, padding: "9px 12px", marginBottom: 12 }}>{liveData.error}</div>
      ) : null}

      <KpiCards totals={totals} unknownLoading={periodLoading} unknownError={periodLoadFailed} />

      {isWide ? (
        <div style={{ display: "grid", gridTemplateColumns: "320px minmax(0, 1fr)", gap: 20, marginTop: 16, alignItems: "start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <MiniCalendar year={cursor.year} month={cursor.month} todayYmd={today.ymd} selected={selected} onPick={pick} onShift={shiftMonth} />
            <Filters filters={filters} hiddenTypes={hiddenTypes} onToggleType={toggleType} onToggleMethod={toggleMethod} payMethods={payMethods} />
            <DayList selected={selected} events={selectedEvents} onEdit={openEdit} onNew={onNewTransaction} onSeeExtrato={seeExtrato} isLoading={periodLoading} loadFailed={periodLoadFailed} staleError={periodStaleError} />
          </div>
          <div>
            <Grid grid={grid} byDay={byDay} todayYmd={today.ymd} selected={selected} onPick={pick} onPickCell={pickCell} onEdit={openEdit} week={view === "week"} />
          </div>
          {popover ? (
            <DayPopover anchor={popover.rect} onClose={() => setPopover(null)} lockDismiss={txModalOpen}>
              <DayList
                selected={selected}
                events={selectedEvents}
                onEdit={openEdit}
                onNew={onNewTransaction}
                onSeeExtrato={() => { setPopover(null); seeExtrato(); }}
                onClose={() => setPopover(null)}
                isLoading={periodLoading}
                loadFailed={periodLoadFailed}
                staleError={periodStaleError}
              />
            </DayPopover>
          ) : null}
        </div>
      ) : (
        <>
          <div style={{ marginTop: 14 }}>
            <Grid grid={grid} byDay={byDay} todayYmd={today.ymd} selected={selected} onPick={pick} onEdit={openEdit} week={view === "week"} compact />
          </div>
          <div style={{ marginTop: 14 }}>
            <DayList selected={selected} events={selectedEvents} onEdit={openEdit} onNew={onNewTransaction} onSeeExtrato={seeExtrato} isLoading={periodLoading} loadFailed={periodLoadFailed} staleError={periodStaleError} />
          </div>
        </>
      )}
    </PageEnter>
    </CalendarMoney.Provider>
  );
}

function Segmented({ value, onChange }) {
  const opt = (v, label) => (
    <button
      onClick={() => onChange(v)}
      style={{ ...G, border: "none", background: value === v ? T.ink : "transparent", color: value === v ? "#fff" : T.inkMid, fontSize: 13, fontWeight: 600, padding: "7px 16px", cursor: "pointer" }}
    >
      {label}
    </button>
  );
  return (
    <div style={{ display: "inline-flex", border: `1px solid ${T.border}`, borderRadius: 10, overflow: "hidden", background: T.surface }}>
      {opt("week", "Semana")}
      {opt("month", "Mês")}
    </div>
  );
}

function KpiCards({ totals, unknownLoading = false, unknownError = false }) {
  const fmt = useContext(CalendarMoney).fmtIntl;
  // Enquanto o período nunca carregou com sucesso (1º carregamento em voo ou já
  // falhou), "R$ 0,00 / 0 lançamentos" é uma AFIRMAÇÃO falsa sobre o mês — não
  // sabemos ainda. Troca o valor por um placeholder e o rótulo por um aviso.
  const unknown = unknownLoading || unknownError;
  const cards = [
    { l: "Receitas", id: "entradas", v: totals.income, sub: `${totals.incomeCount} ${totals.incomeCount === 1 ? "lançamento" : "lançamentos"}`, grad: "linear-gradient(135deg,#059669,#10B981)", ic: "↑" },
    { l: "Despesas", id: "saidas", v: totals.expense, sub: `${totals.expenseCount} ${totals.expenseCount === 1 ? "lançamento" : "lançamentos"}`, grad: "linear-gradient(135deg,#DC2626,#EF4444)", ic: "↓" },
    { l: "Saldo do mês", id: "saldo", v: totals.net, sub: totals.net >= 0 ? "superávit" : "déficit", grad: "linear-gradient(135deg,#0F0F0D,#374151)", ic: "≈" },
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
      {cards.map((c) => (
        <div key={c.l} style={{ borderRadius: 14, padding: "16px 18px", color: "#fff", background: c.grad, position: "relative", overflow: "hidden", boxShadow: T.md }}>
          <span style={{ position: "absolute", right: 14, top: 12, fontSize: 22, opacity: 0.85 }}>{c.ic}</span>
          <div style={{ ...G, fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", opacity: 0.92 }}>{c.l}</div>
          <div data-testid={`kpi-value-${c.id}`} style={{ ...G, ...NUM, fontSize: 27, fontWeight: 800, letterSpacing: "-0.02em", marginTop: 5 }}>{unknown ? "—" : fmt(c.v)}</div>
          <div style={{ ...G, fontSize: 12, opacity: 0.9, marginTop: 2 }}>{unknown ? (unknownError ? "não foi possível carregar" : "carregando…") : c.sub}</div>
        </div>
      ))}
    </div>
  );
}

function MiniCalendar({ year, month, todayYmd, selected, onPick, onShift }) {
  const weeks = useMemo(() => monthMatrix(year, month), [year, month]);
  const miniBtn = { ...G, width: 22, height: 22, borderRadius: 7, border: `1px solid ${T.border}`, background: T.surface, cursor: "pointer", fontSize: 12, color: T.inkMid };
  return (
    <Card style={{ padding: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ ...G, fontSize: 13, fontWeight: 700 }}>{monthLabel(year, month)}</span>
        <span style={{ display: "flex", gap: 5 }}>
          <button style={miniBtn} onClick={() => onShift(-1)} aria-label="Mês anterior">‹</button>
          <button style={miniBtn} onClick={() => onShift(1)} aria-label="Próximo mês">›</button>
        </span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }}>
        {["D", "S", "T", "Q", "Q", "S", "S"].map((w, i) => (
          <span key={i} style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkGhost, textAlign: "center", padding: "2px 0" }}>{w}</span>
        ))}
        {weeks.flat().map((cell, i) => {
          if (!cell) return <span key={i} />;
          const isToday = cell.ymd === todayYmd;
          const isSel = cell.ymd === selected;
          return (
            <button
              key={i}
              onClick={() => onPick(cell.ymd)}
              style={{
                ...G, ...NUM, fontSize: 11, textAlign: "center", padding: "5px 0", borderRadius: 7, border: isSel ? `1.5px solid ${T.blue}` : "1px solid transparent",
                background: isToday ? T.blue : "transparent", color: isToday ? "#fff" : T.inkMid, fontWeight: isToday || isSel ? 700 : 500, cursor: "pointer",
              }}
            >
              {cell.day}
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function Filters({ filters, onToggleType, onToggleMethod, payMethods }) {
  const flt = { ...G, fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: T.inkLight, margin: "2px 0 8px" };
  const row = { ...G, display: "flex", alignItems: "center", gap: 9, padding: "5px 2px", fontSize: 13, color: T.inkMid, cursor: "pointer" };
  const Box = ({ on }) => (
    <span style={{ width: 16, height: 16, borderRadius: 5, border: `1.5px solid ${on ? T.ink : T.border}`, background: on ? T.ink : "transparent", display: "grid", placeItems: "center", fontSize: 11, color: "#fff", flexShrink: 0 }}>{on ? "✓" : ""}</span>
  );
  const Leg = ({ c }) => <span style={{ width: 9, height: 9, borderRadius: 9999, background: c, flexShrink: 0 }} />;
  return (
    <Card style={{ padding: 14 }}>
      <div style={flt}>Exibir</div>
      <label style={row} onClick={() => onToggleType("income")}><Box on={filters.income} /><Leg c={T.greenBar} />Receitas</label>
      <label style={row} onClick={() => onToggleType("expense")}><Box on={filters.expense} /><Leg c={T.redBar} />Despesas</label>
      {payMethods.length ? (
        <>
          <div style={{ ...flt, marginTop: 12 }}>Forma de pagamento</div>
          {payMethods.map((m) => (
            <label key={m} style={row} onClick={() => onToggleMethod(m)}><Box on={!filters.hiddenPays.has(m)} />{payLabel(m)}</label>
          ))}
        </>
      ) : null}
    </Card>
  );
}

const CAP = 50; // máximo de itens renderizados na lista do dia (o resto vai pro extrato)

function MoreRow({ n, onSeeExtrato }) {
  return (
    <button
      onClick={onSeeExtrato}
      style={{ ...G, width: "100%", textAlign: "left", border: "none", background: "transparent", color: T.blue, fontSize: 12, fontWeight: 600, padding: "9px 4px", cursor: "pointer", borderTop: `1px solid ${T.border}` }}
    >
      + {n} {n === 1 ? "outro" : "outros"} — ver no extrato →
    </button>
  );
}

function DayList({ selected, events, onEdit, onNew, onSeeExtrato, onClose, isLoading = false, loadFailed = false, staleError = false }) {
  const fmt = useContext(CalendarMoney).fmtIntl;
  const [mode, setMode] = useState("category"); // category | list
  const [open, setOpen] = useState({});
  // Ajustes de saldo entram no SALDO, fora de Receitas/Despesas.
  const income = events.filter((e) => e.kind !== "adjustment" && e.value >= 0).reduce((s, e) => s + e.value, 0);
  const expense = events.filter((e) => e.kind !== "adjustment" && e.value < 0).reduce((s, e) => s + -e.value, 0);
  const adjust = events.filter((e) => e.kind === "adjustment").reduce((s, e) => s + e.value, 0);
  const dayNet = income - expense + adjust;
  const groups = useMemo(() => groupByCategory(events), [events]);
  const dense = events.length > 6;
  const useGroups = mode === "category" && groups.length > 1;

  const Item = ({ e, indent }) => {
    const c = evColors(e);
    // Ajuste de saldo não é transação → não abre o Painel de Transação.
    const clickable = Boolean(e.id) && e.kind !== "adjustment";
    return (
      <div
        onClick={clickable ? (ev) => onEdit(e, ev) : undefined}
        style={{ display: "flex", alignItems: "center", gap: 10, padding: indent ? "8px 4px 8px 24px" : "9px 6px", borderRadius: 9, cursor: clickable ? "pointer" : "default" }}
        onMouseEnter={(ev) => { if (clickable) ev.currentTarget.style.background = T.grayLight; }}
        onMouseLeave={(ev) => { ev.currentTarget.style.background = "transparent"; }}
      >
        <span style={{ width: 8, height: 8, borderRadius: 9999, flexShrink: 0, background: c.dot }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ ...G, fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e.desc}</div>
          <div style={{ ...G, fontSize: 11, color: T.inkLight }}>{e.kind === "adjustment" ? "Ajuste de saldo" : [payLabel(e.paymentMethod), mode === "list" ? e.category : null].filter(Boolean).join(" · ")}</div>
        </div>
        <span style={{ ...G, ...NUM, fontSize: 13, fontWeight: 700, color: c.dot }}>{fmtShort(e.value)}</span>
      </div>
    );
  };

  return (
    <Card style={{ padding: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ ...G, fontWeight: 800, fontSize: 14 }}>{dayLongLabel(selected) || "Selecione um dia"}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {/* "0 lançamentos" enquanto o período nunca carregou é a mesma afirmação
              falsa do KpiCards — troca por um rótulo neutro nesse caso. */}
          <span style={{ ...G, ...ghost }}>
            {isLoading ? "carregando…" : loadFailed ? "—" : `${events.length} ${events.length === 1 ? "lançamento" : "lançamentos"}`}
          </span>
          {onClose ? (
            <button onClick={onClose} aria-label="Fechar" style={{ border: "none", background: "none", cursor: "pointer", color: T.inkLight, display: "inline-flex", padding: 2 }}>
              <X size={16} />
            </button>
          ) : null}
        </div>
      </div>
      {staleError ? (
        // Já carregamos com sucesso antes (os dados abaixo são válidos, ainda que
        // desatualizados), mas a ÚLTIMA revalidação falhou. Mostra a pista aqui —
        // junto do dia selecionado — mesmo quando ele TEM eventos: no mobile a
        // faixa vermelha do topo pode estar fora da tela, e "tem dado" não pode
        // silenciar "o dado pode estar velho".
        <div style={{ ...G, fontSize: 11, color: T.red, background: T.redLight, borderRadius: 8, padding: "6px 9px", margin: "8px 0 0" }}>
          Não foi possível atualizar agora — mostrando os últimos lançamentos carregados.
        </div>
      ) : null}
      {events.length ? (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, margin: "11px 0 8px" }}>
            {[{ l: "Receitas", v: income, c: T.green }, { l: "Despesas", v: expense, c: T.red }].map((s) => (
              <div key={s.l} style={{ minWidth: 0, border: `1px solid ${T.border}`, borderRadius: 9, padding: "7px 9px" }}>
                <div style={{ ...G, fontSize: 11, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: T.inkLight }}>{s.l}</div>
                <div style={{ ...G, ...NUM, fontSize: 13, fontWeight: 800, color: s.c, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{fmt(s.v)}</div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, border: `1px solid ${T.border}`, borderRadius: 9, padding: "8px 11px", marginBottom: 8 }}>
            <span style={{ ...G, fontSize: 11, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: T.inkLight }}>Saldo do dia{adjust !== 0 ? " (c/ ajuste)" : ""}</span>
            <span style={{ ...G, ...NUM, fontSize: 14, fontWeight: 800, color: dayNet < 0 ? T.red : T.green, whiteSpace: "nowrap" }}>{fmt(dayNet)}</span>
          </div>
          {dense ? (
            <div style={{ display: "inline-flex", border: `1px solid ${T.border}`, borderRadius: 8, overflow: "hidden", marginBottom: 4 }}>
              {["category", "list"].map((m) => (
                <button key={m} onClick={() => setMode(m)} style={{ ...G, border: "none", background: mode === m ? T.ink : "transparent", color: mode === m ? "#fff" : T.inkMid, fontSize: 11, fontWeight: 600, padding: "5px 11px", cursor: "pointer" }}>{m === "category" ? "Por categoria" : "Lista"}</button>
              ))}
            </div>
          ) : null}
          <div className="fincla-scroll-y" style={{ maxHeight: 300, overflowY: "auto", margin: "0 -4px", padding: "0 4px" }}>
            {useGroups
              ? groups.map((g) => {
                  const isOpen = open[g.name] ?? !dense;
                  const extra = g.items.length - CAP;
                  return (
                    <div key={g.name} style={{ borderTop: `1px solid ${T.border}` }}>
                      <div onClick={() => setOpen((o) => ({ ...o, [g.name]: !isOpen }))} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 4px", cursor: "pointer" }}>
                        <span style={{ ...ghost, width: 12, fontSize: 11 }}>{isOpen ? "▾" : "▸"}</span>
                        <span style={{ ...G, flex: 1, fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{g.name}</span>
                        <span style={{ ...ghost, fontSize: 11 }}>{g.items.length}</span>
                        <span style={{ ...G, ...NUM, fontSize: 13, fontWeight: 700, color: g.total < 0 ? T.red : T.green }}>{fmtShort(g.total)}</span>
                      </div>
                      {isOpen ? g.items.slice(0, CAP).map((e, i) => <Item key={e.id || i} e={e} indent />) : null}
                      {isOpen && extra > 0 ? <MoreRow n={extra} onSeeExtrato={onSeeExtrato} /> : null}
                    </div>
                  );
                })
              : (
                <>
                  {events.slice(0, CAP).map((e, i) => <div key={e.id || i} style={{ borderTop: `1px solid ${T.border}` }}><Item e={e} /></div>)}
                  {events.length > CAP ? <MoreRow n={events.length - CAP} onSeeExtrato={onSeeExtrato} /> : null}
                </>
              )}
          </div>
        </>
      ) : isLoading ? (
        // Enquanto busca, NÃO usar o mesmo componente do "vazio de verdade" — senão
        // o usuário lê "nenhum lançamento" antes da resposta da API chegar.
        <div style={{ ...G, fontSize: 12.5, color: T.inkLight, marginTop: 8 }}>Carregando lançamentos…</div>
      ) : loadFailed ? (
        // Só aparece quando o período NUNCA carregou com sucesso (byDay={} é uma
        // lacuna, não um fato) — depois de já ter carregado uma vez, uma falha de
        // revalidação vira o aviso `staleError` acima, e este dia (se realmente
        // vazio nos dados válidos que já temos) cai no CardEmptyWithCta normal.
        <div style={{ ...G, fontSize: 12.5, color: T.red, marginTop: 8 }}>Não foi possível carregar os lançamentos deste dia.</div>
      ) : (
        <CardEmptyWithCta icon="📅" iconSize={22} title="Nenhum lançamento neste dia" sub="Use os botões abaixo para registrar uma transação ou ver o extrato completo." />
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        {onNew ? (
          <button onClick={() => onNew(selected)} style={{ ...G, flex: 1, borderRadius: 9, border: `1.5px dashed ${T.border}`, background: "transparent", color: T.inkMid, fontSize: 12, fontWeight: 600, padding: "8px 0", cursor: "pointer" }}>+ Nova neste dia</button>
        ) : null}
        <button onClick={onSeeExtrato} style={{ ...G, flex: 1, borderRadius: 9, border: "none", background: "transparent", color: T.blue, fontSize: 12.5, fontWeight: 600, padding: "8px 0", cursor: "pointer" }}>
          {events.length ? `Ver ${events.length} no extrato →` : "Ver no extrato →"}
        </button>
      </div>
    </Card>
  );
}

/** Popover do dia ancorado à célula, com flip quando não há espaço lateral. */
function DayPopover({ anchor, onClose, children, lockDismiss = false }) {
  const ref = useRef(null);
  const WIDTH = 330;
  const [pos, setPos] = useState({ left: anchor.right + 8, top: anchor.top, ready: false });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ph = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 8;
    let left = anchor.right + gap; // tenta à direita
    if (left + WIDTH > vw - gap) {
      left = anchor.left - WIDTH - gap; // flip para a esquerda
      if (left < gap) left = Math.min(Math.max(anchor.left, gap), vw - WIDTH - gap); // sem espaço lateral → clampa
    }
    const top = Math.min(Math.max(anchor.top, gap), Math.max(gap, vh - ph - gap));
    setPos({ left, top, ready: true });
  }, [anchor]);

  // a11y: foca o popover ao abrir (Esc fecha; Tab navega pelo conteúdo).
  useEffect(() => {
    ref.current?.focus?.({ preventScroll: true });
  }, []);

  useEffect(() => {
    // Enquanto o Painel de Transação está aberto, o popover "resiste": não fecha
    // por Esc nem por cliques fora (inclui interações dentro do painel).
    if (lockDismiss) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    // Rolar a PÁGINA desancoraria o popover da célula → fecha. Mas rolar a lista
    // interna do próprio popover não deve fechá-lo.
    const onScroll = (e) => {
      if (ref.current && ref.current.contains(e.target)) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [onClose, lockDismiss]);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-modal="false"
      aria-label="Lançamentos do dia"
      tabIndex={-1}
      className="fincla-scroll-y"
      style={{ position: "fixed", left: pos.left, top: pos.top, width: WIDTH, maxHeight: "calc(100dvh - 24px)", overflowY: "auto", zIndex: 150, borderRadius: 14, boxShadow: "0 12px 32px rgba(15,15,13,0.16), 0 4px 10px rgba(15,15,13,0.08)", visibility: pos.ready ? "visible" : "hidden", outline: "none" }}
    >
      {children}
    </div>,
    document.body,
  );
}

function Grid({ grid, byDay, todayYmd, selected, onPick, onPickCell, onEdit, week, compact }) {
  const money = useContext(CalendarMoney);
  const cells = grid.flat();
  const minH = week ? 300 : compact ? 64 : 96;
  const maxEv = week ? 10 : 2;
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 7, marginBottom: 7 }}>
        {WEEKDAYS.map((w) => (
          <span key={w} style={{ ...G, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: T.inkGhost, textAlign: "center" }}>{w}</span>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 7 }}>
        {cells.map((cell, i) => {
          if (!cell || (cell.inMonth === false && !week)) return <div key={i} />;
          const evs = byDay[cell.ymd] || [];
          const isToday = cell.ymd === todayYmd;
          const isSel = cell.ymd === selected;
          const dim = cell.inMonth === false;
          // Mantém no máx. 2 linhas de conteúdo: se estoura, mostra 1 chip + "Ver mais".
          const over = evs.length > maxEv;
          const shown = over ? Math.max(1, maxEv - 1) : evs.length;
          const hidden = evs.length - shown;
          return (
            <div
              key={i}
              onClick={(e) => (onPickCell ? onPickCell(cell.ymd, e.currentTarget.getBoundingClientRect()) : onPick(cell.ymd))}
              style={{
                background: dim ? "transparent" : T.surface, borderRadius: 11, padding: 8, cursor: "pointer",
                // Mês (desktop): altura fixa → células vazias e preenchidas iguais.
                ...(week || compact ? { minHeight: minH } : { height: minH, overflow: "hidden" }),
                display: "flex", flexDirection: "column", gap: 4, opacity: dim ? 0.55 : 1,
                border: isSel ? `2px solid ${T.blue}` : isToday ? `1px solid ${T.ink}` : `1px solid ${T.border}`,
              }}
            >
              <span style={{ ...G, fontSize: compact ? 12 : 13.5, fontWeight: isToday ? 800 : 600, color: isToday ? T.ink : T.inkMid }}>{cell.day}{isToday ? " ·hoje" : ""}</span>
              {evs.slice(0, shown).map((e, j) => {
                const c = evColors(e);
                const clickable = Boolean(e.id) && e.kind !== "adjustment";
                return (
                  <span
                    key={e.id || j}
                    onClick={clickable ? (ev) => onEdit(e, ev) : undefined}
                    style={{ ...G, fontSize: 12, fontWeight: 600, borderRadius: 6, padding: "2px 7px", color: c.color, background: c.bg, border: `1px solid ${c.border}`, display: "flex", alignItems: "baseline", gap: 6, cursor: clickable ? "pointer" : "default" }}
                  >
                    <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e.desc}</span>
                    <span style={{ ...NUM, flexShrink: 0 }}>{fmtEvent(e, money)}</span>
                  </span>
                );
              })}
              {hidden > 0 ? (
                <span style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkMid, background: T.grayLight, borderRadius: 6, padding: "2px 7px", textAlign: "center" }}>
                  Ver mais +{hidden}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
