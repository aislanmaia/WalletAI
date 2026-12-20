import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { getTransactionsSummary } from "../../../api/transactions";
import { listBudgets } from "../../../api/budgets";
import { SegmentedControl } from "../../components/SegmentedControl.jsx";
import { SkelBlock } from "../../components/Skeleton.jsx";
import { CARD_PAD, RADIUS, SPACE, T, TOUCH_TARGET, colorTone } from "../../tokens.js";
import { TYPE } from "../../typography.js";
import { cardLedgerLink, invoiceDashboardPath } from "../../routing/invoiceRoute.js";
import { cardInvoiceReconciliationPath } from "../../routing/cardInvoiceImportRoute.js";
import { mergeNavSearch } from "../../routing/searchContract.js";
import { SectionError } from "../dashboard/SectionError.jsx";
import { CategoryBreakdown } from "../invoiceDashboard/CategoryBreakdown.jsx";
import { InvoiceChanges } from "../invoiceDashboard/InvoiceChanges.jsx";
import { RecentItems } from "../invoiceDashboard/RecentItems.jsx";
import { SpendingPace } from "../invoiceDashboard/SpendingPace.jsx";
import { useInvoiceNote } from "../invoiceDashboard/useInvoiceNote.js";
import { NotesDialog } from "../cardHub/NotesDialog.jsx";
import { ExportPanel } from "../export/ExportPanel.jsx";
import { invoiceExportNames } from "../export/invoiceExport.js";
import { useExportSummary } from "../export/useExportSummary.js";
import { requestKey, useKeyedResource } from "../cards/model/hooks/requestKey.js";
import { useCardInvoice } from "../cards/model/hooks/useCardInvoice.js";
import { useFutureCommitments } from "../cards/model/hooks/useFutureCommitments.js";
import { useInvoiceHistory } from "../cards/model/hooks/useInvoiceHistory.js";
import { useInvoicePayment } from "../cards/model/hooks/useInvoicePayment.js";
import { invoiceDates } from "../cards/model/cardLabels.js";
import { addDays, addMonths, compareInvoice, ddmm, fmtCents, monthName, plural, toCents } from "../cards/model/format.js";
import { toInvoice } from "../cards/model/invoiceStatus.js";
import { categoryList } from "../cards/model/invoiceMetrics.js";
import { futureInstallmentsCents } from "../cards/model/limit.js";
import { invoiceMenuItems } from "../cards/model/menus.js";
import { useCardActions } from "./actions/useCardActions.js";
import { AllInvoicesSheet } from "./AllInvoicesSheet.jsx";
import { BarChartCard, evolutionBars, evolutionColor, weekBars } from "./BarChartCard.jsx";
import { useCardTabMenu } from "./CardTabMenuContext.jsx";
import { InvoiceMetric, InvoicePanel, PanelEmpty, PanelError, PanelSkeleton, panelFacts } from "./InvoicePanel.jsx";
import { InvoiceSummaryRows, summaryThemes } from "./InvoiceSummaryRows.jsx";
import { InvoiceThemeSheet, SheetLink } from "./InvoiceThemeSheet.jsx";
import { PANEL } from "../../routing/searchContract.js";
import { useUrlPanel } from "../../routing/useUrlPanel.js";
import { InvoiceStrip, stripTiles } from "./InvoiceStrip.jsx";
import { limitMetric } from "./LimitBar.jsx";
import { TrendRow, trendRows } from "./TrendRow.jsx";

