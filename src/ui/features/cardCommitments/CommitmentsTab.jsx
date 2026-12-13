import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ChoiceChip } from "../../components/ChoiceChip.jsx";
import { SegmentedControl } from "../../components/SegmentedControl.jsx";
import { SPACE, T } from "../../tokens.js";
import { TYPE } from "../../typography.js";
import { cardLedgerLink, invoiceDashboardPath } from "../../routing/invoiceRoute.js";
import { FC, FC_MODAL } from "../../routing/searchContract.js";
import { useUrlChoice } from "../../routing/useUrlChoice.js";
import { useCardActions } from "../cardDetail/actions/useCardActions.js";
import { useCardTabMenu } from "../cardDetail/CardTabMenuContext.jsx";
import { reliefList } from "../cards/model/commitments.js";
import { categoryAverage, commitmentBars, futurePeriod, paidPeriod } from "../cards/model/commitmentsChart.js";
import { compareInvoice, fmtCents, monthName, shortMonthYear, toCents } from "../cards/model/format.js";
import { useFutureCommitments } from "../cards/model/hooks/useFutureCommitments.js";
import { useInvoiceHistory } from "../cards/model/hooks/useInvoiceHistory.js";
import { useRecurringCharges } from "../cards/model/hooks/useRecurringCharges.js";
import { useRecurringChargeActions } from "../cards/model/hooks/useRecurringChargeActions.js";
import { futureInstallmentsCents } from "../cards/model/limit.js";
import { commitmentsMenuItems } from "../cards/model/menus.js";
import { AverageCard, CommitmentsCard, MobileAverageGroup, MobileForecastCard, MobileSummaryGroup, ReliefCard, averageComposition } from "./CommitmentsCard.jsx";
import { CommitmentsByInvoiceChart, MobileCommitmentsChart, PeriodChip, mobilePeriodLabels } from "./CommitmentsByInvoiceChart.jsx";
import { CommitmentsEmptyState } from "./CommitmentsEmptyState.jsx";
import { CommitmentsFilterEmpty } from "./CommitmentsFilterEmpty.jsx";
import { InstallmentsSection, MobileInstallmentNumbers, MobileInstallmentsList, MobileReliefGroup, installmentSeries, ladderColumns, purchaseOf } from "./InstallmentLadder.jsx";
import { PeriodSheet } from "./PeriodSheet.jsx";
import { RecurringAlerts, RecurringAlertsList } from "./RecurringAlerts.jsx";
import { RecurringChargesList } from "./RecurringChargesList.jsx";
import { RecurringFoundSheet } from "./RecurringFoundSheet.jsx";
import { RecurringChargeSheet } from "./RecurringChargeSheet.jsx";
import { RecurringChargesTable } from "./RecurringChargesTable.jsx";

const MAX_MONTHS = 24;
const monthsBetween = (a, b) => (b.year - a.year) * 12 + (b.month - a.month);
const DEFAULT_PAID = 6;
const DEFAULT_FUTURE = 12;

/**
 * A aba Compromissos no computador (`/cards/{id}/commitments`, CP.01–CP.82): números do topo, avisos, assinaturas, parcelas (lista e
 * Escada) e o gráfico por fatura. Cada fonte (future-commitments, recurring-charges, history) fala por si; as escritas passam pelo
 * `useRecurringChargeActions` e pelo `CardActionsHost`, e o aviso com Desfazer é o do host.
 */
