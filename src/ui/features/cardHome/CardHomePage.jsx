import React from "react";
import { useRouter } from "@tanstack/react-router";

import { cancelScheduledCycleChange, createCreditCard, updateCreditCard } from "../../../api/creditCards";
import { isNoScheduledCycleChange } from "../../data/creditCardsAdapter.js";
import { Btn } from "../../components/primitives.jsx";
import { SkelText } from "../../components/Skeleton.jsx";
import { SPACE, T, TOUCH_TARGET, MOTION } from "../../tokens";
import { TYPE } from "../../typography";
import { cardInvoiceReconciliationPath } from "../../routing/cardInvoiceImportRoute.js";
import { cardAllTransactionsPath, cardCommitmentsPath, invoiceDashboardPath } from "../../routing/invoiceRoute.js";
import { FC } from "../../routing/searchContract.js";
import { useMobileMenuSpec } from "../../layouts/mobileChrome.js";
import { useDeleteTransactions } from "../cards/model/hooks/useDeleteTransactions.js";
import { CardActionsHost } from "../cardDetail/actions/CardActionsHost.jsx";
import { useCardActions } from "../cardDetail/actions/useCardActions.js";
import { NotesDialog } from "../cardHub/NotesDialog.jsx";
import { CardContextMenu } from "../cards/ui/CardContextMenu.jsx";
import { CardSettingsSheet } from "../cards/ui/CardSettingsSheet.jsx";
import { HOME_MENU_LABEL, HomeCardExport, HomeTopMenuButton, homeMenuSections } from "./HomeTopMenu.jsx";
import { CreateCardDialog } from "../cardHub/CreateCardDialog.jsx";
import { EditCardDialog } from "../cardHub/EditCardDialog.jsx";
import { PendingToday, useBlockToday } from "../cardHub/useToday.js";
import { fmtCents, shortMonthYear } from "../cards/model/format.js";
import { useTransactionsSync } from "../cards/model/hooks/useTransactionsSync.js";
import { useCardInvoice } from "../cards/model/hooks/useCardInvoice.js";
import { useCardTransactions } from "../cards/model/hooks/useCardTransactions.js";
import { useFutureCommitments } from "../cards/model/hooks/useFutureCommitments.js";
import { upcomingBars } from "../cards/model/upcomingChart.js";
import { alertInvoice, withFacts } from "./alertFacts.js";
import { PANEL } from "../../routing/searchContract.js";
import { useUrlPanel } from "../../routing/useUrlPanel.js";
import { AlertsPanel } from "./AlertsPanel.jsx";
import { AttentionCard } from "./AttentionCard.jsx";
import { CardShowcase } from "./CardShowcase.jsx";
import { CardsEmptyState } from "./CardsEmptyState.jsx";
import { FocusedInvoiceCard } from "./FocusedInvoiceCard.jsx";
import { HubTile, SectionError } from "./HubTile.jsx";
import { PayableSummaryLine } from "./PayableSummaryLine.jsx";
import { PayableSummarySheet } from "./PayableSummarySheet.jsx";
import { PayableSummaryCard } from "./PayableSummaryCard.jsx";
import { RecentPurchasesCard } from "./RecentPurchasesCard.jsx";
import { UpcomingInstallmentsChart, upcomingNote, upcomingNoteParts } from "./UpcomingInstallmentsChart.jsx";
import { WalletSkeleton } from "./WalletSkeleton.jsx";
import { WalletStack } from "./WalletStack.jsx";
import { homeArrangement, homeBandOf } from "./layout.js";
import { useCardHomeData } from "./useCardHomeData.js";

export const CARDS_FAILED = "Não foi possível carregar seus cartões.";
export const NEXT_DUE_EMPTY = "Nenhum vencimento a caminho";
export const COMMITTED_EMPTY = "Nenhuma parcela nas próximas faturas";