const cardStyle = { background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, padding: CARD_PAD.desktop, display: "flex", flexDirection: "column", gap: SPACE[10], boxSizing: "border-box", minWidth: 0 };
const row = (flex) => ({ display: "flex", flexWrap: "wrap", gap: SPACE[16], alignItems: "stretch", ...(flex ? null : null) });
const grow = (basis, factor = 1) => ({ flex: `${factor} 1 ${basis}px`, minWidth: 0 });
const NO_ROWS = [];
const linkBtn = { ...TYPE.link, color: T.blue, background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" };

/**
 * O ciclo da fatura quando o servidor não mandou `spending_pace`: do dia do fechamento anterior até o dia ANTES deste fechamento
 * (a compra feita no dia do fechamento vai para a fatura seguinte; é o ciclo que a API desenha).
 */
export function cycleOf(card, { year, month }) {
  const { closingDate } = invoiceDates(card, { year, month });
  const prev = addMonths({ year, month }, -1);
  const { closingDate: prevClosing } = invoiceDates(card, prev);
  return closingDate && prevClosing ? { start: prevClosing, end: addDays(closingDate, -1) } : null;
}

/** FA.40: orçamentos só das categorias DESTA fatura que têm orçamento mensal ativo. */
export function budgetRows({ budgets, breakdown, currency }) {
  const byTag = new Map((budgets ?? []).filter((b) => b.period_type === "monthly" && b.is_active !== false).map((b) => [b.tag_id, b]));
  return categoryList(breakdown).filter((c) => c.id != null && byTag.has(c.id)).map((c) => {
    const b = byTag.get(c.id);
    return {
      id: c.id, name: c.name, color: c.color,
      budgetLine: `${c.name} · ${fmtCents(toCents(b.spent_amount), b.currency ?? currency)} de ${fmtCents(toCents(b.amount), b.currency ?? currency)} no mês`,
      invoiceLine: `${fmtCents(c.totalCents, currency)} nesta fatura`,
    };
  });
}

/** Dentro das folhas do celular os blocos do computador vêm sem a caixa do card (a folha já é a caixa). */
const BareContext = createContext(false);
/** Dentro de uma `GrowBox` o card enche a altura da linha, como os irmãos (Owner 04/12: "Saídas por semana" mais baixo que os vizinhos). */
const FillContext = createContext(false);
function Block({ children, style, testId }) {
  const bare = useContext(BareContext);
  const fill = useContext(FillContext);
  if (bare) return <section data-testid={testId} style={{ display: "flex", flexDirection: "column", gap: SPACE[10], minWidth: 0 }}>{children}</section>;
  return <section data-testid={testId} style={{ ...cardStyle, ...(fill ? { flex: 1, minHeight: 0 } : null), ...style }}>{children}</section>;
}
const sectionH2 = (bare) => (bare ? { ...TYPE.kpiLabelMobile, color: T.inkLight, margin: 0 } : { ...TYPE.cardTitle, color: T.ink, margin: 0 });

/** Folha "O que mudou" (FC.14d): segmentado "Por categoria" · "Item a item" sobre o bloco do computador. */
function ChangesTabs({ render }) {
  const [view, setView] = useState("category");
  return (
    <>
      <SegmentedControl size="mobile" role="tablist" ariaLabel="Ver mudanças" value={view} onChange={setView} options={[{ value: "category", label: "Por categoria" }, { value: "item", label: "Item a item" }]} />
      {render(view)}
    </>
  );
}
function GrowBox({ basis, children }) {
  const bare = useContext(BareContext);
  if (bare) return <div style={{ minWidth: 0 }}>{children}</div>;
  return <div style={{ ...grow(basis, 1), display: "flex", flexDirection: "column" }}><FillContext.Provider value={true}>{children}</FillContext.Provider></div>;
}

function BlockSkeleton({ height = 200 }) {
  return <Block style={{ minHeight: height }}><SkelBlock height={height - 40} /></Block>;
}

/** "Saídas por semana" (FA.34–FA.37): só compras avulsas; cada barra abre o Extrato desta fatura com o chip da semana. */
function WeeksBlock({ resource, model, color, onPick, installmentsText }) {
  const [hot, setHot] = useState(null);
  const bare = useContext(BareContext);
  if (resource.status === "error") return <Block testId="weeks-block"><SectionError text="Não foi possível carregar o resumo." onRetry={resource.retry} /></Block>;
  if (resource.status !== "ready" || !model) return <Block testId="weeks-block"><h2 style={{ ...TYPE.cardTitle, margin: 0 }}>Saídas por semana</h2><SkelBlock height={170} /></Block>;
  const max = Math.max(0, ...model.weeks.map((w) => w.cents ?? 0));
  const defaultKey = model.weeks.find((w) => w.cents === max && max > 0)?.weekStart ?? null;
  const bars = model.weeks.map((w) => ({
    key: w.weekStart, label: w.inProgress ? `${w.rangeLabel} em curso` : w.rangeLabel, valueText: w.valueText, heightPct: w.heightPct, color: w.inProgress ? colorTone(color, "light") : color ?? T.categoryNeutral,
    shortLabel: w.inProgress ? "em curso" : ddmm(w.start), selected: (hot ?? defaultKey) === w.weekStart, inProgress: w.inProgress, ariaLabel: `Semana ${w.rangeLabel}${w.inProgress ? ", em curso" : ""}: ${w.valueText}`, week: { from: w.start, to: w.end }, rangeLabel: w.rangeLabel,
  }));
  return (
    <Block testId="weeks-block">
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: SPACE[8] }}>
        <h2 style={sectionH2(bare)}>Saídas por semana</h2><span style={{ ...TYPE.note, color: T.inkLight }}>compras do ciclo</span>
      </div>
      {model.empty ? <p style={{ ...TYPE.support, color: T.inkMid, margin: 0 }}>{model.emptyText}</p> : <BarChartCard area={170} bars={bars} onPick={onPick} onHot={setHot} />}
      {installmentsText ? <span style={{ ...TYPE.note, color: T.inkLight, marginTop: "auto" }}>{installmentsText}</span> : null}
    </Block>
  );
}

