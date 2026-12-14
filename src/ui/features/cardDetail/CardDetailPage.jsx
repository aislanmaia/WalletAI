import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";

import { cancelScheduledCycleChange, updateCreditCard } from "../../../api/creditCards";
import { SPACE, T } from "../../tokens.js";
import { cardTabPath } from "../../routing/cardNav.js";
import { cardHomeTarget } from "../../routing/cardNav.js";
import { SkelBlock } from "../../components/Skeleton.jsx";
import { SectionError } from "../dashboard/SectionError.jsx";
import { EditCardDialog } from "../cardHub/EditCardDialog.jsx";
import { NotesDialog } from "../cardHub/NotesDialog.jsx";
import { ExportPanel } from "../export/ExportPanel.jsx";
import { cardExportName } from "../export/invoiceExport.js";
import { filePrefixOf } from "../export/exportRequest.js";
import { useExportSummary } from "../export/useExportSummary.js";
import { CommitmentsTab } from "../cardCommitments/CommitmentsTab.jsx";
import { CardLedgerTab } from "../cardTransactions/CardLedgerTab.jsx";
import { readLedgerSearch } from "../cardTransactions/cardTransactionsModel.js";
import { CardActionsHost } from "./actions/CardActionsHost.jsx";
import { useCardActions } from "./actions/useCardActions.js";
import { afterWrite } from "../cards/model/hooks/useUndoNotice.js";
import { useTransactionsSync } from "../cards/model/hooks/useTransactionsSync.js";
import { useCards } from "../cards/model/hooks/useCards.js";
import { useDeleteTransactions } from "../cards/model/hooks/useDeleteTransactions.js";
import { useInvoiceHistory } from "../cards/model/hooks/useInvoiceHistory.js";
import { cardTitle } from "../cards/model/cardLabels.js";
import { PendingToday, useBlockToday } from "../cardHub/useToday.js";
import { focusInvoice } from "../cards/model/payable.js";
import { isNoScheduledCycleChange } from "../../data/creditCardsAdapter.js";
import { InvoicesTab } from "./InvoicesTab.jsx";
import { CardBreadcrumb } from "./CardBreadcrumb.jsx";
import { CardDetailHeader } from "./CardDetailHeader.jsx";
import { useUrlPanel } from "../../routing/useUrlPanel.js";
import { CardTabs } from "./CardTabs.jsx";
import { CardSettingsSheet, MENU_WIDTH } from "../cards/ui/CardSettingsSheet.jsx";
import { useMobileMenu, useMobileTop } from "../../layouts/mobileChrome.js";
import { CardTabMenuContext, useCardTabMenuHost } from "./CardTabMenuContext.jsx";

const TABS = { invoices: InvoicesTab, ledger: CardLedgerTab, commitments: CommitmentsTab };

/**
 * N10: a fatura em que se entra no cartão: a vencida mais antiga; sem vencida, a fechada mais antiga; sem fechada, a aberta; senão a
 * mais recente que existe. `null` = o cartão ainda não tem fatura.
 */
export function entryInvoice(invoices) {
  const focus = focusInvoice(invoices);
  if (focus) return { year: focus.year, month: focus.month };
  const latest = [...(invoices ?? [])].sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))[0];
  return latest ? { year: latest.year, month: latest.month } : null;
}

const column = { display: "flex", flexDirection: "column", gap: SPACE[16], minWidth: 0 };

/** Topo nativo do celular (SH.05–SH.09): registra nome, "‹ Cartões" e o "⋯" da aba aberta; só existe no celular e some com a moldura. */
function MobileCardChrome({ card, tab, menu, onBack, onOpenSettings }) {
  useMobileTop({ title: cardTitle(card), titleLast4: card.last4 ?? null, swatch: card.color ?? null, menuWidth: MENU_WIDTH, back: { label: "Cartões", run: onBack } });
  const mine = menu && menu.tab === tab ? menu : null;
  const items = (mine?.sections ?? []).flatMap((section) => section.items.map((item) => ({ key: item.id, label: item.label, onRun: () => (item.id === "settings" ? onOpenSettings() : mine.onSelect(item)) })));
  useMobileMenu(items);
  return null;
}