/** Largura do conteúdo: o `ResizeObserver` quando existe; no jsdom a largura da janela. A função largura → faixa é pura (`homeBandOf`). */
function useContentWidth(ref) {
  const [width, setWidth] = React.useState(() => (typeof window === "undefined" ? 0 : window.innerWidth));
  React.useEffect(() => {
    const el = ref.current;
    const measure = () => setWidth((el && el.clientWidth) || window.innerWidth);
    measure();
    const ro = typeof ResizeObserver === "function" && el ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener("resize", measure);
    return () => { ro?.disconnect(); window.removeEventListener("resize", measure); };
  }, [ref]);
  return width;
}

/** `?card=` da URL, reativo (re-renderiza quando o roteador resolve outra rota); `null` sem roteador (testes isolados). */
function useRouterCard() {
  const router = useRouter({ warn: false });
  const subscribe = React.useCallback((notify) => (router ? router.subscribe("onResolved", notify) : () => {}), [router]);
  return React.useSyncExternalStore(subscribe, () => router?.state?.location?.search?.[FC.HUB_CARD] ?? null, () => null);
}

/** Navegação e `?card=`: pelo roteador quando existe (na tela real sempre); sem ele (testes isolados) o `navigate` da prop. */
function useHomeNavigation(navigateProp) {
  const router = useRouter({ warn: false });
  const go = React.useCallback((to, search) => {
    if (navigateProp) navigateProp({ to, search });
    else router?.navigate({ to, ...(search ? { search } : {}) });
  }, [navigateProp, router]);
  const urlCard = router?.state?.location?.search?.[FC.HUB_CARD] ?? null;
  const setCardParam = React.useCallback((publicId) => {
    if (navigateProp || !router) return;
    router.navigate({ to: "/cards", search: (prev) => ({ ...prev, [FC.HUB_CARD]: publicId }), replace: true });
  }, [navigateProp, router]);
  return { go, urlCard, setCardParam };
}