const SHEET_KEEPS_PANEL = new Set(["limit", "reconcile", "new-purchase", "new-refund", "export-invoice", "all-invoices"]);
const THEME_PANELS = new Set([PANEL.COMPARISON, PANEL.LIMIT, PANEL.PACE, PANEL.CHANGES, PANEL.CATEGORIES, PANEL.INSTALLMENTS]);

export function InvoicesTab({
  card, organizationId, history, today, year, month, navigate, cardPublicId, isMobile, archived, canReconcile, onReconcileInvoice, onNewItem, onNewCardRefund,
  registerReload, settings, onOpenCommitments,
}) {
  const actions = useCardActions();
  const selected = useMemo(() => ({ year, month }), [year, month]);
  const future = useFutureCommitments({ organizationId, card });
  const real = history.invoices.find((i) => i.year === year && i.month === month) ?? null;
  const forecastEntry = (future.byInvoice ?? []).find((e) => e.status === "forecast" && e.invoice.year === year && e.invoice.month === month) ?? null;
  const kind = !real && forecastEntry ? "forecast" : "real";
  const futureSettled = future.status === "ready" || future.status === "error";
  const detail = useCardInvoice({ organizationId, card, year, month, includeMetrics: true, includeChanges: true, today, enabled: kind === "real" && history.status === "ready" && (Boolean(real) || futureSettled) });
  const invoice = kind === "real" ? detail.invoice : null;
  const raw = detail.raw;
  // As parcelas da fatura ANTERIOR (alinham a "Velocidade de gasto") vêm de um pedido À PARTE e mínimo (2 meses, só quando a fatura está aberta):
  // se ele falhar ou não vier, as séries ficam cruas e a aba aparece igual. Nunca derruba a aba.
  const paceHistory = useInvoiceHistory({ organizationId, card, months: 2, includeCommitments: true, withCurrent: false, today, enabled: kind === "real" && invoice?.status === "open" });
  const paceRows = paceHistory.status === "ready" ? paceHistory.rows : NO_ROWS;
  const invoiceId = raw?.invoice_id ?? real?.invoiceId ?? null;
  const currency = card.currency;

  const week = useKeyedResource({
    key: organizationId && card?.id != null && invoiceId != null && kind === "real" ? requestKey("week-summary", organizationId, card.id, invoiceId) : null,
    load: () => getTransactionsSummary({ organization_id: organizationId, credit_card_id: card.id, invoice_id: invoiceId, commitment_kind: "one_off", include_breakdown: true }),
  });
  const budgets = useKeyedResource({
    key: organizationId ? requestKey("budgets", organizationId, today.slice(0, 7)) : null,
    load: () => listBudgets(organizationId, "monthly", true, today),
  });
  const note = useInvoiceNote({ card, organizationId, year, month });
  // A janela aberta mora no endereço (`?panel=`): o voltar do aparelho a fecha e, depois de ir a outra tela, a reabre.
  const urlPanel = useUrlPanel();
  const theme = THEME_PANELS.has(urlPanel.value) ? urlPanel.value : null;
  const sheet = urlPanel.value === PANEL.ALL_INVOICES ? "all" : urlPanel.value === PANEL.EXPORT_INVOICE ? "export" : null;
  const setTheme = useCallback((id) => { if (id) urlPanel.open(id); else urlPanel.close(); }, [urlPanel.open, urlPanel.close]);
  const setSheet = useCallback((id) => { if (id === "all") urlPanel.open(PANEL.ALL_INVOICES); else if (id === "export") urlPanel.open(PANEL.EXPORT_INVOICE); else urlPanel.close(); }, [urlPanel.open, urlPanel.close]);
  const [evoHot, setEvoHot] = useState(null);
  const payment = useInvoicePayment({ organizationId, card, notices: actions.notices, reload: actions.reload });

  useEffect(() => registerReload(() => { detail.reload(); future.reload(); week.reload(); budgets.reload(); paceHistory.reload(); }), [registerReload, detail.reload, future.reload, week.reload, budgets.reload, paceHistory.reload]);

  const goInvoice = useCallback((target) => navigate({ to: invoiceDashboardPath(cardPublicId, target.year, target.month) }), [navigate, cardPublicId]);
  const ledger = useCallback((extra = {}) => navigate(cardLedgerLink(cardPublicId, { invoice: selected, ...extra })), [navigate, cardPublicId, selected]);

  // ---- Linha das faturas
  const strip = useMemo(() => stripTiles({ invoices: history.invoices, byInvoice: future.status === "ready" ? future.byInvoice : null, today, selected, card }), [history.invoices, future.status, future.byInvoice, today, selected, card]);
  const open = history.invoices.find((i) => i.status === "open") ?? null;
  const overdueInvoices = history.invoices.filter((i) => i.status === "closed" && i.isOverdue);
  const overdue = overdueInvoices.map((i) => i.totalCents);
  const overdueMonths = overdueInvoices.map((i) => i.month);
  const oldestClosed = [...history.invoices].filter((i) => i.status === "closed").sort(compareInvoice)[0] ?? null;
  const futureCents = future.status === "ready" ? futureInstallmentsCents({ remainingBalance: future.remainingBalance, byInvoice: future.byInvoice }) : null;
  const openIsSelected = Boolean(open) && open.year === year && open.month === month;
  const limit = useMemo(() => limitMetric({ card, openCents: open?.totalCents ?? null, overdueCents: overdue, futureCents, openIsSelected, oldestClosed: oldestClosed ? { year: oldestClosed.year, month: oldestClosed.month } : null, openMonth: open?.month ?? null, overdueMonths }), [card, open, overdue.join(","), overdueMonths.join(","), futureCents, openIsSelected, oldestClosed]);

  // ---- "⋯" (MN.01): o menu da aba é o desta fatura
  const menuInvoice = invoice ?? (real ? toInvoice({ year, month, status: real.status }, currency, { today }) : toInvoice({ year, month, status: "open" }, currency, { today }));
  const role = canReconcile ? "owner" : "member";
  const sections = useMemo(() => {
    const all = invoiceMenuItems({ invoice: menuInvoice, today, role, archived, lastReconciliation: detail.status === "ready" ? detail.lastReconciliation : null });
    return invoice ? all : all.slice(1);
  }, [menuInvoice.year, menuInvoice.month, menuInvoice.status, menuInvoice.totalCents, today, role, archived, detail.status, detail.lastReconciliation, Boolean(invoice)]);
  const onMenuItem = useCallback((item) => {
    switch (item.id) {
      case "mark-paid": if (invoice) actions.openMarkPaid({ card, invoice }); break;
      case "mark-paid-oldest": if (oldestClosed) actions.openMarkPaid({ card, invoice: oldestClosed }); break;
      case "undo-payment": payment.unmarkPaid({ year, month }); break;
      case "reconcile": onReconcileInvoice?.(cardPublicId); break;
      case "export-invoice": setSheet("export"); break;
      case "invoice-note": note.openEditor(); break;
      case "new-purchase": onNewItem?.(cardPublicId); break;
      case "new-refund": onNewCardRefund?.(cardPublicId); break;
      case "all-invoices": setSheet("all"); break;
      case "limit": settings.onLimit(); break;
      default: break;
    }
  }, [invoice, actions, card, oldestClosed, payment, year, month, onReconcileInvoice, cardPublicId, note, onNewItem, onNewCardRefund, settings]);
  useCardTabMenu("invoices", { sections, onSelect: onMenuItem });

  // ---- Estados da linha das faturas e do painel
  const stripLoading = history.status !== "ready" && history.status !== "error";
  const prevMonth = addMonths(selected, -1);
  const prevName = monthName(prevMonth.month);
  const thisName = monthName(month);
  const pace = raw?.spending_pace ?? null;
  const cycle = pace ? { start: pace.cycle_start, end: pace.cycle_end } : cycleOf(card, selected);
  const weeksModel = week.status === "ready" && cycle ? weekBars({ cycleStart: cycle.start, cycleEnd: cycle.end, today, byWeek: week.data?.breakdown?.by_week ?? [], currency }) : null;
  const trend = useMemo(() => trendRows({
    history: history.rows,
    categories: categoryList(raw?.category_breakdown).filter((c) => c.name).map((c) => ({ id: c.id, name: c.name, color: c.color })),
    selected,
    currency,
  }), [history.rows, raw?.category_breakdown, selected, currency]);
  const evo = useMemo(() => evolutionBars({ invoices: history.invoices, byInvoice: future.status === "ready" ? future.byInvoice : null, selected, currency }), [history.invoices, future.status, future.byInvoice, selected, currency]);
  const evoBars = evo.map((b) => ({
    ...b, selected: evoHot != null ? evoHot === b.key : b.selected, color: evolutionColor(card.color, b.tone),
    ariaLabel: `Fatura de ${monthName(b.target.month)}${b.kind === "open" ? ", aberta" : b.kind === "forecast" ? ", prevista" : ""}: ${b.valueText}`,
  }));
  const budgetList = budgets.status === "ready" ? budgetRows({ budgets: budgets.data?.budgets, breakdown: raw?.category_breakdown, currency }) : null;
  const cs = raw?.commitments_summary ?? null;
  const prevRow = paceRows.find((r) => r.year === prevMonth.year && r.month === prevMonth.month);
  const prevInstallments = prevRow ? toCents(prevRow.installments_amount) : null; // BE: parcelas que caem na fatura anterior (include_commitments)
  const exportParams = sheet === "export" && invoiceId != null ? { organization_id: organizationId, credit_card_id: card.id, invoice_id: [invoiceId] } : null;
  const exportSummary = useExportSummary(exportParams);

  const panelBody = (() => {
    if (kind === "forecast") return <InvoicePanel kind="forecast" card={card} forecastEntry={forecastEntry} year={year} month={month} />;
    if (history.status !== "ready" || detail.status === "idle" || detail.status === "loading") return <PanelSkeleton />;
    if (detail.status === "error") return <PanelError forbidden={detail.error?.forbidden} onRetry={detail.retry} />;
    if (!invoice) return <PanelEmpty />;
    return (
      <InvoicePanel card={card} invoice={invoice} raw={raw} year={year} month={month} lastReconciliation={detail.lastReconciliation} today={today} canReconcile={canReconcile} archived={archived}
        isMobile={isMobile} limit={limit} note={note.note} menuSections={sections} onMenuItem={onMenuItem}
        onReconcile={() => onReconcileInvoice?.(cardPublicId)}
        onSeeDifference={() => navigate({ to: cardInvoiceReconciliationPath(cardPublicId, detail.lastReconciliation?.import_id) })}
        onMarkPaid={() => actions.openMarkPaid({ card, invoice })} onOpenNote={note.openEditor} />
    );
  })();
  const showBlocks = kind === "real" && detail.status === "ready" && Boolean(invoice);

  // Blocos do computador como elementos: o computador os põe na grade; o celular os abre dentro das folhas dos temas (FC.14).
  const evoNote = isMobile ? "Toque numa barra para abrir aquela fatura." : "Atual em tom escuro, prevista em tom claro, sem listras. Clicar numa barra abre aquela fatura aqui na aba Faturas.";
  const paceEl = (<Block testId="pace-block" style={grow(480, 2)}>
              <SpendingPace compact={isMobile} pace={pace} today={today} closed={invoice?.status !== "open"} year={year} month={month} currency={currency} color={card.color}
                installmentsCents={cs ? toCents(cs.installments_total) : null} previousInstallmentsCents={prevInstallments} averageCents={toCents(raw?.six_month_average)} />
            </Block>);
  const catEl = (<Block style={grow(320)}>
              <CategoryBreakdown compact={isMobile} breakdown={raw?.category_breakdown} currency={currency} onOpen={(c) => ledger({ categoryId: c.id })} />
            </Block>);
  const renderChanges = (view) => (<Block style={grow(300)}><InvoiceChanges view={view} compact={isMobile} changes={raw?.changes} prevName={prevName} thisName={thisName} currency={currency}
              onOpen={(t) => ledger(t.categoryId ? { categoryId: t.categoryId } : t.query ? { query: t.query } : {})} /></Block>);
  const chgEl = renderChanges(undefined);
  const weeksEl = (<GrowBox basis={300}>
              <WeeksBlock resource={week} model={weeksModel} color={card.color} installmentsText={cs && toCents(cs.installments_total) != null ? `Parcelas (${fmtCents(toCents(cs.installments_total), currency)}) ficam fora das semanas · barras sólidas` : "Parcelas ficam fora das semanas · barras sólidas"}
                onPick={(bar) => ledger({ week: bar.week })} />
            </GrowBox>);
  const budgetsInner = (<>
              <h2 style={sectionH2(isMobile)}>Orçamentos</h2>
              {budgets.status === "error" ? <SectionError text="Não foi possível carregar os orçamentos." onRetry={budgets.retry} />
                : budgets.status !== "ready" ? <SkelBlock height={60} />
                  : budgetList.length === 0 ? (
                    <>
                      <span style={{ ...TYPE.support, color: T.inkMid }}>Nenhuma categoria desta fatura tem orçamento.</span>
                      <button type="button" style={isMobile ? { ...linkBtn, minHeight: TOUCH_TARGET } : linkBtn} onClick={() => navigate({ to: "/planning/budgets", search: (prev) => mergeNavSearch(prev, "planning", { newBudget: true }) })}>Criar orçamento</button>
                    </>
                  ) : budgetList.map((b) => (
                    <button key={b.id} type="button" data-testid="budget-row" onClick={() => ledger({ categoryId: b.id })}
                      style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[2], minHeight: 36, padding: 0, background: "none", border: "none", borderTop: `1px solid ${T.grayLight}`, cursor: "pointer", textAlign: "left" }}>
                      <span style={{ ...TYPE.support, color: T.ink }}>{b.budgetLine}</span><span style={{ ...TYPE.note, color: T.inkLight }}>{b.invoiceLine}</span>
                    </button>
                  ))}