const DIALOG_BY_PANEL = { settings: "settings", edit: "edit", "edit-limit": "limit", notes: "notes", export: "export" };
const PANEL_BY_DIALOG = { settings: "settings", edit: "edit", limit: "edit-limit", notes: "notes", export: "export" };
const SHEET_PANELS = new Set(["comparison", "limit", "pace", "changes", "categories", "installments"]);

function FrameBody(props) {
  const { cardPublicId, tab, year, month, navigate, search, isMobile = false, organizationId, onNewItem, onNewCardRefund, onReconcileInvoice, today, cards, history, registerReload, onTabReload } = props;
  const actions = useCardActions();
  const cardArchive = actions.cardArchive;
  const menuHost = useCardTabMenuHost();
  // A janela aberta mora no endereço (`?panel=`): o voltar fecha, e depois de ir a outra tela reabre.
  const urlPanel = useUrlPanel();
  const dialog = DIALOG_BY_PANEL[urlPanel.value] ?? null;
  const fromSheet = SHEET_PANELS.has(urlPanel.value); // a folha de tema da Faturas aberta: o diálogo vem por cima (voltar reabre a folha)
  const setDialog = useCallback((id) => {
    if (id == null) { urlPanel.close(); return; }
    // Troca de página dentro do fluxo (Ajustes → Editar) usa replace; de uma folha de tema para um diálogo, passo novo.
    urlPanel.open(PANEL_BY_DIALOG[id], fromSheet ? { replace: false } : undefined);
  }, [urlPanel.open, urlPanel.close, fromSheet]);
  const [tabSelecting, setTabSelecting] = useState(false); // EC.17: a aba em modo seleção esconde o segmentado
  const card = (cards.cards ?? []).find((c) => c.public_id === cardPublicId) ?? null;
  const archived = Boolean(card?.archived_at);
  const canReconcile = Boolean(onReconcileInvoice);
  const reloadCards = cards.reload;

  const goTab = useCallback((next) => {
    if (next === tab) return;
    if (next === "invoices") {
      const target = entryInvoice(history.invoices) ?? (year && month ? { year, month } : null) ?? { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
      navigate({ to: cardTabPath(cardPublicId, "invoices", target) });
      return;
    }
    navigate({ to: cardTabPath(cardPublicId, next) });
  }, [tab, history.invoices, year, month, today, navigate, cardPublicId]);

  const settings = useMemo(() => ({
    archived,
    onEdit: () => setDialog("edit"),
    onLimit: () => setDialog("limit"),
    onNotes: () => setDialog("notes"),
    onExport: () => setDialog("export"),
    onArchive: () => actions.openArchiveCard({ card }),
    onUnarchive: () => cardArchive.unarchive(card),
  }), [archived, actions, card, cardArchive, setDialog]);

  // Janela do endereço sem dado (cartão que não existe mais) ou sem lugar nesta tela (Ajustes no computador): abre a tela normal e limpa o endereço.
  const dialogGone = dialog != null && ((cards.status === "ready" && !card) || (dialog === "settings" && !isMobile));
  useEffect(() => { if (dialogGone) urlPanel.clear(); }, [dialogGone, urlPanel.clear]);

  if (cards.status === "idle" || cards.status === "loading") {
    return (
      <div data-testid="card-frame-skeleton" style={column}>
        <CardDetailHeader loading tab={tab} menu={null} />
        <SkelBlock height={40} />
      </div>
    );
  }
  if (cards.status === "error" || !card) {
    return <SectionError text="Não foi possível carregar este cartão." onRetry={cards.retry} />;
  }

  const open = history.invoices.find((i) => i.status === "open") ?? null;
  const exportParams = dialog === "export" ? { organization_id: organizationId, credit_card_id: card.id } : null;
  const Tab = TABS[tab];
  const shared = {
    card, cards: cards.cards, cardPublicId, organizationId, history, today, year, month, navigate, isMobile, archived, canReconcile,
    onNewItem, onNewCardRefund, onReconcileInvoice, registerReload, settings, onTabReload, search, onSelectingChange: setTabSelecting,
    onOpenCommitments: () => navigate({ to: cardTabPath(cardPublicId, "commitments") }),
  };
  return (
    <CardTabMenuContext.Provider value={menuHost.api}>
      <div data-testid="card-frame" style={{ ...column, gap: SPACE[20] }}>
        {isMobile ? <MobileCardChrome card={card} tab={tab} menu={menuHost.menu} onBack={() => navigate(cardHomeTarget(cardPublicId))} onOpenSettings={() => setDialog("settings")} /> : null}
        {isMobile ? null : <CardBreadcrumb card={card} onBack={() => navigate(cardHomeTarget(cardPublicId))} />}
        <CardDetailHeader card={card} archived={archived} currentInvoice={open ? { year: open.year, month: open.month } : null} tab={tab} menu={menuHost.menu}
          settings={settings} isMobile={isMobile} onOpenSettings={() => setDialog("settings")} onSeeRule={() => setDialog("edit")} />
        {isMobile && tabSelecting ? null : <CardTabs tab={tab} onSelect={goTab} isMobile={isMobile} />}
        {Tab ? <Tab key={tab === "ledger" ? `ledger:${JSON.stringify(readLedgerSearch(search))}` : tab} {...shared} /> : null}
      </div>
      {isMobile && dialog === "settings" ? (
        <CardSettingsSheet card={card} archived={archived} isMobile onClose={() => setDialog(null)}
          onEdit={() => setDialog("edit")} onLimit={() => setDialog("limit")} onNotes={() => setDialog("notes")} onExport={() => setDialog("export")}
          onArchive={() => { setDialog(null); settings.onArchive(); }} onUnarchive={() => { setDialog(null); settings.onUnarchive(); }} />
      ) : null}
      {dialog === "edit" || dialog === "limit" ? (
        <EditCardDialog key={`${organizationId}:${card.id}`} card={card} organizationId={organizationId} isMobile={isMobile} focusField={dialog === "limit" ? "limit" : undefined}
          onSave={async (payload) => { const updated = await updateCreditCard(card.id, payload); afterWrite(organizationId, [reloadCards, onTabReload]); return updated; }}
          onCancelScheduled={async () => {
            try { await cancelScheduledCycleChange(card.id, organizationId); } catch (error) { if (!isNoScheduledCycleChange(error)) throw error; }
            afterWrite(organizationId, [reloadCards, onTabReload]);
          }}
          deleteCard={{
            loadCounts: () => actions.cardArchive.loadCounts(card).then((r) => r.counts),
            onDelete: async () => { const result = await actions.cardArchive.remove(card); if (result?.ok) navigate(cardHomeTarget(cardPublicId)); return result; },
            onArchiveInstead: () => { setDialog(null); actions.openArchiveCard({ card }); },
          }}
          onClose={() => setDialog(null)} />
      ) : null}
      {dialog === "notes" ? (
        <NotesDialog initialNotes={card.notes ?? ""} isMobile={isMobile}
          onSave={async (notes) => { await updateCreditCard(card.id, { organization_id: organizationId, notes }); afterWrite(organizationId, [reloadCards]); return notes; }}
          onClose={() => setDialog(null)} />
      ) : null}
      {dialog === "export" ? <CardExport card={card} params={exportParams} onClose={() => setDialog(null)} /> : null}
    </CardTabMenuContext.Provider>
  );
}

function CardExport({ card, params, onClose }) {
  const summary = useExportSummary(params);
  const name = cardExportName(card);
  return <ExportPanel title={`${name} · Lançamentos do cartão`} filePrefix={filePrefixOf("cartao", name)} filtersText={[`Cartão: ${cardTitle(card)}`]} filterParams={params} summary={summary.data} summaryError={summary.error} onClose={onClose} />;
}

/**
 * A moldura de dentro do cartão (MC.01–MC.10) sem o roteador: quem a monta entrega `cardPublicId`, `tab`, `year`/`month` e `navigate`
 * (`navigate({ to, search? })`). Carrega cartões (com os arquivados) e o histórico de faturas UMA vez para as três abas, monta o
 * `CardActionsHost` e o registro do "⋯" (`CardTabMenuContext`). Troca de aba só troca o filho: a moldura continua montada.
 */
export function CardDetailFrame(props) {
  // F-H2: sem o hoje da organização, a moldura é o estado Carregando/Erro do bloco; nunca o dia do aparelho.
  const block = useBlockToday();
  if (!block.today) return <PendingToday state={block.state} onRetry={block.retry} />;
  return <CardDetailFrameContent {...props} today={block.today} />;
}

function CardDetailFrameContent({ organizationId, transactionsRefreshToken, onTransactionsInvalidate, onReconcileInvoice, onNewCardRefund, onRefund, registerRefundListener, today, ...props }) {
  const { navigate, cardPublicId } = props;
  // "Ver as N parcelas" (N34): o Extrato com a busca pela descrição da compra, em todas as faturas.
  const openInstallments = useCallback(({ transaction }) => navigate({ to: cardTabPath(cardPublicId, "ledger"), search: { fc_q: transaction.description } }), [navigate, cardPublicId]);
  const cards = useCards({ organizationId, includeArchived: true });
  const found = (cards.cards ?? []).find((c) => c.public_id === props.cardPublicId) ?? null;
  const history = useInvoiceHistory({ organizationId, card: found, months: 12, includeCategorySeries: true, today });
  const tabReloads = useRef(new Set());
  const registerReload = useCallback((fn) => { tabReloads.current.add(fn); return () => tabReloads.current.delete(fn); }, []);
  const onTabReload = useCallback(() => { for (const fn of [...tabReloads.current]) fn(); }, []);
  const localReload = useMemo(() => [history.reload, cards.reload, onTabReload], [history.reload, cards.reload, onTabReload]);
  // Salvou no painel oficial de Nova transação: esquece a memória e recarrega. Mutação daqui: avisa Transações e Visão Geral.
  const reload = useTransactionsSync({ organizationId, token: transactionsRefreshToken, reload: localReload, onInvalidate: onTransactionsInvalidate });
  // Excluir/restaurar com a lixeira (BE-13): o hook real, montado uma vez para a moldura (painel da compra e lote do Extrato).
  const trash = useDeleteTransactions({ organizationId, reload });
  return (
    <CardActionsHost organizationId={organizationId} isMobile={props.isMobile} canReconcile={Boolean(onReconcileInvoice)} reload={reload} onNewRefund={onRefund} registerRefundListener={registerRefundListener} onOpenInstallments={openInstallments}
      deleteTransactions={trash.deleteTransactions} restore={trash.restore} today={today}
      routeKey={`${cardPublicId}|${props.tab}|${props.year ?? ""}|${props.month ?? ""}`}>
      <FrameBody {...props} organizationId={organizationId} today={today} cards={cards} history={history} registerReload={registerReload} onTabReload={onTabReload}
        onReconcileInvoice={onReconcileInvoice} onNewCardRefund={onNewCardRefund} />
    </CardActionsHost>
  );
}

/** O que o roteador monta em `cards/$cardId`: lê a URL (`cardId` é o `public_id`) e entrega a moldura. */
export function CardDetailPage({ tab, ...props }) {
  const params = useParams({ strict: false });
  const navigate = useNavigate();
  const search = useSearch({ strict: false });
  const year = params.year ? Number(params.year) : null;
  const month = params.month ? Number(params.month) : null;
  return (
    <div data-testid="card-detail-page" data-tab={tab} style={{ color: T.ink }}>
      <CardDetailFrame {...props} tab={tab} cardPublicId={params.cardId} year={year} month={month} navigate={navigate} search={search} />
    </div>
  );
}