function CardHomeScreen({ organizationId, isMobile, onReconcileInvoice, today, navigate, reloadRef, alertsReloadRef, urlCardProp, onNewItem }) {
  const canReconcile = Boolean(onReconcileInvoice);
  const actions = useCardActions();
  const nav = useHomeNavigation(navigate);
  const urlCard = urlCardProp ?? nav.urlCard;
  const rootRef = React.useRef(null);
  const width = useContentWidth(rootRef);
  const band = isMobile ? "mobile" : homeBandOf(width);

  const { homeRes, cardsRes, summary, active, walletRes, alertsRes, ordered, stable, loadingAll, anyFailed, payState, payable, bars, later, next, committed, failedNames } = useCardHomeData({ organizationId, today, urlCard });
  const [frontId, setFrontId] = React.useState(null);
  const [detailId, setDetailId] = React.useState(null);
  const [moving, setMoving] = React.useState(false);
  const [showcaseHeld, setShowcaseHeld] = React.useState(false); // a vitrine abriu com o dedo ainda embaixo (segurar/arrastar a carteira)
  // As janelas moram no endereço (`?panel=`): o voltar do aparelho fecha, e depois de ir a outra tela reabre (menus "⋯" e balões continuam em estado local).
  const urlPanel = useUrlPanel();
  const pv = urlPanel.value;
  const showcase = pv === PANEL.SHOWCASE;
  const alertsOpen = pv === PANEL.ALERTS;
  const sheetOpen = pv === PANEL.PAYABLE;
  const settingsSheet = pv === PANEL.SETTINGS;
  const setShowcase = (on) => (on ? urlPanel.open(PANEL.SHOWCASE) : urlPanel.close());
  const setAlertsOpen = (on) => (on ? urlPanel.open(PANEL.ALERTS) : urlPanel.close());
  const setSheetOpen = (on) => (on ? urlPanel.open(PANEL.PAYABLE) : urlPanel.close());
  const setSettingsSheet = (on) => (on ? urlPanel.open(PANEL.SETTINGS) : urlPanel.close());
  const [settingsMenu, setSettingsMenu] = React.useState(null); // computador: { card, anchorRef } (2ª página do menu, sem "‹")

  // A carteira nasce com o cartão da N40 na frente; se o cartão da frente sai (outra organização, arquivado), recomeça.
  const orderKey = ordered.map((e) => e.card.id).join(",");
  React.useEffect(() => {
    if (ordered.length === 0) { setFrontId(null); setDetailId(null); return; }
    if (!ordered.some((e) => e.card.id === frontId)) { setFrontId(ordered[0].card.id); setDetailId(ordered[0].card.id); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderKey]);

  const entry = ordered.find((e) => e.card.id === detailId) ?? null;
  const card = entry?.card ?? null;
  // O cartão da janela quando não é o da frente (Editar limite aberto por um aviso) vem no endereço (`?panel_card=`); sem ele, o da frente.
  const panelCard = urlPanel.card ? ordered.find((e) => e.card.public_id === urlPanel.card)?.card ?? null : null;
  const dialogTarget = urlPanel.card ? panelCard : card;
  const cardDialog = pv === PANEL.CREATE ? { kind: "create" }
    : (pv === PANEL.EDIT || pv === PANEL.EDIT_LIMIT) && dialogTarget ? { kind: "edit", card: dialogTarget, focusField: pv === PANEL.EDIT_LIMIT ? "limit" : null }
    : pv === PANEL.NOTES && dialogTarget ? { kind: "notes", card: dialogTarget }
    : pv === PANEL.EXPORT && dialogTarget ? { kind: "export", card: dialogTarget }
    : null;
  const setCardDialog = (next) => {
    if (!next) { urlPanel.close(); return; }
    const kind = next.kind === "create" ? PANEL.CREATE : next.kind === "edit" ? (next.focusField === "limit" ? PANEL.EDIT_LIMIT : PANEL.EDIT) : next.kind === "notes" ? PANEL.NOTES : PANEL.EXPORT;
    urlPanel.open(kind, { card: next.card && next.card.id !== card?.id ? (next.card.public_id ?? undefined) : undefined });
  };

  const focus = entry?.focus ?? null;
  const invoiceRes = useCardInvoice({ organizationId, card, year: focus?.year ?? null, month: focus?.month ?? null, includeMetrics: true, today, enabled: Boolean(card && focus) });
  // Só o cartão da frente: o gráfico de 24 meses e as parcelas são pedidos para ele (e para o próximo escolhido), nunca para todos.
  const futureRes = useFutureCommitments({ organizationId, card, enabled: Boolean(card) });
  const lastPurchases = summary?.lastPurchases ?? 4;
  const txRes = useCardTransactions({ organizationId, card, limit: lastPurchases, includeSummary: false, purchasesOnly: true, enabled: Boolean(card) });

  React.useEffect(() => {
    // A lista, a carteira e os avisos vêm todos da home: recarregá-la uma vez (em `reloadRef`) atualiza os três. Toda recarga dos
    // avisos anda junto com a de `reloadRef`, então os avisos não têm recarga própria (senão a home seria pedida duas vezes).
    alertsReloadRef.current = [];
    reloadRef.current = [homeRes.reload, invoiceRes.reload, futureRes.reload, txRes.list.reload].filter(Boolean);
  });

  const reloadAll = () => [...reloadRef.current, ...alertsReloadRef.current].forEach((fn) => fn());
  const openCreate = () => setCardDialog({ kind: "create" });
  const openEdit = (c, focusField = null) => setCardDialog({ kind: "edit", card: c, focusField });
  const cardDialogs = (
    <>
      {cardDialog?.kind === "create" ? (
        <CreateCardDialog organizationId={organizationId} isMobile={isMobile} onClose={() => setCardDialog(null)} onCreate={async (payload) => { await createCreditCard(payload); reloadAll(); }} />
      ) : null}
      {cardDialog?.kind === "edit" ? (
        <EditCardDialog
          card={cardDialog.card} organizationId={organizationId} isMobile={isMobile} focusField={cardDialog.focusField} onClose={() => setCardDialog(null)}
          deleteCard={{
            loadCounts: () => actions.cardArchive.loadCounts(cardDialog.card).then((r) => r.counts),
            onDelete: async () => { const result = await actions.cardArchive.remove(cardDialog.card); if (result.ok) setCardDialog(null); return result; },
            onArchiveInstead: () => { const c = cardDialog.card; setCardDialog(null); actions.openArchiveCard({ card: c }); },
          }}
          onSave={async (payload) => { await updateCreditCard(cardDialog.card.id, payload); reloadAll(); }}
          onCancelScheduled={async () => {
            try { await cancelScheduledCycleChange(cardDialog.card.id, organizationId); } catch (error) { if (!isNoScheduledCycleChange(error)) throw error; }
            reloadAll();
          }}
        />
      ) : null}
      {cardDialog?.kind === "notes" ? (
        <NotesDialog initialNotes={cardDialog.card.notes ?? ""} isMobile={isMobile} onClose={() => setCardDialog(null)}
          onSave={async (notes) => { await updateCreditCard(cardDialog.card.id, { organization_id: organizationId, notes }); reloadAll(); return notes; }} />
      ) : null}
      {cardDialog?.kind === "export" ? <HomeCardExport card={cardDialog.card} organizationId={organizationId} onClose={() => setCardDialog(null)} /> : null}
    </>
  );
  const settingsHandlers = (c) => ({
    archived: false,
    onEdit: () => openEdit(c), onLimit: () => openEdit(c, "limit"),
    onNotes: () => setCardDialog({ kind: "notes", card: c }), onExport: () => setCardDialog({ kind: "export", card: c }),
    onArchive: () => actions.openArchiveCard({ card: c }), onUnarchive: () => actions.cardArchive.unarchive(c),
  });

  const colorOf = React.useCallback((cardId) => active.find((c) => c.id === cardId)?.color ?? null, [active]);
  const publicId = (c) => c.public_id ?? c.id;
  const openInvoice = (c, inv) => nav.go(invoiceDashboardPath(publicId(c), inv.year, inv.month));

  // --- Estados da tela inteira (§5) ---
  const rootStyle = { display: "flex", flexDirection: "column", gap: band === "mobile" ? SPACE[8] : SPACE[20], boxSizing: "border-box", minWidth: 0 };
  const homeMenu = homeMenuSections({ card, focus, activeCount: active.length, archivedCount: summary?.archived?.length ?? 0 });
  const onHomeMenu = (id) => {
    if (id === "view-invoice") {
      if (focus) openInvoice(card, focus);
      else nav.go(invoiceDashboardPath(publicId(card), Number(today.slice(0, 4)), Number(today.slice(5, 7))));
    } else if (id === "add-card") openCreate();
    else if (id === "see-all") setShowcase(true);
    else if (id === "archived") actions.openArchivedCards();
  };
  // O mesmo menu na barra compacta que aparece ao rolar (o "⋯" da linha do título sai da tela com ela).
  useMobileMenuSpec(band === "mobile" && cardsRes.status === "ready" && homeMenu
    ? { sections: homeMenu, card, menuLabel: HOME_MENU_LABEL, tabLabel: "Cartões", onSelect: onHomeMenu, onOpenSettings: () => setSettingsSheet(true) }
    : null);
  const title = band === "mobile"
    ? (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[8], minWidth: 0 }}>
        <h1 style={{ ...TYPE.largeTitle, margin: 0, color: T.ink }}>Cartões</h1>
        <HomeTopMenuButton sections={cardsRes.status === "ready" ? homeMenu : null} card={card} onSelect={onHomeMenu} onOpenSettings={() => setSettingsSheet(true)} />
      </div>
    )
    : (
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: SPACE[16] }}>
        <h1 style={{ margin: 0, fontSize: 30, fontWeight: 800, letterSpacing: "-0.02em", color: T.ink }}>Cartões</h1> {/* tokens-ok: PageTitle só sans 30/800 (TI.01) */}
        <Btn variant="secondary" size="lg" onClick={() => openCreate()}>+ Adicionar cartão</Btn>
      </div>
    );

  // Escolher a partir de uma janela (vitrine, folha "A pagar"): fecha a janela do endereço e SÓ DEPOIS põe o cartão na frente (`?card=`), para o voltar não reabri-la nem trocar o cartão.
  const pendingPick = React.useRef(null);
  React.useEffect(() => {
    if (pv == null && pendingPick.current != null) { const id = pendingPick.current; pendingPick.current = null; pickCard(id); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pv]);
  const pickAndClose = (id) => {
    if (pv == null) { pickCard(id); return; }
    pendingPick.current = id;
    urlPanel.close();
  };
  // Janela do endereço sem dado (nenhum cartão, Ajustes/folha "A pagar" no computador): abre a tela normal e limpa o endereço.
  const panelGone = pv != null && cardsRes.status === "ready" && !loadingAll && (
    (ordered.length === 0 && pv !== PANEL.CREATE && pv !== PANEL.ALERTS)
    || (Boolean(urlPanel.card) && !ordered.some((e) => e.card.public_id === urlPanel.card))
    || (band !== "mobile" && (pv === PANEL.SETTINGS || pv === PANEL.PAYABLE)));
  React.useEffect(() => { if (panelGone) urlPanel.clear(); }, [panelGone]); // eslint-disable-line react-hooks/exhaustive-deps
  if (cardsRes.status === "error") {
    return <div ref={rootRef} data-testid="card-home-page" data-band={band} style={rootStyle}>{title}<SectionError message={CARDS_FAILED} onRetry={cardsRes.retry} /></div>;
  }
  if (cardsRes.status === "ready" && active.length === 0) {
    // TI.94: no vazio o topo é só o título "Cartões"; o único "Adicionar cartão" é o CTA do bloco central (TI.98).
    const emptyTitle = <h1 style={band === "mobile" ? { ...TYPE.largeTitle, margin: 0, color: T.ink } : { margin: 0, fontSize: 30, fontWeight: 800, letterSpacing: "-0.02em", color: T.ink }}>Cartões</h1>; // tokens-ok: PageTitle só sans 30/800 (TI.01)
    return <div ref={rootRef} data-testid="card-home-page" data-band={band} style={band === "mobile" ? { ...rootStyle, flex: "1 0 auto" } : rootStyle}>{emptyTitle}<CardsEmptyState isMobile={band === "mobile"} archivedLabel={summary?.archivedLabel ?? null} onAdd={openCreate} onOpenArchived={() => actions.openArchivedCards()} />{cardDialogs}</div>;
  }
  // --- Dados dos blocos (useCardHomeData) ---
  const pickCard = (id) => {
    // O trecho da barra devolve o id como texto ("3"); a carteira usa o número.
    const target = ordered.find((e) => String(e.card.id) === String(id));
    if (!target) return;
    setFrontId(target.card.id);
    nav.setCardParam(publicId(target.card));
  };

  const openStatement = (c) => nav.go(cardAllTransactionsPath(publicId(c)));
  const openCommitments = (c) => nav.go(cardCommitmentsPath(publicId(c)));

  const mobile = band === "mobile";
  const payableCard = mobile ? <PayableSummaryLine state={payState} payable={payable} failedNames={failedNames} onOpen={() => setSheetOpen(true)} /> : <PayableSummaryCard state={payState} payable={payable} bars={bars} later={later} failedNames={failedNames} onPickCard={pickCard} onRetry={walletRes.retry} />;
  const tilesFor = (compact) => (
    <div style={compact ? { display: "grid", gridTemplateColumns: "1fr 1fr", gap: SPACE[10], minWidth: 0 } : { display: "grid", gridTemplateRows: "1fr 1fr", gap: SPACE[14], minWidth: 0 }}>
      <HubTile compact={compact} label="Próximo vencimento" state={loadingAll ? "loading" : anyFailed ? "error" : next?.status === "none" ? "empty" : "ready"} emptyText={NEXT_DUE_EMPTY} errorMessage="—" value={next?.status === "ok" ? `${next.date} · ${next.cardName}` : null} sub={next?.status === "ok" ? [fmtCents(next.amountCents, next.amount.currency), next.others > 0 ? `+${next.others === 1 ? "1 cartão" : `${next.others} cartões`} no mesmo dia` : null].filter(Boolean).join(" · ") : null} onPress={() => { if (next?.status === "ok") pickAndClose(next.cardId); }} onRetry={walletRes.retry} />
      <HubTile compact={compact} label="Comprometido em parcelas" state={loadingAll ? "loading" : committed ? "ready" : "empty"} emptyText={COMMITTED_EMPTY} value={committed?.totalText} sub={committed?.until ? `até ${shortMonthYear(committed.until)} · ver parcelas` : "ver parcelas"} onPress={() => { if (card) openCommitments(card); }} />
    </div>
  );
  const attentionNode = <AttentionCard status={alertsRes.status === "ready" ? "ready" : alertsRes.status === "error" ? "error" : "loading"} alerts={alertsRes.alerts} partial={alertsRes.partial} isMobile={band === "mobile"} colorOf={colorOf} onOpen={() => setAlertsOpen(true)} onRetry={alertsRes.retry} />;

  const focusedView = invoiceRes.status === "ready" ? { invoice: invoiceRes.invoice, raw: invoiceRes.raw, lastReconciliation: invoiceRes.lastReconciliation } : null;
  const focusedState = !card ? "loading" : !focus ? "ready" : invoiceRes.status === "error" ? "error" : invoiceRes.status === "ready" ? "ready" : "loading";
  // Enquanto a lista de cartões carrega, os blocos do cartão em foco já aparecem em esqueleto, com a altura final (Owner 04/12).
  const cardsLoading = !card && cardsRes.status !== "error";
  const focusedNode = !card ? (cardsLoading ? <FocusedInvoiceCard state="loading" card={null} view={null} today={today} isMobile={band === "mobile"} /> : null) : (
    <FocusedInvoiceCard
      state={focusedState} card={card} view={focus ? focusedView : { invoice: null, raw: null, lastReconciliation: undefined }} today={today} isMobile={band === "mobile"} canReconcile={canReconcile}
      onMarkPaid={(c, inv) => actions.openMarkPaid({ card: c, invoice: inv })} onReconcile={(c) => onReconcileInvoice?.(publicId(c))} onSeeDifference={(c, importId) => nav.go(cardInvoiceReconciliationPath(publicId(c), importId))}
      onSeeStatement={openStatement} onLaunch={(c) => onNewItem?.(publicId(c))} onViewInvoice={openInvoice} onSettings={(c, el) => setSettingsMenu({ card: c, anchorRef: { current: el } })} onEditLimit={(c) => openEdit(c, "limit")} onAnalysis={openInvoice}
      onRetry={invoiceRes.retry}
    />
  );

  const chart = futureRes.status === "ready" ? upcomingBars(futureRes.byInvoice, { currency: card?.currency ?? null, lastInvoice: card?.future_installments?.last_invoice ?? null }) : null;
  const lastBar = chart?.bars?.[chart.bars.length - 1] ?? null;
  const upcomingNode = !card ? (cardsLoading ? <UpcomingInstallmentsChart state="loading" chart={null} color={T.border} isMobile={band === "mobile"} /> : null) : (
    <UpcomingInstallmentsChart
      state={futureRes.status === "error" ? "error" : futureRes.status === "ready" ? "ready" : "loading"} chart={chart} color={card.color}
      note={chart && !chart.empty ? upcomingNote(futureRes.byInvoice, lastBar ? { year: lastBar.year, month: lastBar.month } : null) : null}
      isMobile={band === "mobile"} noteParts={chart && !chart.empty ? upcomingNoteParts(futureRes.byInvoice, lastBar ? { year: lastBar.year, month: lastBar.month } : null) : null} onSeeInstallments={() => openCommitments(card)} onSeeMore={() => openCommitments(card)} onRetry={futureRes.retry}
    />
  );

  const recentLayout = band === "mobile" ? "mobile" : band === "two-bands" ? "one-line" : "two-floors";
  const recentNode = !card ? (cardsLoading ? <RecentPurchasesCard state="loading" rows={[]} limit={lastPurchases} cardCurrency={null} layout={recentLayout} /> : null) : (
    <RecentPurchasesCard
      state={txRes.list.status === "error" ? "error" : txRes.list.status === "ready" ? "ready" : "loading"} rows={txRes.list.rows} limit={lastPurchases} cardCurrency={card.currency} layout={recentLayout}
      onOpenPurchase={(row) => actions.openPurchase({ card, transaction: row })} onSeeStatement={() => openStatement(card)} onRetry={txRes.list.retry}
    />
  );

  const walletNode = (
    <div data-block="wallet" style={{ display: "flex", flexDirection: "column", gap: SPACE[16], minWidth: 0 }}>
      {loadingAll || stable.length === 0 ? <WalletSkeleton isMobile={band === "mobile"} /> : (
        <WalletStack entries={stable} frontId={frontId} today={today} isMobile={band === "mobile"} onPick={pickCard} onSettled={(id) => setDetailId(id)} onPhase={(p) => setMoving(p === "moving")} onOpenShowcase={(opts) => { setShowcaseHeld(Boolean(opts?.held)); setShowcase(true); }} />
      )}
      {mobile ? null : (
        <>
          {summary?.seeAllLabel ? <Btn variant="secondary" size="lg" onClick={() => setShowcase(true)}>{summary.seeAllLabel}</Btn> : null}
          {summary?.addAnotherLabel ? <Btn variant="secondary" size="lg" onClick={() => openCreate()} style={{ borderColor: T.borderHov }}>{summary.addAnotherLabel}</Btn> : null}
        </>
      )}
      {!mobile && summary?.archivedLabel ? <button type="button" onClick={() => actions.openArchivedCards()} style={{ ...TYPE.rowText, minHeight: TOUCH_TARGET, textAlign: "left", padding: 0, border: "none", background: "transparent", color: T.inkLight, cursor: "pointer" }}>{summary.archivedLabel}</button> : null}
    </div>
  );

  const tilesNode = tilesFor(false);
  const nodes = { payable: payableCard, tiles: tilesNode, attention: attentionNode, wallet: walletNode, focused: focusedNode, upcoming: upcomingNode, recent: recentNode };
  const dim = { opacity: moving ? 0 : 1, transition: moving ? `opacity ${MOTION.duration.d120}ms linear` : `opacity ${MOTION.duration.d180}ms ${MOTION.ease.easeOut}` };
  const dependent = new Set(["focused", "upcoming", "recent"]);
  const cell = (id) => <div key={id} data-slot-block={id} style={{ minWidth: 0, display: "flex", flexDirection: "column", flex: dependent.has(id) && id === "recent" ? 1 : undefined, ...(dependent.has(id) ? dim : null) }}>{nodes[id]}</div>;

  const arrangement = homeArrangement(band);
  const body = arrangement.rows.map((row, i) => {
    if (row.kind === "grid") return <div key={i} style={{ display: "grid", gridTemplateColumns: row.template, gap: row.gap, alignItems: "stretch" }}>{row.cells.map(cell)}</div>;
    if (row.kind === "stack") return <div key={i} style={{ display: "flex", flexDirection: "column", gap: row.gap }}>{row.cells.map(cell)}</div>;
    return (
      <div key={i} style={{ display: "flex", gap: row.gap, alignItems: "stretch" }}>
        {row.columns.map((col, j) => <div key={j} style={{ display: "flex", flexDirection: "column", gap: SPACE[16], minWidth: 0, ...(col.width ? { flex: `0 0 ${col.width}px` } : { flex: `${col.flex} 1 0` }) }}>{col.blocks.map(cell)}</div>)}
      </div>
    );
  });

  const alertAction = (alert, label) => {
    const c = active.find((x) => x.id === alert.cardId);
    const e = ordered.find((x) => x.card.id === alert.cardId);
    if (!c || !e) return;
    if (label === "Editar limite" || label === "Informar limite") { openEdit(c, "limit"); return; }
    const inv = alertInvoice(alert, e);
    if (!inv) return;
    if (label === "Marcar como paga") { urlPanel.clear(); actions.openMarkPaid({ card: c, invoice: inv }); }
    else if (label === "Ver fatura") openInvoice(c, inv);
  };

  return (
    <div ref={rootRef} data-testid="card-home-page" data-band={band} data-front={frontId ?? ""} style={rootStyle}>
      {title}
      {body}
      {showcase ? <CardShowcase isMobile={mobile} frontId={frontId} entries={stable} today={today} guardRelease={showcaseHeld} onClose={() => urlPanel.close()} onChoose={(id) => { pendingPick.current = id; }} /> : null}
      {cardDialogs}
      {mobile && settingsSheet && card ? (
        <CardSettingsSheet card={card} isMobile onClose={() => urlPanel.close()} {...settingsHandlers(card)} />
      ) : null}
      {!mobile && settingsMenu ? (
        <CardContextMenu sections={[]} tabLabel="Cartões" anchorRef={settingsMenu.anchorRef} page={2} from="home" card={settingsMenu.card} settings={settingsHandlers(settingsMenu.card)} onClose={() => setSettingsMenu(null)} />
      ) : null}
      {sheetOpen && mobile && payState !== "loading" ? <PayableSummarySheet state={payState} payable={payable} bars={bars} later={later} failedNames={failedNames} onRetry={walletRes.retry} tiles={tilesFor(true)} onPickCard={pickAndClose} onClose={() => urlPanel.close()} /> : null}
      {alertsOpen ? <AlertsPanel alerts={withFacts(alertsRes.alerts, ordered, today)} month={Number(today.slice(5, 7))} isMobile={band === "mobile"} colorOf={colorOf} onAction={alertAction} onClose={() => urlPanel.close()} /> : null}
    </div>
  );
}