export function CommitmentsTab({ card, organizationId, today, navigate, cardPublicId, archived, registerReload, settings, onNewItem, isMobile = false }) {
  const actions = useCardActions();
  const currency = card.currency;
  const todayYear = Number(today.slice(0, 4));
  const current = useMemo(() => ({ year: todayYear, month: Number(today.slice(5, 7)) }), [today, todayYear]);

  const future = useFutureCommitments({ organizationId, card, months: MAX_MONTHS });
  const recurring = useRecurringCharges({ organizationId, card });
  const reloads = useMemo(() => [recurring.reload, future.reload], [recurring.reload, future.reload]);
  const rec = useRecurringChargeActions({ organizationId, card, notices: actions.notices, reload: reloads });

  // ---- período do gráfico (N61): pagas e que vêm
  const [paidChoice, setPaidChoice] = useState(DEFAULT_PAID);
  const [futureChoice, setFutureChoice] = useState(DEFAULT_FUTURE);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelSeen, setPanelSeen] = useState(false);
  const paidChip = useRef(null);
  const opener = useRef(null); // celular: quem abriu a folha (o foco volta para ele ao fechar)
  const openPanel = useCallback((el) => { opener.current = el && el.nodeType === 1 ? el : null; setPanelOpen(true); setPanelSeen(true); }, []);

  const picking = paidChoice && typeof paidChoice === "object";
  const askedMonths = paidChoice === "none" ? 0 : paidChoice === "all" ? MAX_MONTHS : typeof paidChoice === "number" ? paidChoice : null;
  const fullEnabled = panelSeen || picking;
  const full = useInvoiceHistory({ organizationId, card, months: MAX_MONTHS, includeCommitments: true, withCurrent: false, today, enabled: fullEnabled });
  const firstInvoice = useMemo(() => {
    const first = full.status === "ready" ? full.rows.find((r) => r.invoice_id != null) : null;
    return first ? { year: first.year, month: first.month } : null;
  }, [full.status, full.rows]);
  const pickedPeriod = picking ? paidPeriod({ choice: paidChoice, firstInvoice, current }) : null;
  const paidMonths = askedMonths ?? pickedPeriod?.months ?? 0;
  const paid = useInvoiceHistory({ organizationId, card, months: Math.max(1, paidMonths), includeCommitments: true, withCurrent: false, today, enabled: paidMonths > 0 && (!picking || full.status === "ready" || full.status === "error") });
  const countBack = paid.status === "ready" ? paid.rows.filter((r) => r.invoice_id != null).length : null;
  const period = paidChoice === "all" ? paidPeriod({ choice: "all", invoicesSinceFirst: countBack == null ? null : countBack >= MAX_MONTHS ? MAX_MONTHS + 1 : countBack }) : picking ? pickedPeriod : paidPeriod({ choice: paidChoice });
  const paidRows = useMemo(() => {
    if (paidChoice === "none" || paid.status !== "ready") return null;
    const rows = paid.rows;
    if (!picking || !pickedPeriod || pickedPeriod.empty) return picking ? [] : rows;
    return rows.filter((r) => r.invoice_id != null && compareInvoice(r, pickedPeriod.from) >= 0 && (!pickedPeriod.to || compareInvoice(r, pickedPeriod.to) <= 0));
  }, [paidChoice, paid.status, paid.rows, picking, pickedPeriod]);

  const byInvoice = future.status === "ready" ? future.byInvoice : null;
  const open = byInvoice?.find((e) => e.status === "open") ?? null;
  const columns = useMemo(() => (byInvoice ? ladderColumns(byInvoice) : []), [byInvoice]);
  const lastInvoice = columns.length ? columns[columns.length - 1].invoice : null;
  const futureMonths = useMemo(() => {
    if (futureChoice && typeof futureChoice === "object") return open ? Math.min(MAX_MONTHS, Math.max(1, monthsBetween(open.invoice, futureChoice))) : null;
    return futurePeriod({ choice: futureChoice, open: open?.invoice ?? null, lastInvoice }).months;
  }, [futureChoice, open, lastInvoice]);
  const futureLabel = futureChoice === "last" ? "Até a última parcela" : futureChoice && typeof futureChoice === "object" ? `Até ${shortMonthYear(futureChoice)}` : `Próximas ${futureChoice} faturas`;
  const paidLabel = period?.label ?? "Escolher";

  const visibleBy = useMemo(() => {
    if (!byInvoice) return null;
    const idx = byInvoice.findIndex((e) => e.status === "open");
    const from = paidChoice === "none" && idx >= 0 ? idx : 0;
    const to = idx >= 0 && futureMonths != null ? idx + futureMonths : byInvoice.length - 1;
    return byInvoice.slice(from, to + 1);
  }, [byInvoice, paidChoice, futureMonths]);
  const chart = useMemo(() => (visibleBy ? commitmentBars({ history: paidChoice === "none" ? [] : paidRows, byInvoice: visibleBy, currency }).bars : []), [visibleBy, paidChoice, paidRows, currency]);
  const paidError = paidChoice !== "none" && paid.status === "error";
  const average = useMemo(() => (paidRows && paidRows.length ? categoryAverage({ history: paidRows, currency }) : null), [paidRows, currency]);

  // ---- números do topo
  const series = useMemo(() => (byInvoice ? installmentSeries({ byInvoice, remainingBalance: future.remainingBalance }) : []), [byInvoice, future.remainingBalance]);
  const relief = useMemo(() => (byInvoice ? reliefList({ byInvoice, series: future.remainingBalance?.series ?? [], currency }) : []), [byInvoice, future.remainingBalance, currency]);
  const openInstallmentsCents = open ? toCents(open.installments_amount) : null;
  const monthlyCents = recurring.status === "ready" ? toCents(recurring.totals?.monthly) : null;
  const reliefRows = useMemo(() => relief.map((r) => {
    const s = series.find((x) => String(x.seriesId) === String(r.seriesId));
    return { key: r.seriesId, title: `Fatura de ${monthName(r.reliefInvoice.month)}/${String(r.reliefInvoice.year).slice(-2)}`, detail: `termina ${r.description}${s ? ` (${s.total}/${s.total})` : ""}`, valueText: `−${fmtCents(r.amountCents, currency)}` };
  }), [relief, series, currency]);
  const fallCents = future.status === "ready" ? futureInstallmentsCents({ remainingBalance: future.remainingBalance, byInvoice }) : null;

  const ready = future.status === "ready" && byInvoice != null && recurring.status === "ready";
  const empty = ready && series.length === 0 && recurring.items.length === 0;
  const hasInstallments = series.length > 0;
  const subsCount = recurring.status === "ready" ? recurring.items.length : 0;
  // Os filtros ficam sempre visíveis (inclusive com 0); o escolhido mora no endereço (`?show=`), trocado por replace (OWNER-0412E, substitui CP.02/CC.04).
  const [urlFilter, setFilterChoice] = useUrlChoice(FC.SHOW, ["installments", "subscriptions"]);
  const options = [{ value: "all", label: "Tudo" }, { value: "installments", label: `Parcelas · ${series.length}` }, { value: "subscriptions", label: `Assinaturas · ${subsCount}` }];
  const filter = urlFilter ?? "all";
  const filterEmpty = ready && ((filter === "installments" && !hasInstallments) || (filter === "subscriptions" && subsCount === 0)) ? filter : null;
  const showSubs = filter !== "installments";
  const showInstallments = filter !== "subscriptions";

  // ---- navegação e ações
  const goInvoice = useCallback((target) => navigate({ to: invoiceDashboardPath(cardPublicId, target.year, target.month) }), [navigate, cardPublicId]);
  const seeEntries = useCallback((query) => navigate(cardLedgerLink(cardPublicId, { query })), [navigate, cardPublicId]);
  const addInstallment = useCallback(() => onNewItem?.(cardPublicId, { parcelado: true }), [onNewItem, cardPublicId]);
  const seeAll = useCallback(() => navigate({ to: "/recurring" }), [navigate]);
  const addSubscription = useCallback(() => navigate({ search: (prev) => ({ ...prev, [FC.MODAL]: FC_MODAL.NEW_RECURRING, [FC.CARD]: cardPublicId }) }), [navigate, cardPublicId]);
  const [detailKey, setDetailKey] = useState(null);
  const [foundAlert, setFoundAlert] = useState(null);
  const openDetail = useCallback((key, el) => { opener.current = el && el.nodeType === 1 ? el : null; setDetailKey(key); }, []);
  const openAlert = useCallback((alert, event) => {
    opener.current = event?.currentTarget ?? null;
    if (alert.type === "new") setFoundAlert(alert);
    else setDetailKey(alert.item?.key ?? alert.item_key);
  }, []);
  const detailItem = detailKey ? recurring.items.find((i) => i.key === detailKey) ?? null : null;
  const fromMenu = useCallback((id, item) => { if (id === "charges") seeEntries(item.name); else rec.dismiss(item); }, [seeEntries, rec]);
  const lowUsage = useCallback((item, value) => rec.setLowUsage(item, value), [rec]);

  const sections = useMemo(() => commitmentsMenuItems({ archived }), [archived]);
  const onMenuItem = useCallback((item) => {
    if (item.id === "add-subscription") addSubscription();
    else if (item.id === "chart-period") openPanel();
    else if (item.id === "all-recurrences") seeAll();
  }, [addSubscription, openPanel, seeAll]);
  useCardTabMenu("commitments", { sections, onSelect: onMenuItem });

  useEffect(() => registerReload(() => { future.reload(); recurring.reload(); paid.reload(); full.reload(); }), [registerReload, future.reload, recurring.reload, paid.reload, full.reload]);

  const reset = () => { setPaidChoice(DEFAULT_PAID); setFutureChoice(DEFAULT_FUTURE); };
  const futureChoiceForSheet = futureChoice && typeof futureChoice === "object" ? futureChoice : futureChoice;
  const monthlyOnly = monthlyCents != null && recurring.items?.length > 0;
  const reliefFooter = `Até lá, falta pagar ${fmtCents(fallCents, currency)} em parcelas.${monthlyOnly ? ` As assinaturas seguem em ${fmtCents(monthlyCents, currency)}/mês.` : ""}`;

  const mobileLabels = mobilePeriodLabels({ paid: paidChoice, future: futureChoice, period });
  const detailItemFound = detailItem ?? (detailKey ? (recurring.alerts ?? []).find((a) => (a.item?.key ?? a.item_key) === detailKey)?.item ?? null : null);
  const showRelief = showInstallments && future.status === "ready" && reliefRows.length > 0;
  const showAverage = filter === "all" && paidChoice !== "none";
  const chartStatus = future.status === "error" || (future.status === "ready" && !byInvoice) ? "error" : future.status === "ready" && (paidChoice === "none" || paid.status === "ready" || paid.status === "error") ? "ready" : "loading";
  const averageRows = useMemo(() => (paidRows ? averageComposition(paidRows) : {}), [paidRows]);
  const goFilter = useCallback((value) => setFilterChoice(value), []);
  const mobileBody = empty ? <CommitmentsEmptyState mobile archived={archived} onAddSubscription={addSubscription} onSeeAll={seeAll} /> : (
    <>
      {ready ? (
        <span role="group" aria-label="Mostrar" style={{ display: "flex", flexWrap: "wrap", gap: SPACE[6] }}>
          {options.map((o) => <ChoiceChip key={o.value} label={o.label} selected={filter === o.value} onClick={() => setFilterChoice(o.value)} />)}
        </span>
      ) : null}
      {filterEmpty ? <CommitmentsFilterEmpty mobile kind={filterEmpty} archived={archived} onAction={filterEmpty === "subscriptions" ? addSubscription : addInstallment} onSeeAll={seeAll} /> : null}
      {filterEmpty ? null : <>
      {filter === "all" ? <MobileForecastCard currency={currency} future={future} onRetry={future.retry} /> : null}
      {filter === "installments" ? <MobileInstallmentNumbers openCents={openInstallmentsCents} fallCents={fallCents} currency={currency} /> : null}
      {showSubs ? <RecurringAlertsList resource={recurring} currency={currency} onOpen={openAlert} /> : null}
      {filter === "all" ? <MobileSummaryGroup currency={currency} recurring={recurring} future={future} card={card} openInstallmentsCents={openInstallmentsCents} relief={relief}
        onSubscriptions={() => goFilter("subscriptions")} onInstallments={() => goFilter("installments")} onInformLimit={settings.onLimit} /> : null}
      {filter === "all" ? (
        <MobileCommitmentsChart bars={chart} currency={currency} todayYear={todayYear} status={chartStatus} historyError={paidError} labels={mobileLabels} onOpenPeriod={openPanel} onRetryFuture={future.retry} onRetryHistory={paid.retry} onPick={goInvoice} />
      ) : null}
      {showAverage ? <MobileAverageGroup currency={currency} average={average} composition={averageRows} loading={paid.status !== "ready" && paid.status !== "error"} error={paid.status === "error"} onRetry={paid.retry}
        onPick={(kind) => goFilter(kind === "subscriptions" ? "subscriptions" : "installments")} /> : null}
      {showSubs ? <RecurringChargesList resource={recurring} currency={currency} otherAccountsCount={recurring.otherAccountsCount} showError onOpen={(item, event) => openDetail(item.key, event?.currentTarget)} onSeeAll={seeAll} /> : null}
      {showInstallments ? <MobileInstallmentsList future={future} series={series} currency={currency} onOpenPurchase={(s, event) => { opener.current = event?.currentTarget ?? null; actions.openPurchase({ card, transaction: purchaseOf(s.item, s.invoice) }); }} /> : null}
      {filter === "installments" && showRelief ? <MobileReliefGroup rows={reliefRows} /> : null}
      </>}
    </>
  );
  const body = empty ? <CommitmentsEmptyState archived={archived} onAddSubscription={addSubscription} onSeeAll={seeAll} /> : (
    <>
      {ready ? <span><SegmentedControl ariaLabel="Mostrar" value={filter} onChange={setFilterChoice} options={options} /></span> : null}
      <CommitmentsCard currency={currency} future={future} recurring={recurring} card={card} openInstallmentsCents={openInstallmentsCents} hasInstallments={hasInstallments} relief={relief}
        onRetryFuture={future.retry} onRetryRecurring={recurring.retry} onInformLimit={settings.onLimit} showRecurringError={false} />
      {filterEmpty ? <CommitmentsFilterEmpty kind={filterEmpty} archived={archived} onAction={filterEmpty === "subscriptions" ? addSubscription : addInstallment} onSeeAll={seeAll} /> : (
      <>
      {showSubs ? <RecurringAlerts resource={recurring} currency={currency} pending={rec.pending} onAck={rec.ack} onDismiss={rec.dismiss} onContinue={rec.continueUsing} onDetail={(a) => setDetailKey(a.item?.key ?? a.item_key)} /> : null}
      {filter === "all" ? (
        <CommitmentsByInvoiceChart bars={chart} currency={currency} todayYear={todayYear} status={chartStatus} historyError={paidError} onRetryFuture={future.retry} onRetryHistory={paid.retry} onPick={goInvoice}
          paidChip={<PeriodChip chipRef={paidChip} label={paidLabel} expanded={panelOpen} onOpen={openPanel} />}
          futureChip={<PeriodChip label={futureLabel} expanded={panelOpen} onOpen={openPanel} />} />
      ) : null}
      {showSubs ? <RecurringChargesTable resource={recurring} currency={currency} today={today} pending={rec.pending} otherAccountsCount={recurring.otherAccountsCount} showError onLowUsage={lowUsage} onOpen={(item) => setDetailKey(item.key)} onMenu={fromMenu} onSeeAll={seeAll} /> : null}
      {showInstallments ? (
        <InstallmentsSection future={future} series={series} columns={columns} currency={currency} today={today}
          onOpenPurchase={(transaction) => actions.openPurchase({ card, transaction })} onOpenInvoice={goInvoice} onSeeEntries={(s) => seeEntries(s.description)}
          onMenu={(id, s) => { const transaction = purchaseOf(s.item, s.invoice); if (id === "move") actions.openMoveInstallment({ card, rows: [transaction] }); else if (id === "refund") actions.openRefund({ card, transaction }); else actions.openDeletePurchase({ card, transaction }); }} />
      ) : null}
      {showRelief || showAverage ? (
        <section data-testid="relief-section" aria-label="Quando alivia" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          {/* Owner 04/12: título dentro do card, nunca solto acima (como nos outros blocos); os dois cards com a mesma altura. */}
          <div style={{ display: "grid", gridTemplateColumns: showRelief && showAverage ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: SPACE[16], alignItems: "stretch" }}>
            {showRelief ? <ReliefCard rows={reliefRows} footer={reliefFooter} /> : null}
            {showAverage ? <AverageCard currency={currency} average={average} periodLabel={paidLabel} loading={paid.status !== "ready" && paid.status !== "error"} error={paid.status === "error"} onRetry={paid.retry} /> : null}
          </div>
        </section>
      ) : null}
      </>
      )}
    </>
  );
  const mobilePanel = panelOpen && isMobile;
  return (
    <div data-testid="commitments-tab" style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[10] : SPACE[16], minWidth: 0 }}>
      {isMobile ? mobileBody : body}
      {panelOpen ? (
        <PeriodSheet anchorRef={paidChip} paid={paidChoice} future={futureChoiceForSheet} first={firstInvoice} current={current} total={chart.length} mobile={mobilePanel} returnFocusTo={opener.current}
          onPaid={setPaidChoice} onFuture={setFutureChoice} onReset={reset} onClose={() => setPanelOpen(false)} />
      ) : null}
      {detailItemFound ? (
        <RecurringChargeSheet item={detailItemFound} currency={currency} today={today} pending={rec.pending} onLowUsage={lowUsage} mobile={isMobile} returnFocusTo={opener.current}
          onDismiss={async (item) => { const result = await rec.dismiss(item); if (result?.ok) setDetailKey(null); }} onSeeCharges={(item) => { setDetailKey(null); seeEntries(item.name); }} onClose={() => setDetailKey(null)} />
      ) : null}
      {foundAlert ? (
        <RecurringFoundSheet alert={foundAlert} currency={currency} pending={rec.pending} returnFocusTo={opener.current} onClose={() => setFoundAlert(null)}
          onAck={async () => { const result = await rec.ack(foundAlert); if (result?.ok) setFoundAlert(null); }}
          onDismiss={async () => { const result = await rec.dismiss(foundAlert.item); if (result?.ok) setFoundAlert(null); }} />
      ) : null}
    </div>
  );
}