</>);
  const summaryInner = (<>
              <b style={{ ...TYPE.rowName, color: T.ink, paddingTop: SPACE[10], borderTop: `1px solid ${T.grayLight}` }}>Resumo da fatura</b>
              {cs ? (
                <>
                  <button type="button" style={{ ...TYPE.support, color: T.ink, display: "flex", justifyContent: "space-between", background: "none", border: "none", padding: 0, cursor: "pointer", minHeight: isMobile ? TOUCH_TARGET : 36 }} onClick={() => ledger({ kind: "installment" })}>
                    <span>{`Parcelas · ${cs.installments_count}`}</span><b style={{ ...TYPE.chipValue }}>{fmtCents(toCents(cs.installments_total), currency)}</b>
                  </button>
                  <div style={{ ...TYPE.support, color: T.ink, display: "flex", justifyContent: "space-between", minHeight: 36, alignItems: "center" }}>
                    <span>Recorrências e estornos</span>
                    <span style={{ ...TYPE.note, color: T.inkLight }}>{cs.recurring_count + cs.refunds_count === 0 ? "nenhum nesta fatura" : [cs.recurring_count ? `${plural(cs.recurring_count, "recorrência", "recorrências")} · ${fmtCents(toCents(cs.recurring_total), currency)}` : null, cs.refunds_count ? `${plural(cs.refunds_count, "estorno", "estornos")} · ${fmtCents(toCents(cs.refunds_total), currency)}` : null].filter(Boolean).join(" · ")}</span>
                  </div>
                  <div style={{ ...TYPE.support, color: T.ink, display: "flex", justifyContent: "space-between", minHeight: 36, alignItems: "center" }}>
                    <span>Terminam neste ciclo</span><span style={{ ...TYPE.note, color: T.inkLight }}>{cs.ending_count ? `${cs.ending_count} · libera ${fmtCents(toCents(cs.ending_released), currency)}` : "nenhuma"}</span>
                  </div>
                </>
              ) : <span style={{ ...TYPE.note, color: T.inkLight }}>—</span>}
            </>);
  const budgetsEl = (<Block testId="budgets-block" style={grow(300)}>{budgetsInner}{summaryInner}</Block>);
  const evoEl = (<Block testId="evolution-block" style={grow(360)}>
              {history.status === "error" ? <SectionError text="Não foi possível carregar as faturas." onRetry={history.retry} /> : (
                <>
                  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: SPACE[8] }}>
                    <h2 style={sectionH2(isMobile)}>Evolução das faturas</h2><span style={{ ...TYPE.note, color: T.inkLight }}>últimas 6 + a próxima</span>
                  </div>
                  <BarChartCard area={190} compact={isMobile} bars={evoBars} onPick={(bar) => goInvoice(bar.target)} onHot={setEvoHot} />
                  <span style={{ ...TYPE.note, color: T.inkLight }}>{evoNote}</span>
                </>
              )}
            </Block>);
  const trendEl = trend.length > 0 ? (<Block testId="trend-block" style={grow(360)}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: SPACE[8] }}>
                  <h2 style={sectionH2(isMobile)}>Como cada categoria mudou</h2><span style={{ ...TYPE.note, color: T.inkLight }}>6 meses</span>
                </div>
                {trend.map((r) => <TrendRow compact={isMobile} key={`${r.id}:${r.name}`} row={r} onOpen={() => ledger({ categoryId: r.id })} />)}
                <span style={{ ...TYPE.note, color: T.inkLight }}>O mês atual na cor da categoria; os anteriores em tom claro. Cada linha abre os lançamentos da categoria.</span>
              </Block>) : null;
  const recentEl = (<Block testId="recent-block">
            <RecentItems items={raw?.items} currency={currency} onViewAll={() => ledger({})}
              onOpenItem={(item) => ledger({ highlightTransactionId: item.transactionIdRaw })} />
          </Block>);

  const themes = useMemo(() => (isMobile && showBlocks ? summaryThemes({
    raw, history: paceRows, invoices: history.invoices, selected, prevName, limit, budgetCount: budgetList == null ? null : budgetList.length, today, closed: invoice.status !== "open", currency, color: card.color,
  }) : []), [isMobile, showBlocks, raw, paceRows, history.invoices, selected, prevName, limit, budgetList, today, invoice, currency, card.color]);
  // Trocar de fatura (ou de cartão/organização) fecha a folha: ela era desta fatura.
  const invoiceKey = year != null && month != null ? `${organizationId}:${card?.id}:${year}-${month}` : null; // null: a casca ainda sem a fatura (troca de aba), não conta como trocar de fatura
  const lastInvoiceKey = useRef(invoiceKey);
  useEffect(() => {
    if (invoiceKey == null || lastInvoiceKey.current === invoiceKey) return;
    const had = lastInvoiceKey.current;
    lastInvoiceKey.current = invoiceKey;
    if (had != null) urlPanel.clear();
  }, [invoiceKey, urlPanel.clear]);
  // Folha de tema sem conteúdo (endereço colado no computador, fatura sem dados ou com erro): abre a tela normal e limpa o endereço.
  const themeGone = Boolean(theme) && ((showBlocks && !isMobile) || detail.status === "error");
  useEffect(() => { if (themeGone) urlPanel.clear(); }, [themeGone, urlPanel.clear]);
  const themeSubtitle = invoice ? `Fatura de ${thisName} · ${fmtCents(invoice.totalCents, currency)}` : "";
  const panelFacts0 = showBlocks ? panelFacts({ card, invoice, raw, today }) : null;
  // Uma camada de foco só: o diálogo aberto a partir da folha (Editar limite, Marcar como paga) fecha a folha antes.
  // Itens que levam a outra tela ou abrem outra janela do endereço seguem como PASSO NOVO (o voltar reabre a folha); os diálogos de estado local trocam a folha (clear).
  const sheetMenuItem = (item) => { if (!SHEET_KEEPS_PANEL.has(item.id)) urlPanel.clear(); onMenuItem(item); };
  const themeBody = (id) => {
    switch (id) {
      case "comparison": return (<><InvoiceMetric kind="previous" facts={panelFacts0} limit={limit} card={card} onMenuItem={sheetMenuItem} mobile /><InvoiceMetric kind="average" facts={panelFacts0} limit={limit} card={card} onMenuItem={sheetMenuItem} mobile />{evoEl}</>);
      case "limit": return <InvoiceMetric kind="limit" facts={panelFacts0} limit={limit} card={card} onMenuItem={sheetMenuItem} mobile />;
      case "pace": return (<>{paceEl}{weeksEl}</>);
      case "changes": return (<><ChangesTabs render={renderChanges} /><SheetLink onClick={() => ledger({})}>Ver esses lançamentos no Extrato ›</SheetLink></>);
      case "categories": return (<>{catEl}{trendEl}<Block testId="budgets-block">{budgetsInner}</Block></>);
      case "installments": return (<>{summaryInner}<SheetLink onClick={() => onOpenCommitments?.()}>Ver em Compromissos ›</SheetLink></>);
      default: return null;
    }
  };

  return (
    <div data-testid="card-invoices-tab" style={{ display: "flex", flexDirection: "column", gap: SPACE[16], minWidth: 0 }}>
      {history.status === "error" ? <SectionError text="Não foi possível carregar as faturas." onRetry={history.retry} /> : (
        history.status === "ready" && strip.tiles.length === 0 ? <p style={{ ...TYPE.support, color: T.inkMid, margin: 0 }}>Nenhuma fatura neste cartão ainda.</p> : (
          <InvoiceStrip mobile={isMobile} loading={stripLoading} tiles={strip.tiles} link={strip.link} selectedKey={`${year}-${month}`} currency={currency} color={card.color}
            onSelect={(tile) => goInvoice({ year: tile.year, month: tile.month })} onOpenCommitments={onOpenCommitments} />
        )
      )}
      {panelBody}
      {showBlocks && isMobile ? (
        <>
          <InvoiceSummaryRows themes={themes} color={card.color} onOpen={setTheme} />
          {theme ? (
            <InvoiceThemeSheet themeId={theme} subtitle={themeSubtitle} onClose={() => setTheme(null)}>
              <BareContext.Provider value>{themeBody(theme)}</BareContext.Provider>
            </InvoiceThemeSheet>
          ) : null}
        </>
      ) : null}
      {showBlocks && !isMobile ? (
        <>
          <div style={row()}>{paceEl}{catEl}</div>
          <div style={row()}>{chgEl}{weeksEl}{budgetsEl}</div>
          <div style={row()}>{evoEl}{trendEl}</div>
          {recentEl}
        </>
      ) : null}
      {sheet === "all" ? <AllInvoicesSheet organizationId={organizationId} card={card} byInvoice={future.byInvoice} today={today} isMobile={isMobile} onSelect={(target) => goInvoice(target)} onClose={() => setSheet(null)} /> : null}
      {sheet === "export" && exportParams ? (() => {
        const names = invoiceExportNames(card, year, month);
        return <ExportPanel title={names.title} filePrefix={names.filePrefix} filtersText={[names.invoiceLine]} filterParams={exportParams} count={raw?.items_count} summary={exportSummary.data} summaryError={exportSummary.error} onClose={() => setSheet(null)} />;
      })() : null}
      {note.open ? <NotesDialog title="Anotação da fatura" label="Anotação da fatura" initialNotes={note.note.text ?? ""} isMobile={isMobile} onSave={note.save} onClose={note.closeEditor} /> : null}
    </div>
  );
}