/**
 * Tela inicial de Cartões (`/cards`, `?card={public_id}`; FE-T03 computador e telas largas, FE-T04 celular). Monta o `CardActionsHost` (as
 * janelas e o painel da compra vêm do P-T1) e a tela dentro dele. Recebe o que `App` entrega às telas do cartão.
 */
export function CardHomePage(props) {
  // F-H2: sem o hoje da organização (ainda não chegou, ou erro) a tela é o estado Carregando/Erro do bloco; nunca o dia do aparelho.
  const block = useBlockToday();
  if (!block.today) return <PendingToday state={block.state} onRetry={block.retry} />;
  return <CardHomeContent {...props} today={block.today} />;
}

function CardHomeContent({ organizationId, isMobile = false, onReconcileInvoice = null, onRefund, registerRefundListener, onNewItem, navigate = null, urlCard = null, transactionsRefreshToken = 0, onTransactionsInvalidate, today }) {
  const routerCard = useRouterCard();
  const reloadRef = React.useRef([]);
  const alertsReloadRef = React.useRef([]);
  const reloadAlerts = React.useMemo(() => [() => alertsReloadRef.current.forEach((fn) => fn())], []);
  const localReload = React.useMemo(() => [() => reloadRef.current.forEach((fn) => fn())], []);
  // Salvou no painel oficial de Nova transação: esquece a memória e recarrega. Mutação daqui: avisa Transações e Visão Geral.
  const reload = useTransactionsSync({ organizationId, token: transactionsRefreshToken, reload: localReload, reloadOnToken: reloadAlerts, onInvalidate: onTransactionsInvalidate });
  // Excluir/restaurar com a lixeira (BE-13), como na moldura do cartão: o painel da compra oferece "Excluir a compra" também aqui.
  const trash = useDeleteTransactions({ organizationId, reload });
  return (
    <CardActionsHost organizationId={organizationId} isMobile={isMobile} canReconcile={Boolean(onReconcileInvoice)} reload={reload} reloadAlerts={reloadAlerts} deleteTransactions={trash.deleteTransactions} restore={trash.restore} onNewRefund={onRefund} registerRefundListener={registerRefundListener} today={today} routeKey={urlCard ?? routerCard ?? ""}>
      <CardHomeScreen organizationId={organizationId} isMobile={isMobile} onReconcileInvoice={onReconcileInvoice} today={today} navigate={navigate} reloadRef={reloadRef} alertsReloadRef={alertsReloadRef} urlCardProp={urlCard} onNewItem={onNewItem} />
    </CardActionsHost>
  );
}
