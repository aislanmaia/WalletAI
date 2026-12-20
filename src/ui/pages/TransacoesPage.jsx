import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DESKTOP_CHROME_HEIGHT, SIDEBAR_BASE_WIDTH } from "../layouts/mainScroll.js";
import { lockedScreenHeight } from "../features/clientView/ClientViewBand.jsx";
import { SAFE_TOP } from "../layouts/safeArea.js";
import { useNavigate, useRouterState, useSearch } from "@tanstack/react-router";
import { FC } from "../routing/searchContract.js";
import {
  Search,
  X,
  Download,
  SlidersHorizontal,
} from "lucide-react";
import { SPACE, T } from "../tokens";
import { fmtCount } from "../formatters.js";
import { G, TYPE } from "../typography";
import { PageTitle } from "../components/primitives";
import { TRANSACTIONS } from "../data/mockFinance";
import { useCategoryTagsData } from "../features/tags/useCategoryTagsData.js";
import { useTransactionsTagCatalog } from "../features/transactions/filters/useTransactionsTagCatalog.js";
import {
  buildTagOptions,
  isTagFilterBlocked,
  resolveTagFilterStatuses,
  tagFilterStatusMessage,
  tagOptionsToDisplayMap,
} from "../features/transactions/filters/tagCatalogResolution.js";
import { useTransactionsData } from "../features/transactions/useTransactionsData.js";
import { resolveTransactionsDeepLink } from "../features/transactions/transactionsDeepLink.js";
import { categorySlug, nextSearchForFilters } from "../features/transactions/transactionsUrlSync.js";
import { TAG_MODE_LABELS } from "../features/transactions/filters/tagModeLabels.js";
import { exportTexts } from "../features/export/exportTexts.js";
import { useTransactionsFacetCounts } from "../features/transactions/useTransactionsFacetCounts.js";
import { useNarrowestFilter } from "../features/transactions/useNarrowestFilter.js";
import { resolveLocalData, shouldUseRealData as shouldUseRealDataForMode } from "../dataMode.js";
import { TransactionsEmptyState } from "../features/transactions/TransactionsEmptyState.jsx";
import { TransactionsSkeleton } from "../features/transactions/TransactionsSkeleton.jsx";
import { AnchoredMenu } from "../components/AnchoredMenu.jsx";
import { TransactionsListDisplayControls } from "../features/transactions/TransactionsListDisplayControls.jsx";
import { ConfirmActionInline, ConfirmActionModal } from "../features/transactions/ConfirmAction.jsx";
import { settlementCopy } from "../features/transactions/settlementCopy.js";
import { ShortcutsModal } from "../features/transactions/ShortcutsModal.jsx";
import { useTransactionsKeyboard } from "../features/transactions/useTransactionsKeyboard.js";
import { useFocusTrap } from "../components/useFocusTrap.js";
import { describeFilterChange } from "../features/transactions/filters/describeFilterChange.js";
import { flyToChip } from "../features/transactions/flyToChip.js";
import { TransactionsStats } from "../features/transactions/TransactionsStats.jsx";
import { TransactionsSummarySheet } from "../features/transactions/TransactionsSummarySheet.jsx";
import { useSwipeActions } from "../features/transactions/useSwipeActions.js";
import { UndoToast } from "../features/transactions/UndoToast.jsx";
import { ConversionInvite, ConvertedUndo, useConversionNotice } from "../features/portfolio/conversion/ConversionInvite.jsx";
import { rowViewOf } from "../features/portfolio/conversion/conversionModel.js";
import { TransactionsFilterChips } from "../features/transactions/filters/TransactionsFilterChips.jsx";
import { Tip } from "../components/Tip.jsx";
import { TransactionsFilterPanel } from "../features/transactions/filters/TransactionsFilterPanel.jsx";

/* `Tip` mudou de casa para `components/Tip.jsx`: o painel de filtros também
   precisa dele, e importá-lo DAQUI fecharia um ciclo de módulos
   (página → painel → página). Re-exportado para não quebrar quem já
   importava deste arquivo. */
export { Tip };
export { TxRow, fmtBRL, fmtValorDaLinha, catColor, shortDateLabel };
import { SavedViewsChip } from "../features/transactions/filters/savedViews/SavedViewsChip.jsx";
import { useFilterHistory } from "../features/transactions/filters/useFilterHistory.js";
import {
  TransactionsListHeader,
  LIST_HEADER_HEIGHT,
  LIST_HEADER_HEIGHT_COMPACT,
} from "../features/transactions/TransactionsListHeader.jsx";
import { ReconcileIcon, ReconcileShortcut } from "../features/statementImport/ReconcileShortcut.jsx";
import { MobileReconcileChip, MobileReconcileSheet } from "../features/statementImport/MobileReconcileShortcut.jsx";
import { shortcutTarget } from "../features/statementImport/reconcileShortcut.js";
import { useReconcileShortcutData } from "../features/statementImport/useReconcileShortcutData.js";
import {
  DAY_HEADER_HEIGHT,
  DENSITIES,
  densityRowHeight,
  groupingAllowed,
  readListPrefs,
  rowCost,
  writeListPrefs,
} from "../features/transactions/listPrefs.js";
import { CardEmptyWithCta } from "../features/shellExtras.jsx";
import {
  getTransactionsPeriodBootstrap,
  writeTransactionsPeriodToStorage,
} from "../features/transactions/transactionsPeriodStorage.js";
import {
  TransactionsFilterBar,
  useTransactionsFilterState,
  useSavedViews,
  describeView,
  countActiveFiltersInSnapshot,
  DEFAULT_SORT,
  DEFAULT_FILTER_STATE,
} from "../features/transactions/filters/index.js";
import { SavedViewsCards } from "../features/transactions/filters/savedViews/SavedViewsCards.jsx";
import { viewSnapshotsEqual } from "../features/transactions/filters/savedViews/savedViewsModel.js";
import { listAccounts } from "../../api/accounts";
import { listCreditCards } from "../../api/creditCards";
import { listOrgBalanceAdjustments } from "../../api/balanceAdjustments";
import { anchorCovering, latestAnchorByAccount } from "../features/accounts/balanceAnchors.js";
import { transactionAccountLabel } from "../features/transactions/shared/transactionAccountLabel.js";
import { useHasMobileChrome, useMobileMenu, useMobileScroller, useMobileSelection } from "../layouts/mobileChrome.js";
import { BulkActionsToolbar, RowCheckbox, SelectionCount, bulkButton } from "../features/selection/BulkSelection.jsx";
import { BulkMoveDialog } from "../features/transactions/bulkMove/BulkMoveDialog.jsx";
import { mergeTransferRows, transfersToRows } from "../features/transactions/transferRows.js";
import { debtBadgeLabel, debtMovementsRequest, debtMovementsToRows, mergeDebtMovementRows } from "../features/transactions/debtMovementRows.js";
import { DebtInstallmentDeleteConfirm, DebtMovementDetail, movementTitle } from "../features/transactions/DebtMovementDetail.jsx";
import { DebtLinkAction } from "../features/transactions/DebtLinkAction.jsx";
import { TransactionsSummaryCardMobile, useCardCollapsed } from "../features/transactions/TransactionsSummaryCardMobile.jsx";
import { listDebtMovements } from "../../api/debtMovements";
import { notifyDebtChanged } from "../features/debts/model/hooks/debtInvalidation.js";
import { BottomSheet } from "../components/BottomSheet.jsx";
import { listTransfers } from "../../api/transfers";
import { buildTransactionsSummaryQuery, isUuidString, transactionsDateRangeFor } from "../data/transactionsAdapter.js";
import {
  filtersToLegacyParams,
  matchesValueRange,
} from "../features/transactions/filters/filtersToLegacyParams.js";
import { facetSentenceLabel } from "../features/transactions/filters/facetSentenceLabel.js";
import { getPaymentMethodLabel } from "../features/transactions/filters/paymentMethodOptions.js";
import { DisclosureChevron } from "../components/DisclosureChevron.jsx";
import { usePullToRefresh } from "../features/transactions/usePullToRefresh.js";
import { detailLabelPtForTag } from "../data/categoryLabels.js";
import { ExportPanel } from "../features/export/ExportPanel.jsx";
import { SELECTION_MAX_IDS } from "../features/export/exportFailure.js";
import { useExportSummary } from "../features/export/useExportSummary.js";
import {
  catColor,
  fmtBRL,
  fmtValorDaLinha,
  rotuloDeData,
  shortDateLabel,
  transactionStatus,
} from "../features/transactions/shared/transactionFormat.js";
import {
  DebtBadge,
  MICRO_PX,
  TAGS_VISIVEIS,
  TAG_MAX_PX,
  TxRow,
} from "../features/transactions/shared/TransactionRow.jsx";

import { useOrganizationBaseCurrency } from "../money/useOrganizationBaseCurrency.js";
import { useOrganizationToday } from "../time/useOrganizationToday.js";
import {
  EMPTY_IDS,
  useFilterNotFoundRecovery,
  useGuardedFilterSelection,
} from "../features/transactions/filters/useGuardedFilterSelection.js";

const TRANSACTIONS_SEARCH_DEBOUNCE_MS = 1500;
/** Cartão: id numérico da API. */
const isApiCardId = (id) => /^[1-9]\d*$/.test(id);
/** Conta: UUID. */
const isApiAccountId = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const CARD_FILTER_MESSAGES = Object.freeze({
  removedOne: "Um cartão selecionado não existe mais e foi removido do filtro.",
  removedMany: "Cartões selecionados não existem mais e foram removidos do filtro.",
  unavailable: "Não foi possível aplicar o filtro de cartão agora — a lista mostra todos os cartões.",
});
const ACCOUNT_FILTER_MESSAGES = Object.freeze({
  removedOne: "Uma conta selecionada não existe mais e foi removida do filtro.",
  removedMany: "Contas selecionadas não existem mais e foram removidas do filtro.",
  unavailable: "Não foi possível aplicar o filtro de conta agora — a lista mostra todas as contas.",
});

/** Snapshot restaurado ao desaplicar uma view criada sem ativação prévia. */
const DEFAULT_RESTORE_SNAPSHOT = Object.freeze({
  ...DEFAULT_FILTER_STATE,
  sort: DEFAULT_SORT,
  searchInput: "",
  debouncedSearch: "",
});

/** Altura de um lançamento na lista de hoje: 28 px de cabeçalho do dia + 53 da
 *  linha + 20 de respiro. Com um lançamento por dia — o caso normal — quase toda
 *  linha carrega o próprio cabeçalho, então é este o custo real por transação. */
export const TX_ROW_HEIGHT = 101;

/** Duração do colapso de saída — casa com `@keyframes txRowLeave` em
 *  `animations.jsx`. Se os dois divergirem, ou a lista pisca antes de a linha
 *  terminar de sair, ou fica com um buraco depois que ela já saiu. */
export const ROW_LEAVE_MS = 260;

/** Largura da barra lateral do app — descontada para saber quanto de conteúdo
 *  sobra de verdade ao dimensionar o painel ancorado. */
const SIDEBAR_WIDTH = SIDEBAR_BASE_WIDTH;


/** Piso e teto da primeira página. O teto é o `limit` máximo que
 *  `GET /v1/transactions` aceita; o piso evita pedir pouco demais numa janela
 *  minúscula e ficar disparando "carregar mais" logo de cara. */
export const TX_PAGE_MIN = 20;
export const TX_PAGE_MAX = 100;

/**
 * Tamanho da primeira página, dimensionado pela altura disponível.
 *
 * O valor fixo de 10 fazia sentido quando cabiam duas transações na tela. Numa
 * janela alta cabem dezenas, e aí a pessoa chega ao fim da primeira página
 * ANTES de a tela encher — vê a rolagem infinita disparar duas ou três vezes só
 * para preencher o que já deveria estar à vista. A sensação é de tela lenta,
 * não de lista longa.
 *
 * @param {number} availableHeight Altura útil para a lista, em px.
 * @param {number} rowHeight Custo por transação, em px.
 * @returns {number} Itens da primeira página, entre TX_PAGE_MIN e TX_PAGE_MAX.
 */
export function computePageSize(availableHeight, rowHeight = TX_ROW_HEIGHT) {
  const height = Number(availableHeight);
  const row = Number(rowHeight);
  if (!Number.isFinite(height) || !Number.isFinite(row) || row <= 0 || height <= 0) {
    return TX_PAGE_MIN;
  }
  // +5 de folga: a primeira rolagem já encontra conteúdo em vez de um sentinel.
  const fits = Math.ceil(height / row) + 5;
  return Math.min(TX_PAGE_MAX, Math.max(TX_PAGE_MIN, fits));
}

/** Viewport ≥ breakpoint: filtros desktop sempre visíveis. Abaixo: colapsados por padrão. */
const DESKTOP_FILTERS_EXPAND_BREAKPOINT = 1280;

/** Altura mínima para a barra de filtros completa (9 facetas em duas linhas, 230 px).
 *
 *  A decisão era só de largura, e isso invertia o resultado: em 1366×768 a janela
 *  passa do corte de largura e recebe a barra completa, sobrando 232 px de lista
 *  (2 transações); em 1152×700 — mais estreita E mais baixa — ela recebe a barra
 *  compacta e sobra 343 px (3 transações). A restrição real num laptop é vertical,
 *  então a altura precisa entrar na conta.
 *
 *  820 = 768 (a tela mais comum do Brasil) com folga, para 800 e 768 caírem no
 *  modo compacto e um 1080p continuar com a barra completa. */
const DESKTOP_FILTERS_EXPAND_MIN_HEIGHT = 820;

/* ── Helpers puros e componentes de linha ──────────────────────────────────
   Estes três blocos moravam DENTRO do corpo de `TransacoesPageBody`. Como o
   corpo roda a cada render, `Tip` e `TxRow` viravam TIPOS novos toda vez — e o
   React, ao ver um tipo diferente na mesma posição, descarta a subárvore e
   monta outra em vez de atualizar a existente.

   O efeito: a cada mudança de estado da página (selecionar uma linha, abrir um
   filtro), TODA linha da lista era desmontada e remontada, com nós de DOM novos.
   Isso queima CPU numa lista parada e é o que impedia um clique automatizado de
   considerar a linha "stable" — a caixa medida num frame pertence a um nó que
   já não existe no seguinte (fincla-frontend#66).

   Içar para o escopo do módulo é mudança estrutural pura: mesmo markup, mesmos
   estilos, mesma saída visual. */




/** Botão de 30 px da sanfona. Todos do mesmo tamanho: são ações do mesmo
 *  nível, e pesos visuais diferentes sugeririam uma hierarquia que não existe. */
const AccButton = ({ tone = "plain", disabled = false, onClick, children, dataSpec }) => (
  <button
    type="button"
    data-spec={dataSpec}
    disabled={disabled}
    onClick={onClick}
    style={{ ...G, height:30, padding:"0 12px", borderRadius:8, fontSize:11.5,
      fontWeight:700, display:"inline-flex", alignItems:"center", gap:6,
      cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.6 : 1,
      whiteSpace:"nowrap",
      ...(tone === "dark"
        ? { background:T.ink, color:"#fff", border:`1px solid ${T.ink}` }
        : tone === "green"
        ? { background:T.green, color:"#fff", border:`1px solid ${T.green}` }
        : tone === "red"
        ? { background:T.surface, color:T.red, border:`1px solid ${T.red}44` }
        : { background:T.surface, color:T.inkMid, border:`1px solid ${T.border}` }) }}>
    {children}
  </button>
);



/* A largura da coluna de tags, calculada UMA vez para a página.
   Cada `.fincla-row` é uma grade independente — `max-content` daria uma largura
   por linha e as tags desalinhariam verticalmente, o mesmo defeito que já tinha
   desalinhado as categorias. Medir o texto de verdade (canvas) em vez de
   estimar por número de caracteres: a fonte é proporcional, e "ii" e "MM" têm
   contagens iguais e larguras muito diferentes. */

let medidorCanvas = null;
/* Medidor de texto com degradação HONESTA.
   `getContext("2d")` devolve `null` em jsdom e em navegadores com canvas
   desligado. Voltar 0 dali escondia a coluna INTEIRA — um recurso sumindo em
   silêncio por causa de uma API de medição. O fallback estima por caractere:
   erra alguns pixels numa fonte proporcional, e o teto corta o excesso. */
function medidor(fonte, pxPorChar) {
  const estimativa = (t) => Math.ceil(String(t).length * pxPorChar);
  if (typeof document === "undefined") return estimativa;
  try {
    if (!medidorCanvas) medidorCanvas = document.createElement("canvas");
    const ctx = medidorCanvas.getContext && medidorCanvas.getContext("2d");
    if (!ctx) return estimativa;
    return (t) => {
      try {
        /* A fonte é setada A CADA medição, não uma vez na criação: o canvas é
           de módulo e os dois medidores dividem o mesmo contexto — segurar um
           medidor de categoria por cima de uma chamada de tags mediria tudo na
           última fonte configurada. */
        ctx.font = fonte;
        return Math.ceil(ctx.measureText(t).width);
      } catch {
        return estimativa(t);
      }
    };
  } catch {
    /* Navegadores e extensões anti-fingerprinting (Tor, canvas-blockers) fazem
       `getContext` LANÇAR em vez de devolver null. Isto roda dentro de um
       `useMemo`, durante o render: sem o try a exceção derrubava a tela inteira
       de Transações em vez de cair na estimativa. */
    return estimativa;
  }
}

/* A largura da coluna de CATEGORIA, também compartilhada pela página.
   Ela era `auto`, e `auto` numa grade por linha significa "cada linha decide a
   sua" — as pílulas começavam alinhadas à esquerda mas terminavam em onze
   posições diferentes, e a coluna seguinte (as tags) herdava a bagunça. Fixar
   as duas é o que dá a sensação de coluna, que é o ponto de existir uma. */
export function larguraColunaCategoria(txs, { teto = 168 } = {}) {
  if (!Array.isArray(txs) || txs.length === 0) return 0;
  const mede = medidor(`600 ${MICRO_PX}px 'Geist', 'DM Sans', system-ui, sans-serif`, 6.2);
  const PAD = 16; // padding 7+7 + borda 1+1 da pílula, medidos no componente
  let maior = 0;
  for (const tx of txs) {
    if (!tx.cat) continue;
    const w = mede(tx.cat) + PAD;
    if (w > maior) maior = w;
  }
  return maior === 0 ? 0 : Math.min(teto, maior);
}

export function larguraColunaTags(txs, { visiveis = TAGS_VISIVEIS, tetoChip = TAG_MAX_PX, teto = 190 } = {}) {
  if (!Array.isArray(txs) || txs.length === 0) return 0;
  const mede = medidor(`600 ${MICRO_PX}px 'Geist', 'DM Sans', system-ui, sans-serif`, 6.2);

  const PAD = 14; // padding 7px de cada lado do chip
  const GAP = 5;
  let maior = 0;
  for (const tx of txs) {
    const tags = tx.tags || [];
    if (tags.length === 0) continue;
    const mostradas = tags.slice(0, visiveis);
    let w = mostradas.reduce(
      (acc, tag) => acc + Math.min(tetoChip, mede(tag) + PAD),
      0,
    );
    w += GAP * Math.max(0, mostradas.length - 1);
    if (tags.length > visiveis) w += GAP + mede(`+${tags.length - visiveis}`);
    if (w > maior) maior = w;
  }
  return maior === 0 ? 0 : Math.min(teto, maior);
}


/** Linhas que não são transação: transferência do extrato de uma conta e movimentação de dívida. Só leitura, sem seleção. */
const isLedgerOnlyRow = (t) => t?.kind === "transfer" || t?.kind === "debtMovement";
/** A transação é a parcela de uma dívida (R-TX11): a exclusão tem confirmação própria. */
const isDebtInstallment = (t) => t?.debtLink?.role === "installment";

/** Subtotal do dia SEM transferências: elas não são receita nem despesa (#268). */
/**
 * Subtotal do dia (sem transferências) POR MOEDA (#315). As linhas são cada uma na
 * moeda da sua conta, e o dia não é convertido por ninguém: somar euro com real e
 * carimbar a moeda do resumo é um número de moeda nenhuma. Uma moeda só (o caso de
 * toda organização de moeda única, e de qualquer recorte numa conta) → uma fatia.
 * `fallback`: a moeda de uma linha que não declara a dela (a do resumo).
 */
const subtotaisDoDia = (txs, fallback) => {
  const porMoeda = new Map();
  for (const t of txs) {
    if (isLedgerOnlyRow(t)) continue;
    const moeda = t.currency || fallback || null;
    porMoeda.set(moeda, (porMoeda.get(moeda) ?? 0) + t.val);
  }
  return [...porMoeda.entries()].map(([moeda, total]) => ({ moeda, total }));
};
const fmtSubtotal = ({ moeda, total }) => `${total >= 0 ? "+" : "−"}${fmtValorDaLinha(Math.abs(total), moeda)}`;

/**
 * Detalhe de uma TRANSFERÊNCIA no extrato de uma conta (#268). Só leitura: ela não
 * é uma transação, então não tem editar, excluir, liquidar nem duplicar — e não
 * entra nos totais de receitas e despesas.
 */
const TransferDetail = ({ tx, inline = false, isMobileDetail = false }) => {
  const fields = [
    { label: "Data", val: tx.date },
    { label: "Valor", val: `${tx.val >= 0 ? "+" : "−"}${fmtValorDaLinha(tx.val, tx.currency)}` },
    ...(tx.note ? [{ label: "Nota", val: tx.note }] : []),
  ];
  return (
    <div data-testid="transfer-detail" style={{ display: "flex", flexDirection: "column",
      padding: inline ? (isMobileDetail ? "10px 12px" : "4px 14px 10px 107px") : "16px 20px" }}>
      <div style={{ ...G, display: "grid", gridTemplateColumns: isMobileDetail ? "1fr 1fr" : "repeat(4, minmax(0, 1fr))", gap: "8px 18px" }}>
        {fields.map(({ label, val }) => (
          <div key={label} style={{ minWidth: 0 }}>
            <div style={{ ...G, fontFamily: "'Geist Mono',monospace", fontSize: MICRO_PX, letterSpacing: "0.07em", textTransform: "uppercase", color: T.inkGhost }}>{label}</div>
            <div style={{ ...G, fontSize: 12, fontWeight: 600, color: T.ink, marginTop: 2 }}>{val}</div>
          </div>
        ))}
      </div>
      <div style={{ ...G, fontSize: 11.5, color: T.inkLight, marginTop: 8 }}>
        Transferência entre contas: não entra em receitas nem despesas. Para mudar, use Minhas Contas.
      </div>
    </div>
  );
};

/* Mesmo motivo do `TxRow` acima (fincla-frontend#66): definido dentro do corpo,
   o drawer inteiro era desmontado e remontado a cada render da página — inclusive
   a cada transição de `settlingId`, disparada pelo próprio botão de liquidar. */
const DetailPanel = ({
  inline = false,
  tx,
  onClose,
  onEditTx,
  /* Avisa a página de que a edição começou nesta linha, para o foco voltar
     para ela quando o modal fechar. */
  onEditRequested,
  /* Abre o modal e devolve `true` quando ele assumiu a decisão. Devolve
     `false` no toque, onde a confirmação é in-place. */
  pedirConfirmacao,
  setSelected,
  shouldUseRealData,
  transactionsData,
  setMockTxList,
  onTransactionsInvalidate,
  onRowLeave,
  onDuplicateTx,
  onFilterByCategory,
  isMobileDetail = false,
  settlingId,
  settleError,
  /* Contas ATIVAS da organização — o detalhe mostra a «Conta» com 2 ou mais (#267). */
  accounts = [],
  /* Pedido de confirmação in-place (toque): `{ kind, tx }` ou `null`. No
     desktop a pergunta vai num modal; aqui ela ocupa o lugar dos botões dentro
     da própria sanfona, que já está aberta e já é o foco da tela. */
  confirmInline = null,
  setConfirmInline,
  confirmInlineBusy = false,
  onConfirmInline,
  /* Dívidas: “Ver {dívida} ›” e o selo abrem `/debts/{id}`. */
  onOpenDebt,
  /* Dívidas (K7): “É dinheiro de um empréstimo” / “É pagamento de uma dívida” precisam da organização. */
  organizationId = null,
  /* Carteira (B7): a ligação do convite de conversão ao aviso e à lista. */
  conversion = null,
}) => {
  /* A sanfona CRESCE quando a pergunta entra — e perto do fim da lista ela
     cresce para fora da tela: a confirmação nasce escondida, com os botões
     abaixo da dobra, e a ação da pessoa parece não ter tido resposta.

     `block: "nearest"` rola o MÍNIMO necessário: se já cabe, não mexe em nada.
     Rolar sempre para o centro arrancaria a lista do lugar mesmo quando não
     havia problema — e o que se quer aqui é caber, não recentralizar.

     Os hooks ficam ANTES do `if (!tx)`: um `return` antecipado no meio deles
     mudaria a ordem entre renders. */
  const confirmRef = useRef(null);
  const pedidoAberto =
    confirmInline && tx && confirmInline.tx?.id === tx.id ? confirmInline.kind : null;
  useEffect(() => {
    if (!pedidoAberto) return undefined;
    /* Um quadro de espera: no mesmo commit em que a pergunta entra, o elemento
       ainda não tem altura, e rolar para uma caixa de zero pixel não rola nada. */
    const raf = requestAnimationFrame(() => {
      const semMovimento = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      confirmRef.current?.scrollIntoView({
        block: "nearest",
        behavior: semMovimento ? "auto" : "smooth",
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [pedidoAberto]);

  if (!tx) return null;
  if (tx.kind === "transfer") return <TransferDetail tx={tx} inline={inline} isMobileDetail={isMobileDetail} />;
  if (tx.kind === "debtMovement") {
    return <DebtMovementDetail movement={tx.movement} isMobile={isMobileDetail} onClose={onClose} onOpenDebt={onOpenDebt} />;
  }
  const isReceita = tx.val > 0;
  const statusPresentation = transactionStatus(tx.status);
  const accountLabel = transactionAccountLabel(tx, accounts);
  /* Dívidas (B7): a parcela mostra o selo (link para a dívida); o custo da movimentação, “Ver {dívida} ›”. */
  const debtLink = tx.debtLink ?? null;
  const installmentBadge = debtBadgeLabel(debtLink);
  let debtLinkField = null;
  if (installmentBadge) {
    debtLinkField = <DebtBadge label={installmentBadge} debtId={debtLink.debt_id} onOpenDebt={onOpenDebt} spec={debtLink.role === "payroll_offset" ? "K7-PAYROLL-BADGE" : undefined} />;
  } else if (debtLink?.role === "movement_cost" && debtLink.debt_name && onOpenDebt && debtLink.debt_id) {
    debtLinkField = (
      <button type="button" onClick={() => onOpenDebt(debtLink.debt_id)}
        style={{ ...G, ...TYPE.link, border:"none", background:"none", padding:0, cursor:"pointer", color:T.ink,
          textAlign:"left" }}>
        Ver {debtLink.debt_name} ›
      </button>
    );
  }
  return (
    <div style={ inline
      ? { display:"flex", flexDirection:"column" }
      : { display:"flex", flexDirection:"column", flex:1, minHeight:0 }}>
      {/* Header */}
      {/* No modo sanfona o cabeçalho "Detalhes" some: a linha logo acima já diz
          de qual transação se trata, e repetir isso custaria altura. */}
      {!inline && (
      <div style={{ padding:"18px 20px", borderBottom:`1px solid ${T.border}`,
        display:"flex", alignItems:"center", justifyContent:"space-between" }}>
        <div style={{ ...G, fontSize:14, fontWeight:800, color:T.ink }}>Detalhes</div>
        <button onClick={onClose} style={{ background:"none", border:"none", cursor:"pointer",
          padding:6, borderRadius:7, display:"flex" }}
          onMouseEnter={e=>e.currentTarget.style.background=T.bg}
          onMouseLeave={e=>e.currentTarget.style.background="none"}>
          <X size={15} color={T.inkMid}/>
        </button>
      </div>
      )}
      {/* Amount hero — só no painel; na sanfona o valor já está na linha. */}
      {!inline && (
      <div style={{ padding:"24px 20px 16px", background: isReceita ? T.greenLight : T.redLight,
        borderBottom:`1px solid ${T.border}`, textAlign:"center" }}>
        <div style={{ fontSize:32, marginBottom:6 }}>{tx.icon}</div>
        <div style={{ ...G, fontFamily:"'Geist Mono',monospace", fontSize:26, fontWeight:800,
          color: isReceita ? T.green : T.red, letterSpacing:"-0.02em" }}>
          {isReceita ? "+" : "−"}{fmtValorDaLinha(tx.val, tx.currency)}
        </div>
        <div style={{ ...G, fontSize:13, color:T.inkMid, marginTop:4 }}>{tx.desc}</div>
      </div>
      )}
      {/* Fields — em grade quando inline, para aproveitar a largura toda em vez
          de empilhar oito linhas numa coluna de 320 px. */}
      <div style={ inline
        ? (isMobileDetail
            /* No mobile a sanfona não tem o recuo de 107 px (não há coluna de
               data) e as duas colunas fixas cabem melhor que `auto-fit`, que
               em 390 px colapsa para uma só e dobra a altura do painel. */
            ? { display:"grid", gridTemplateColumns:"1fr 1fr", gap:"8px 12px",
                padding:"10px 12px 0" }
            /* QUATRO colunas fixas, como o §"linha" do artefato — não
               `auto-fit`. Com `minmax(150px, 1fr)` a contagem seguia a largura:
               em 1600 px davam SEIS colunas, e os campos ficavam esparramados
               numa fileira fina que não se parecia com o desenho. Quatro é a
               medida em que rótulo e valor ainda leem como par. */
            : { display:"grid", gridTemplateColumns:"repeat(4, minmax(0, 1fr))",
                gap:"10px 18px", padding:"4px 14px 0 107px" })
        : { flex:1, overflowY:"auto", overflowX:"hidden", padding:"16px 20px", display:"flex", flexDirection:"column", gap:0, minHeight:0 }}>
        {[
          { label:"Categoria", val: onFilterByCategory ? (
              /* Clicável: é o gesto mais curto entre "vi algo" e "quero ver só
                 isso". Na linha a pílula não pode ser botão (o hover a troca
                 pelas ações rápidas), então ele mora aqui — onde a sanfona já
                 mostra a categoria de qualquer forma. */
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onFilterByCategory(tx, e); }}
                aria-label={`Filtrar por categoria ${tx.cat}`}
                title={`Filtrar por ${tx.cat}`}
                style={{ ...G, fontFamily:"inherit", display:"flex", alignItems:"center",
                  gap:6, background:"none", border:"none", padding:0, cursor:"pointer",
                  fontSize:12, fontWeight:600, color:T.ink, textAlign:"left" }}>
                <span style={{ width:8, height:8, borderRadius:"50%",
                  background:catColor(tx.cat, tx.categorySystemKey, tx.categoryColor), flexShrink:0 }}/>
                {tx.cat}
              </button>
            ) : (
              <span style={{ ...G, display:"flex", alignItems:"center", gap:6 }}>
                <div style={{ width:8, height:8, borderRadius:"50%", background:catColor(tx.cat, tx.categorySystemKey, tx.categoryColor), flexShrink:0 }}/>
                {tx.cat}
              </span>
            )},
          { label:"Data",      val: tx.date },
          { label:"Método",    val: tx.method + (tx.parcela?.cartao ? ` · ${tx.parcela.cartao}` : "") },
          ...(accountLabel ? [{ label:"Conta", val: accountLabel }] : []),
          { label:"Status",    val: <span style={{ ...G, fontSize:12, fontWeight:700, padding:"2px 8px", borderRadius:99,
              background: statusPresentation.background,
              color: statusPresentation.color }}>
              {statusPresentation.label}
            </span>},
          { label:"Recorrente",val: tx.rec ? "Sim" : "Não" },
          ...(debtLinkField ? [{ label:"Dívida", val: debtLinkField }] : []),
          ...(tx.parcela ? [
            { label:"Parcela",      val: `${tx.parcela.atual}ª de ${tx.parcela.total}` },
            { label:"Vencimento",   val: tx.parcela.vencimento },
            { label:"Valor parcela",val: <span style={{ ...G, fontFamily:"'Geist Mono',monospace", fontSize:13, fontWeight:700, color:T.blue }}>{fmtValorDaLinha(tx.parcela.valParcela, tx.currency)}/mês</span> },
            { label:"Valor total",  val: <span style={{ ...G, fontFamily:"'Geist Mono',monospace", fontSize:13, fontWeight:600 }}>{fmtValorDaLinha(tx.parcela.valorTotal, tx.currency)}</span> },
          ] : []),
        ].map(({label,val})=>(
          /* Na sanfona: rótulo EM CIMA do valor, como no artefato. Lado a lado
             com `space-between`, um campo curto ("Não") ficava colado na borda
             direita a 300 px do próprio rótulo, e o olho tinha que atravessar
             a linha para juntar os dois. */
          inline ? (
            <div key={label} style={{ minWidth:0 }}>
              <div style={{ ...G, fontFamily:"'Geist Mono',monospace", fontSize:MICRO_PX,
                letterSpacing:"0.07em", textTransform:"uppercase", color:T.inkGhost }}>{label}</div>
              <div style={{ ...G, fontSize:12, fontWeight:600, color:T.ink, marginTop:2,
                overflow:"hidden", textOverflow:"ellipsis" }}>{val}</div>
            </div>
          ) : (
            <div key={label} style={{ display:"flex", justifyContent:"space-between", alignItems:"center",
              padding:"11px 0", borderBottom:`1px solid ${T.border}` }}>
              <div style={{ ...G, fontSize:12, color:T.inkMid }}>{label}</div>
              <div style={{ ...G, fontSize:13, color:T.ink, fontWeight:500 }}>{val}</div>
            </div>
          )
        ))}
        {(tx.tags||[]).length > 0 && (
          <div style={{ padding:"11px 0" }}>
            <div style={{ ...G, fontSize:12, color:T.inkMid, marginBottom:8 }}>Tags</div>
            <div style={{ display:"flex", flexWrap:"wrap", gap:5 }}>
              {tx.tags.map(tag => (
                // `title` mostra o texto completo no hover — a desambiguação
                // por prefixo curto e estável do id (achados 3/4, rodada 5
                // de review #100 — ver `disambiguateTagLabelEntries` em
                // transactionsAdapter.js) pode produzir um rótulo longo
                // ("mensal (a1b2c3d4)"); o pill não tem largura garantida
                // na linha, então trunca com reticências em vez de
                // estourar o layout.
                <span key={tag} title={tag} style={{ ...G, fontSize:11, background:T.grayLight,
                  color:T.inkMid, padding:"3px 9px", borderRadius:99, maxWidth:180,
                  overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                  display:"inline-block" }}>#{tag}</span>
              ))}
            </div>
          </div>
        )}
      </div>
      {tx.settleable && settleError && (
        <div style={{ ...G, margin: inline ? "8px 14px 0 107px" : "8px 20px 0",
          fontSize:11.5, color:T.red, background:T.redLight, borderRadius:9,
          padding:"7px 10px" }}>
          {settleError}
        </div>
      )}

      {/* Carteira (B7): o convite entre os campos e os botões; sem `investment_yield` não renderiza nada. */}
      {conversion && (
        <>
          <ConversionInvite tx={tx} organizationId={organizationId} isMobile={isMobileDetail} inline={inline}
            onDecided={(done) => conversion.onDecided(done)}
            /* A sanfona fecha depois de o convite recolher (B7 §2 Movimento), e só se ESTA linha ainda é a aberta. */
            onExited={(done) => { if (done.decision === "convert") setSelected((cur) => (cur?.id === tx.id ? null : cur)); }} onStale={conversion.onStale} />
          <ConvertedUndo tx={tx} organizationId={organizationId} isMobile={isMobileDetail} inline={inline} onUndone={conversion.onUndone} />
        </>
      )}

      {/* Ações — UMA linha de botões do mesmo tamanho, como no artefato.
          Antes: "Marcar como pago" numa faixa própria com texto explicativo,
          "Editar" preto ocupando a largura inteira e a lixeira solta na ponta.
          Três pesos visuais diferentes para três ações do mesmo nível, e a
          altura de duas faixas onde cabe uma. */}
      {/* A pergunta OCUPA o lugar dos botões: deixá-los visíveis por baixo dela
          convidaria a responder duas vezes, e a resposta certa está aqui. */}
      {pedidoAberto ? (
        <div ref={confirmRef} style={{ padding: inline ? "10px 12px 12px" : "14px 20px" }}>
          {(() => {
            const Confirm = confirmInline.kind === "delete" && isDebtInstallment(tx) ? DebtInstallmentDeleteConfirm : ConfirmActionInline;
            return (
          <Confirm
            inline
            kind={confirmInline.kind}
            desc={tx.desc}
            tx={tx}
            busy={confirmInlineBusy}
            onConfirm={() => onConfirmInline?.(confirmInline)}
            onCancel={() => setConfirmInline?.(null)}
          />
            );
          })()}
        </div>
      ) : (
      <div style={ inline && isMobileDetail
        /* Botões em 2×2 no mobile: em linha, quatro deles de 30 px ficam com
           ~85 px cada num aparelho de 390 — alvo de toque menor que o mínimo
           confortável, e os rótulos truncam. */
        ? { display:"grid", gridTemplateColumns:"1fr 1fr", gap:7, padding:"10px 12px 12px" }
        : { display:"flex", gap:8, alignItems:"center", flexWrap:"wrap",
            padding: inline ? "12px 14px 14px 107px" : "14px 20px",
            borderTop: inline ? "none" : `1px solid ${T.border}` }}>
        {/* Cartão fica de fora: ele liquida quando a FATURA é paga, não por
            lançamento, então a ação aqui mentiria sobre o que o usuário controla. */}
        {tx.settleable && (
          <AccButton
            tone={tx.settled ? "plain" : "green"}
            disabled={settlingId === tx.id}
            onClick={async (e) => {
              e.stopPropagation();
              /* A pergunta é a MESMA da ação rápida da linha: são dois botões
                 para uma decisão só, e a rede não pode depender de por onde a
                 pessoa entrou. No desktop abre o modal e este handler para
                 aqui; no toque segue direto, porque abrir a sanfona já foi o
                 gesto deliberado. */
              if (pedirConfirmacao?.(tx.settled ? "unsettle" : "settle", tx)) return;
              /* No toque a pergunta é in-place, aqui mesmo. Liquidar mexe no
                 saldo — a mesma classe de consequência da exclusão —, e a única
                 diferença entre as duas superfícies é ONDE se pergunta. */
              setConfirmInline({ kind: tx.settled ? "unsettle" : "settle", tx });
            }}>
            {settlingId === tx.id ? "…" : tx.settled ? settlementCopy(tx.type).undoButton : settlementCopy(tx.type).markButton}
          </AccButton>
        )}
        <AccButton
          tone="dark"
          onClick={(e) => {
            e.stopPropagation();
            if (onEditTx) onEditTx(tx);
            /* A sanfona NÃO fecha. Ela fechava por uma corrida que não existe
               neste caminho: a edição navega para
               `/transactions/{-$transactionId}`, segmento OPCIONAL da mesma
               rota, então a página não desmonta e `selected` sobrevive ao modal.
               Fechar tirava da tela justamente o contexto de onde a pessoa
               chamou a edição — e ao voltar ela caía numa lista sem marca de
               onde estava. A sanfona já faz merge do resultado, então ela volta
               com os dados novos sem recarregar. */
            onEditRequested?.(tx);
          }}>
          ✎ Editar
        </AccButton>
        {onDuplicateTx && (
          <AccButton onClick={(e) => { e.stopPropagation(); onDuplicateTx(tx); }}>
            ⧉ Duplicar
          </AccButton>
        )}
        {/* Dívidas (K7): só aparece com o E33 trazendo ao menos uma dívida; o vínculo refaz Transações (lista e resumo). */}
        <DebtLinkAction Button={AccButton} tx={tx} organizationId={organizationId} isMobile={isMobileDetail}
          enabled={shouldUseRealData} onChanged={onTransactionsInvalidate} />
        <AccButton tone="red" onClick={(e) => {
          e.stopPropagation();
          if (pedirConfirmacao?.("delete", tx)) return;
          // No toque a pergunta é in-place, aqui mesmo na sanfona.
          setConfirmInline({ kind: "delete", tx });
        }}>
          🗑 Excluir
        </AccButton>
        {inline && !isMobileDetail && (
          <span style={{ ...G, marginLeft:"auto", fontSize:MICRO_PX, color:T.inkLight }}>
            Enter expande · E edita · Del exclui
          </span>
        )}
      </div>
      )}
    </div>
  );
};

/* Topo nativo no celular: a linha do título (16 px de respiro do título grande + 40 px da linha) sobe com a lista e sai da tela
   por inteiro enquanto a barra compacta (44 px + 1 de borda) entra; a área segura do aparelho é só `env()` e fica fora da conta.
   Sobrar menos que isso deixa o título borrado sob a barra translúcida. A linha continua ocupando o lugar no layout, então o
   que ela deixa vazio acima da busca (o que passa da barra: 56 − 45 = 11 px) é recolhido com margem negativa: a busca fica
   a um respiro normal da barra, sem faixa vazia. Medido em 390×844: 24,6 px de vão barra→busca com a constante antiga (96). */
const TITLE_SLIDE_PX = 56;
const TITLE_COLLAPSE_PX = 11;

export function TransacoesPage(props) {
  if (props.dataMode === "empty") {
    return <TransactionsEmptyState extraTx={props.extraTx ?? []} onNewTx={props.onNewTx} organizationId={props.organizationId} />;
  }
  return <TransacoesPageBody {...props} />;
}

function TransacoesPageBody({
  onNav,
  isMobile = false,
  onEditTx,
  onDuplicateTx,
  onNewTx,
  /** Avisa o App da conta do recorte (UMA conta filtrada) — "+ Transação" nasce nela. */
  onAccountScopeChange,
  dataMode = "live",
  organizationId = null,
  transactionsRefreshToken = 0,
  onTransactionsInvalidate,
  /** Atalho "Conciliar extrato" (decisão do Owner de 2026-11-17): (accountId, importId|null) abre a
      conciliação. Só o dono concilia: `null` esconde o atalho. */
  onReconcileStatement = null,
}) {
  const urlSearch = useSearch({ strict: false });
  const navigate = useNavigate();
  /* O selo e o “Ver {dívida} ›” abrem a dívida. */
  const openDebt = useCallback((debtId) => navigate({ to: "/debts/$debtId", params: { debtId } }), [navigate]);
  /* Calculado UMA vez, no primeiro layout — redimensionar a janela não pode
     disparar refetch. E só cresce: trocar para uma lista mais densa aumenta a
     página, mas voltar não encolhe o que já foi carregado. */
  const pageSizeRef = useRef(0);
  if (pageSizeRef.current === 0) {
    const prefs = readListPrefs();
    pageSizeRef.current = computePageSize(
      typeof window !== "undefined" ? window.innerHeight - 240 : 0,
      rowCost(prefs.density, isMobile, prefs.grouped),
    );
  }
  const PAGE_SIZE = pageSizeRef.current;

  // O "hoje" da lista é o da ORGANIZAÇÃO (F-H1): o dia civil dela virado em Date local à meia-noite, só para comparar dias.
  // Sem o dia ainda (F-H2) nada é rotulado "Hoje/Ontem" nem filtrado por período relativo: nunca o relógio do aparelho.
  const { today: orgToday } = useOrganizationToday();
  const todayDate = orgToday ? new Date(Number(orgToday.slice(0, 4)), Number(orgToday.slice(5, 7)) - 1, Number(orgToday.slice(8, 10))) : null;
  const parseDate = d => {
    if (!d) return new Date(0);
    const parts = d.split("/");
    if (parts.length === 3) return new Date(+parts[2], +parts[1]-1, +parts[0]);
    if (parts.length === 2) return todayDate ? new Date(todayDate.getFullYear(), +parts[1]-1, +parts[0]) : new Date(0);
    return new Date(0);
  };
  const fmtDateLabel = (d) => {
    const dt = parseDate(d);
    const yest = todayDate ? new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() - 1) : null;
    if (todayDate && dt.toDateString() === todayDate.toDateString()) return "Hoje";
    if (yest && dt.toDateString() === yest.toDateString())  return "Ontem";
    // Só a PRIMEIRA letra sobe. O `textTransform:"capitalize"` do CSS sobe a
    // inicial de CADA palavra e produzia "Quinta-Feira, 20 De Agosto" — em
    // português só o começo da frase é maiúsculo aqui.
    const label = dt.toLocaleDateString("pt-BR", {
      weekday: "long", day: "numeric", month: "long",
    });
    return label.charAt(0).toUpperCase() + label.slice(1);
  };

  // ── State ─────────────────────────────────────────────────────────────────
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  /** Período: default "mes" + persistência por org (`transactionsPeriodStorage`). */
  const periodBootstrapRef = useRef(null);
  if (periodBootstrapRef.current === null) {
    periodBootstrapRef.current = getTransactionsPeriodBootstrap(organizationId);
  }
  const b0 = periodBootstrapRef.current;

  /**
   * Estado canônico dos filtros + ordenação multi-nível (Variação C — Faceted Pills).
   * O período inicial vem do localStorage por org (preservado da implementação anterior).
   */
  /* Deep link (`fc_from/fc_to/fc_type/fc_status`) entra no estado INICIAL, não num
     efeito: a primeira busca já sai com o filtro certo, sem piscar a lista do mês. */
  const deepLink = resolveTransactionsDeepLink(urlSearch);
  const deepLinkPeriod = deepLink.period != null;
  const filter = useTransactionsFilterState({
    initial: {
      period: b0.period,
      customFrom: b0.customFrom,
      customTo: b0.customTo,
      ...deepLink,
    },
    initialSort: DEFAULT_SORT,
  });

  // Deep-link vindo do Calendário: `?fc_date=YYYY-MM-DD` filtra exatamente aquele dia.
  const fcDate = urlSearch?.[FC.DATE];
  const fcDateAppliedRef = useRef(false);
  useEffect(() => {
    if (fcDateAppliedRef.current) return;
    if (fcDate && /^\d{4}-\d{2}-\d{2}$/.test(fcDate)) {
      fcDateAppliedRef.current = true;
      filter.setPeriod("custom");
      filter.setCustomFrom(fcDate);
      filter.setCustomTo(fcDate);
    }
  }, [fcDate, filter]);

  const periodPersistFingerprintRef = useRef("");
  /* A tela foi aberta por um link com período (fc_from/fc_to ou fc_date): enquanto ela vive, o período NÃO vira o padrão do
     usuário — nem quando ele tira o chip ou escolhe um predefinido (a URL deixa de ter o par, mas a origem foi o link). */
  const periodFromLinkRef = useRef(false);
  if (fcDate || deepLinkPeriod) periodFromLinkRef.current = true;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(
    () => (typeof window !== "undefined" ? window.innerWidth : DESKTOP_FILTERS_EXPAND_BREAKPOINT),
  );
  const [viewportHeight, setViewportHeight] = useState(
    () => (typeof window !== "undefined" ? window.innerHeight : DESKTOP_FILTERS_EXPAND_MIN_HEIGHT),
  );
  const [wideDesktopFiltersOpen, setWideDesktopFiltersOpen] = useState(false);
  /* Largura do painel ancorado, na regra do artefato: até 1600 px a lista
     precisa da largura e o painel fica em 396. Acima disso sobra espaço de
     verdade e ele vai a ~metade da área de conteúdo, com teto de 860 — passar
     disso deixaria a lista mais estreita que o painel que a filtra. */
  const dockPanelWidth = useMemo(() => {
    const content = Math.max(0, viewportWidth - SIDEBAR_WIDTH);
    /* 420 e não 396: o trilho agora se dimensiona pelo rótulo mais largo, e
       nesta faixa ele cresce ~24 px em relação aos 132 fixos de antes. Sem
       compensar, esses pixels sairiam do painel de opções — que é onde os
       cartões de escolha vivem e onde a largura faz falta de verdade. */
    /* Abaixo de 1280 a dock flutua, mas a lista RECUA o mesmo tanto — então
       cada pixel dela ainda sai da linha e "metade da área de conteúdo" seria
       caro demais. 420 é o menor valor em que o painel de opções (420 − 132 de
       trilho = 288) comporta os 238 px que o painel de Período pede: a barra
       horizontal que aparecia com 360 some, e a lista fica com 469 px em 1152
       em vez de 410. */
    if (viewportWidth < DESKTOP_FILTERS_EXPAND_BREAKPOINT) return 420;
    return viewportWidth >= 1600 ? Math.min(860, Math.round(content * 0.5)) : 420;
  }, [viewportWidth]);

  /* Qual faceta o painel mostra. Começa em "Período" porque é a que mais muda
     e a única sempre ativa; abrir em "Ativos" com a lista limpa daria uma tela
     vazia como primeira impressão do painel. */
  /* Largura REAL da lista, medida. O rótulo da ação rápida cresce para dentro do
     vão da linha, e o vão depende da lista — não da viewport: com a dock aberta
     em 1300 px a lista cai para ~695 px (1300 − sidebar 195 − painel 396 − 14),
     e um limiar de viewport deixaria o rótulo crescer por cima da categoria e do
     fim da descrição. Medir é a única leitura que sobrevive à dock. */
  const [listWidth, setListWidth] = useState(0);
  useEffect(() => {
    const el = listScrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    let t = null;
    /* O "já mediu alguma vez" vive num REF, não no updater do `setState`.
       Um updater tem de ser puro: o React pode reexecutá-lo (StrictMode, e
       filas de render reprocessadas quando um render concorrente é
       interrompido), e com `clearTimeout`/`setTimeout` lá dentro cada
       reexecução cancelava e rearmava a medição — uma rajada de renders alheios
       dentro da janela ia empurrando a medida para a frente indefinidamente. */
    let jaMediu = false;
    const ro = new ResizeObserver(([entry]) => {
      /* `clientWidth` do próprio nó — nem `contentRect`, nem `borderBoxSize`.
         A lista recua a largura da dock por `padding-right`, e o que se quer
         aqui é uma medida ESTÁVEL a esse recuo, para poder descontá-lo em JS no
         mesmo quadro do clique em vez de esperar o observer.
         `contentRect.width` já desconta o padding: descontar de novo tiraria a
         dock DUAS vezes (em 1152 dava 117 px de linha numa lista de 537).
         `borderBoxSize` não desconta, mas inclui a CALHA da barra de rolagem,
         que o `app-shell.css` reserva permanentemente — ~10 px de largura que
         não existem para a linha, o bastante para `wide` acender cedo demais.
         `clientWidth` é a caixa de padding: sem calha, e imune ao recuo, porque
         o recuo é padding e a largura externa não muda. */
      const w = Math.round(entry.target.clientWidth);
      /* A PRIMEIRA medida vale na hora: até ela chegar a lista usa o palpite
         pela viewport, e adiar isso faria as colunas nascerem erradas. */
      if (!jaMediu) {
        jaMediu = true;
        setListWidth(w);
        return;
      }
      /* Depois disso, ESPERA a largura assentar. Abrir a dock anima a largura
           por 300 ms, e este observer disparava a cada quadro: cada disparo era
           um `setState` na página inteira, re-renderizando as 34 linhas e
           refazendo a medição das colunas no canvas. Medido em 1600 px: 593 ms
           de script para uma animação de 300 ms — layout e estilo somavam menos
           de 60. A largura intermediária não serve para nada aqui: o que ela
           alimenta são LIMIARES (o rótulo da ação rápida em 1000 px) e a medida
           das colunas, e os dois só precisam do valor final. */
      clearTimeout(t);
      t = setTimeout(() => setListWidth(w), 90);
    });
    ro.observe(el);
    return () => { clearTimeout(t); ro.disconnect(); };
  }, [isMobile]);

  const [chipsBudget, setChipsBudget] = useState(null);
  /* A dock fica montada durante a saída para ter para onde encolher: desmontar
     na hora tira o elemento antes de a largura poder animar até zero. */
  const [dockFechando, setDockFechando] = useState(false);
  const [confirmAcao, setConfirmAcao] = useState(null);
  /* No TOQUE a pergunta é in-place, dentro da sanfona — que já está aberta e já
     é o foco da tela; um modal ali seria uma camada a mais para ler e para
     sair. O componente existia (`ConfirmActionInline`) e nunca tinha sido
     ligado: a exclusão armava dois botões soltos na grade da sanfona, e
     liquidar não perguntava nada. */
  const [confirmInline, setConfirmInline] = useState(null);
  /* `rovingId` guarda a linha lembrada; `rovingStopId` é a que REALMENTE está
     na tela. A comparação era `tx.id === rovingId` com `rovingId` sempre string
     e `tx.id` numérico no mock: `1 === "1"` é falso, então nenhuma linha era a
     parada e a lista inteira saía da ordem de Tab — exatamente a regressão que
     esta feature veio evitar. E mesmo com UUIDs, a linha lembrada some ao ser
     excluída ou filtrada, e ninguém limpava o estado. Se a lembrada não está
     mais renderizada, a parada volta para a primeira linha. */
  const [rovingId, setRovingId] = useState(null);
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const [menuExibicaoAberto, setMenuExibicaoAberto] = useState(false);
  const menuExibicaoRef = useRef(null);
  /* Fecha ao clicar fora e no Esc — um menu que só fecha pelo próprio botão
     prende quem abriu por engano. */
  useEffect(() => {
    if (!menuExibicaoAberto) return undefined;
    const foraDele = (e) => {
      if (menuExibicaoRef.current && !menuExibicaoRef.current.contains(e.target)) {
        setMenuExibicaoAberto(false);
      }
    };
    const noEsc = (e) => { if (e.key === "Escape") setMenuExibicaoAberto(false); };
    document.addEventListener("mousedown", foraDele);
    document.addEventListener("keydown", noEsc);
    return () => {
      document.removeEventListener("mousedown", foraDele);
      document.removeEventListener("keydown", noEsc);
    };
  }, [menuExibicaoAberto]);
  const buscaRef = useRef(null);
  /* Qual linha pediu a edição. Ao fechar o modal, o foco volta para ela: sem
     isso o Tab recomeça do topo do documento e quem editou perde o lugar. */
  const editandoDeRef = useRef(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  /* QUAL linha está sendo excluída no servidor. `deletingBusy` sozinho não
     serve: ele vive no caminho do modal, e o
     caminho da sanfona não tinha sinal nenhum — a linha ficava parada durante
     a chamada, que é o convite para tocar de novo. */
  const [excluindoId, setExcluindoId] = useState(null);

  /* `dockLarga` é a largura RENDERIZADA, e ela sempre atrasa um quadro em
     relação a `wideDesktopFiltersOpen`. É o que dá à transição um valor de
     partida: montar já com a largura final não anima nada — o elemento nasce
     grande e a lista salta 396 px de uma vez, que era exatamente o defeito. */
  const [dockLarga, setDockLarga] = useState(false);
  const dockAbertaAntesRef = useRef(false);
  useEffect(() => {
    const abriu = !dockAbertaAntesRef.current && wideDesktopFiltersOpen;
    const fechou = dockAbertaAntesRef.current && !wideDesktopFiltersOpen;
    dockAbertaAntesRef.current = wideDesktopFiltersOpen;

    if (abriu) {
      // Um quadro com largura zero, e só então a final.
      const raf = requestAnimationFrame(() => setDockLarga(true));
      /* E um DESPERTADOR atrás do rAF, porque rAF não é garantido: em aba
         ocluída, em janela minimizada e em navegador que estrangula o
         compositor ele simplesmente não roda. Medido num Chromium sem
         composição: `requestAnimationFrame` nunca disparou, e a dock ficou com
         largura ZERO enquanto o botão já dizia "Fechar filtros" — desde que a
         faixa antiga saiu, ela é o ÚNICO painel de filtros da tela, então o rAF
         que não dispara não degrada nada: tranca. Quem chegar primeiro liga a
         largura; o outro vira no-op.
         O que isto NÃO cobre é aba em segundo plano: lá o `setTimeout` é
         estrangulado para ≥1 s (e para 1/min sob pressão), então 48 ms não
         valem. Mas em aba de fundo ninguém está olhando — o caso que importa é
         o do navegador que não compõe com a aba à vista. */
      const despertador = setTimeout(() => setDockLarga(true), 48);
      return () => { cancelAnimationFrame(raf); clearTimeout(despertador); };
    }
    if (!fechou) return undefined;
    setDockLarga(false);
    setDockFechando(true);
    const t = setTimeout(() => setDockFechando(false), 320);
    return () => clearTimeout(t);
  }, [wideDesktopFiltersOpen]);

  const [panelFacet, setPanelFacet] = useState("periodo");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuButtonRef = useRef(null);
  const mobileMenuId = useId();
  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);
  /**
   * Folha do atalho de conciliação no celular: `{ mode: "started"|"choose", origin: "chip"|"menu",
   * returnFocusTo }`.
   */
  const [reconcileSheet, setReconcileSheet] = useState(null);
  const swipeActions = useSwipeActions();
  const [statsExpanded, setStatsExpanded] = useState(false);
  const [listPrefs, setListPrefsState] = useState(() => readListPrefs());
  const setListPrefs = useCallback((next) => {
    setListPrefsState((cur) => {
      const merged = { ...cur, ...next };
      writeListPrefs(merged);
      return merged;
    });
  }, []);
  const [saveViewFormOpen, setSaveViewFormOpen] = useState(false);
  const [saveViewFormMode, setSaveViewFormMode] = useState("create");
  // ── Bottom sheet drag-to-dismiss ──────────────────────────────
  const sheetRef      = useRef(null);
  const snapFullRef   = useRef(true);    // read in RAF/touch handlers (no stale closure)
  const isClosingRef  = useRef(false);   // prevents double-close
  /* O sheet de filtros abre JÁ EM TELA CHEIA. Ele é o painel mais denso do
     app — visualizações salvas, ordenação e nove facetas — e abrir a 72%
     obrigava a arrastar antes de conseguir usar. As duas saídas continuam de
     pé: o ✕ do cabeçalho e o puxador, que reduz. */
  const snapFullRefInit = true;
  const [snapFull,    setSnapFull]    = useState(snapFullRefInit);  // false=72dvh, true=100dvh
  const [sheetClosing,setSheetClosing]= useState(false);  // drives exit animation
  const [selected,    setSelected]    = useState(null);
  /** Estável entre renders: se a identidade mudasse, `TxRow` re-renderizaria à toa
      e o ganho de içar o componente para o módulo iria embora. */
  /**
   * Rola o MÍNIMO para a sanfona recém-aberta caber inteira.
   *
   * Abrir uma linha no fim da lista revelava um painel que nascia fora da
   * área visível: a pessoa via a linha destacar e nada acontecer. Rola só o
   * quanto falta — puxar a linha para o topo tiraria de vista o contexto ao
   * redor, que é justamente o que a sanfona existe para preservar.
   *
   * Roda como ref callback, no mesmo commit em que o painel entra no DOM, e
   * espera a animação de entrada (`fadeInDown`, 180ms) terminar: medir antes
   * disso pega a altura no meio do movimento.
   */
  const revealAccordion = useCallback((node) => {
    if (!node) return;
    const scroller = isMobile
      ? node.closest(".fincla-scroll")
      : listScrollRef.current;
    if (!scroller) return;
    const settle = () => {
      const box = node.getBoundingClientRect();
      const view = scroller.getBoundingClientRect();
      const overflow = box.bottom - view.bottom;
      if (overflow <= 0) return;
      // Nunca mais que o topo da linha: passar disso empurraria a própria
      // transação para fora da tela.
      const row = node.previousElementSibling;
      const maxUp = row ? row.getBoundingClientRect().top - view.top : Infinity;
      scroller.scrollBy({
        top: Math.min(overflow + 12, Math.max(0, maxUp)),
        behavior: "smooth",
      });
    };
    const t = setTimeout(settle, 200);
    return () => clearTimeout(t);
  }, [isMobile]);

  const handleSelectTx = useCallback((tx) => {
    setSelected((cur) => {
      const next = cur?.id === tx.id ? null : tx;
      // O erro de liquidação é de UMA transação; sem isto ele reapareceria
      // colado na próxima que fosse aberta.
      if (cur?.id !== next?.id) setSettleError("");
      return next;
    });
  }, []);
  const [visible,     setVisible]     = useState(PAGE_SIZE);
  const listScrollRef = useRef(null);
  // Celular: o título grande vira a barra compacta quando a LISTA rola (ela é quem rola; o shell não).
  useMobileScroller(listScrollRef);
  const titleRowRef = useRef(null);
  const savedViewsSectionRef = useRef(null);
  /** Snapshot imediatamente anterior à aplicação da view ativa (para desaplicar). */
  const snapshotBeforeViewRef = useRef(null);
  const loadMoreSentinelRef = useRef(null);
  /* §29: recarregar a lista SEM recarregar a página.
     Uma falha de rede deixava a lista parada com um aviso e nenhuma saída: o
     único caminho de volta era o F5, que descarta filtro, rolagem e a linha
     aberta — preço absurdo para um problema que costuma durar dois segundos.

     Chama o `reload()` do próprio hook da lista (recarga EXPLÍCITA, que acende
     carregamento) em vez de bumpar o token global (`transactionsRefreshToken`,
     que é prop e dispara outros efeitos da página, como as âncoras de saldo).
     O que se quer aqui é refazer ESTA busca, não sacudir a tela inteira. */
  /* Ref e não a variável direta: `transactionsData` nasce ~250 linhas abaixo,
     e este callback precisa existir antes (a barra e o atalho o consomem). */
  const transactionsDataRef = useRef(null);
  /* Guarda de voo SÍNCRONA. `transactionsData.isLoading` só vira `true` no
     próximo render, então entre o clique e esse render existe uma janela em que
     ele ainda diz `false` — segurar `R` fazia duas buscas escaparem por ali. O
     ref fecha na hora; o estado só o libera. */
  const recargaEmVooRef = useRef(false);
  const soltarRecargaRef = useRef(null);
  const recarregarLista = useCallback(() => {
    if (recargaEmVooRef.current || transactionsDataRef.current?.isLoading) return;
    recargaEmVooRef.current = true;
    /* Rede de segurança, não o mecanismo: quem solta de verdade é o flanco de
       descida do carregamento (efeito abaixo). Se por qualquer motivo a busca
       não chegar a acender, o botão não pode ficar morto para sempre. */
    clearTimeout(soltarRecargaRef.current);
    soltarRecargaRef.current = setTimeout(() => { recargaEmVooRef.current = false; }, 8000);
    transactionsDataRef.current?.reload?.();
  }, []);
  // Id em liquidação — trava o botão para o clique duplo não disparar settle + unsettle.
  const [settlingId,  setSettlingId]  = useState(null);
  const [undoToast,   setUndoToast]   = useState(null);
  const conversion = useConversionNotice({ organizationId, setUndoToast, reload: () => onTransactionsInvalidate?.() });
  /** Erro da liquidação, mostrado ao lado do botão (a faixa global fica coberta
      pelo bottom sheet no mobile, onde essa ação vive). */
  const [settleError, setSettleError] = useState("");
  const [mockTxList,  setMockTxList]  = useState(TRANSACTIONS);

  /** Saved views (Variação C) persistidas em localStorage por org. */
  const savedViewsApi = useSavedViews(organizationId);
  const [savedViewActive, setSavedViewActive] = useState(null);

  const isDesktopCompact =
    !isMobile
    && (viewportWidth < DESKTOP_FILTERS_EXPAND_BREAKPOINT
      || viewportHeight < DESKTOP_FILTERS_EXPAND_MIN_HEIGHT);

  /* Só a LARGURA decide se a dock flutua — `isDesktopCompact` também olha a
     altura, e altura não tem nada a ver com a lista caber ao lado do painel.
     Numa tela de 1920×760 a dock ancorada continua certa. */
  const dockFlutua = !isMobile && viewportWidth < DESKTOP_FILTERS_EXPAND_BREAKPOINT;

  /* A largura que a LINHA de fato tem para desenhar.
     `listWidth` é a caixa inteira do scroller; quando a dock flutua, a lista
     recua a largura dela por `padding-right`. Subtrair aqui — em vez de deixar
     o `ResizeObserver` descobrir — faz as réguas de coluna virarem no MESMO
     quadro em que a dock abre. Esperando o observer (que só entrega dentro de
     um quadro, e ainda passa pelos 90 ms de assentamento) a linha ficava um
     instante desenhada para a largura antiga: a coluna de categoria continuava
     nos 141 px, a grade estourava e o valor escorregava para trás do painel. */
  /* O recuo conta enquanto a dock OCUPA espaço — e ela ocupa também durante o
     fechamento. `dockLarga` vira false na hora, mas o `padding-right` leva os
     300 ms da animação para voltar a zero e o painel fica montado por 320.
     Sem `dockFechando` aqui, a linha alargava instantaneamente e desenhava o
     valor debaixo de um painel ainda visível — o mesmo defeito que este trecho
     conserta na abertura, espelhado. */
  /* Só a dock ANCORADA tira largura da linha. A flutuante COBRE em vez de
     recuar (ver o comentário do scroller), então não há o que descontar dela —
     e a ancorada encolhe o container de verdade, então quem a mede é o próprio
     `ResizeObserver`. Este desconto existe só para o PALPITE, que decide
     enquanto a medição não chegou. */
  const dockAncoradaOcupa = !dockFlutua && (dockLarga || dockFechando);

  const larguraVisivelDaLista = listWidth > 0
    ? listWidth
    /* O PALPITE também desconta a dock. Antes cada régua tinha o seu próprio
       par (limiar-de-lista, limiar-de-viewport), e o ramo da viewport ignorava
       o painel: com a dock aberta em 1152 o palpite dizia "1152, largo" enquanto
       a linha tinha 469 px. Enquanto o `ResizeObserver` não entrega — primeiro
       quadro, aba ocluída, navegador sem composição — era esse ramo que
       decidia, e ele decidia errado justamente com a dock aberta. Agora existe
       UMA régua, sempre em pixels de linha.
       300 e não 200: o palpite tem de errar só PARA MENOS. Os pares antigos
       (lista↔viewport) eram 800↔1035, 1000↔1200, 1300↔1600 e 1800↔2100 — o
       maior vão é 300, então 300 reproduz `wide` e `xwide` exatos e deixa os
       outros dois conservadores. Com 200, `wide` acendia em 1500 px de viewport
       para uma lista de ~1265, e a descrição — a única coluna que encolhe até
       zero — pagava a diferença até o observer chegar. */
    : Math.max(0, viewportWidth - 300 - (dockAncoradaOcupa ? dockPanelWidth : 0));

  useEffect(() => {
    const onResize = () => {
      setViewportWidth(window.innerWidth);
      setViewportHeight(window.innerHeight);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useLayoutEffect(() => {
    if (!organizationId) {
      periodPersistFingerprintRef.current = "";
      return;
    }
    // Deep-link `?fc_date` tem precedência: não deixar o bootstrap de período
    // (localStorage) sobrescrever o filtro do dia vindo do calendário.
    if (fcDate || deepLinkPeriod) return;
    const row = getTransactionsPeriodBootstrap(organizationId);
    periodPersistFingerprintRef.current = JSON.stringify({
      org: organizationId,
      period: row.period,
      customFrom: row.customFrom,
      customTo: row.customTo,
    });
    filter.setPeriod(row.period);
    filter.setCustomFrom(row.customFrom);
    filter.setCustomTo(row.customTo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationId]);

  useEffect(() => {
    if (!organizationId) return;
    // Deep-link do calendário (`?fc_date=`) é um filtro transiente: não persistir
    // como período padrão do usuário (senão `/transactions` fica preso naquele dia).
    if (fcDate || deepLinkPeriod || periodFromLinkRef.current) return;
    const fp = JSON.stringify({
      org: organizationId,
      period: filter.period,
      customFrom: filter.customFrom,
      customTo: filter.customTo,
    });
    if (fp === periodPersistFingerprintRef.current) return;
    periodPersistFingerprintRef.current = fp;
    writeTransactionsPeriodToStorage(organizationId, {
      period: filter.period,
      customFrom: filter.customFrom,
      customTo: filter.customTo,
    });
  }, [organizationId, fcDate, deepLinkPeriod, filter.period, filter.customFrom, filter.customTo]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === "") {
      setDebouncedSearch("");
      setVisible(PAGE_SIZE);
      return;
    }
    setVisible(PAGE_SIZE);
    const id = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, TRANSACTIONS_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  const searchAwaitingCommit = searchInput.trim() !== debouncedSearch;

  const shouldUseRealData = shouldUseRealDataForMode(organizationId, dataMode);
  const orgBase = useOrganizationBaseCurrency(organizationId, { enabled: shouldUseRealData });

  /** Âncoras de saldo por conta — dizem quais lançamentos já estão contemplados num
      acerto e por isso não mexem no saldo. Falha silenciosa de propósito: sem elas a
      lista só deixa de mostrar a marca, o que é melhor do que não carregar a tela. */
  const [balanceAnchors, setBalanceAnchors] = useState({});
  /** Contas da org, ATIVAS E DESATIVADAS (`include_inactive`) — a mesma leitura das
      âncoras; o detalhe usa para a «Conta» (#267). As desativadas entram porque o
      filtro de conta da API as aceita (só conta de outra org/inexistente é 404): uma
      seleção numa conta desativada em outra aba continua filtrando o histórico dela.
      Painel, lote e âncoras seguem só com as ativas (`activeAccounts`).
      Guardadas COM a organização dona (#296): trocar de org não pode deixar as contas
      (nem os ids) da anterior valendo. `loaded`: a lista chegou com sucesso? Antes
      disso não dá para afirmar que há uma conta só — o filtro vindo da URL vale. */
  const [accountsState, setAccountsState] = useState({ orgId: null, accounts: EMPTY_IDS, loaded: false });
  /** Relê as contas quando a API recusa uma conta do filtro (404 ACCOUNT_NOT_FOUND). */
  const [accountsReloadToken, setAccountsReloadToken] = useState(0);
  useEffect(() => {
    if (!shouldUseRealData || !organizationId) {
      setBalanceAnchors({});
      setAccountsState({ orgId: null, accounts: EMPTY_IDS, loaded: false });
      return undefined;
    }
    let cancelled = false;
    // Outra organização: zera já, antes da resposta (que pode falhar).
    setAccountsState((cur) => (cur.orgId === organizationId ? cur : { orgId: organizationId, accounts: EMPTY_IDS, loaded: false }));
    // As duas fontes: o feed de ajustes e as contas (para a âncora implícita do saldo
    // de abertura, que não tem linha em `balance_adjustments`).
    // A falha do feed de ajustes derruba só as âncoras: a «Conta» do detalhe
    // depende apenas da lista de contas e não pode sumir junto.
    Promise.all([
      listOrgBalanceAdjustments(organizationId).catch(() => null),
      listAccounts(organizationId, true).catch(() => null),
    ])
      .then(([rows, accounts]) => {
        if (cancelled) return;
        const active = (accounts || []).filter((a) => a.is_active !== false);
        setBalanceAnchors(rows == null ? {} : latestAnchorByAccount(rows, active));
        // Releitura que falha não apaga as contas que já se sabia (mesma regra do
        // Cartão): só deixa de afirmar que a lista está completa.
        setAccountsState((cur) => (Array.isArray(accounts)
          ? { orgId: organizationId, accounts, loaded: true }
          : { orgId: organizationId, accounts: cur.orgId === organizationId ? cur.accounts : EMPTY_IDS, loaded: false }));
      })
      .catch(() => {
        if (!cancelled) setBalanceAnchors({});
      });
    return () => {
      cancelled = true;
    };
  }, [shouldUseRealData, organizationId, transactionsRefreshToken, accountsReloadToken]);
  const orgAccounts = accountsState.orgId === organizationId ? accountsState.accounts : EMPTY_IDS;
  const orgAccountsLoaded = accountsState.orgId === organizationId && accountsState.loaded;

  /* Filtro "Conta" (#268): só existe com 2+ contas ativas. Com uma só ele não
     aparece e não tem efeito — o recorte vira vazio antes de chegar à API. */
  // Só contas ATIVAS (a leitura traz também as desativadas). Filtro "Conta" e
  // seleção em lote dependem de 2+ delas — desativada não conta.
  const accountsForFilter = useMemo(
    () => orgAccounts
      .filter((a) => a.is_active !== false)
      .map((a) => ({ id: String(a.id), label: a.name, currency: a.currency ?? null })),
    [orgAccounts],
  );
  const accountsForFilterById = useMemo(
    () => (accountsForFilter.length >= 2 ? Object.fromEntries(accountsForFilter.map((a) => [a.id, a])) : null),
    [accountsForFilter],
  );
  const accountFilterAvailable = !orgAccountsLoaded || accountsForFilter.length >= 2;
  /* Só ids de contas que a organização TEM viajam — ativas ou DESATIVADAS, porque a
     API filtra pelas duas (#296). Mesma regra do filtro Cartão: troca de org zera a
     seleção, conta sumida sai com aviso, e o 404 ACCOUNT_NOT_FOUND relê as contas
     uma vez (`useFilterNotFoundRecovery`). */
  const orgAccountIds = useMemo(() => new Set(orgAccounts.map((a) => String(a.id))), [orgAccounts]);
  /** Nome/moeda de QUALQUER conta da org (chip e leitura da faixa numa desativada). */
  const anyAccountById = useMemo(
    () => Object.fromEntries(orgAccounts.map((a) => [String(a.id), { id: String(a.id), label: a.name, currency: a.currency ?? null }])),
    [orgAccounts],
  );
  const requestAccountsReload = useCallback(() => setAccountsReloadToken((n) => n + 1), []);
  const accountGuard = useGuardedFilterSelection({
    enabled: shouldUseRealData,
    organizationId,
    selection: filter.accountSel,
    setSelection: filter.setAccountSel,
    isWellFormedId: isApiAccountId,
    list: accountsState,
    knownIds: orgAccountIds,
    requestListReload: requestAccountsReload,
    messages: ACCOUNT_FILTER_MESSAGES,
  });
  const effectiveAccountSel = accountFilterAvailable ? accountGuard.effectiveSel : EMPTY_IDS;
  /* Com uma conta só (lista carregada), a seleção de conta sai do PRÓPRIO estado do
     filtro — não só da requisição. Senão "tem filtro ativo", o contador, os chips,
     o desfazer e as visões salvas contariam um filtro que não existe na tela. */
  const setAccountSelRef = useRef(filter.setAccountSel);
  setAccountSelRef.current = filter.setAccountSel;
  useEffect(() => {
    if (!accountFilterAvailable && filter.accountSel.length > 0) setAccountSelRef.current([]);
  }, [accountFilterAvailable, filter.accountSel]);
  /** A conta do recorte quando é UMA só — extrato com transferências e "+ Transação" nela. */
  const singleFilteredAccountId = effectiveAccountSel.length === 1 ? effectiveAccountSel[0] : null;
  /* A moeda das contas do recorte quando TODAS são da mesma (uma conta, ou várias em
     US$); `null` sem recorte, com contas de moedas diferentes ou moeda desconhecida. */
  const filteredAccountsCurrency = useMemo(() => {
    if (effectiveAccountSel.length === 0) return null;
    const moedas = new Set(effectiveAccountSel.map((id) => anyAccountById[id]?.currency || null));
    return moedas.size === 1 ? [...moedas][0] : null;
  }, [effectiveAccountSel, anyAccountById]);
  /* Em que moeda ler a faixa de valor digitada (#284) — UMA fonte, usada na consulta
     E passada ao painel (e ao chip da faixa, #315): a escolhida no painel; senão a
     das contas do recorte, quando são todas de uma moeda (o histograma só tem a moeda
     delas); senão a base. Em US$, "1,500" é 1500. Com contas de moedas diferentes no
     recorte, a base: é nela que a faixa restringe (`value_currency`, abaixo). */
  const valueReadCurrency = filter.valueCurrency
    || filteredAccountsCurrency
    || orgBase.currency
    || null;
  /* Em que moeda a FAIXA restringe (#289). A escolhida na aba; sem escolha, numa
     organização com mais de uma moeda (histograma com 2+ moedas, ou contas em 2+),
     a moeda em que os campos são lidos — a da aba ativa: "100–200" digitado sem
     clicar aba é "100–200 em R$", não "100–200 de qualquer moeda". Organização de
     moeda única: nada viaja, como sempre. Só vai à API junto com uma faixa
     (`filtersToLegacyParams`): sozinha ela filtraria linhas por moeda. */
  const [histogramCurrencies, setHistogramCurrencies] = useState({ orgId: null, count: 0 });
  const accountCurrencyCount = useMemo(
    () => new Set([...accountsForFilter.map((a) => a.currency).filter(Boolean), ...(orgBase.currency ? [orgBase.currency] : [])]).size,
    [accountsForFilter, orgBase.currency],
  );
  const severalCurrencies = accountCurrencyCount > 1
    || (histogramCurrencies.orgId === organizationId && histogramCurrencies.count > 1);
  const rangeCurrency = filter.valueCurrency || (severalCurrencies ? valueReadCurrency : "") || "";

  /* Filtro "Cartão" (#280): os cartões da ORGANIZAÇÃO (ids numéricos da API), não os
     que aparecem nas linhas carregadas. A seleção vai à API como `credit_card_id`
     repetível. A lista é guardada COM a organização dona dela: trocar de org não
     pode deixar os cartões (nem os ids) da anterior valendo. */
  const [cardsState, setCardsState] = useState({ orgId: null, cards: EMPTY_IDS, loaded: false });
  const [cardsReloadToken, setCardsReloadToken] = useState(0);
  useEffect(() => {
    if (!shouldUseRealData || !organizationId) {
      setCardsState({ orgId: null, cards: EMPTY_IDS, loaded: false });
      return undefined;
    }
    let cancelled = false;
    // Outra organização: zera já, antes da resposta (que pode falhar).
    setCardsState((cur) => (cur.orgId === organizationId ? cur : { orgId: organizationId, cards: EMPTY_IDS, loaded: false }));
    listCreditCards(organizationId)
      .then((cards) => {
        if (cancelled) return;
        setCardsState({ orgId: organizationId, cards: Array.isArray(cards) ? cards : EMPTY_IDS, loaded: Array.isArray(cards) });
      })
      .catch(() => {
        if (!cancelled) setCardsState((cur) => ({ ...cur, orgId: organizationId, loaded: false }));
      });
    return () => {
      cancelled = true;
    };
  }, [shouldUseRealData, organizationId, cardsReloadToken]);
  const orgCards = cardsState.orgId === organizationId ? cardsState.cards : EMPTY_IDS;
  const orgCardIds = useMemo(() => new Set(orgCards.map((c) => String(c.id))), [orgCards]);
  /* Só ids de cartões que a organização TEM viajam: um id velho (visão salva, link,
     cartão apagado) sairia como 404 e derrubaria a lista inteira. A regra inteira
     (troca de org, recusas por id e por conjunto, aviso) mora no hook compartilhado
     com o filtro Conta (#296). */
  const requestCardsReload = useCallback(() => setCardsReloadToken((n) => n + 1), []);
  const cardGuard = useGuardedFilterSelection({
    enabled: shouldUseRealData,
    organizationId,
    selection: filter.cardSel,
    setSelection: filter.setCardSel,
    isWellFormedId: isApiCardId,
    list: cardsState,
    knownIds: orgCardIds,
    requestListReload: requestCardsReload,
    messages: CARD_FILTER_MESSAGES,
  });
  const effectiveCardSel = cardGuard.effectiveSel;

  /* Seleção em lote (#281, #531): "Exportar seleção" vale com qualquer número de contas, então as caixas e a barra
     existem sempre nos dados reais; "Mover para conta…" só com 2+ contas ativas (precisa de um destino).
     Ids em string (a lista mistura número e UUID). */
  const selectionEnabled = shouldUseRealData;
  const bulkMoveEnabled = selectionEnabled && accountsForFilter.length >= 2;
  /** A coluna das caixas: as réguas de largura da linha (wide/xwide/rótulos/tags)
      descontam ela, e o esqueleto reserva a mesma — nada pula quando o dado chega. */
  const selectionGutterPx = selectionEnabled ? (isMobile ? 30 : 34) : 0;
  const larguraDasLinhas = Math.max(0, larguraVisivelDaLista - selectionGutterPx);
  const [bulkSelected, setBulkSelected] = useState([]);
  /** As linhas do lote no momento em que o diálogo abriu (a seleção encolhe ao mover). */
  const [bulkMoveRows, setBulkMoveRows] = useState(null);
  const toggleBulk = useCallback((id) => {
    setBulkSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }, []);
  useEffect(() => {
    setBulkSelected([]);
  }, [organizationId]);
  useEffect(() => {
    onAccountScopeChange?.(singleFilteredAccountId);
  }, [onAccountScopeChange, singleFilteredAccountId]);
  useEffect(() => () => onAccountScopeChange?.(null), [onAccountScopeChange]);

  /* Atalho "Conciliar extrato" (decisão do Owner de 2026-11-17): contas elegíveis = as ativas, a
     mesma regra do "Importar extrato" de Minhas Contas (cartão de crédito não é conta). No
     computador fica na linha do chip da conta filtrada; sem chip, na linha da contagem. No celular
     (decisão do Owner de 2026-11-22, M1b/M2/M3): chip entre a busca e a lista só com conciliação
     começada, e "Conciliar extrato…" como último item do menu ⋯. */
  const reconcileShortcutOn = !!onReconcileStatement && shouldUseRealData && !!organizationId && accountsForFilter.length > 0;
  /* Os dados do atalho moram AQUI (G3): o botão muda de lugar conforme o filtro e é remontado; com
     os dados na página, a troca não repete pedidos nem faz o botão piscar. */
  const reconcileShortcutData = useReconcileShortcutData({ organizationId, enabled: reconcileShortcutOn });
  const reconcileShortcut = reconcileShortcutOn && !isMobile ? (
    <ReconcileShortcut
      data={reconcileShortcutData}
      accounts={accountsForFilter}
      filteredIds={effectiveAccountSel}
      baseCurrency={orgBase.currency ?? null}
      onOpen={onReconcileStatement}
    />
  ) : null;
  /** O item "Conciliar extrato…" do ⋯ (celular): direto com destino direto; senão, a escolha. */
  const onMobileReconcileItem = () => {
    setMobileMenuOpen(false);
    const target = shortcutTarget({ accounts: accountsForFilter, filteredIds: effectiveAccountSel });
    if (!target) return;
    if (target.kind === "direct") {
      const draft = reconcileShortcutData.draftByAccount?.[target.account.id] ?? null;
      onReconcileStatement(target.account.id, draft ? draft.id : null);
    } else setReconcileSheet({ mode: "choose", origin: "menu", returnFocusTo: mobileMenuButtonRef.current });
  };
  /* A folha só existe no celular com o atalho ligado. Quando isso cai (girar para paisagem, contas
     relidas; na troca de organização as contas zeram e o atalho desliga), ela fecha DE VEZ: sem
     isto, o estado sobrevivia e a folha reabria sozinha quando a condição voltava. */
  const reconcileSheetAllowed = isMobile && reconcileShortcutOn;
  useEffect(() => {
    if (!reconcileSheetAllowed) setReconcileSheet(null);
  }, [reconcileSheetAllowed]);
  // No celular o chip da conta não aparece (decisão do Owner, 2026-11-17): o "Filtros 1" já indica
  // o recorte e a linha a mais apertava a lista. No computador ele continua (#279).
  const showsAccountChips = !isMobile && effectiveAccountSel.length > 0 && !!accountsForFilterById;

  const categoryTagsData = useCategoryTagsData({
    organizationId,
    enabled: shouldUseRealData,
  });
  // Necessário aqui (antes de `transactionsFilters`) para detectar "Todas
  // categorias selecionadas" e mapear pro filtro vazio do backend.
  const totalCategoriesForBackend = shouldUseRealData
    ? categoryTagsData.categories?.length || 0
    : 0;
  // Catálogo de tags não-categoria (`detalhe`, `contexto`, `local`, `pessoa`...)
  // da organização inteira — não só as que aparecem na página atual. Precisamos
  // dele para resolver o RÓTULO que a facet "Tags" guarda (`filter.tags`) em um
  // UUID de verdade: o backend só filtra por `tag_id`, nunca por nome
  // (fincla-frontend#78; ver nota em filtersToLegacyParams.js). Ver
  // useTransactionsTagCatalog.js para o porquê de NÃO reaproveitar
  // `useNovaTransacaoDetailTags` (achado 6 da revisão da PR #96: aquele hook
  // só traz `tag_type=detalhe`, mas a linha da transação mostra qualquer tag
  // não-categoria).
  const tagCatalog = useTransactionsTagCatalog({
    organizationId,
    enabled: shouldUseRealData,
  });
  const categoryLabelById = useMemo(() => {
    const map = new Map();
    for (const c of categoryTagsData.categories || []) {
      if (c?.id != null) map.set(String(c.id), c.labelPt);
    }
    return map;
  }, [categoryTagsData.categories]);

  /* id da categoria → o nome que o BACKEND guarda (`apiName`), não o rótulo
     exibido. `GET /v1/transactions?category=` casa pelo nome armazenado, e as
     categorias do seed são gravadas em inglês (`transport`) enquanto a tela
     mostra "Transporte" — mandar o rótulo devolvia ZERO linhas, medido.
     São dois mapas de propósito: um responde "como isto se chama para o
     usuário", o outro "como isto se chama para a API", e confundi-los é
     exatamente o defeito que este par existe para impedir. */
  const categoryApiNameById = useMemo(() => {
    const map = new Map();
    for (const c of categoryTagsData.categories || []) {
      if (c?.id != null && c.apiName) map.set(String(c.id), c.apiName);
    }
    return map;
  }, [categoryTagsData.categories]);
  // Achado 1: tags não-categoria podem repetir o NOME sob categorias-pai
  // diferentes (ex.: "mensal" em Casa e em Trabalho) — `buildTagOptions`
  // desambigua o rótulo exibido quando isso acontece, então cada opção do
  // painel resolve para um único id, nunca colapsa duas tags num chip só.
  /* O catálogo entra JÁ TRADUZIDO, com a mesma função que a linha usa.
     Sem isto havia duas verdades para a mesma tag: a linha mostrava "médico"
     (`detailLabelPtForTag` traduz as tags do seed) e o catálogo guardava
     "doctor", o nome cru. Clicar no chip da linha gravava "médico" no filtro,
     a resolução procurava esse rótulo num catálogo que só conhecia "doctor",
     não achava — e a tela travava com "a tag não foi encontrada — pode ter sido
     renomeada ou removida", sobre uma tag que estava visível na linha de cima.

     E o defeito tinha um segundo lado, igualmente visível: o painel de filtros
     e os chips ofereciam a tag em INGLÊS, num app em PT-BR.

     A tradução vale só para tags do seed (`is_default`); tag criada por
     usuário passa intacta. */
  const tagRowsPt = useMemo(
    () => (tagCatalog.rows || []).map((row) => {
      const pt = row?.label || detailLabelPtForTag(row);
      /* `rawName` sobrevive à tradução: é por ele que uma visualização salva
         ANTES desta mudança — que guardou "doctor" no localStorage — continua
         resolvendo. Sem ele, abrir a view travaria a lista alegando que a tag
         foi removida, e não há migração possível sem reescrever o
         armazenamento de todo mundo. */
      return pt && pt !== row?.name ? { ...row, name: pt, rawName: row.name } : row;
    }),
    [tagCatalog.rows],
  );
  const tagOptions = useMemo(
    () => buildTagOptions(tagRowsPt, categoryLabelById),
    [tagRowsPt, categoryLabelById],
  );
  const tagDisplayToId = useMemo(() => tagOptionsToDisplayMap(tagOptions), [tagOptions]);
  // A facet voltou a ser multi agora que `tag_id` é repetível: resolvemos a
  // seleção INTEIRA, e se qualquer rótulo falhar o conjunto todo bloqueia —
  // ver `resolveTagFilterStatuses` para o porquê de não mandar o subconjunto.
  const tagFilterStatus = useMemo(
    () =>
      shouldUseRealData
        ? resolveTagFilterStatuses({
            selectedLabels: filter.tags,
            // fincla-frontend#101: `tagDisplayToId` (via `tagOptions`) depende
            // de `categoryLabelById` — enquanto CATEGORIAS ainda carregam,
            // `categoryLabelById` está vazio e uma tag com nome colidente
            // (duas tags "mensal" em categorias diferentes) resolve para um
            // `displayLabel` PROVISÓRIO (ex.: "mensal · sem categoria (uuid)")
            // diferente do rótulo FINAL, estável, que aparece quando as
            // categorias terminam de carregar (ex.: "mensal · Casa"). Uma
            // seleção persistida (view salva) com o rótulo final batia contra
            // o catálogo provisório e virava "unresolved" — falso positivo
            // de "renomeada ou removida" que sumia sozinho um instante depois.
            // Contar `categoryTagsData.isLoading` aqui também trava a busca
            // (fail closed) até o rótulo ser o definitivo, nunca resolve (ou
            // recusa) contra um valor que ainda vai mudar.
            loading: tagCatalog.loading || categoryTagsData.isLoading,
            error: tagCatalog.error,
            displayToId: tagDisplayToId,
          })
        : { kind: "none" },
    [
      shouldUseRealData,
      filter.tags,
      tagCatalog.loading,
      tagCatalog.error,
      categoryTagsData.isLoading,
      tagDisplayToId,
    ],
  );
  const resolvedTagIds = useMemo(
    () => (tagFilterStatus.kind === "resolved" ? tagFilterStatus.ids : []),
    [tagFilterStatus],
  );
  // Achado 4: um rótulo selecionado que não resolve para id NUNCA pode virar
  // "sem filtro" por baixo do capô — isso mostraria a lista inteira parecendo
  // filtrada. Enquanto o catálogo carrega, falhou, ou o rótulo não existe mais
  // (view salva com tag renomeada/apagada), a busca fica em espera (fail
  // closed, ver `enabled` abaixo) e um aviso visível explica o motivo.
  const tagFilterBlocked = shouldUseRealData && isTagFilterBlocked(tagFilterStatus);
  const transactionsFilters = useMemo(
    () =>
      filtersToLegacyParams(
        {
          type: filter.type,
          method: filter.method,
          cats: filter.cats,
          period: filter.period,
          customFrom: filter.customFrom,
          customTo: filter.customTo,
          sort: filter.sort,
          valueMin: filter.valueMin,
          valueMax: filter.valueMax,
          // A moeda ESCOLHIDA no painel viaja junto com a faixa (#289) — sem ela
          // "de 100 a 200 em US$" trazia também os 150 reais.
          valueCurrency: rangeCurrency,
          settlement: filter.settlement,
          rec: filter.rec,
          tagMode: filter.tagMode,
          accountSel: effectiveAccountSel,
          valueReadCurrency,
          cardSel: effectiveCardSel,
        },
        {
          /* O tamanho da PÁGINA, fixo: o scroll infinito pede page 2, 3… com
             este mesmo `limit` (fincla-api#535). */
          limit: PAGE_SIZE,
          debouncedSearch,
          totalCategories: totalCategoriesForBackend,
          catLabelById: categoryApiNameById,
          tagIds: resolvedTagIds,
        },
      ),
    [
      effectiveAccountSel,
      valueReadCurrency,
      effectiveCardSel,
      debouncedSearch,
      filter.type,
      filter.method,
      filter.cats,
      filter.period,
      filter.customFrom,
      filter.customTo,
      filter.sort,
      filter.valueMin,
      filter.valueMax,
      rangeCurrency,
      filter.settlement,
      filter.rec,
      filter.tagMode,
      PAGE_SIZE,
      totalCategoriesForBackend,
      /* O MAPA, não só a contagem. Renomear uma categoria não muda quantas
         existem, então `totalCategoriesForBackend` não se mexe — e o memo
         seguia mandando `category=<nome antigo>`, devolvendo zero linhas com o
         chip já exibindo o nome novo. */
      categoryApiNameById,
      resolvedTagIds,
    ],
  );
  const [consumedCategoryLink, setConsumedCategoryLink] = useState(null);
  const categoryLinkSlug = String(urlSearch[FC.CATEGORY] ?? "").trim();
  /* O link está na URL e o filtro ainda não o reflete: a lista não sai antes (senão apareceria sem filtro sob o chip).
     "Reflete" = o filtro já tem exatamente essas categorias, ou o link já foi resolvido (nome → id, ids fora do catálogo). */
  const categoryLinkPending =
    categoryLinkSlug !== "" && consumedCategoryLink !== categoryLinkSlug && categorySlug(filter.cats) !== categoryLinkSlug;
  // O parâmetro saiu da URL (filtro limpo): um link igual, mais tarde, volta a valer (e a esperar).
  useEffect(() => { if (categoryLinkSlug === "") setConsumedCategoryLink(null); }, [categoryLinkSlug]);
  const transactionsData = useTransactionsData({
    organizationId,
    // Achado 4 (fail-closed): com uma tag selecionada que ainda não resolveu
    // para um id, NÃO disparamos a busca com o filtro "esquecido" — melhor
    // mostrar nada por um instante (com aviso, ver `tagFilterStatus` abaixo)
    // do que mostrar a lista inteira se passando por filtrada.
    // `fc_category` ainda na URL = o link profundo não virou chip: pedir agora leria a lista SEM o filtro
    // e a deixaria à vista sob o chip assim que ele aparecesse. A 1ª consulta sai já filtrada (QA4 BUG-03).
    enabled: shouldUseRealData && !tagFilterBlocked && !categoryLinkPending,
    filters: transactionsFilters,
    refreshToken: transactionsRefreshToken,
  });
  transactionsDataRef.current = transactionsData;
  /* Cartão/conta do filtro apagado em outra aba (#280, #296): a API responde 404
     (sem dizer qual id). O hook relê a lista UMA vez e, se o mesmo conjunto voltar
     a falhar, recusa-o — nunca um laço, nunca a página presa no erro. */
  useFilterNotFoundRecovery(cardGuard, { errorCode: transactionsData.errorCode, notFoundCode: "CREDIT_CARD_NOT_FOUND" });
  useFilterNotFoundRecovery(accountGuard, { errorCode: transactionsData.errorCode, notFoundCode: "ACCOUNT_NOT_FOUND" });
  /* Total do período SEM os demais filtros — o "de 20" de "17 de 20
     transações". Sozinho, "17" não diz se o filtro cortou muito ou pouco, e é
     essa relação que responde "meu filtro está certo?".

     Só é buscado quando há algum filtro além do período: sem filtro os dois
     números são o mesmo e a requisição seria pura perda. */
  const periodOnlyFilters = useMemo(
    () =>
      filtersToLegacyParams(
        {
          type: "todos", method: [], cats: [],
          period: filter.period, customFrom: filter.customFrom, customTo: filter.customTo,
          sort: filter.sort, valueMin: "", valueMax: "", settlement: "todas", rec: "any",
        },
        { limit: 1, debouncedSearch: "" },
      ),
    [filter.period, filter.customFrom, filter.customTo, filter.sort],
  );
  const narrowedByMoreThanPeriod =
    Boolean(debouncedSearch) ||
    filter.type !== "todos" ||
    filter.method.length > 0 ||
    filter.cats.length > 0 ||
    filter.tags.length > 0 ||
    filter.cardSel.length > 0 ||
    effectiveAccountSel.length > 0 ||
    filter.rec !== "any" ||
    filter.settlement !== "todas" ||
    Boolean(filter.valueMin || filter.valueMax);
  const periodTotal = useTransactionsFacetCounts({
    organizationId,
    filters: periodOnlyFilters,
    enabled: shouldUseRealData && narrowedByMoreThanPeriod,
    refreshToken: transactionsRefreshToken,
  });

  // Contagens por opção do painel de filtro. A busca é preguiçosa: quem só quer
  // ver a lista não paga uma requisição a mais por um número que nunca vai
  // aparecer na tela.
  //
  // São DUAS superfícies de filtro, e cada uma anuncia de um jeito. A barra
  // (`TransactionsFilterBar`, usada no mobile e no desktop compacto) avisa qual
  // facet abriu via `onExpandedChange`. O painel ancorado (`TransactionsFilterPanel`,
  // só no desktop largo) não avisa nada: ele sempre tem uma facet selecionada,
  // então o gatilho dele é simplesmente estar aberto. Considerar só a primeira
  // deixava TODAS as contagens mortas no painel — inclusive o histograma de
  // valor, que existe no código e nunca chegava a aparecer.
  const [expandedFacet, setExpandedFacet] = useState(null);
  const anyFacetPanelOpen = expandedFacet != null || (!isMobile && wideDesktopFiltersOpen);
  /* As contagens do painel ignoram a seleção da PRÓPRIA faceta.
     Dentro de uma faceta a combinação é OU, então "quantas em Alimentação?" tem
     de ser respondida sem o recorte de Categoria aplicado. Perguntando com ele,
     a resposta vira "quantas em Alimentação E Compras Pessoais" — e como uma
     transação tem uma categoria só, o resultado é zero para todas as outras.
     Era isso: escolher uma categoria zerava o contador de todas as demais, e
     clicar numa "zerada" trazia transações e restaurava o número.

     Só a faceta ABERTA precisa disso — é a única cujos contadores estão à
     vista —, então continua sendo UMA requisição, não uma por faceta. */
  const NEUTRO_POR_FACETA = useMemo(() => ({
    categoria: { cats: [] },
    tag: { tagIds: [] },
    forma: { method: [] },
    tipo: { type: "todos" },
    valor: { valueMin: "", valueMax: "" },
    recorrencia: { rec: "any" },
    situacao: { settlement: "todas" },
    conta: { accountSel: [] },
    cartao: { cardSel: [] },
  }), []);

  /* Qual faceta está com os contadores à vista. São DUAS superfícies: a barra
     (mobile e desktop compacto) anuncia por `expandedFacet`, e o painel
     ancorado do desktop largo tem sempre uma selecionada em `panelFacet`.
     Olhar só a segunda deixava o mobile com o defeito inteiro — que é
     exatamente onde ele foi reportado depois. */
  const facetaComContadoresAVista = expandedFacet ?? (isMobile ? null : panelFacet);

  const filtrosParaContagem = useMemo(() => {
    const neutro = NEUTRO_POR_FACETA[facetaComContadoresAVista];
    if (!neutro) return transactionsFilters;
    const { tagIds: zerarTags, ...estado } = neutro;
    return filtersToLegacyParams(
      {
        type: filter.type, method: filter.method, cats: filter.cats,
        period: filter.period, customFrom: filter.customFrom, customTo: filter.customTo,
        sort: filter.sort, valueMin: filter.valueMin, valueMax: filter.valueMax,
        settlement: filter.settlement, rec: filter.rec, tagMode: filter.tagMode,
        accountSel: effectiveAccountSel,
        valueCurrency: rangeCurrency,
        valueReadCurrency,
        cardSel: effectiveCardSel,
        ...estado,
      },
      {
        limit: PAGE_SIZE,
        debouncedSearch,
        totalCategories: totalCategoriesForBackend,
        catLabelById: categoryApiNameById,
        tagIds: zerarTags !== undefined ? [] : resolvedTagIds,
      },
    );
  }, [NEUTRO_POR_FACETA, facetaComContadoresAVista, transactionsFilters, filter.type, filter.method,
      filter.cats, filter.period, filter.customFrom, filter.customTo, filter.sort,
      filter.valueMin, filter.valueMax, filter.settlement, filter.rec, filter.tagMode,
      PAGE_SIZE, debouncedSearch, totalCategoriesForBackend, categoryApiNameById, resolvedTagIds,
      effectiveAccountSel, rangeCurrency, valueReadCurrency, effectiveCardSel]);

  const facetCounts = useTransactionsFacetCounts({
    organizationId,
    filters: filtrosParaContagem,
    enabled: shouldUseRealData && !tagFilterBlocked && anyFacetPanelOpen,
    refreshToken: transactionsRefreshToken,
  });
  // Quantas moedas o histograma da faixa mostrou nesta org (ver `rangeCurrency`).
  useEffect(() => {
    const buckets = facetCounts.buckets;
    if (!Array.isArray(buckets) || !organizationId) return;
    const count = new Set(buckets.map((b) => b.currency || "BRL")).size;
    // Só sobe (o maior já visto nesta org): o histograma recortado pela própria
    // moeda da faixa mostraria UMA, e baixar aqui tiraria a moeda da consulta, que
    // traria o histograma de volta com duas — um laço.
    setHistogramCurrencies((cur) => {
      const seen = cur.orgId === organizationId ? cur.count : 0;
      return count > seen ? { orgId: organizationId, count } : cur;
    });
  }, [facetCounts.buckets, organizationId]);

  const txList = shouldUseRealData
    ? transactionsData.transactions
    : resolveLocalData({ dataMode, mockData: mockTxList, emptyData: [] });
  /* Espelho de `txList` para callbacks que rodam FORA do render (o pulso da
     sanfona). Sem ele o callback precisaria de `txList` na lista de
     dependências e seria recriado a cada página carregada. */
  const txListRef = useRef(txList);
  txListRef.current = txList;

  /* Extrato de UMA conta (#268, decisão do Owner): com exatamente uma conta no
     filtro, as transferências que entraram e saíram dela viram linhas próprias,
     fora dos totais (o resumo vem do servidor e não as conta). Só sem outros
     recortes: transferência não tem categoria, tag, forma ou situação, então
     com qualquer um desses filtros ela não "casaria". */
  const transferEligible =
    shouldUseRealData &&
    singleFilteredAccountId != null &&
    !debouncedSearch &&
    filter.type === "todos" &&
    filter.method.length === 0 &&
    filter.cats.length === 0 &&
    filter.tags.length === 0 &&
    filter.cardSel.length === 0 &&
    filter.rec === "any" &&
    filter.settlement === "todas" &&
    !filter.valueMin && !filter.valueMax;
  /* `GET /v1/transfers` não aceita período (só `account_id`): a lista vem inteira e
     o recorte por data é feito aqui. Para não rebuscar a cada busca digitada ou
     filtro ligado/desligado, o resultado fica em cache por organização + conta +
     token de transações salvas (uma transferência nova sobe o token). */
  const [accountTransfers, setAccountTransfers] = useState({ key: null, rows: [] });
  const transfersCacheRef = useRef(new Map());
  const transfersKey = singleFilteredAccountId && organizationId
    ? `${organizationId}|${singleFilteredAccountId}|${transactionsRefreshToken}`
    : null;
  useEffect(() => {
    if (!transferEligible || !transfersKey) return undefined;
    const cached = transfersCacheRef.current.get(transfersKey);
    if (cached) {
      setAccountTransfers({ key: transfersKey, rows: cached });
      return undefined;
    }
    let cancelled = false;
    const key = transfersKey;
    listTransfers(organizationId, singleFilteredAccountId)
      .then((rows) => {
        const list = Array.isArray(rows) ? rows : [];
        transfersCacheRef.current.set(key, list);
        if (!cancelled) setAccountTransfers({ key, rows: list });
      })
      .catch(() => {
        if (!cancelled) setAccountTransfers({ key, rows: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [transferEligible, transfersKey, organizationId, singleFilteredAccountId]);
  const transferRows = useMemo(() => {
    if (!transferEligible || accountTransfers.key !== transfersKey) return [];
    const range = transactionsDateRangeFor(filter.period, filter.customFrom, filter.customTo, orgToday);
    const byId = Object.fromEntries(accountsForFilter.map((a) => [a.id, a]));
    return transfersToRows(accountTransfers.rows, singleFilteredAccountId, byId, {
      dateStart: range.date_start,
      dateEnd: range.date_end,
    });
  }, [transferEligible, accountTransfers, transfersKey, singleFilteredAccountId, filter.period,
      filter.customFrom, filter.customTo, orgToday, accountsForFilter]);


  // fincla-frontend#106 — mesmo padrão do calendário (`useCalendarData`):
  // `hasLoaded` só vira `true` num sucesso, então "nunca carregou com
  // sucesso" é a única leitura válida de `!hasLoaded`. Enquanto isso for
  // verdade, `groups` vazio (mais abaixo) é uma LACUNA de informação — busca
  // em voo ou falhou —, não o fato "nenhuma transação". Depois da 1ª carga
  // bem-sucedida, uma falha de revalidação (troca de filtro, refresh) já tem
  // dados válidos pra mostrar via stale-while-revalidate (ver
  // useTransactionsData) e não deve regredir a lista pro estado de loading.
  //
  // fincla-frontend#109 achado 2 (revisão da PR #109): `listLoading` usava
  // `transactionsData.isLoading` — mas esse booleano só liga DEPOIS que o
  // `useEffect` do hook roda; no 1º quadro (e em qualquer transição de
  // `enabled` false→true, ex.: logo que `tagFilterBlocked` desbloqueia a
  // busca) ele ainda está `false`, e a tela caía no "vazio de verdade" antes
  // da API responder — a MESMA falha que o `hasLoaded` acima existe pra
  // evitar. Dentro de `listNeverLoaded`, "carregando" e "falhou" são
  // complementares por definição (`!hasLoaded` só sai desse estado num
  // sucesso ou numa falha visível): sem erro ainda visível, só pode ser
  // "em voo" — não depende de `isLoading` ter tido tempo de ligar.
  const listNeverLoaded = shouldUseRealData && !transactionsData.hasLoaded;
  const listLoadFailed = listNeverLoaded && Boolean(transactionsData.error);
  /* PRIMEIRA carga: sem dado nenhum, a tela mostra o esqueleto. */
  const listLoading = listNeverLoaded && !listLoadFailed;

  /* REFILTRAGEM: já há uma lista na tela e uma consulta nova em voo.
     Isto faltava por inteiro — `listLoading` exige `!hasLoaded`, então depois
     da primeira carga ele é falso PARA SEMPRE. Trocar um filtro, desfazer ou
     refazer não acendia nada: a lista antiga ficava parada, com números que já
     não correspondiam ao que estava sendo pedido, até a resposta chegar. Uma
     lista que não se mexe é indistinguível de uma lista que ignorou o clique. */
  /* `isAppending` fica de FORA: o scroll infinito só aumenta `limit` — é a
     mesma pergunta, com mais páginas. Tratá-lo como refiltragem apagava as
     linhas JÁ LIDAS a cada página e, pior, punha `pointerEvents: none` no
     container de rolagem: a roda do mouse parava de chegar no scroller e o
     scroll travava no meio do gesto, exatamente enquanto se rolava. */
  /* Solta a guarda de recarga no FLANCO DE DESCIDA. Limpar sempre que
     `isLoading` for falso não serve: entre o clique e o efeito que acende a
     busca existe um render em que ele ainda é falso, e um segundo toque caindo
     exatamente ali escapava das duas guardas. */
  const viuRecargaRef = useRef(false);
  useEffect(() => {
    if (transactionsData.isLoading) { viuRecargaRef.current = true; return; }
    if (!viuRecargaRef.current) return;
    viuRecargaRef.current = false;
    recargaEmVooRef.current = false;
    clearTimeout(soltarRecargaRef.current);
  }, [transactionsData.isLoading]);

  const listRefiltering =
    shouldUseRealData &&
    transactionsData.hasLoaded &&
    transactionsData.isLoading &&
    !transactionsData.isAppending;

  /* §29: puxar ↓ a partir do topo recarrega. Só no toque — no desktop o gesto
     não existe e o botão de recarregar já está a um clique. */
  const puxar = usePullToRefresh({
    scrollRef: listScrollRef,
    onRefresh: recarregarLista,
    enabled: isMobile && shouldUseRealData,
    busy: transactionsData.isLoading,
  });

  /* §28: o apagamento sozinho lê como "desabilitado", não como "carregando" —
     falta direção. A barra dá a direção, mas só depois de 180 ms: a maioria das
     refiltragens volta antes disso, e uma barra que pisca a cada tecla da busca
     é pior que barra nenhuma. */
  const [barraCarregando, setBarraCarregando] = useState(false);
  useEffect(() => {
    if (!listRefiltering) { setBarraCarregando(false); return undefined; }
    const t = setTimeout(() => setBarraCarregando(true), 180);
    return () => clearTimeout(t);
  }, [listRefiltering]);

  /** Categorias normalizadas para a FacetBar (id + label + color + icon). */
  const categoriesForFilter = useMemo(() => {
    if (shouldUseRealData && categoryTagsData.categories?.length) {
      return categoryTagsData.categories.map((c) => ({
        id: c.id,
        label: c.labelPt,
        color: c.color || catColor(c.labelPt),
        icon: "●",
      }));
    }
    return [...new Set(txList.map((t) => t.cat))]
      .sort()
      .map((label) => ({
        id: label,
        label,
        color: catColor(label),
        icon: "●",
      }));
  }, [shouldUseRealData, categoryTagsData.categories, txList]);

  /**
   * Rótulos disponíveis para o painel de Tags. Em modo live usa o catálogo da
   * organização inteira já desambiguado (`tagOptions`) — não só as tags que
   * aparecem na página atual — senão um período/filtro sem resultados
   * esvaziaria a lista de opções e o painel diria "nenhuma tag cadastrada"
   * mesmo com tags existindo. Modo demo/mock (sem catálogo real) cai para a
   * derivação a partir de `txList` (nomes das transações já carregadas).
   *
   * Falha ao carregar o catálogo (`tagCatalog.error`) é tratada à parte
   * (achado 5 x prioridade 3 da revisão da PR #96 — as duas mexem na mesma
   * decisão em direções opostas):
   *  - achado 5: sem opção nenhuma, o painel caía em "Nenhuma tag cadastrada."
   *    — falso, é erro de rede, não ausência de tags.
   *  - prioridade 3: a correção do achado 5 tinha oferecido as tags vistas em
   *    `txList` como opções "de fallback" — mas ISSO era uma armadilha:
   *    `useTransactionsTagCatalog` não tem retry (efeito só depende de
   *    `[enabled, organizationId]`), então QUALQUER seleção nesse estado cai
   *    em `tagFilterStatus.kind === "error"` pra sempre — a página trava com
   *    "Tente novamente em instantes" sendo mentira pela sessão inteira.
   * Solução: em erro, NÃO oferece opções (evita a armadilha) — o painel
   * mostra uma mensagem de erro própria (não "nenhuma tag cadastrada"),
   * atendendo os dois achados sem reabrir nenhum dos dois.
   */
  const allTagsForFilter = useMemo(() => {
    if (shouldUseRealData) {
      if (tagCatalog.error) return [];
      return tagOptions.map((o) => o.displayLabel);
    }
    const set = new Set();
    txList.forEach((t) => (t.tags || []).forEach((tg) => set.add(tg)));
    return Array.from(set).sort();
  }, [shouldUseRealData, tagCatalog.error, tagOptions, txList]);

  /** Cartões do filtro: os da organização (ids da API) no modo real; no demo, os das linhas. */
  const cardsForFilter = useMemo(() => {
    if (shouldUseRealData) {
      return orgCards.map((c) => ({
        id: String(c.id),
        label: c.description || c.brand || `Cartão ${c.last4 ?? ""}`.trim(),
        last4: c.last4 || "",
        color: c.color || T.purple,
      }));
    }
    const set = new Map();
    txList.forEach((t) => {
      const id = t.parcela?.cartao || null;
      if (id && !set.has(id)) {
        set.set(id, {
          id,
          label: id.split("••")[0]?.trim() || id,
          last4: id.split("••")[1]?.trim() || "",
          color: T.purple,
        });
      }
    });
    return Array.from(set.values());
  }, [shouldUseRealData, orgCards, txList]);

  const categoryFromUrl = urlSearch[FC.CATEGORY];
  // Último valor de `fc_category` já tratado. Cada valor da URL entra no filtro UMA vez: sem isto, limpar o chip (o estado
  // some antes da URL) faria o valor ainda presente na URL voltar para o filtro.
  const importedSlugRef = useRef(null);
  useEffect(() => {
    if (!categoryFromUrl || String(categoryFromUrl).trim() === "") { importedSlugRef.current = null; return; }
    const slug = String(categoryFromUrl).trim();
    if (importedSlugRef.current === slug) return;
    // O parâmetro FICA na URL (recarregar/colar o endereço reproduz a lista). Aqui só se marca o link como resolvido;
    // o efeito de escrita abaixo troca nome por id e tira o que não existe no catálogo.
    const consume = () => { importedSlugRef.current = slug; setConsumedCategoryLink(slug); };
    // O próprio filtro escreveu este valor (ou ele já é o que está aplicado): nada a importar.
    if (categorySlug(filter.cats) === slug) { consume(); return; }

    // O link profundo leva UMA categoria (nome ou id) ou VÁRIAS ids de tag separados por vírgula. Só separa quando TODAS as
    // partes são ids (um nome pode ter vírgula); parte que não está no catálogo é descartada: nada cru vai para o filtro.
    const parts = slug.split(",").map((p) => p.trim()).filter(Boolean);
    const multi = parts.length > 1 && parts.every(isUuidString);
    if (multi) {
      if (shouldUseRealData) {
        if (categoryTagsData.isLoading) return;
        const known = (categoryTagsData.categories ?? []).map((c) => c.id);
        const found = parts.filter((id) => known.includes(id));
        // Nenhuma do link está no catálogo: o link é ignorado (sem filtro de categoria) e a URL é limpa.
        if (found.length > 0) filter.setCats(found);
      } else {
        filter.setCats(parts);
      }
      setFiltersOpen(false);
      consume();
      return;
    }
    if (shouldUseRealData) {
      if (categoryTagsData.isLoading) return;
      const list = categoryTagsData.categories ?? [];
      if (list.length) {
        const hit = list.find((c) => c.id === slug) ?? list.find((c) => c.labelPt === slug);
        // Um id que o catálogo não conhece (categoria apagada) não vira filtro cru: o link é ignorado e o parâmetro sai da URL.
        if (!hit && isUuidString(slug)) { setFiltersOpen(false); consume(); return; }
        filter.setCats([hit ? hit.id : slug]);
        setFiltersOpen(false);
        consume();
        return;
      }
    }
    filter.setCats([slug]);
    setFiltersOpen(false);
    consume();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    categoryFromUrl,
    shouldUseRealData,
    categoryTagsData.isLoading,
    categoryTagsData.categories,
    navigate,
  ]);

  /* Filtro → URL. Só reage a MUDANÇA DO FILTRO (não da URL): voltar no histórico não deve ser desfeito por aqui.
     Enquanto o link ainda não foi aplicado (`categoryLinkPending`) nada é escrito — senão o link seria apagado antes de valer. */
  const urlSearchRef = useRef(urlSearch);
  urlSearchRef.current = urlSearch;
  const catsSlug = categorySlug(filter.cats);
  const accountsSlug = filter.accountSel.join(",");
  useEffect(() => {
    if (categoryLinkPending) return;
    const state = {
      cats: filter.cats, period: filter.period, customFrom: filter.customFrom, customTo: filter.customTo,
      type: filter.type, settlement: filter.settlement, accountSel: filter.accountSel,
    };
    if (!nextSearchForFilters(urlSearchRef.current ?? {}, state)) return;
    navigate({ replace: true, search: (prev) => nextSearchForFilters(prev ?? {}, state) ?? prev });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catsSlug, filter.period, filter.customFrom, filter.customTo, filter.type, filter.settlement, accountsSlug, categoryLinkPending]);

  // Period presets
  const TODAY = todayDate;
  const periodFilter = (t) => {
    const d = parseDate(t.date);
    const period = filter.period;
    if (period === "tudo")    return true;
    // Períodos relativos a hoje: sem o dia da organização ainda, não filtram (Carregando; nunca o dia do aparelho).
    if (!TODAY && ["hoje", "semana", "mes", "mes-ant", "3m", "ano"].includes(period)) return true;
    if (period === "hoje")    return d.toDateString() === TODAY.toDateString();
    if (period === "semana")  { const w = new Date(TODAY); w.setDate(w.getDate()-7); return d >= w; }
    if (period === "mes")     return d.getMonth()===TODAY.getMonth() && d.getFullYear()===TODAY.getFullYear();
    if (period === "mes-ant") { const m = new Date(TODAY); m.setMonth(m.getMonth()-1); return d.getMonth()===m.getMonth() && d.getFullYear()===m.getFullYear(); }
    if (period === "3m")      { const m3 = new Date(TODAY); m3.setMonth(m3.getMonth()-3); return d >= m3; }

    if (period === "ano")     return d.getFullYear()===TODAY.getFullYear();
    // "rel" grava o intervalo nos campos custom, então cai no MESMO ramo — e
    // não num `return true` que deixava tudo passar.
    if (period === "custom" || period === "rel") {
      const from = filter.customFrom ? new Date(filter.customFrom) : null;
      const to   = filter.customTo   ? new Date(filter.customTo+"T23:59:59") : null;
      if (from && d < from) return false;
      if (to   && d > to)   return false;
      return true;
    }
    return true;
  };

  /** Limpa filtros + sort + busca + paginação e desseleciona visualização salva. */
  const clearAll = () => {
    setSearchInput("");
    filter.clearAll();
    setSavedViewActive(null);
    setSaveViewFormOpen(false);
    snapshotBeforeViewRef.current = null;
    setVisible(PAGE_SIZE);
  };

  // ── Filter + sort ────────────────────────────────────────────────────────
  //
  // Em modo **live** a API já aplicou período, tipo, categorias, faixa de
  // valor, busca, ordenação, situação e forma(s) de pagamento (`payment_method`
  // repetido casa com qualquer uma das selecionadas). Tags: só a PRIMEIRA
  // selecionada vira `tag_id` de verdade (mesma limitação de "um valor só" que
  // categoria já tinha) e perde a prioridade se uma categoria também estiver
  // selecionada — o backend só entende um `tag_id` por vez (fincla-frontend#78,
  // ver filtersToLegacyParams.js). Recorrência ainda não tem filtro no backend.
  // Refiltrar aqui quebraria a lista: `txList` carrega linhas de *apresentação*
  // (ex.: `date` é "21/05", sem ano), e o recorte por página descartaria linhas
  // que na verdade casam nas demais páginas — era exatamente o bug da lista
  // vazia com 2+ formas selecionadas.
  const filtered = useMemo(() => {
    if (shouldUseRealData) {
      return txList;
    }

    const matches = txList.filter((t) => {
      if (!periodFilter(t)) return false;
      if (filter.type === "receita" && (t.type !== "income" || t.val < 0)) return false;
      if (filter.type === "despesa" && (t.type !== "expense" || t.val > 0)) return false;
      if (filter.method.length > 0 && !filter.method.includes(t.paymentMethodKey)) return false;
      if (filter.cats.length > 0 && !filter.cats.includes(t.cat)) return false;
      if (filter.tags.length > 0 && !(t.tags || []).some((tg) => filter.tags.includes(tg))) return false;
      if (filter.rec === "yes" && !t.rec) return false;
      if (filter.rec === "no" && t.rec) return false;
      // Sem isto o chip "Situação" acende no modo demo e a lista fica idêntica.
      if (filter.settlement === "pagas" && !t.settled) return false;
      if (filter.settlement === "a-pagar" && t.settled) return false;
      if (!matchesValueRange(Math.abs(t.val), filter.valueMin, filter.valueMax, valueReadCurrency)) return false;
      if (debouncedSearch) {
        const needle = debouncedSearch.toLowerCase();
        const haystack = [t.desc, t.cat, ...(t.tags || [])];
        if (!haystack.some((s) => String(s).toLowerCase().includes(needle))) return false;
      }
      return true;
    });
    return filter.sortItems(matches);
  }, [
    shouldUseRealData,
    txList,
    debouncedSearch,
    filter.type,
    filter.method,
    filter.cats,
    filter.tags,
    filter.rec,
    filter.settlement,
    valueReadCurrency,
    filter.valueMin,
    filter.valueMax,
    filter.period,
    filter.customFrom,
    filter.customTo,
    filter.sort,
  ]);

  // ── KPIs ──────────────────────────────────────────────────────────────────
  // A API já filtra por todas as formas selecionadas, então o summary remoto
  // vale mesmo com múltiplas formas.
  const canUseRemoteSummary = shouldUseRealData;
  const totalReceita = canUseRemoteSummary && transactionsData.summary
    ? transactionsData.summary.total_income
    : filtered.filter(t=>t.type==="income").reduce((s,t)=>s+t.val,0);
  // total_expenses do backend é BRUTO (não desconta refunds).
  const totalDespesaBruto = canUseRemoteSummary && transactionsData.summary
    ? transactionsData.summary.total_expenses
    : filtered.filter(t=>t.type==="expense").reduce((s,t)=>s+Math.abs(t.val),0);
  const totalEstorno = canUseRemoteSummary && transactionsData.summary
    ? (transactionsData.summary.total_refunds ?? 0)
    : filtered.filter(t=>t.type==="refund").reduce((s,t)=>s+Math.abs(t.val),0);
  // Despesa líquida = bruto − estornos da mesma origem. Pode ser negativa.
  const totalDespesaLiquido = totalDespesaBruto - totalEstorno;
  const saldo = canUseRemoteSummary && transactionsData.summary
    ? transactionsData.summary.balance
    : totalReceita - totalDespesaBruto + totalEstorno;
  const filteredCount = canUseRemoteSummary ? transactionsData.total : filtered.length;
  /* Soma da lista (R-TX3): com movimentações no mês, o servidor a calcula sobre o filtro inteiro (`list_sum`) — nunca
     a soma das linhas visíveis. Sem `debt_movements`, o saldo, como sempre. `list_sum` nulo (sem conversão) = sem soma. */
  const debtMovementsBlock = canUseRemoteSummary ? (transactionsData.summary?.debt_movements ?? null) : null;
  const listSum = debtMovementsBlock ? debtMovementsBlock.list_sum : saldo;
  /* Duas moedas: o total vem nulo e o detalhe em `*_by_currency`. A figura continua à vista, como “—” (nunca some nem vira zero). */
  const showDebtPaydown = debtMovementsBlock != null
    && (debtMovementsBlock.paydown != null || (debtMovementsBlock.paydown_by_currency?.length ?? 0) > 0);
  const showReceived = debtMovementsBlock != null
    && (debtMovementsBlock.received != null || (debtMovementsBlock.received_by_currency?.length ?? 0) > 0);

  /* O resumo veio SEM total: a organização tem contas em mais de uma moeda e
     faltou cotação, então o backend não somou (#170). Os KPIs abaixo derivam uns
     dos outros por subtração, e `null - 0` é `0` — sem esta guarda a tela
     mostrava três "R$ 0,00" para quem acabou de gastar, que é a afirmação
     oposta. `TransactionsStats` já sabe desenhar a ausência: é o `unknown`. */
  const resumoSemConversao = Boolean(
    canUseRemoteSummary &&
      transactionsData.summary &&
      (transactionsData.summary.total_income == null ||
        transactionsData.summary.total_expenses == null ||
        transactionsData.summary.balance == null),
  );

  /* Contagens por tipo. Em modo live vêm do summary — do FILTRO INTEIRO.
     Antes eram sempre contadas nas linhas carregadas, e como os totais vêm do
     filtro, dividir um pelo outro dava uma "média" que podia sair 10× alta.
     O código escondia a média por causa disso; com a contagem certa ela volta. */
  const sumario = canUseRemoteSummary ? transactionsData.summary : null;
  /* Moeda do resumo: a que o servidor declarou nos totais (#268/#446). Recorte numa
     conta em euro → resumo em €; sem declaração (modo demo, backend antigo) → real. */
  const summaryCurrency = sumario?.currency ?? null;
  const fmtResumo = useCallback((v) => fmtValorDaLinha(v, summaryCurrency), [summaryCurrency]);
  const countReceita = sumario?.income_count ?? filtered.filter(t=>t.type==="income").length;
  const countDespesa = sumario?.expense_count ?? filtered.filter(t=>t.type==="expense").length;
  const countEstorno = sumario?.refund_count ?? filtered.filter(t=>t.type==="refund").length;
  /* `countsArePartial` deixa de ser "estamos em live" e passa a ser o que o
     nome diz: as contagens descrevem menos que o filtro. Com os campos novos
     elas descrevem o filtro inteiro. */
  const countsArePartial = canUseRemoteSummary && sumario?.income_count == null;

  const maiorReceita = sumario?.largest_income ?? null;
  const maiorDespesa = sumario?.largest_expense ?? null;
  const aPagarCount = sumario?.unsettled_count ?? null;
  const aPagarDespesas = sumario?.unsettled_expenses ?? null;
  const saldoLiquidado = sumario?.settled_balance ?? null;

  /* A coluna de tags é medida UMA vez por página de resultados — sobre as
     mesmas linhas que serão renderizadas, e não sobre o filtro inteiro: medir o
     que não está na tela daria uma coluna larga por causa de uma linha que
     ninguém vê. Abaixo de 1200 px ela não entra: a descrição precisa da
     largura, e o vão que a financiaria já não existe. */
  /* Medir sobre a PRIMEIRA página, não sobre tudo que já foi carregado.
     `visible` cresce com a rolagem infinita, e como as duas medidas são um
     máximo, cada "carregar mais" só podia ALARGAR as faixas — a lista inteira
     re-diagramava e a descrição encolhia sob o cursor de quem estava lendo.
     A primeira página é amostra suficiente e é estável. */
  const pageRows = useMemo(() => filtered.slice(0, PAGE_SIZE), [filtered, PAGE_SIZE]);
  /* A coluna depende da largura da LISTA, não da viewport. Com a dock aberta em
     1300 px a lista cai para ~695 px, e ali as faixas fixas (data, ícone,
     categoria, tags, valor, situação) somam quase tudo — a descrição, que é
     `minmax(0,1fr)`, colapsaria a zero. É o mesmo critério do rótulo da ação
     rápida, pelo mesmo motivo. */
  const tagsColPx = useMemo(
    () => {
      const largura = larguraDasLinhas;
      if (isMobile || largura < 1000) return 0;
      return larguraColunaTags(pageRows);
    },
    [isMobile, larguraDasLinhas, viewportWidth, pageRows],
  );
  const catColPx = useMemo(
    () => (isMobile ? 0 : larguraColunaCategoria(pageRows)),
    [isMobile, pageRows],
  );
  /* Primeira da ORDEM DE SACRIFÍCIO: quando a linha aperta, a coluna de
     categoria (141 px fixos) sai da grade e a pílula desce para a linha de
     metadados. A descrição é `minmax(0,1fr)` e vai a ZERO, enquanto categoria,
     vão e valor se defendem com largura fixa ou piso — sem uma ordem explícita,
     quem some é sempre o campo pelo qual a pessoa reconhece a transação.
     Medido em 1152 com a dock ancorada: 54+30+141+156+100+18+14 = 513 numa
     linha de 515.
     O gatilho é a LISTA MEDIDA, não a viewport: com a dock aberta em 1600 a
     lista cai para 620 px — mais estreita que a de 1152 com a dock fechada. Uma
     régua de viewport diria "largo" justamente onde não é.
     800 é a conta: 590 de colunas e gaps + 28 de padding + ~180 de piso para a
     descrição. */
  /* O fallback (primeiro quadro, antes do ResizeObserver) precisa CALIBRAR com
     a régua medida, senão o primeiro paint escolhe um layout e o segundo outro,
     e a descrição pula de lugar em todo mount. 800 px de lista ≈ 1035 px de
     viewport (sidebar 195 + respiros), não 1280. */
  const catNaLinhaDeMeta = !isMobile
    && larguraDasLinhas < 800;

  /* A parada de Tab que EXISTE na tela. Se a linha lembrada saiu da lista
     (excluída, filtrada, ou a página trocou), a parada volta para a primeira —
     nunca para "nenhuma", que tirava a lista da ordem de Tab. */
  /* Linhas à vista: a janela (`visible`) corta SÓ as transações; as transferências
     do extrato de uma conta entram depois, dentro do intervalo já carregado. Cortar
     depois de intercalar perdia as últimas transações mesmo sem mais páginas.
     Transferência só faz sentido na ordenação por data. */
  const sortedByDate = !filter.sort?.length || filter.sort[0]?.field === "date";
  /* Com dados reais a janela É o que o hook já leu: cada página chega pela
     rolagem (fincla-api#535). `visible` só recorta o modo demonstração. */
  const transactionsWindow = useMemo(
    () => (shouldUseRealData ? filtered : filtered.slice(0, visible)),
    [shouldUseRealData, filtered, visible],
  );
  /* Seleção em lote: "todos" = os lançamentos já carregados (como no cartão);
     transferências do extrato não entram. */
  const selectableLoadedIds = useMemo(
    () => (selectionEnabled ? txList.filter((t) => !isLedgerOnlyRow(t)).map((t) => String(t.id)) : []),
    [selectionEnabled, txList],
  );
  const selectableLoadedSet = useMemo(() => new Set(selectableLoadedIds), [selectableLoadedIds]);
  /* G3-P-06: a lista não tem mais teto de 100 linhas. As consultas "está
     marcado?" usam conjuntos — com `includes` em array eram O(n·m) por render
     (milhões de comparações com 2.000 linhas e todas marcadas). */
  const bulkSelectedSet = useMemo(() => new Set(bulkSelected), [bulkSelected]);
  const allLoadedSelected = useMemo(
    () => selectableLoadedIds.length > 0 && selectableLoadedIds.every((id) => bulkSelectedSet.has(id)),
    [selectableLoadedIds, bulkSelectedSet],
  );
  const bulkSelectedRows = useMemo(
    () => txList.filter((t) => bulkSelectedSet.has(String(t.id))),
    [txList, bulkSelectedSet],
  );
  /* Seleção velha não sobrevive (mesma regra dos Lançamentos do cartão): outro
     recorte (filtro, período, busca, conta) ou uma releitura por transação salva
     limpam tudo; e a cada carga a seleção perde o que saiu da lista (ex.: excluído).
     Sem isto o contador dizia "5 selecionados" e o diálogo "Mover 0". */
  const selectionFilterKey = JSON.stringify({ ...transactionsFilters, limit: undefined });
  const selectionFilterKeyRef = useRef(selectionFilterKey);
  useEffect(() => {
    if (selectionFilterKeyRef.current === selectionFilterKey) return;
    selectionFilterKeyRef.current = selectionFilterKey;
    setBulkSelected([]);
  }, [selectionFilterKey]);
  const selectionTokenRef = useRef(transactionsRefreshToken);
  useEffect(() => {
    if (selectionTokenRef.current === transactionsRefreshToken) return;
    selectionTokenRef.current = transactionsRefreshToken;
    setBulkSelected([]);
  }, [transactionsRefreshToken]);
  useEffect(() => {
    const loaded = new Set(txList.map((t) => String(t.id)));
    setBulkSelected((cur) => (cur.every((id) => loaded.has(id)) ? cur : cur.filter((id) => loaded.has(id))));
  }, [txList]);

  /* Dívidas (B7, R-TX5): as linhas de movimentação (E24) só existem quando o resumo traz `debt_movements`. O BE zera
     esse bloco para filtro que não é período/conta, e então a lista é só de transações (custo como gasto comum, R-TX6).
     A resposta é guardada com a chave do pedido: trocar de organização/período/conta com a resposta antiga ainda em
     voo não deixa a linha da outra org aparecer. */
  const debtMovementsSummary = debtMovementsBlock;
  const debtMovementsRange = useMemo(
    () => transactionsDateRangeFor(filter.period, filter.customFrom, filter.customTo, orgToday),
    [filter.period, filter.customFrom, filter.customTo, orgToday],
  );
  const debtMovementsReq = useMemo(
    () => (debtMovementsSummary ? debtMovementsRequest(organizationId, debtMovementsRange, effectiveAccountSel) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [debtMovementsSummary != null, organizationId, debtMovementsRange, JSON.stringify(effectiveAccountSel)],
  );
  const debtMovementsKey = debtMovementsReq?.key ?? null;
  const [debtMovementsState, setDebtMovementsState] = useState({ key: null, items: [], failed: false });
  const [debtMovementsRetry, setDebtMovementsRetry] = useState(0);
  useEffect(() => {
    if (!debtMovementsKey) return undefined;
    let cancelled = false;
    const calls = debtMovementsReq.queries.map((query) => listDebtMovements(organizationId, query));
    Promise.all(calls)
      .then((answers) => {
        const byId = new Map();
        for (const a of answers) for (const m of a?.items ?? []) byId.set(m.id, m);
        if (!cancelled) setDebtMovementsState({ key: debtMovementsKey, items: [...byId.values()], failed: false });
      })
      .catch(() => {
        if (!cancelled) setDebtMovementsState({ key: debtMovementsKey, items: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debtMovementsKey, debtMovementsRetry]);
  const debtMovementsFailed = Boolean(debtMovementsKey && debtMovementsState.key === debtMovementsKey && debtMovementsState.failed);
  const summaryCardRef = useRef(null);
  const [summaryCardCollapsed, setSummaryCardCollapsed] = useCardCollapsed(summaryCardRef);
  const debtMovementRows = useMemo(
    () => (debtMovementsKey && debtMovementsState.key === debtMovementsKey
      ? debtMovementsToRows(debtMovementsState.items, { dateStart: debtMovementsRange.date_start, dateEnd: debtMovementsRange.date_end })
      : []),
    [debtMovementsKey, debtMovementsState, debtMovementsRange],
  );

  const displayedRows = useMemo(() => {
    if (!sortedByDate || (!transferRows.length && !debtMovementRows.length)) return transactionsWindow;
    const mergeOptions = {
      hasMore: shouldUseRealData ? transactionsData.hasMore : visible < filtered.length,
      ascending: filter.sort?.[0]?.dir === "asc",
    };
    const withTransfers = mergeTransferRows(transactionsWindow, transferRows, mergeOptions);
    return mergeDebtMovementRows(withTransfers, debtMovementRows, mergeOptions);
  }, [transactionsWindow, transferRows, debtMovementRows, sortedByDate, shouldUseRealData, transactionsData.hasMore,
      visible, filtered.length, filter.sort]);
  /* A contagem do cabeçalho = as movimentações que a lista de fato tem (TX22: a sem conta não aparece, e a soma do
     servidor também a deixa de fora). Enquanto o E24 não respondeu, vale a contagem do resumo. */
  const debtMovementsLoaded = Boolean(debtMovementsKey && debtMovementsState.key === debtMovementsKey);
  const debtMovementsCount = debtMovementsLoaded ? debtMovementRows.length : (debtMovementsBlock?.count ?? 0);
  const shownMovementCount = displayedRows.filter((r) => r.kind === "debtMovement").length;
  const shownTransferCount = displayedRows.length - transactionsWindow.length - shownMovementCount;
  /** Transferências existem no recorte mas a ordenação não é por data: avisa. */
  const transfersHiddenBySort = transferRows.length > 0 && !sortedByDate;
  const debtMovementsHiddenBySort = (debtMovementsBlock?.count ?? 0) > 0 && !sortedByDate;

  const rovingStopId = useMemo(() => {
    const visiveis = displayedRows.map((t) => String(t.id));
    if (visiveis.length === 0) return null;
    return rovingId && visiveis.includes(rovingId) ? rovingId : visiveis[0];
  }, [displayedRows, rovingId]);

  // ── Group by date ─────────────────────────────────────────────────────────
  const groups = useMemo(() => {
    const map = {};
    displayedRows.forEach(t => {
      const k = t.date || "Sem data";
      if (!map[k]) map[k] = [];
      map[k].push(t);
    });
    const entries = Object.entries(map);
    return shouldUseRealData
      ? entries
      : entries.sort((a,b) => parseDate(b[0]) - parseDate(a[0]));
  }, [shouldUseRealData, displayedRows]);

  // fincla-frontend#109 rodada 4, achado 1 (CRÍTICO): uma falha ao "carregar
  // mais" não seta mais o `error` geral (achado 2 da rodada 3) — sem esta
  // exclusão explícita de `pageError`, `hasMore` continuava `true`, a
  // sentinela seguia montada, e `tryLoadMore` (chaveado em `isLoading`, que
  // alterna a cada tentativa) recriava o `IntersectionObserver` a cada
  // falha — cuja entrega inicial já dispara `tryLoadMore` de novo. Isso virou
  // uma tempestade de requisições sem fim, com `limit` crescendo pra sempre,
  // sem nenhuma ação da pessoa. Enquanto houver `pageError`, exige uma ação
  // EXPLÍCITA ("Tentar novamente" abaixo) — a sentinela some, o observer não
  // é recriado, e nada re-dispara sozinho.
  const hasMore =
    !searchAwaitingCommit &&
    (shouldUseRealData
      ? transactionsData.hasMore && !transactionsData.pageError
      : visible < filtered.length);

  // "Tentar novamente": pede de novo a MESMA página que falhou (fincla-api#535),
  // sem reler as anteriores nem sacudir o resto da tela.
  const retryLoadMore = transactionsData.retryPage;

  const loadNextPage = transactionsData.loadMore;
  const loadedRows = shouldUseRealData ? transactionsData.transactions.length : visible;
  const tryLoadMore = useCallback(() => {
    if (searchAwaitingCommit) return;
    if (!hasMore) return;
    /* Dados reais: o hook pede a página seguinte com o mesmo `limit` e soma as
       linhas; a guarda de "já tem uma página em voo" é dele, síncrona — uma
       segunda entrada da sentinela antes do próximo render não pede de novo.
       Antes isto só aumentava `limit` e parava em 100, o teto do servidor. */
    if (shouldUseRealData) {
      if (transactionsData.isLoading) return;
      loadNextPage?.();
      return;
    }
    setVisible((v) => v + PAGE_SIZE);
  }, [
    searchAwaitingCommit,
    hasMore,
    shouldUseRealData,
    transactionsData.isLoading,
    loadNextPage,
    PAGE_SIZE,
  ]);

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || !hasMore) return;
    const root = isMobile ? null : listScrollRef.current;
    if (!isMobile && !root) return;

    const io = new IntersectionObserver(
      (entries) => {
        const [e] = entries;
        if (!e?.isIntersecting) return;
        tryLoadMore();
      },
      { root, rootMargin: "160px", threshold: 0 },
    );
    io.observe(sentinel);
    return () => io.disconnect();
    /* `loadedRows`: cada página que chega recria o observador, e a entrega
       inicial dele pede a próxima se a sentinela continua à vista — numa tela
       alta uma página não basta para rolar, e sem isto a lista parava ali. */
  }, [hasMore, isMobile, tryLoadMore, loadedRows]);

  const listFiltersActive =
    searchInput.trim() !== "" || filter.hasAnyActive;

  /** Snapshot do estado atual para alimentar saved views. */
  const currentSnapshot = useMemo(
    () => ({ ...filter.snapshot, searchInput, debouncedSearch }),
    [filter.snapshot, searchInput, debouncedSearch],
  );

  const activeSavedView = useMemo(
    () => savedViewsApi.views.find((v) => v.id === savedViewActive) ?? null,
    [savedViewsApi.views, savedViewActive],
  );

  const activeSavedViewDirty = useMemo(() => {
    if (!activeSavedView) return false;
    return !viewSnapshotsEqual(currentSnapshot, activeSavedView.filters);
  }, [activeSavedView, currentSnapshot]);

  const applySavedViewFilters = useCallback(
    (view) => {
      if (!view?.filters) return;
      filter.applySnapshot(view.filters);
      const search =
        view.filters.searchInput ?? view.filters.debouncedSearch ?? "";
      setSearchInput(search);
      setVisible(PAGE_SIZE);
    },
    [filter],
  );

  const captureSnapshotBeforeView = useCallback(() => {
    snapshotBeforeViewRef.current = { ...currentSnapshot };
  }, [currentSnapshot]);

  const deapplyActiveSavedView = useCallback(() => {
    const snap = snapshotBeforeViewRef.current;
    if (snap) {
      filter.applySnapshot(snap);
      setSearchInput(snap.searchInput ?? snap.debouncedSearch ?? "");
    } else {
      setSearchInput("");
      filter.clearAll();
    }
    snapshotBeforeViewRef.current = null;
    setSavedViewActive(null);
    setVisible(PAGE_SIZE);
  }, [filter]);

  const openSaveViewForm = useCallback(
    (mode) => {
      setSaveViewFormMode(mode);
      setSaveViewFormOpen(true);
      if (isMobile) {
        setFiltersOpen(false);
        setSheetClosing(false);
        setSnapFull(false);
        snapFullRef.current = false;
        isClosingRef.current = false;
      }
      window.requestAnimationFrame(() => {
        savedViewsSectionRef.current?.scrollIntoView?.({
          behavior: "smooth",
          block: "nearest",
        });
      });
    },
    [isMobile],
  );

  const handleSaveViewForm = useCallback(
    ({ mode, name, icon, color }) => {
      if (mode === "update" && savedViewActive) {
        savedViewsApi.updateView({
          id: savedViewActive,
          name,
          icon,
          color,
          filters: currentSnapshot,
        });
      } else {
        const view = savedViewsApi.createView({
          name,
          icon,
          color,
          filters: currentSnapshot,
        });
        if (view) {
          if (!snapshotBeforeViewRef.current) {
            snapshotBeforeViewRef.current = { ...DEFAULT_RESTORE_SNAPSHOT };
          }
          setSavedViewActive(view.id);
        }
      }
      setSaveViewFormOpen(false);
    },
    [savedViewsApi, savedViewActive, currentSnapshot],
  );

  const canSaveNewView =
    listFiltersActive && (!savedViewActive || activeSavedViewDirty);
  const canUpdateSavedView = Boolean(savedViewActive && activeSavedViewDirty);

  /** Saved views adaptadas para `<SavedViewsCards>`. */
  const savedViewsProp = useMemo(
    () => ({
      items: savedViewsApi.views.map((v) => ({
        id: v.id,
        label: v.label,
        icon: v.icon,
        color: v.color,
        hint: describeView(v, countActiveFiltersInSnapshot(v.filters)),
        modified: savedViewActive === v.id && activeSavedViewDirty,
      })),
      active: savedViewActive,
      onActivate: (id) => {
        const view = savedViewsApi.views.find((v) => v.id === id);
        if (!view) return;

        if (savedViewActive === id) {
          deapplyActiveSavedView();
          return;
        }

        captureSnapshotBeforeView();
        setSavedViewActive(id);
        applySavedViewFilters(view);
      },
      onDelete: (id) => {
        if (savedViewActive === id) {
          deapplyActiveSavedView();
        }
        savedViewsApi.removeView(id);
      },
      /* Sem isto o formulário do sheet mobile FECHA SEM GRAVAR: o
         `TransactionsFilterBar` cai num fallback que não faz nada quando nem
         `onSaveView` nem `onCreate` existem, e a pessoa vê o painel sumir
         achando que salvou. `SavedViewsCards` chama com
         `{ mode, name, icon, color }`, que é a mesma forma que
         `handleSaveViewForm` já espera. */
      onSaveView: handleSaveViewForm,
      /* SEM `onOpenSaveForm` de propósito. Aquele caminho FECHA o sheet no
         mobile e rola até a faixa de views da página — o que estava certo
         enquanto as views só existiam lá. Agora que elas moram DENTRO do
         sheet, fechá-lo ao tocar "＋ Nova" tira a pessoa de onde ela está e
         abre o formulário noutro lugar. Sem o callback, `SavedViewsCards`
         abre o formulário inline, no próprio sheet. */
    }),
    [
      savedViewsApi,
      savedViewActive,
      activeSavedViewDirty,
      applySavedViewFilters,
      captureSnapshotBeforeView,
      deapplyActiveSavedView,
      handleSaveViewForm,
    ],
  );


  // Uma única derivação de facets para os dois consumidores: os chips de
  // filtro ativo e o resumo das views salvas. Duas listas construídas em
  // lugares diferentes acabariam divergindo no rótulo de algum filtro.
  /* Os mapas saem do `useMemo` porque o rótulo do desfazer também precisa
     deles: sem os nomes, "Categoria volta para alim-3f2a" é pior que o
     genérico que ele veio substituir. */
  const categoriesById = useMemo(
    () => Object.fromEntries(categoriesForFilter.map((c) => [c.id, c])),
    [categoriesForFilter],
  );
  const cardsById = useMemo(
    () => Object.fromEntries(cardsForFilter.map((c) => [c.id, c])),
    [cardsForFilter],
  );

  const allFacets = useMemo(
    () => filter.buildFacets({ categoriesById, cardsById, accountsById: accountsForFilterById, valueCurrency: valueReadCurrency }),
    [filter, categoriesById, cardsById, accountsForFilterById, valueReadCurrency],
  );


  /* Um recorte por filtro ativo, cada um SEM aquele filtro — é o que permite
     dizer qual deles matou o resultado. Montado aqui porque só a página conhece
     o estado inteiro; o hook só mede. */
  const filtersWithoutEach = useMemo(() => {
    if (!listFiltersActive) return {};
    const base = {
      type: filter.type, method: filter.method, cats: filter.cats,
      period: filter.period, customFrom: filter.customFrom, customTo: filter.customTo,
      sort: filter.sort, valueMin: filter.valueMin, valueMax: filter.valueMax,
      settlement: filter.settlement, rec: filter.rec, tagMode: filter.tagMode,
      accountSel: effectiveAccountSel, valueCurrency: rangeCurrency, valueReadCurrency, cardSel: effectiveCardSel,
    };
    const drops = {
      busca: { search: "" },
      periodo: { period: "mes", customFrom: "", customTo: "" },
      tipo: { type: "todos", method: [] },
      forma: { method: [] },
      categoria: { cats: [] },
      tag: { tagIds: [] },
      valor: { valueMin: "", valueMax: "" },
      recorrencia: { rec: "any" },
      situacao: { settlement: "todas" },
      conta: { accountSel: [] },
      cartao: { cardSel: [] },
    };
    const active = new Set(allFacets.filter((f) => f.active).map((f) => f.key));
    if (debouncedSearch) active.add("busca");
    const out = {};
    for (const key of active) {
      const { tagIds: dropTagIds, search: dropSearch, ...stateDrop } = drops[key] || {};
      out[key] = filtersToLegacyParams(
        { ...base, ...stateDrop },
        {
          limit: 1,
          debouncedSearch: dropSearch != null ? dropSearch : debouncedSearch,
          totalCategories: totalCategoriesForBackend,
          catLabelById: categoryApiNameById,
          tagIds: dropTagIds != null ? dropTagIds : resolvedTagIds,
        },
      );
    }
    /* Candidatos POR VALOR, além dos por faceta. Com mais de uma tag (ou mais
       de uma categoria) selecionada, quem matou o resultado costuma ser UMA
       delas — e a frase só ajuda se disser qual. Cada entrada refaz a mesma
       pergunta sem AQUELE valor; a chave leva ":" para o cálculo saber que ela
       é específica e preferi-la.

       Só quando há mais de um valor: com um só, remover o valor e remover a
       faceta são a mesma coisa, e duas requisições diriam o mesmo. */
    if (active.has("tag") && filter.tags.length > 1) {
      filter.tags.forEach((rotulo, i) => {
        const idsSemEsta = resolvedTagIds.filter((_, j) => j !== i);
        out[`tag:${rotulo}`] = filtersToLegacyParams(
          { ...base },
          {
            limit: 1,
            debouncedSearch,
            totalCategories: totalCategoriesForBackend,
            catLabelById: categoryApiNameById,
            tagIds: idsSemEsta,
          },
        );
      });
    }
    if (active.has("categoria") && filter.cats.length > 1) {
      filter.cats.forEach((id, i) => {
        out[`categoria:${id}`] = filtersToLegacyParams(
          { ...base, cats: filter.cats.filter((_, j) => j !== i) },
          {
            limit: 1,
            debouncedSearch,
            totalCategories: totalCategoriesForBackend,
            catLabelById: categoryApiNameById,
            tagIds: resolvedTagIds,
          },
        );
      });
    }
    return out;
  }, [
    listFiltersActive, allFacets, debouncedSearch, filter.type, filter.method,
    filter.tags,
    filter.cats, filter.period, filter.customFrom, filter.customTo, filter.sort,
    filter.valueMin, filter.valueMax, filter.settlement, filter.rec, filter.tagMode,
    totalCategoriesForBackend, categoryApiNameById, resolvedTagIds, effectiveAccountSel,
    rangeCurrency, valueReadCurrency,
    effectiveCardSel,
  ]);

  const facetLabels = useMemo(() => {
    // Sem aspas aqui: o texto do vazio já envolve o rótulo em aspas curvas, e
    // as duas juntas viravam «busca "termo"» dentro de outro par de aspas.
    const map = { busca: `busca ${debouncedSearch}` };
    /* Ver `facetSentenceLabel`: o prefixo só entra quando o valor ainda não
       nomeia a faceta. */
    for (const f of allFacets) map[f.key] = facetSentenceLabel(f.label, f.value);
    /* Rótulos dos candidatos POR VALOR. Estes já se nomeiam sozinhos — a
       pessoa reconhece "#combustível" sem precisar do prefixo "Tags:". */
    for (const rotulo of filter.tags) map[`tag:${rotulo}`] = `#${rotulo}`;
    for (const id of filter.cats) {
      map[`categoria:${id}`] = categoryLabelById.get(String(id)) || String(id);
    }
    return map;
  }, [allFacets, debouncedSearch, filter.tags, filter.cats, categoryLabelById]);

  /* Um item por VALOR aplicado, não por faceta.
     A aba "Ativos" existe para tirar filtros rapidamente, e agrupando eles
     ficava "Categoria: 2 categorias" com um ✕ só — que remove as DUAS. Quem
     quer tirar uma tinha de sair dali, abrir a faceta e desmarcar. O artefato
     mostra cada valor aplicado com a própria saída, e é isso que faz a aba
     valer a pena.

     A chave leva ":" e é a mesma convenção que `clearFacetAndResetPage`
     entende — a mesma que o vazio semântico usa para nomear um valor. */
  const activeFilterEntries = useMemo(() => {
    const out = [];
    /* A BUSCA entra aqui. Ela é um chip da barra como os outros e entra na
       conta do "+N" — mas o painel de Ativos só via `allFacets`. Com o "+N"
       levando para cá, um termo de busca escondido virava um filtro sem saída:
       o botão prometia "ver os N filtros ativos", o painel mostrava N−1, e o
       ✕ da busca não existia em lugar nenhum. */
    if (debouncedSearch) {
      out.push({ key: "busca", label: "Busca", value: debouncedSearch, icon: "search" });
    }
    for (const f of allFacets) {
      if (!f.active) continue;
      if (f.key === "categoria" && filter.cats.length > 1) {
        for (const id of filter.cats) {
          out.push({ ...f, key: `categoria:${id}`,
            value: categoryLabelById.get(String(id)) || String(id) });
        }
      } else if (f.key === "tag" && filter.tags.length > 1) {
        for (const t of filter.tags) out.push({ ...f, key: `tag:${t}`, value: `#${t}` });
      } else if (f.key === "forma" && filter.method.length > 1) {
        for (const m of filter.method) {
          out.push({ ...f, key: `forma:${m}`, value: getPaymentMethodLabel([m]) });
        }
      } else if (f.key === "cartao" && filter.cardSel.length > 1) {
        /* CARTÃO estava de fora, e a omissão contradizia o próprio objetivo
           desta mudança: o badge soma `multi` de TODAS as facetas, então com
           dois cartões ele dizia "2" enquanto o painel de Ativos dizia
           "1 filtro". Três superfícies, duas respostas — invertido, mas o mesmo
           defeito. E abaixo de 1280 o badge é a ÚNICA resposta a "quanto está
           filtrando", então quem tinha de ceder era a lista de valores. */
        for (const id of filter.cardSel) {
          const c = cardsById[id];
          out.push({
            ...f,
            key: `cartao:${id}`,
            value: c ? `${c.label}${c.last4 ? ` ••${c.last4}` : ""}` : String(id),
          });
        }
      } else {
        out.push(f);
      }
    }
    return out;
  }, [allFacets, debouncedSearch, filter.cats, filter.tags, filter.method,
      filter.cardSel, categoryLabelById, cardsById]);

  const activeFacetsForSavedViews = useMemo(
    () =>
      allFacets
        .filter((f) => f.active)
        .map((f) => ({
          label: f.label,
          value: f.value,
          icon: f.icon,
          color: f.color || T.ink,
        })),
    [allFacets],
  );

  /**
   * Clique na categoria da própria linha → filtra por ela.
   *
   * `tx.cat` é o RÓTULO exibido; o filtro trabalha com o id da tag. Quando o
   * rótulo não resolve para um id (categoria renomeada, catálogo ainda
   * carregando) não fazemos nada: aplicar um filtro pelo texto traria um
   * recorte diferente do que o chip promete, e um clique sem efeito é melhor
   * que um recorte errado com o chip aceso.
   */
  /* `filter` é recriado a cada render (o hook devolve estado + setters num
     objeto literal), então usá-lo como dependência tornava estes dois callbacks
     instáveis — e eles são props de TODA linha. Medido: 526 quebras de
     igualdade por gesto, cada uma re-renderizando as 34 linhas. O ref dá acesso
     ao valor atual sem entrar na identidade do callback. */
  const filterRef = useRef(filter);
  filterRef.current = filter;

  /* O mesmo VOO do "N a pagar": o chip clicado se destaca e viaja até a faixa
     de filtros aplicados. Sem ele, a pílula some da linha e reaparece no topo
     sem nada ligar as duas coisas — o que se lê como "sumiu", não como
     "virou filtro". A faixa é o mesmo destino nos três casos, porque é onde
     todo filtro aplicado passa a morar. */
  const voarParaOsChips = useCallback((e) => {
    const alvo = document.querySelector('[data-fly-target="filtros"]');
    if (e?.currentTarget && alvo) flyToChip(e.currentTarget, alvo);
  }, []);

  const filterByCategoryFromRow = useCallback(
    (tx, e) => {
      const hit = categoriesForFilter.find((c) => c.label === tx.cat);
      if (!hit) return;
      voarParaOsChips(e);
      filterRef.current.setCats([hit.id]);
      setVisible(PAGE_SIZE);
    },
    [categoriesForFilter, PAGE_SIZE, voarParaOsChips],
  );

  /** Mesma ideia para as tags da linha — a facet Tags guarda o rótulo. */
  /* Clicar numa tag SOMA ao filtro; clicar de novo tira.
     É a regra que a categoria não tem: categoria é uma por transação, então
     clicar substitui. Tag é várias, e o filtro já tem o par OU/E — substituir
     faria o segundo clique desfazer o primeiro, que é o oposto do que se quer
     ao clicar em duas tags seguidas. */
  const filterByTagFromRow = useCallback(
    (tag, e) => {
      const atuais = filterRef.current.tags || [];
      const removendo = atuais.includes(tag);
      // Só voa ao ADICIONAR: tirar do filtro é o caminho contrário, e um clone
      // indo PARA a faixa enquanto o chip sai dela diria o oposto do que houve.
      if (!removendo) voarParaOsChips(e);
      filterRef.current.setTags(removendo ? atuais.filter((t) => t !== tag) : [...atuais, tag]);
      setVisible(PAGE_SIZE);
    },
    [PAGE_SIZE, voarParaOsChips],
  );

  /** "Sem filtros" / "3 filtros" — o que o desfazer vai devolver. */
  /* O rótulo diz QUAL mudança o botão desfaz, não para onde ele volta.
     "Desfazer: voltar para 2 filtros" obriga a clicar para descobrir qual dos
     três some — o oposto do que um desfazer serve. */
  const describeFilterSnapshot = useCallback(
    (destino, atual, verbo) =>
      describeFilterChange(atual, destino, verbo, {
        categorias: categoriesById,
        cartoes: cardsById,
        contas: accountsForFilterById || {},
      }),
    [categoriesById, cardsById, accountsForFilterById],
  );

  // Desfazer dos filtros, com o rótulo nomeando a mudança.
  const filterHistory = useFilterHistory(
    filter.snapshot,
    filter.applySnapshot,
    describeFilterSnapshot,
  );
  /* §28: qual dos dois botões está esperando a recarga. Zera sozinho quando a
     lista para de carregar — não com um timer, porque o tempo da resposta é da
     rede e um timer fixo ou mente ou pisca. */
  const [historyBusy, setHistoryBusy] = useState(null);
  const viuCargaRef = useRef(false);
  useEffect(() => {
    if (!historyBusy) { viuCargaRef.current = false; return undefined; }
    /* Só o flanco de DESCIDA apaga: limpar assim que `listRefiltering` está
       falso mataria o indicador no mesmo commit do clique, antes de a busca
       sequer começar. */
    if (listRefiltering) { viuCargaRef.current = true; return undefined; }
    if (viuCargaRef.current) { setHistoryBusy(null); return undefined; }
    // A recarga pode nem acontecer (dados em cache, modo mock): rede de segurança.
    const t = setTimeout(() => setHistoryBusy(null), 600);
    return () => clearTimeout(t);
  }, [listRefiltering, historyBusy]);

  /* §28: a linha que está esperando o servidor. Quem agiu pelo arrasto (toque)
     ou pela ação rápida (desktop) não recebia retorno nenhum — a linha ficava
     parada e parecia que o toque não pegou, que é o convite exato para tocar
     de novo e pagar duas vezes. */
  const rowBusyId = settlingId ?? excluindoId;

  const undoFilter = useCallback(() => {
    setHistoryBusy("undo");
    filterHistory.undo();
    setVisible(PAGE_SIZE);
  }, [filterHistory, PAGE_SIZE]);
  const redoFilter = useCallback(() => {
    setHistoryBusy("redo");
    filterHistory.redo();
    setVisible(PAGE_SIZE);
  }, [filterHistory, PAGE_SIZE]);

  // Pedido de abrir uma facet vindo de fora da barra (clique num chip). O
  // `nonce` faz o mesmo chip reabrir o mesmo painel duas vezes seguidas.
  const [requestOpenFacet, setRequestOpenFacet] = useState(null);
  const openFacetFromChip = useCallback((key) => {
    setRequestOpenFacet((prev) => ({ key, nonce: (prev?.nonce ?? 0) + 1 }));
    setPanelFacet(key === "busca" ? "ativos" : key);
    // No mobile e no desktop compacto os painéis vivem atrás do botão
    // "Filtros"; abrir a facet sem abrir o container deixaria o clique sem
    // efeito visível nenhum.
    setFiltersOpen(true);
    setWideDesktopFiltersOpen(true);
  }, []);

  const clearFacetAndResetPage = useCallback(
    (key) => {
      /* Chave com ":" nomeia UM VALOR ("tag:combustível"), não a faceta. O
         botão do vazio promete remover exatamente o que a frase nomeou — tirar
         a faceta inteira ali faria a pessoa perder as outras tags junto, sem
         ter pedido. */
      const sep = String(key).indexOf(":");
      if (sep > 0) {
        const faceta = key.slice(0, sep);
        const valor = key.slice(sep + 1);
        if (faceta === "tag") {
          filter.setTags((filter.tags || []).filter((t) => t !== valor));
        } else if (faceta === "categoria") {
          filter.setCats((filter.cats || []).filter((c) => String(c) !== valor));
        } else if (faceta === "forma") {
          filter.setMethod((filter.method || []).filter((m) => String(m) !== valor));
        }
        setVisible(PAGE_SIZE);
        return;
      }
      if (key === "busca") setSearchInput("");
      else filter.clearFacet(key);
      setVisible(PAGE_SIZE);
    },
    [filter, PAGE_SIZE],
  );

  const scrollListToTop = useCallback(() => {
    const el = listScrollRef.current;
    if (!el || typeof el.scrollTo !== "function") return;
    el.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // fincla-frontend#109 rodada 3, achado 4: `resultsLoading` usava
  // `transactionsData.isLoading` cru — o MESMO booleano que não é confiável
  // no 1º quadro. Trocado por `listNeverLoaded` — mas isso trocou um bug por
  // outro (rodada 4, achado 5): `listNeverLoaded` continua `true` PRA SEMPRE
  // em dois casos que não são "carregando" de jeito nenhum — a 1ª carga
  // FALHOU (`hasLoaded` só liga num sucesso) e o filtro de tag está
  // BLOQUEADO (`enabled:false` trava o hook em `EMPTY_STATE` pra sempre). O
  // CTA "Ver N transações" ficava desabilitado dizendo "Atualizando…" — uma
  // afirmação falsa, já que nada estava de fato em andamento.
  //
  // `listLoading` (definido acima) já exclui o caso de FALHA
  // (`listNeverLoaded && !listLoadFailed`); falta só excluir o BLOQUEIO.
  const resultsStillLoading = listLoading && !tagFilterBlocked;
  const filterBarApplyProps = useMemo(
    () => ({
      filteredCount,
      resultsLoading: searchAwaitingCommit || resultsStillLoading,
      onAfterApply: isMobile ? undefined : scrollListToTop,
    }),
    [
      filteredCount,
      searchAwaitingCommit,
      resultsStillLoading,
      isMobile,
      scrollListToTop,
    ],
  );

  // ── Exportar ──────────────────────────────────────────────────────────────
  /* Um caminho só (fincla-api#520/#521): o painel compartilhado pede o arquivo ao exportador do servidor com o
     MESMO objeto de filtros que pediu o resumo — busca, categoria, etiquetas e modo, situação, faixa de valor,
     recorrência, conta, cartão, tipo, forma e período —, então os totais do arquivo são os do card da tela. */
  const [exportOpen, setExportOpen] = useState(false);
  /* "Exportar seleção" (#531, como no cartão #524): os ids marcados AO ABRIR — a seleção da tela pode ser limpa por
     uma releitura enquanto o painel está aberto. `null` = o recorte inteiro. */
  const [exportSelectionIds, setExportSelectionIds] = useState(null);
  const closeExport = useCallback(() => { setExportOpen(false); setExportSelectionIds(null); }, []);
  const openSelectionExport = useCallback(() => {
    setExportSelectionIds(bulkSelectedRows.map((t) => String(t.id)));
    setExportOpen(true);
  }, [bulkSelectedRows]);
  // Os totais SÓ dos marcados, pelo mesmo resumo que o servidor usa no arquivo (`ids`); acima do limite nem é pedido.
  const selectionSummary = useExportSummary(
    exportOpen && exportSelectionIds && organizationId && exportSelectionIds.length <= SELECTION_MAX_IDS
      ? { organization_id: organizationId, ids: exportSelectionIds }
      : null,
  );
  const exportFilterParams = useMemo(
    () => (organizationId && orgToday ? buildTransactionsSummaryQuery({ organizationId, ...transactionsFilters, today: orgToday }) : null),
    [organizationId, orgToday, transactionsFilters],
  );
  // Celular: "Cancelar · N selecionados · Concluir" no topo e as ações no lugar da barra de baixo (final-topo-celular 4).
  const shellDrawsSelection = useHasMobileChrome() && isMobile;
  useMobileSelection(shellDrawsSelection && selectionEnabled ? {
    count: bulkSelectedRows.length,
    onCancel: () => setBulkSelected([]),
    onDone: () => setBulkSelected([]),
    actions: [
      ...(bulkMoveEnabled ? [{ key: "move", label: "Mover para conta…", onRun: () => setBulkMoveRows(bulkSelectedRows) }] : []),
      ...(exportFilterParams ? [{ key: "export", label: "Exportar seleção", onRun: openSelectionExport }] : []),
    ],
  } : null);
  /* O período recorta sempre (mesmo o padrão, que não acende chip), então o arquivo o diz sempre — nas DATAS que o
     pedido leva, com ano: o arquivo é lido depois e fora da tela, onde "Este mês" não diz nada (QA BUG-04).
     As etiquetas saem numa linha só, com o modo (todas × qualquer) no texto do painel de Tags (QA BUG-01). */
  const exportFiltersText = useMemo(() => {
    const texts = exportTexts("pt-BR");
    const out = [texts.period(exportFilterParams?.date_start, exportFilterParams?.date_end)];
    let tagsDone = false;
    for (const entry of activeFilterEntries) {
      if (entry.key === "periodo") continue;
      if (entry.key === "tag" || entry.key.startsWith("tag:")) {
        if (!tagsDone) out.push(texts.tags(filter.tags, TAG_MODE_LABELS[filter.tagMode] ?? TAG_MODE_LABELS.any));
        tagsDone = true;
        continue;
      }
      out.push(`${entry.label}: ${entry.value}`);
    }
    return out.filter(Boolean);
  }, [exportFilterParams, activeFilterEntries, filter.tags, filter.tagMode]);
  const canExport = shouldUseRealData && Boolean(organizationId) && !tagFilterBlocked;

  // ── Detail panel content ──────────────────────────────────────────────────

  // ── Transaction row ───────────────────────────────────────────────────────
  // ── Tooltip helper ─────────────────────────────────────────────────────────




  // ── Filter UI: extraído para `<TransactionsFilterBar>` (Variação C) ──────

  const filterBarCommonProps = {
    filter,
    categories: categoriesForFilter,
    cards: cardsForFilter,
    accounts: accountsForFilter,
    allTags: allTagsForFilter,
    tagIdByLabel: tagDisplayToId,
    // Achado 5: sem isto o painel mostra "Nenhuma tag cadastrada" enquanto o
    // catálogo ainda está a caminho — parece "você não tem tags" quando é só
    // um instante de carregamento.
    allTagsLoading: shouldUseRealData && tagCatalog.loading,
    // Prioridade 3: erro tem mensagem própria — nunca "nenhuma tag cadastrada"
    // (achado 5) nem uma lista de opções que sempre trava ao ser clicada
    // (a armadilha que motivou tirar as opções em `allTagsForFilter`).
    allTagsError: shouldUseRealData && Boolean(tagCatalog.error),
    hideSavedViews: true,
    searchInput,
    setSearchInput: (v) => {
      setSearchInput(v);
      setVisible(PAGE_SIZE);
    },
    onClearAll: clearAll,
    onSaveViewCreate:
      canSaveNewView && !saveViewFormOpen ? () => openSaveViewForm("create") : undefined,
    onSaveViewUpdate:
      canUpdateSavedView && !saveViewFormOpen ? () => openSaveViewForm("update") : undefined,
    saveViewUpdateLabel: activeSavedView?.label ?? "",
    filterToolbarActive: listFiltersActive,
    facetCounts,
    onExpandedChange: setExpandedFacet,
    requestOpenFacet,
    ...filterBarApplyProps,
  };

  /* Quantos filtros estão aplicados — a busca conta como um, porque ela recorta
     a lista igual a qualquer faceta e o usuário não faz essa distinção. */
  const activeFilterCount =
    allFacets.filter((f) => f.active).length + (debouncedSearch ? 1 : 0);

  const filtersToggleButton = (expanded, onToggle) => {
    const filtersApplied = activeFilterCount > 0 || expanded;
    return (
    <button
      type="button"
      onClick={onToggle}
      style={{
        ...G,
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "9px 13px",
        /* O destaque usa a MESMA definição do contador (`activeFilterCount`,
           que inclui a busca). Com `filter.hasAnyActive` o botão ficava branco
           mostrando "1" ao lado: dois sinais no mesmo botão discordando sobre
           se existe filtro. */
        background: filtersApplied ? T.ink : T.surface,
        color: filtersApplied ? "#fff" : T.inkMid,
        border: `1px solid ${filtersApplied ? T.ink : T.border}`,
        borderRadius: 10,
        fontSize: 12,
        fontWeight: 700,
        cursor: "pointer",
        flexShrink: 0,
      }}
      /* Nome estável + `aria-expanded`: é o padrão de disclosure, e é o que
         mantém o nome acessível igual ao rótulo visível (o "Fechar filtros"
         quebrava isso, além de colidir com o ✕ do sheet). O estado quem conta é
         o `aria-expanded`. */
      aria-label={
        activeFilterCount > 0
          ? `Filtros — ${activeFilterCount} aplicado${activeFilterCount === 1 ? "" : "s"}`
          : "Filtros"
      }
      aria-expanded={expanded}
    >
      <SlidersHorizontal size={14} />
      Filtros
      {/* No mobile os chips não cabem na barra, então este número é a ÚNICA
          pista de quanto está filtrado. O fundo preto diz que há filtro; o
          contador diz quantos — e é a segunda pergunta que decide se vale
          abrir o sheet. */}
      {activeFilterCount > 0 && (
        <span
          aria-hidden="true"
          style={{
            ...G,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            minWidth: 18,
            height: 18,
            padding: "0 5px",
            borderRadius: 999,
            background: filtersApplied ? "rgba(255,255,255,0.22)" : T.blue,
            color: "#fff",
            fontSize: 11,
            fontWeight: 700,
            lineHeight: 1,
            flexShrink: 0,
          }}
        >
          {activeFilterCount}
        </span>
      )}
    </button>
    );
  };

  /* As ações rápidas usam os MESMOS caminhos do detalhe — nenhuma segunda
     implementação de liquidar/excluir, que é onde as duas divergiriam. */
  /* Esc fecha a sanfona — sem isso, quem abriu por teclado não tem como sair
     sem tabular por todo o detalhe. */
  useEffect(() => {
    if (!selected) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setSelected(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  /**
   * Movimento de saída e de confirmação da lista.
   *
   * `leavingIds`: a linha excluída fica na lista mais 260 ms, colapsando a
   * própria altura. Só depois disso pedimos o refetch — trocar a lista no
   * mesmo quadro faria as linhas de baixo pularem de uma vez para o lugar da
   * que saiu, e a pessoa perderia onde estava lendo.
   *
   * `settledFlash`: um pulso verde na linha que acabou de ser paga. O ✓ some
   * quando o estado muda, e sem o pulso não sobra nenhum sinal de que a ação
   * aconteceu — só uma linha que mudou de cor num canto.
   */
  const [leavingIds, setLeavingIds] = useState(() => new Set());
  const [settledFlashId, setSettledFlashId] = useState(null);
  /* Linhas que acabaram de nascer. A marca dura só o tempo da animação: mantê-la
     faria a linha renascer a cada re-render da lista. */
  const [nascendoIds, setNascendoIds] = useState(() => new Set());
  const marcarNascimento = useCallback((id) => {
    const chave = String(id);
    setNascendoIds((prev) => new Set(prev).add(chave));
    setTimeout(() => {
      setNascendoIds((prev) => {
        if (!prev.has(chave)) return prev;
        const proximo = new Set(prev);
        proximo.delete(chave);
        return proximo;
      });
    }, 600);
  }, []);

  /* Toda linha NOVA que aparece no topo depois do primeiro carregamento nasce
     com a animação — não só a duplicada. É o mesmo evento do ponto de vista de
     quem olha: "apareceu uma que não estava aí". */
  const idsConhecidosRef = useRef(null);
  const assinaturaDoFiltroRef = useRef(null);
  useEffect(() => {
    /* A assinatura do FILTRO decide se isto é "linha nova" ou "consulta nova".
       Sem ela, qualquer troca de período, busca ou categoria trocava a lista
       inteira por outra sem interseção de ids — e as vinte linhas nasciam de
       uma vez, cada uma com 550 ms de altura animada e um `setTimeout`. Pior:
       isso disparava no próprio caminho novo desta entrega, quando clicar em
       "N a pagar" aplica o filtro. */
    const assinatura = JSON.stringify(transactionsFilters);
    const trocouDeConsulta = assinaturaDoFiltroRef.current !== assinatura;
    assinaturaDoFiltroRef.current = assinatura;

    /* A assinatura muda um render ANTES de os dados dela chegarem — o hook
       segura a lista antiga enquanto busca. Guardar os ids agora carimbaria a
       lista VELHA como conhecida sob a assinatura NOVA; quando a resposta
       chegasse, a assinatura já bateria, nenhum id da página nova estaria no
       conjunto anterior, e as vinte linhas nasceriam de uma vez — que é
       exatamente o que esta guarda existe para impedir.

       Por isso trocar de consulta ESQUECE os ids em vez de regravá-los, e nada
       é comparado enquanto a resposta está em voo. */
    if (trocouDeConsulta) {
      idsConhecidosRef.current = null;
      return;
    }
    if (listRefiltering) return;

    const atuais = new Set(txList.map((t) => String(t.id)));
    const antes = idsConhecidosRef.current;
    idsConhecidosRef.current = atuais;

    // Primeira lista deste recorte não é nascimento: é o ponto de partida.
    if (!antes) return;
    for (const id of atuais) if (!antes.has(id)) marcarNascimento(id);
  }, [txList, transactionsFilters, listRefiltering, marcarNascimento]);

  /* O sheet cobre a tela, mas o botão que o abriu continua no fluxo de Tab por
     trás do backdrop: sem prender, quem navega por teclado tabula para fora,
     alcança controles que não vê e age neles às cegas. E ao fechar, o foco
     volta para o gatilho em vez de recomeçar do topo do documento. */
  useFocusTrap(sheetRef, isMobile && filtersOpen && !sheetClosing);

  /* O modal de edição é uma ROTA (`/transactions/{-$transactionId}`), então a
     volta dele é uma mudança de caminho — que é o sinal mais confiável que esta
     página tem. Watch de estado do modal não serve: ele vive no App. */
  const caminhoAtual = useRouterState({ select: (st) => st.location.pathname });
  /* O painel de transação chega por DOIS caminhos e os dois têm de desligar os
     atalhos da lista: editar é um segmento de rota
     (`/transactions/{-$transactionId}`), mas CRIAR é um search param
     (`?fc_modal=...`). Olhando só o pathname, a página continuava atalhável
     atrás do drawer aberto — e como ele foca a própria casca (um `div`, não um
     campo), nenhuma guarda de "está num input" pegava isso: com o drawer na
     tela, `R` recarregava a lista por baixo dele. */
  const buscaDaRota = useRouterState({ select: (st) => st.location.search });
  const emModalDeTransacao =
    /\/transactions\/[^/]+/.test(caminhoAtual) ||
    /(^|[?&])fc_modal=/.test(
      typeof buscaDaRota === "string" ? buscaDaRota : new URLSearchParams(
        Object.entries(buscaDaRota || {}).filter(([, v]) => v != null)
          .map(([k, v]) => [k, String(v)]),
      ).toString(),
    );
  useEffect(() => {
    const id = editandoDeRef.current;
    if (!id) return;
    if (emModalDeTransacao) return; // ainda no modal
    editandoDeRef.current = null;
    const linha = document.querySelector(`[data-tx-row="${id}"]`);
    if (!linha) return;
    setRovingId(id);
    linha.focus();
    linha.scrollIntoView({ block: "nearest" });
    /* O mesmo flash que a lista já usa ao liquidar: quem volta de um modal
       precisa de uma marca dizendo "você estava aqui". */
    setSettledFlashId(id);
    setTimeout(() => setSettledFlashId((cur) => (cur === id ? null : cur)), 900);
  }, [caminhoAtual, emModalDeTransacao]);
  const leaveTimers = useRef([]);

  useEffect(
    () => () => {
      leaveTimers.current.forEach(clearTimeout);
      leaveTimers.current = [];
    },
    [],
  );

  const startRowLeave = useCallback(
    (id) => {
      setLeavingIds((prev) => new Set(prev).add(id));
      const t = setTimeout(() => {
        setLeavingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        onTransactionsInvalidate?.();
      }, ROW_LEAVE_MS);
      leaveTimers.current.push(t);
    },
    [onTransactionsInvalidate],
  );

  const flashSettled = useCallback((id) => {
    setSettledFlashId(id);
    const t = setTimeout(() => setSettledFlashId((cur) => (cur === id ? null : cur)), 900);
    leaveTimers.current.push(t);
  }, []);

  /**
   * Desfazer a liquidação anunciada na torrada.
   *
   * Reaplica o inverso pela API (não é um rollback local): o saldo da conta só
   * conta `status='paid'`, então um desfazer que mexesse só na tela deixaria a
   * lista e o saldo contando coisas diferentes.
   */
  const undoLastAction = useCallback(async () => {
    if (!undoToast) return;
    if (undoToast.conversion) { conversion.undo(undoToast); return; }
    const { id, revert } = undoToast;
    setUndoToast(null);
    try {
      if (shouldUseRealData) {
        await transactionsData.setTransactionSettled(id, !revert);
        onTransactionsInvalidate?.();
      } else {
        setMockTxList((cur) => cur.map((t) => (t.id === id ? { ...t, settled: !revert } : t)));
      }
      flashSettled(id);
    } catch (e) {
      setSettleError(e?.message || "Não foi possível desfazer.");
    }
  }, [undoToast, shouldUseRealData, transactionsData, onTransactionsInvalidate, flashSettled, conversion]);

  const quickActionsRef = useRef(null);

  /* Executa a resposta da pergunta in-place. Mesmos caminhos das ações do
     desktop — a diferença é ONDE se pergunta, não o que acontece depois. */
  const [confirmInlineBusy, setConfirmInlineBusy] = useState(false);
  const responderConfirmInline = useCallback(async (pedido) => {
    if (!pedido || confirmInlineBusy) return;
    setConfirmInlineBusy(true);
    try {
      if (pedido.kind === "delete") {
        setExcluindoId(pedido.tx.id);
        if (shouldUseRealData) {
          await transactionsData.removeTransaction(pedido.tx.id);
          /* Parcela de dívida: a dívida mostra a parcela “a confirmar”; quem a exibe refaz a leitura. */
          if (isDebtInstallment(pedido.tx)) notifyDebtChanged(organizationId, pedido.tx.debtLink.debt_id);
        } else {
          setMockTxList((cur) => cur.filter((t) => t.id !== pedido.tx.id));
        }
        setConfirmInline(null);
        setSelected((cur) => (cur && cur.id === pedido.tx.id ? null : cur));
        startRowLeave(pedido.tx.id);
      } else {
        setConfirmInline(null);
        await quickActionsRef.current?.onSettleConfirmado(pedido.tx);
      }
    } catch (e) {
      setSettleError(e?.message || "Não foi possível concluir a ação.");
    } finally {
      setExcluindoId(null);
      setConfirmInlineBusy(false);
    }
  }, [confirmInlineBusy, shouldUseRealData, transactionsData, startRowLeave, organizationId]);

  const quickActions = useMemo(() => ({
    /* Marca a origem ANTES de navegar: é ela que traz o foco de volta ao
       fechar o modal. Vale para o ✎ da linha e para a tecla E — os dois passam
       por aqui, e sem a marca o foco ficava no `body` depois de editar, que é
       justamente o caminho que o painel de atalhos anuncia. */
    onEdit: (tx) => {
      editandoDeRef.current = String(tx.id);
      if (onEditTx) onEditTx(tx);
    },
    // Só existe quando o consumidor sabe duplicar. Um botão que não faz nada
    // é pior que um botão ausente.
    onDuplicate: onDuplicateTx ? (tx) => onDuplicateTx(tx) : null,
    /* No DESKTOP a pergunta vai num modal. Abrir a sanfona só para perguntar
       move a lista inteira sob o cursor e esconde a resposta atrás de uma
       animação de expansão — e a linha tem 48 px, onde a pergunta não cabe.
       No toque continua na sanfona, que já está aberta e já é o foco da tela:
       um modal ali seria uma camada a mais para ler e para sair. */
    onDelete: (tx) => {
      if (isMobile) { setSelected(tx); setConfirmInline({ kind: "delete", tx }); return; }
      setConfirmAcao({ kind: "delete", tx });
    },
    /* Liquidar TAMBÉM pergunta no desktop. Ela muda o saldo — o mesmo tipo de
       consequência que a exclusão —, e a diferença é só que esta é reversível,
       o que o próprio modal diz. Executar direto deixava a ação mais frequente
       da tela sem nenhuma rede.
       No toque continua direto: lá a ação já exige o gesto deliberado de abrir
       a sanfona ou arrastar a linha, que é a confirmação. */
    onSettle: (tx) => {
      if (isMobile) {
        setSelected(tx);
        setConfirmInline({ kind: tx.settled ? "unsettle" : "settle", tx });
        return;
      }
      setConfirmAcao({ kind: tx.settled ? "unsettle" : "settle", tx });
    },
    onSettleConfirmado: async (tx) => {
      if (settlingId) return;
      setSettleError("");
      setSettlingId(tx.id);
      try {
        const next = !tx.settled;
        if (shouldUseRealData) {
          await transactionsData.setTransactionSettled(tx.id, next);
          /* A revalidação vem DEPOIS de decidir a saída, e só quando a linha
             fica. Invalidar aqui derrubava a linha na resposta — cortando o
             colapso que o §09 existe para mostrar — e ainda cobrava DUAS
             viagens por liquidação, porque `startRowLeave` revalida de novo ao
             fim da animação. É o mesmo desenho da exclusão: muda local,
             colapsa, e só então revalida. */
        } else {
          setMockTxList((cur) => cur.map((t) => (t.id === tx.id ? { ...t, settled: next } : t)));
        }
        /* §09: com o eixo de situação filtrado, liquidar EXPULSA a linha do
           recorte — ela deixa de casar com a pergunta que está na tela. Sem
           dizer isso, a transação que a pessoa acabou de pagar simplesmente
           some, e o único palpite disponível é que algo deu errado.

           A saída é a mesma da exclusão (colapso de altura), porque o evento é
           o mesmo do ponto de vista de quem olha: "sumiu". O que muda é a
           frase — e o botão "Ver", que desfaz o RECORTE, não a liquidação. */
        const saiuDoFiltro =
          (next && filter.settlement === "a-pagar") ||
          (!next && filter.settlement === "pagas");
        if (saiuDoFiltro) {
          // `startRowLeave` revalida sozinho ao terminar o colapso.
          startRowLeave(tx.id);
        } else {
          flashSettled(tx.id);
          if (shouldUseRealData && onTransactionsInvalidate) onTransactionsInvalidate();
        }

        // Liquidar é reversível pela própria API (`unsettle`), então o desfazer
        // é honesto aqui. Excluir não tem volta no backend — por isso ele
        // continua atrás da confirmação, e não ganha torrada de desfazer.
        setUndoToast({
          id: tx.id,
          label: next ? settlementCopy(tx.type).settledToast(tx.desc) : settlementCopy(tx.type).undoneToast(tx.desc),
          nota: saiuDoFiltro
            ? `Saiu do filtro "${next ? "A pagar" : "Pagas"}"`
            : null,
          revert: next,
        });
      } catch (e) {
        // O erro só é renderizado dentro da sanfona. Usando o ✓ da linha sem
        // abrir nada, a falha ficava invisível — indistinguível de um no-op — e
        // a string sobrevivia no nível da página, aparecendo depois colada numa
        // transação sem relação. Abrir a linha põe o erro no contexto certo.
        setSettleError(e?.message || "Não foi possível atualizar o pagamento.");
        setSelected(tx);
      } finally {
        setSettlingId(null);
      }
    },
    /* `isMobile` É dependência: `onDelete` e `onSettle` se ramificam nele.
       Sem ele aqui, cruzar os 768 px sem tocar em nenhuma outra dep mantinha o
       ramo velho — num desktop recém-redimensionado o 🗑 abria a confirmação da
       sanfona em vez do modal, e o ✓ liquidava SEM perguntar. */
  }), [onEditTx, onDuplicateTx, settlingId, shouldUseRealData, transactionsData,
      onTransactionsInvalidate, flashSettled, filter.settlement, startRowLeave, isMobile]);
  quickActionsRef.current = quickActions;


  /* Os atalhos usam os MESMOS caminhos das ações rápidas — nenhuma segunda
     implementação de liquidar/excluir, que é onde as duas divergiriam. */
  useTransactionsKeyboard({
    containerRef: listScrollRef,
    /* O modal de edição é uma ROTA e a página segue montada por baixo dele
       (é o que faz a sanfona sobreviver). Sem esta guarda, "/" mandava o foco
       para a busca ATRÁS do modal, "f" abria a dock por trás e ↑↓ arrancavam o
       foco de dentro do modal para a lista. */
    enabled: !isMobile && !confirmAcao && !ajudaAberta && !emModalDeTransacao,
    onFocusSearch: () => buscaRef.current?.focus(),
    onReload: recarregarLista,
    /* Um estado só: a dock é a mesma em todo desktop. Enquanto o compacto tinha
       o seu próprio (`compactDesktopFiltersOpen`), esse estado alimentava a
       faixa antiga — e a tecla abria um painel deprecado de um lado e a dock do
       outro. */
    onToggleFilters: () => setWideDesktopFiltersOpen((v) => !v),
    onHelp: () => setAjudaAberta(true),
    getTransaction: (id) => txList.find((t) => String(t.id) === String(id)) || null,
    onSettle: (tx) => quickActions.onSettle(tx),
    onEdit: (tx) => quickActions.onEdit(tx),
    onDuplicate: (tx) => quickActions.onDuplicate?.(tx),
    onDelete: (tx) => quickActions.onDelete(tx),
    onRovingChange: setRovingId,
  });


  /* Agrupar por data só faz sentido ordenado por data: por valor ou categoria
     cada "grupo" vira um item só, o pior dos dois mundos. */
  const canGroup = groupingAllowed(filter.sort?.[0]?.field ?? filter.sort?.field);
  const isGrouped = listPrefs.grouped && canGroup;
  const listRowHeight = densityRowHeight(listPrefs.density, isMobile);

  /* Densidade e agrupamento: mudam COMO a lista aparece, não QUAIS transações
     aparecem (isso é o painel de filtros). No artefato eles moram na ponta
     direita da barra de comando, ao lado da ordenação — junto do resto do que
     controla a apresentação, em vez de soltos na linha do título. */
  /* AS QUATRO FAIXAS DA BARRA DE COMANDO (§33 do artefato).
   *
   * A barra guarda três naturezas que não podem competir como iguais:
   *   ① sem outro caminho — busca e ＋ Filtros. Ficam sempre; o RÓTULO é que
   *     é negociável.
   *   ② estado, não controle — os chips do que está filtrando. Respondem "o
   *     que estou vendo?", e o contador do botão já responde isso em
   *     miniatura: tirá-los perde detalhe, não capacidade.
   *   ③ preferência de sessão — densidade, agrupamento, ajuda. Ajusta-se uma
   *     vez; nenhuma muda QUAIS transações aparecem.
   *
   * Daí a ordem de sacrifício: preferências → chips → rótulos → largura extra
   * da busca → nada mais. O último degrau é o que faz a barra ESPECIALIZAR em
   * vez de encolher: no estreito ela vira uma busca larga mais uma fileira de
   * glifos. Medido em 1024 com os rótulos fora, a busca fica com 587 px contra
   * os 210 a que a versão anterior a condenava — e isso é o certo, não um
   * consolo: quanto menor a tela, mais a busca é o caminho barato de estreitar
   * uma lista.
   */
  const faixaDaBarra = useMemo(() => {
    if (viewportWidth >= 1600) {
      return { chips: 3, rotuloDaView: true, rotuloDosBotoes: true, utilitariosSoltos: true };
    }
    if (viewportWidth >= 1366) {
      return { chips: 2, rotuloDaView: false, rotuloDosBotoes: true, utilitariosSoltos: false };
    }
    if (viewportWidth >= DESKTOP_FILTERS_EXPAND_BREAKPOINT) {
      return { chips: 1, rotuloDaView: false, rotuloDosBotoes: true, utilitariosSoltos: false };
    }
    return { chips: 0, rotuloDaView: false, rotuloDosBotoes: false, utilitariosSoltos: false };
  }, [viewportWidth]);

  /* O menu FECHA quando deixa de ser renderizado. Acima de 1600 os utilitários
     voltam soltos e o "⋯" some — mas o estado ficava `true`, então voltar para
     baixo de 1600 reabria o menu sem clique nenhum.
     Mora AQUI, e não junto do `useState`, porque depende de `faixaDaBarra`:
     declarado antes dela, o efeito estourava `Cannot access 'faixaDaBarra'
     before initialization` — e derrubava a página inteira, não só o menu. */
  useEffect(() => {
    if (faixaDaBarra.utilitariosSoltos) setMenuExibicaoAberto(false);
  }, [faixaDaBarra.utilitariosSoltos]);

  /* O "⋯" é chamado de "Exibição da lista", não "Mais": um ícone genérico com
     rótulo genérico é adivinhação — e este grupo tem um assunto só. */
  const menuDeExibicao = (
    <div style={{ position: "relative", flex: "none" }} ref={menuExibicaoRef}>
      <button
        type="button"
        onClick={() => setMenuExibicaoAberto((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={menuExibicaoAberto}
        aria-label="Exibição da lista"
        title="Exibição da lista"
        style={{ ...G, flex: "none", width: 32, height: 32, borderRadius: 9, cursor: "pointer",
          border: `1px solid ${menuExibicaoAberto ? T.ink : T.border}`,
          background: menuExibicaoAberto ? T.bg : T.surface, color: T.inkMid,
          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>
        ⋯
      </button>
      {menuExibicaoAberto && (
        <div role="menu"
          style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 30,
            width: 230, background: T.surface, border: `1px solid ${T.border}`,
            borderRadius: 12, boxShadow: "0 14px 40px rgba(0,0,0,.16)", padding: 6,
            display: "flex", flexDirection: "column", gap: 2 }}>
          {/* 11 e não 10,5: o piso do app (WCAG, #86). O rótulo é caixa alta com
              `letterSpacing`, então meio pixel a mais não muda a linha. */}
          <div style={{ ...G, fontFamily: "'Geist Mono',monospace", fontSize: 11,
            letterSpacing: "0.09em", textTransform: "uppercase", color: T.inkGhost,
            padding: "7px 9px 3px" }}>Densidade</div>
          <div style={{ display: "flex", gap: 4, padding: "0 4px 5px" }}>
            {Object.entries(DENSITIES).map(([key, d]) => (
              /* `menuitemradio`, não `button` solto: leitores de tela expõem
                 os filhos de um `role="menu"` pelo papel, e sem ele a densidade
                 ficava inalcançável entre 1280 e 1600 — as únicas larguras em
                 que ela mora aqui dentro. */
              <button key={key} type="button" role="menuitemradio"
                onClick={() => setListPrefs({ density: key })}
                aria-checked={listPrefs.density === key}
                aria-pressed={listPrefs.density === key}
                style={{ ...G, flex: 1, height: 30, borderRadius: 8, cursor: "pointer",
                  fontSize: 11, fontWeight: 600, whiteSpace: "nowrap",
                  border: `1px solid ${listPrefs.density === key ? T.ink : T.border}`,
                  background: listPrefs.density === key ? T.ink : T.surface,
                  color: listPrefs.density === key ? "#fff" : T.inkMid }}>
                {d.label}
              </button>
            ))}
          </div>
          <div style={{ height: 1, background: T.border, margin: "3px 4px" }} />
          <button type="button" role="menuitemcheckbox"
            aria-checked={isGrouped}
            disabled={!canGroup}
            onClick={() => setListPrefs({ grouped: !listPrefs.grouped })}
            style={{ ...G, height: 36, borderRadius: 9, display: "flex", alignItems: "center",
              gap: 9, padding: "0 9px", fontSize: 12.5, border: "none", textAlign: "left",
              cursor: canGroup ? "pointer" : "not-allowed", opacity: canGroup ? 1 : 0.45,
              background: isGrouped ? T.blueLight : "none",
              color: isGrouped ? T.blue : T.inkMid }}>
            ▦ Agrupar por data
          </button>
          <button type="button" role="menuitem"
            onClick={() => { setMenuExibicaoAberto(false); setAjudaAberta(true); }}
            style={{ ...G, height: 36, borderRadius: 9, display: "flex", alignItems: "center",
              gap: 9, padding: "0 9px", fontSize: 12.5, border: "none", textAlign: "left",
              cursor: "pointer", background: "none", color: T.inkMid }}>
            ? Atalhos de teclado
          </button>
        </div>
      )}
    </div>
  );

  /* Recarregar fica FORA do menu em toda largura: custa 32 px e é a única ação
     de recuperação da tela — enterrá-la sob um clique a mais é o oposto do que
     ela serve. Densidade, agrupamento e ajuda entram no "⋯" abaixo de 1600. */
  const listPrefsButtons = (
    <>
          {faixaDaBarra.utilitariosSoltos && <TransactionsListDisplayControls
            density={listPrefs.density} grouped={isGrouped} canGroup={canGroup}
            onDensityChange={(density) => setListPrefs({ density })}
            onGroupChange={() => setListPrefs({ grouped: !listPrefs.grouped })} />}
          {/* Recarregar por ÚLTIMO, encostado no "?", e não entre os outros
              dois. Densidade e agrupamento mudam COMO a lista se apresenta e
              leem como um par; recarregar não muda apresentação nenhuma, e no
              meio deles quebrava o par e se lia como um terceiro ajuste de
              exibição. Ao lado da ajuda ele fica onde moram as ações que não
              são sobre o recorte.
              Mesmo peso visual dos vizinhos, isso continua de propósito: na
              esmagadora maioria das sessões ele nunca é usado, e destacá-lo
              sugeriria que a lista costuma estar errada. */}
          <button
            type="button"
            onClick={recarregarLista}
            disabled={listRefiltering}
            title="Recarregar a lista (R)"
            aria-label="Recarregar a lista"
            style={{ ...G, flex:"none", width:32, height:32, borderRadius:9,
              cursor: listRefiltering ? "default" : "pointer",
              border:`1px solid ${T.border}`, background:T.surface, color:T.inkMid,
              display:"flex", alignItems:"center", justifyContent:"center", padding:0 }}>
            {listRefiltering
              ? <span className="fincla-spin" aria-hidden="true" style={{ width:13, height:13 }} />
              : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <path d="M21 3v6h-6" />
                </svg>
              )}
          </button>
          {!faixaDaBarra.utilitariosSoltos && menuDeExibicao}
    </>
  );

  /* A visualização salva ativa vira o primeiro item da barra, como no
     artefato. Antes ela ocupava uma faixa própria acima, com cards de ~74 px
     que existiam mesmo sem nenhuma view salva — altura cobrada de todo mundo
     por um recurso que poucos usam, e longe dos filtros que ela guarda. */
  const savedViewsChip = (
    <SavedViewsChip
      items={savedViewsProp.items}
      active={savedViewsProp.active}
      dirty={activeSavedViewDirty}
      onActivate={savedViewsProp.onActivate}
      onDelete={savedViewsProp.onDelete}
      onCreate={() => openSaveViewForm("create")}
      onUpdate={() => openSaveViewForm("update")}
      canCreate={canSaveNewView}
      canUpdate={canUpdateSavedView}
      soIcone={!faixaDaBarra.rotuloDaView}
    />
  );

  /* Os chips do que está filtrando, já com o "＋ Filtros" embutido. Abaixo de
     1200 px eles recolhem para o contador do próprio botão: nessa largura não
     cabem sem espremer a busca. */
  /* O "+N" leva à aba "Ativos", abrindo a dock se preciso. É o caminho curto
     entre "há mais filtros do que cabem aqui" e "quero tirar alguns". */
  const abrirAtivos = useCallback(() => {
    setPanelFacet("ativos");
    setWideDesktopFiltersOpen(true);
  }, []);

  const commandBarChips = (
    <TransactionsFilterChips
      facets={allFacets}
      searchActive={Boolean(debouncedSearch)}
      searchLabel={debouncedSearch}
      onOpenFacet={openFacetFromChip}
      onAbrirAtivos={abrirAtivos}
      onClearFacet={clearFacetAndResetPage}
      onClearAll={clearAll}
      /* Sem escada de breakpoints: quem decide é o orçamento medido pela
         própria barra. `maxVisible` continua como piso para quem renderiza os
         chips fora dela (testes, mocks). */
      /* O TETO da faixa: 3 acima de 1600, 2 até 1366, 1 até 1280, nenhum
         abaixo — onde o contador do próprio botão passa a ser a única resposta
         a "quantos filtros estão aplicados". */
      maxVisible={faixaDaBarra.chips}
      filtrosSoIcone={!faixaDaBarra.rotuloDosBotoes}
      chipsBudget={chipsBudget}
      collapsed={viewportWidth < 1200}
      filtersOpen={wideDesktopFiltersOpen}
      onToggleFilters={() => setWideDesktopFiltersOpen((open) => !open)}
    />
  );

  const commandBarChipsCompact = (
    <TransactionsFilterChips
      facets={allFacets}
      searchActive={Boolean(debouncedSearch)}
      searchLabel={debouncedSearch}
      onOpenFacet={openFacetFromChip}
      onAbrirAtivos={abrirAtivos}
      onClearFacet={clearFacetAndResetPage}
      onClearAll={clearAll}
      collapsed
      filtrosSoIcone={!faixaDaBarra.rotuloDosBotoes}
      /* A MESMA dock do desktop largo. Antes este toggle abria
         `compactDesktopFiltersOpen`, e esse estado só alimentava a faixa
         permanente de nove cards — o painel que o redesenho aposentou. O
         resultado é que abaixo de 1280 px (ou de 820 px de altura) "Filtros"
         devolvia a tela antiga, com os nove rótulos "Todas / Todos / Qualquer"
         que os chips já dizem. A dock não é um recurso de tela grande: ela é O
         painel de filtros. */
      filtersOpen={wideDesktopFiltersOpen}
      onToggleFilters={() => setWideDesktopFiltersOpen((open) => !open)}
    />
  );


  /* Quantos lançamentos do filtro ainda não entraram no saldo. Substitui o
     aviso de 16 px que ocupava uma faixa própria para dizer a mesma coisa. */
  /* "N a pagar" do cabeçalho vem do FILTRO INTEIRO quando a API o fornece.
     Contar só as linhas carregadas dava 19 no cabeçalho e 34 nas estatísticas
     logo acima — dois números para a mesma pergunta, na mesma tela. A contagem
     local fica como fallback (mock, ou API antiga sem o campo). */
  const pendingCount = aPagarCount ?? txList.filter((t) => t.settleable && !t.settled).length;

  const listIsEmptyUnderFilters =
    shouldUseRealData && !tagFilterBlocked && !listLoading && !listLoadFailed &&
    filteredCount === 0 && listFiltersActive &&
    // Transferências à vista (extrato de uma conta): a lista NÃO está vazia.
    shownTransferCount === 0;
  const { narrowest } = useNarrowestFilter({
    organizationId,
    filtersByKey: filtersWithoutEach,
    enabled: listIsEmptyUnderFilters,
    labelsByKey: facetLabels,
  });

  const listContent = (
    /* Um card só: o cabeçalho é o TOPO da lista, não um bloco solto acima
       dela. Enquanto estavam separados, o cabeçalho ficava quadrado e o
       primeiro lançamento aparecia arredondado por baixo — dois cantos
       diferentes na mesma junção.
       SEM `overflow:hidden` de propósito: ele criaria um scrollport novo e o
       `position:sticky` do cabeçalho e dos cabeçalhos de dia passaria a se
       ancorar NESTE card em vez de na região rolável — os dois parariam de
       grudar no topo ao rolar. O arredondamento vem de raios explícitos. */
    <div style={{ display:"flex", flexDirection:"column", gap:0,
      background:T.surface, border:`1px solid ${T.border}`, borderRadius:12 }}>
      {/* Chip da conta filtrada, à vista em qualquer largura: chegando de Minhas
          Contas no celular, o filtro só aparecia como "Filtros 1". */}
      {showsAccountChips ? (
        <div data-testid="account-filter-chips" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: "8px 12px 0" }}>
          {effectiveAccountSel.map((id) => {
            const label = anyAccountById[id]?.label || "Conta";
            return (
              <span key={id} style={{ ...G, display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600,
                color: T.ink, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9999, padding: "3px 4px 3px 10px" }}>
                {label}
                <button type="button" aria-label={`Remover filtro de conta ${label}`}
                  onClick={() => { filter.setAccountSel(effectiveAccountSel.filter((x) => x !== id)); setVisible(PAGE_SIZE); }}
                  style={{ ...G, border: "none", background: "none", cursor: "pointer", color: T.inkMid, fontSize: 13, lineHeight: 1, padding: "0 4px" }}>
                  ✕
                </button>
              </span>
            );
          })}
          {reconcileShortcut ? (
            <span style={{ marginLeft: "auto", display: "flex", justifyContent: "flex-end", minWidth: 0, maxWidth: "100%" }}>
              {reconcileShortcut}
            </span>
          ) : null}
        </div>
      ) : null}
      <TransactionsListHeader
        action={!showsAccountChips ? reconcileShortcut : null}
        leading={selectionEnabled ? (
          <RowCheckbox aria-label="Selecionar lançamentos carregados" checked={allLoadedSelected}
            onChange={(e) => setBulkSelected(e.target.checked
              ? [...new Set([...bulkSelected, ...selectableLoadedIds])]
              : bulkSelected.filter((id) => !selectableLoadedSet.has(id)))} />
        ) : null}
        total={filteredCount + debtMovementsCount}
        /* Com recorte de conta, o "de N" seria o total da ORGANIZAÇÃO — outra
           grandeza, que confunde no extrato de uma conta. */
        totalUnfiltered={narrowedByMoreThanPeriod && effectiveAccountSel.length === 0 ? periodTotal.total : null}
        transfers={shownTransferCount}
        pending={filter.settlement === "todas" ? pendingCount : 0}
        sum={canUseRemoteSummary || filtered.length ? listSum : null}
        fmt={fmtResumo}
        loading={tagFilterBlocked || listNeverLoaded}
        statusLabel={
          tagFilterBlocked
            ? "Aguardando filtro de tag"
            : listLoadFailed
              ? "Não foi possível carregar"
              : listLoading
                ? "Carregando…"
                : null
        }
        onPendingClick={(e) => {
          /* A label voa até o botão de filtros antes de sumir. Ela some porque
             com "a pagar" ativo toda linha visível é a pagar e o contador vira
             zero por definição — mas sumir sem transição desorienta: a pessoa
             clica e o que ela clicou evapora. O voo diz que é o mesmo objeto
             mudando de lugar. */
          /* Âncora explícita, não uma lista de seletores: `querySelector` com
             lista devolve o primeiro em ordem de DOCUMENTO, e o grupo
             "Filtros aplicados" — que é ANCESTRAL do botão — casava primeiro
             sempre que havia um chip. O clone voava para o centro da faixa
             inteira (~490 px) em vez de para o botão. */
          const alvo = document.querySelector('[data-fly-target="filtros"]');
          if (e?.currentTarget && alvo) flyToChip(e.currentTarget, alvo);
          filter.setSettlement("a-pagar");
        }}
        /* TX11: com o cartão de resumo recolhido (lista rolada), o ⌄ da soma o traz de volta; senão, a folha de hoje. */
        onSumClick={isMobile ? () => (summaryCardCollapsed
          ? summaryCardRef.current?.scrollIntoView?.({ block: "start" })
          : setStatsExpanded((v) => !v)) : undefined}
        sumOpen={isMobile && statsExpanded}
        historyBusy={historyBusy}
        canUndo={filterHistory.canUndo}
        onUndo={undoFilter}
        undoLabel={filterHistory.undoLabel}
        canRedo={filterHistory.canRedo}
        onRedo={redoFilter}
        redoLabel={filterHistory.redoLabel}
        compact={isMobile}
      />
      {/* Seleção em lote (#281): mesmo contador e mesma barra dos Lançamentos do cartão. */}
      {selectionEnabled && bulkSelectedRows.length > 0 && !shellDrawsSelection ? (
        <div data-testid="bulk-selection-bar" style={{ ...G, display: "flex", alignItems: "center", flexWrap: "wrap", gap: "6px 10px",
          padding: isMobile ? "8px 12px" : "8px 16px", borderBottom: `1px solid ${T.border}`, fontSize: 12, fontWeight: 700 }}>
          <SelectionCount count={bulkSelectedRows.length} />
          <BulkActionsToolbar onClear={() => setBulkSelected([])}>
            {bulkMoveEnabled ? (
              <button type="button" onClick={() => setBulkMoveRows(bulkSelectedRows)} style={bulkButton}>Mover para conta…</button>
            ) : null}
            <button type="button" onClick={openSelectionExport} disabled={!exportFilterParams} style={bulkButton}>Exportar seleção</button>
          </BulkActionsToolbar>
        </div>
      ) : null}
      {transfersHiddenBySort ? (
        <div data-testid="transfers-sort-note" style={{ ...G, fontSize: 11.5, color: T.inkLight, padding: "6px 14px", borderBottom: `1px solid ${T.border}` }}>
          Transferências aparecem na ordenação por data.
        </div>
      ) : null}
      {debtMovementsHiddenBySort ? (
        <div data-testid="debt-movements-sort-note" style={{ ...G, ...TYPE.note, color: T.inkLight, padding: `${SPACE[6]}px ${SPACE[14]}px`, borderBottom: `1px solid ${T.border}` }}>
          Movimentações de dívida aparecem na ordenação por data.
        </div>
      ) : null}
      {debtMovementsFailed ? (
        <div role="alert" data-testid="debt-movements-error"
          style={{ ...G, ...TYPE.note, color: T.ink, padding: `${SPACE[8]}px ${SPACE[14]}px`, borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: SPACE[8], flexWrap: "wrap" }}>
          <span>Não foi possível carregar as movimentações de dívida.</span>
          <button type="button" onClick={() => setDebtMovementsRetry((n) => n + 1)}
            style={{ ...G, ...TYPE.link, border: "none", background: "none", cursor: "pointer", color: T.ink, textDecoration: "underline", padding: 0 }}>
            Tentar de novo
          </button>
        </div>
      ) : null}
      {groups.length === 0 ? (
        // Prioridade 2 (revisão adversarial da PR #96): com a busca em espera
        // (`tagFilterBlocked`), `groups` também dá 0 — mas "Nenhuma transação
        // encontrada" é uma afirmação categórica sobre uma pergunta que a API
        // nem chegou a responder. Mostrar isso (mais "0 resultados" e KPIs em
        // R$ 0,00, ver a faixa de KPI abaixo) é a mesma confusão que a issue
        // original queria eliminar, só que invertida: parece resposta, é
        // pendência. O banner âmbar ao lado não é suficiente — o card
        // principal da lista precisa dizer a verdade também.
        tagFilterBlocked ? (
          <CardEmptyWithCta
            icon="⏳"
            iconSize={28}
            title="Filtro de tag pendente"
            sub={tagFilterStatusMessage(tagFilterStatus)}
            primaryLabel="Limpar filtro de tag"
            onPrimary={() => filter.setTags([])}
          />
        ) : listLoading ? (
          // fincla-frontend#106 — 1ª carga ainda em voo: NÃO usar o componente
          // do "vazio de verdade" antes da resposta chegar, senão a tela
          // afirma "nenhuma transação encontrada" sobre uma busca que nem
          // terminou.
          //
          // E não um texto centralizado: ele deixa a área vazia e depois a
          // enche de uma vez, e o olho perde onde estava. O esqueleto ocupa a
          // MESMA grade das linhas, então quando o dado chega nada muda de
          // lugar — só as barras viram texto.
          <TransactionsSkeleton
            /* Tantas linhas quantas caberiam: menos deixa buraco embaixo,
               mais empurra o rodapé e cria uma rolagem que some sozinha. */
            rows={Math.max(4, Math.min(14, PAGE_SIZE))}
            rowHeight={listRowHeight}
            isMobile={isMobile}
            /* Mesmas larguras das linhas reais: senão o esqueleto deixa de
               cumprir o que promete e tudo desliza de lado quando o dado
               chega. */
            catColPx={catColPx}
            catNaLinhaDeMeta={catNaLinhaDeMeta}
            tagsColPx={tagsColPx}
            leadingGutterPx={selectionGutterPx}
          />
        ) : listLoadFailed ? (
          // 1ª carga falhou (nunca tivemos dados válidos pra este filtro) —
          // distinto do "vazio de verdade": o card diz que a busca falhou,
          // não que não há transações. `transactionsData.error` já aparece
          // no banner do topo da página; aqui é a pista LOCAL, junto da lista.
          <CardEmptyWithCta
            icon="⚠️"
            iconSize={28}
            title="Não foi possível carregar as transações"
            sub={transactionsData.error || "Tente novamente em instantes."}
            /* A saída fica AQUI, junto do problema. Sem ela o único caminho
               era o F5, que também descarta filtro, rolagem e seleção.

               O rótulo NÃO alterna com `listRefiltering`: este card só existe
               quando `hasLoaded` é falso, e `listRefiltering` exige que ele
               seja verdadeiro — os dois nunca coexistem, então o estado
               "Carregando…" aqui seria letra morta. Quem segura o clique
               repetido é a guarda de voo dentro de `recarregarLista`.
               (E `onPrimary: undefined` faria o botão SUMIR, não desabilitar:
               `CardEmptyWithCta` só o renderiza com os dois props presentes.) */
            primaryLabel="Tentar de novo"
            onPrimary={recarregarLista}
          />
        ) : (
          /* Vazio SEMÂNTICO: quando dá para apontar o culpado, o texto nomeia
             o filtro que mais restringe e o botão remove exatamente aquele.
             "Tente ajustar os filtros" deixa a pessoa tentando às cegas qual
             dos seis filtros ativos matou o resultado. */
          narrowest ? (
            <CardEmptyWithCta
              icon="🔍"
              iconSize={28}
              title="Nenhuma transação neste filtro"
              sub={`O filtro “${narrowest.label}” é o que mais restringe: sem ele ${
                narrowest.total === 1 ? "volta 1 transação" : `voltam ${fmtCount(narrowest.total)} transações`
              }.`}
              primaryLabel={`Remover “${narrowest.label}”`}
              onPrimary={() => clearFacetAndResetPage(narrowest.key)}
              secondaryLabel="Limpar filtros"
              onSecondary={clearAll}
            />
          ) : (
          <CardEmptyWithCta
            icon="🔍"
            iconSize={28}
            title={listFiltersActive ? "Nenhuma transação neste filtro" : "Nenhuma transação encontrada"}
            sub="Tente ajustar os filtros ou a busca — ou registre um lançamento novo."
            primaryLabel={listFiltersActive ? "Limpar filtros" : onNewTx ? "+ Nova transação" : undefined}
            onPrimary={listFiltersActive ? clearAll : onNewTx || undefined}
            secondaryLabel={listFiltersActive && onNewTx ? "+ Nova transação" : undefined}
            onSecondary={listFiltersActive && onNewTx ? onNewTx : undefined}
          />
          )
        )
      ) : (
        /* Lista contínua (padrão) ou agrupada por data — a preferência é do
           usuário. Contínua: um card só, linhas separadas por hairline, data em
           coluna. Agrupada: cabeçalho de dia sticky de 24 px (contra os 48 de
           antes) e a coluna de data some, porque o cabeçalho já a carrega. */
        /* Sem borda nem raio próprios: quem os carrega é o card externo, que
           agora inclui o cabeçalho. Repeti-los aqui desenharia uma segunda
           moldura logo abaixo da primeira. */
        <div>
          {groups.map(([date, txs], gi) => (
            <React.Fragment key={date}>
              {isGrouped && (
                <div style={{ display:"flex", alignItems:"center", gap:10,
                  height: DAY_HEADER_HEIGHT, padding:"0 14px",
                  /* Gruda logo ABAIXO do cabeçalho da lista, que também é
                     sticky no mesmo container. O valor vem da constante para
                     não poder divergir da altura real de novo. */
                  position:"sticky",
                  top: isMobile ? LIST_HEADER_HEIGHT_COMPACT : LIST_HEADER_HEIGHT,
                  background:"#F4F6F9", zIndex:2,
                  borderTop: gi > 0 ? `1px solid ${T.border}` : "none",
                  borderBottom:`1px solid ${T.border}` }}>
                  <div style={{ ...G, fontSize:11, fontWeight:700, color:T.inkMid,
                  }}>{fmtDateLabel(date)}</div>
                  <div style={{ flex:1 }}/>
                  <div style={{ ...G, fontFamily:"'Geist Mono',monospace", fontSize:11,
                    color: (() => { const f = subtotaisDoDia(txs, summaryCurrency); return f.length > 1 ? T.inkMid : (f[0]?.total ?? 0) >= 0 ? T.green : T.red; })(), fontWeight:700 }}>
                    {subtotaisDoDia(txs, summaryCurrency).map(fmtSubtotal).join(" · ") || fmtSubtotal({ moeda: summaryCurrency, total: 0 })}
                  </div>
                </div>
              )}
              {txs.map((tx, i) => (
                <div key={tx.id}
                  className={[
                    /* Só o que mexe em ALTURA fica no wrapper — colapso e
                       abertura empurram as linhas vizinhas, e é o wrapper que
                       ocupa o lugar na lista.
                       Cor NÃO vem para cá: a linha filha tem `background`
                       opaco e pinta por cima de qualquer fundo ou sombra do
                       pai. Foi assim que a varredura verde e o vermelho da
                       saída ficaram invisíveis mesmo com o CSS aplicado — eu
                       conferi que a regra existia, não que ela aparecia. */
                    leavingIds.has(tx.id) ? "fincla-tx-leave" : "",
                    nascendoIds.has(String(tx.id)) ? "fincla-tx-born" : "",
                  ].filter(Boolean).join(" ")}
                  style={{
                  borderBottom: (gi === groups.length - 1 && i === txs.length - 1 && selected?.id !== tx.id)
                    ? "none" : `1px solid ${T.border}` }}>
                  <div style={{ display: "flex", alignItems: "center" }}>
                  {selectionEnabled ? (
                    <span data-testid="row-selection-gutter"
                      /* O pulso de "liquidado" e o tom da linha aberta cobrem também a
                         coluna da caixa (a saída já anima o item inteiro). */
                      className={settledFlashId === tx.id ? "fincla-tx-settled" : undefined}
                      style={{ flex: "none", width: selectionGutterPx, alignSelf: "stretch", display: "grid", placeItems: "center",
                        background: selected?.id === tx.id ? `${catColor(tx.cat, tx.categorySystemKey, tx.categoryColor)}08` : "transparent" }}>
                      {isLedgerOnlyRow(tx) ? null : (
                        <RowCheckbox aria-label={`Selecionar ${tx.desc}`} checked={bulkSelectedSet.has(String(tx.id))}
                          onChange={() => toggleBulk(String(tx.id))} />
                      )}
                    </span>
                  ) : null}
                  <div style={{ flex: 1, minWidth: 0 }}>
                  <TxRow
                    tx={tx}
                    displayTx={rowViewOf(tx)}
                    isMobile={isMobile}
                    isSelected={selected?.id === tx.id}
                    onSelect={handleSelectTx}
                    coveringAnchor={anchorCovering(tx, balanceAnchors)}
                    rowHeight={listRowHeight}
                    showDate={!isGrouped}
                    dateLabel={rotuloDeData(tx.date, orgToday)}
                    /* Transferência (extrato de uma conta) não é transação: sem
                       editar/excluir/liquidar/duplicar — o toque só mostra o detalhe. */
                    quickActions={isLedgerOnlyRow(tx) ? null : quickActions}
                    onFilterByCategory={isLedgerOnlyRow(tx) ? undefined : filterByCategoryFromRow}
                    onFilterByTag={isLedgerOnlyRow(tx) ? undefined : filterByTagFromRow}
                    swipe={isMobile && !isLedgerOnlyRow(tx) ? swipeActions : null}
                    onOpenDebt={openDebt}
                    flash={settledFlashId === tx.id}
                    busy={rowBusyId != null && String(rowBusyId) === String(tx.id)}
                    /* A LISTA medida, não a viewport — a mesma régua de
                       `showActionLabels`. Com a dock aberta em 1600 a lista cai
                       para 620 px, e um `wide` de viewport ainda reservava
                       76 px para o rótulo da situação e um teto de 420 para a
                       descrição: a linha prometia largura que não tinha, e a
                       descrição (a única coluna que encolhe até zero) pagava. */
                    wide={!isMobile && larguraDasLinhas >= 1300}
                    tagsColPx={tagsColPx}
                    catColPx={catColPx}
                    catNaLinhaDeMeta={catNaLinhaDeMeta}
                    tagsAtivas={filter.tags}
                    isRovingStop={rovingStopId === String(tx.id)}
                    leaving={leavingIds.has(tx.id)}
                    born={nascendoIds.has(String(tx.id))}
                    /* 1000 px de LISTA — não de viewport. Abaixo disso o vão
                       não comporta o botão aberto e ele invadiria a descrição.
                       Enquanto a medição não chega (primeiro render), cai no
                       limiar de viewport, que erra só para menos. */
                    showActionLabels={
                      !isMobile && larguraDasLinhas >= 1000
                    }
                    xwide={!isMobile && larguraDasLinhas >= 1800}
                  />
                  </div>
                  </div>
                  {/* Sanfona: o detalhe nasce ONDE O OLHO JÁ ESTÁ, em vez de
                      numa coluna de 320 px que, em 1366×768, sobrava com 32 px
                      de área rolável — sem os botões Editar e Excluir à vista.
                      Mesmo padrão dos itens de fatura em Cartões. */}
                  {selected?.id === tx.id && isMobile && tx.kind === "debtMovement" && (
                    /* Celular: a movimentação abre numa folha de baixo, não na sanfona (TX19). */
                    <BottomSheet native title={movementTitle(tx.movement)} onClose={() => setSelected(null)} trapFocus>
                      {/* O título já é o da folha; o detalhe não o repete. */}
                      <DebtMovementDetail movement={tx.movement} isMobile hideTitle onOpenDebt={openDebt} />
                    </BottomSheet>
                  )}
                  {selected?.id === tx.id && !(isMobile && tx.kind === "debtMovement") && (
                    <div
                      ref={revealAccordion}
                      role="region"
                      aria-label={`Detalhes de ${tx.desc}`}
                      style={{ background:"#FAFBFF", boxShadow:`inset 3px 0 0 ${T.blue}`,
                        borderTop:`1px solid ${T.border}`,
                        animation:"fadeInDown 0.18s ease" }}>
                      <DetailPanel
                        inline
                        tx={tx}
                        onClose={() => setSelected(null)}
                        onEditTx={onEditTx}
                        onEditRequested={(editedTx) => { editandoDeRef.current = String(editedTx.id); }}
                        pedirConfirmacao={(kind, alvo) => {
                          if (isMobile) return false;
                          setConfirmAcao({ kind, tx: alvo });
                          return true;
                        }}
                        setSelected={setSelected}
                        shouldUseRealData={shouldUseRealData}
                        transactionsData={transactionsData}
                        setMockTxList={setMockTxList}
                        onTransactionsInvalidate={onTransactionsInvalidate}
                        confirmInline={confirmInline}
                        setConfirmInline={setConfirmInline}
                        confirmInlineBusy={confirmInlineBusy}
                        onConfirmInline={responderConfirmInline}
                        onOpenDebt={openDebt}
                        organizationId={organizationId}
                        conversion={conversion}
                        onRowLeave={startRowLeave}
                        onDuplicateTx={onDuplicateTx}
                        onFilterByCategory={filterByCategoryFromRow}
                        isMobileDetail={isMobile}
                        settlingId={settlingId}
                        settleError={settleError}
                        accounts={orgAccounts}
                      />
                    </div>
                  )}
                </div>
              ))}
            </React.Fragment>
          ))}
        </div>
      )}
      {/* Paginação infinita: sentinel + feedback (carregamento ao chegar ao fim da lista).
          `data-testid` só pra prova de teste (fincla-frontend#109 rodada 4,
          achado 1, CRÍTICO): a garantia central da correção é que este nó
          SOME do DOM assim que `pageError` liga — é isso que impede o
          `IntersectionObserver` de ser recriado/observado de novo e alimentar
          a tempestade de requisições. */}
      {hasMore && (
        <div
          ref={loadMoreSentinelRef}
          data-testid="load-more-sentinel"
          style={{ height:1, marginTop:8, flexShrink:0 }}
          aria-hidden
        />
      )}
      {hasMore && shouldUseRealData && transactionsData.isLoading && (
        <div style={{ ...G, textAlign:"center", fontSize:12, color:T.inkLight, padding:"10px 0 4px" }}>
          Carregando mais…
        </div>
      )}
      {/* fincla-frontend#109 rodada 4, achado 2: `pageError` nunca era
          consumido em lugar nenhum — a falha ficava muda, a lista truncada
          com CARA de completa (sem sentinela, sem "Carregando mais…", sem
          nada). Fora de `hasMore` de propósito: precisa aparecer mesmo com
          a sentinela escondida (achado 1). */}
      {shouldUseRealData && transactionsData.pageError && (
        <div style={{ ...G, display:"flex", alignItems:"center", justifyContent:"center", gap:8,
          textAlign:"center", fontSize:12, color:T.inkLight, padding:"10px 0 4px" }}>
          <span>Não foi possível carregar mais transações.</span>
          <button type="button" onClick={retryLoadMore}
            style={{ ...G, background:"none", border:"none", padding:0, fontSize:12,
              fontWeight:700, color:T.blue, cursor:"pointer", textDecoration:"underline" }}>
            Tentar novamente
          </button>
        </div>
      )}
      {/* O fim de uma lista que veio em páginas precisa ser dito: sem isto, uma
          lista que parou por limite e uma que acabou têm a mesma cara. */}
      {shouldUseRealData && transactionsData.hasLoaded && !transactionsData.hasMore
        && !transactionsData.pageError && !transactionsData.error
        && transactionsData.transactions.length > PAGE_SIZE && (
        <div style={{ ...G, textAlign:"center", fontSize:12, color:T.inkLight, padding:"10px 0 4px" }}>
          Fim da lista
        </div>
      )}
    </div>
  );

  // ── Bottom sheet drag & snap ─────────────────────────────────────
  // Rule: DOM direct for 60fps drag. React state only for layout snaps + close.

  const onSheetClose = () => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    setSheetClosing(true);
    // Wait for CSS exit animation (sheetDown) then unmount
    setTimeout(() => {
      setFiltersOpen(false);
      setSheetClosing(false);
      // Volta ao PADRÃO — que agora é cheio — e não a 72%: senão a próxima
      // abertura viria menor do que a pessoa acabou de usar.
      setSnapFull(true);
      snapFullRef.current  = true;
      isClosingRef.current = false;
    }, 420);
  };

  const onSheetTouchStart = (e) => {
    const el = sheetRef.current;
    if (!el) return;
    const startY = e.touches[0].clientY;
    const startT = Date.now();
    let lastDelta = 0;

    const onMove = (ev) => {
      const delta = ev.touches[0].clientY - startY;
      lastDelta = delta;
      if (delta < 0) {
        // ── Drag UP ──────────────────────────────────────────────
        if (!snapFullRef.current && delta < -52) {
          // Expand to fullscreen — update ref first, then state
          snapFullRef.current = true;
          setSnapFull(true);
          el.style.transform = '';
          cleanup();
        } else if (snapFullRef.current) {
          // Rubber-band at top
          el.style.transform = `translateY(${delta / 3}px)`;
        }
      } else {
        // ── Drag DOWN ────────────────────────────────────────────
        if (snapFullRef.current && delta > 64) {
          // Collapse from fullscreen to default snap
          snapFullRef.current = false;
          setSnapFull(false);
          el.style.transform = '';
          cleanup();
        } else {
          // Live follow finger (dismiss gesture or rubber-band from full)
          const resistance = snapFullRef.current ? 0.3 : 1;
          el.style.transform = `translateY(${Math.max(0, delta * resistance)}px)`;
        }
      }
    };

    const onEnd = () => {
      const elapsed  = Date.now() - startT;
      const velocity = lastDelta / Math.max(elapsed, 1); // px/ms
      const sheetH   = el.offsetHeight || 400;
      if (!snapFullRef.current && (velocity > 0.45 || lastDelta > sheetH * 0.30)) {
        // Dismiss — animate sheet off screen, then close
        el.style.transition = 'transform 0.38s cubic-bezier(0.32,0.72,0,1)';
        el.style.transform  = 'translateY(105%)';
        setTimeout(() => {
          el.style.transform  = '';
          el.style.transition = '';
          onSheetClose();
        }, 380);
      } else {
        // Snap back with spring
        el.style.transition = 'transform 0.4s cubic-bezier(0.32,0.72,0,1)';
        el.style.transform  = 'translateY(0)';
        setTimeout(() => { el.style.transition = ''; }, 400);
      }
      cleanup();
    };

    const cleanup = () => {
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend',  onEnd);
    };

    document.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend',  onEnd);
  };


  // Celular com o topo nativo (final-decisoes 12): a linha do título sobe junto com a lista e some por baixo da barra
  // compacta, e o "⋯" da página passa para a barra quando ela aparece (a barra o cobriria).
  const nativeTop = useHasMobileChrome() && isMobile;
  useEffect(() => {
    const list = nativeTop ? listScrollRef.current : null;
    const row = titleRowRef.current;
    if (!list || !row) return undefined;
    const slide = () => {
      const s = Math.min(list.scrollTop, TITLE_SLIDE_PX);
      row.style.transform = `translateY(${-s}px)`;
      row.style.marginBottom = `${-Math.min(s, TITLE_COLLAPSE_PX)}px`;
    };
    list.addEventListener("scroll", slide, { passive: true });
    slide();
    // Deixou de ser celular (ou a lista trocou): o ouvinte sai e o título volta ao lugar, para não subir no computador
    // nem entrar um 2º ouvinte na volta.
    return () => {
      list.removeEventListener("scroll", slide);
      row.style.transform = "";
      row.style.marginBottom = "";
    };
  });
  useMobileMenu(nativeTop ? [
    ...(canGroup ? [{ key: "group", label: isGrouped ? "Desfazer agrupamento por data" : "Agrupar por data", onRun: () => setListPrefs({ grouped: !listPrefs.grouped }) }] : []),
    ...(canExport ? [{ key: "export", label: "Exportar", onRun: () => setExportOpen(true) }] : []),
    ...(reconcileShortcutOn ? [{ key: "reconcile", label: "Conciliar extrato…", onRun: onMobileReconcileItem }] : []),
  ] : null);

  return (
    /* No mobile a raiz OCUPA a altura que o shell deu e pode encolher, em vez
       de crescer com a lista. É o que torna a tela autocontida: a barra de
       comando e o botão de filtros ficam sempre à vista, e quem rola é a
       lista. No desktop a altura já vinha travada por `calc`. */
    <div style={{ display:"flex", flexDirection:"column", gap:14,
      ...(isMobile ? { flex:1, minHeight:0 } : { height: lockedScreenHeight(DESKTOP_CHROME_HEIGHT) }) }}>
      {shouldUseRealData && transactionsData.error && (
        <div style={{ ...G, fontSize:13, color:T.red, background:T.redLight, border:`1px solid ${T.red}22`, borderRadius:12, padding:"12px 14px" }}>
          {transactionsData.error}
        </div>
      )}
      {/* G3-P-01: a atualização em segundo plano falhou. A lista continua a
          que estava e a rolagem segue — por isso é um aviso discreto, não a
          faixa vermelha de erro. */}
      {shouldUseRealData && transactionsData.refreshError && !transactionsData.error && (
        <div role="status" style={{ ...G, display:"flex", alignItems:"center", gap:8, flexWrap:"wrap",
          fontSize:12, color:T.inkLight, padding:"0 2px" }}>
          <span>Não foi possível atualizar a lista. Mostrando o que já estava carregado.</span>
          <button type="button" onClick={recarregarLista}
            style={{ ...G, background:"none", border:"none", padding:0, fontSize:12,
              fontWeight:700, color:T.blue, cursor:"pointer", textDecoration:"underline" }}>
            Atualizar
          </button>
        </div>
      )}

      {/* Achado 4 (revisão PR #96): tag selecionada que ainda não resolveu para
          um id — a busca fica em espera (ver `tagFilterBlocked`) e este aviso
          explica o motivo, para nunca parecer que a lista abaixo está filtrada
          quando na verdade está travada. */}
      {tagFilterBlocked && (
        <div
          role="status"
          style={{ ...G, fontSize:13, color:T.amber, background:T.amberLight, border:`1px solid ${T.amberBorder}`, borderRadius:12, padding:"12px 14px" }}
        >
          {tagFilterStatusMessage(tagFilterStatus)}
        </div>
      )}

      {/* Filtro Cartão/Conta ajustado sozinho (#280, #296): item apagado em outra aba
          saiu da seleção, ou a combinação não pôde ser aplicada. Nunca em silêncio. */}
      {[
        { guard: cardGuard, testId: "card-filter-notice", label: "Fechar aviso do filtro de cartão" },
        { guard: accountGuard, testId: "account-filter-notice", label: "Fechar aviso do filtro de conta" },
      ].map(({ guard, testId, label }) => guard.notice && (
        <div
          key={testId}
          role="status"
          data-testid={testId}
          style={{ ...G, fontSize:13, color:T.amber, background:T.amberLight, border:`1px solid ${T.amberBorder}`, borderRadius:12, padding:"12px 14px", display:"flex", alignItems:"center", gap:10 }}
        >
          <span style={{ flex:1 }}>{guard.notice}</span>
          <button type="button" onClick={guard.dismissNotice} aria-label={label}
            style={{ ...G, background:"none", border:"none", cursor:"pointer", color:T.amber, fontWeight:700 }}>×</button>
        </div>
      ))}

      {/* ── Row 1: Título + estatísticas + CSV ───────────────────
          A faixa de KPIs de 87 px e o aviso de "a pagar" de 16 px saíram: os
          três números vieram para cá (a linha era quase toda espaço vazio) e a
          contagem foi para o cabeçalho da lista, que é o que ela descreve. */}
      <div ref={titleRowRef} data-testid="transactions-title-row" style={{ display:"flex", alignItems: statsExpanded ? "flex-start" : "center",
        justifyContent:"space-between", flexWrap:"wrap", gap:12 }}>
        <PageTitle sans="Minhas" serif="Transações"/>
        {!isMobile && (
          <div data-testid="transactions-stats-slot"
            style={showDebtPaydown || showReceived
              ? { flex:"1 1 100%", minWidth:0 }
              : { flex:"1 1 420px", minWidth:0, maxWidth:900, marginLeft:"auto" }}>
            <TransactionsStats
              receita={totalReceita}
              despesa={totalDespesaLiquido}
              resultado={saldo}
              countReceita={countReceita}
              countDespesa={countDespesa}
              countEstorno={countEstorno}
              totalEstorno={totalEstorno}
              filteredCount={filteredCount}
              countsArePartial={countsArePartial}
              maiorReceita={maiorReceita}
              maiorDespesa={maiorDespesa}
              aPagarCount={aPagarCount}
              aPagarDespesas={aPagarDespesas}
              saldoLiquidado={saldoLiquidado}
              unknown={tagFilterBlocked || listNeverLoaded || resumoSemConversao}
              expanded={statsExpanded}
              onToggleExpanded={() => setStatsExpanded((v) => !v)}
              compactLabels={viewportWidth < 1400}
              fmt={fmtResumo}
              currency={summaryCurrency}
              debtPaydown={debtMovementsBlock?.paydown ?? null}
              received={debtMovementsBlock?.received ?? null}
              showDebtPaydown={showDebtPaydown}
              showReceived={showReceived}
            />
          </div>
        )}
        {/* No MOBILE tudo isso vira um "⋯": densidade, agrupamento e exportação
            são ajustes ocasionais, e três controles permanentes ao lado de um
            título que já compete por largura empurrariam a busca para baixo. */}
        {isMobile ? (
          <div style={{ position:"relative", flexShrink:0 }}>
            <button
              ref={mobileMenuButtonRef}
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={mobileMenuOpen}
              aria-controls={mobileMenuOpen ? mobileMenuId : undefined}
              aria-label="Opções da lista"
              style={{ ...G, width:36, height:36, borderRadius:10, background:T.surface,
                border:`1px solid ${T.border}`, color:T.inkMid, cursor:"pointer",
                display:"flex", alignItems:"center", justifyContent:"center", fontSize:15 }}>
              ⋯
            </button>
            {mobileMenuOpen && (
              <AnchoredMenu anchorRef={mobileMenuButtonRef} id={mobileMenuId} onClose={closeMobileMenu} width={246}
                  style={{ borderRadius:13, boxShadow:"0 16px 44px rgba(0,0,0,.18)", padding:6,
                    display:"flex", flexDirection:"column", gap:2 }}>
                  <div style={{ flexShrink:0, ...G, fontFamily:"'Geist Mono',monospace", fontSize:11,
                    letterSpacing:"0.09em", textTransform:"uppercase", color:T.inkGhost,
                    padding:"8px 10px 4px" }}>Densidade</div>
                  <div style={{ display:"flex", gap:4, padding:"0 4px 6px", flexShrink:0 }}>
                    {Object.entries(DENSITIES).map(([key, d]) => (
                      <button key={key} type="button" role="menuitemradio"
                        onClick={() => setListPrefs({ density: key })}
                        aria-checked={listPrefs.density === key}
                        style={{ ...G, flex:1, height:32, borderRadius:8, cursor:"pointer",
                          fontSize:11, fontWeight:600, whiteSpace:"nowrap",
                          border:`1px solid ${listPrefs.density === key ? T.ink : T.border}`,
                          background: listPrefs.density === key ? T.ink : T.surface,
                          color: listPrefs.density === key ? "#fff" : T.inkMid }}>
                        {d.label}
                      </button>
                    ))}
                  </div>
                  <div style={{ flexShrink:0, height:1, background:T.border, margin:"3px 4px" }}/>
                  <button type="button" role="menuitemcheckbox"
                    aria-checked={isGrouped}
                    disabled={!canGroup}
                    onClick={() => setListPrefs({ grouped: !listPrefs.grouped })}
                    style={{ ...G, flexShrink:0, height:38, borderRadius:9, display:"flex", alignItems:"center",
                      gap:10, padding:"0 10px", fontSize:12.5, border:"none", textAlign:"left",
                      cursor: canGroup ? "pointer" : "not-allowed",
                      opacity: canGroup ? 1 : 0.45,
                      background: isGrouped ? T.blueLight : "none",
                      color: isGrouped ? T.blue : T.inkMid,
                      fontWeight: isGrouped ? 700 : 500 }}>
                    ▦ Agrupar por data
                    {!canGroup && (
                      <span style={{ marginLeft:"auto", fontSize:11, color:T.inkGhost }}>
                        só por data
                      </span>
                    )}
                  </button>
                  <button type="button" role="menuitem"
                    disabled={!canExport}
                    onClick={() => { setMobileMenuOpen(false); setExportOpen(true); }}
                    style={{ ...G, flexShrink:0, height:38, borderRadius:9, display:"flex", alignItems:"center",
                      gap:10, padding:"0 10px", fontSize:12.5, border:"none", background:"none",
                      color:T.inkMid, cursor:"pointer", textAlign:"left" }}>
                    <Download size={13}/> Exportar
                  </button>
                  {/* Último item (M2): o atalho de conciliação, só para o dono com conta elegível. */}
                  {reconcileShortcutOn ? (
                    <>
                      <div role="separator" style={{ flexShrink:0, height:1, background:T.border, margin:"3px 4px" }}/>
                      <button type="button" role="menuitem" onClick={onMobileReconcileItem}
                        style={{ ...G, flexShrink:0, height:42, borderRadius:9, display:"flex", alignItems:"center",
                          gap:10, padding:"0 10px", fontSize:12.5, fontWeight:600, border:"none", background:"none",
                          color:T.ink, cursor:"pointer", textAlign:"left" }}>
                        <span style={{ color:T.blue, display:"flex" }}><ReconcileIcon size={14}/></span>
                        Conciliar extrato…
                      </button>
                    </>
                  ) : null}
              </AnchoredMenu>
            )}
          </div>
        ) : (
          <button type="button" onClick={() => setExportOpen(true)} disabled={!canExport}
            style={{ ...G, display:"flex", alignItems:"center", gap:5, background:T.surface,
              border:`1px solid ${T.border}`, borderRadius:9, padding:"8px 13px",
              fontSize:12, fontWeight:600, color:T.inkMid, cursor: canExport ? "pointer" : "not-allowed",
              opacity: canExport ? 1 : 0.5, flexShrink:0 }}>
            <Download size={13}/> Exportar
          </button>
        )}
        {exportOpen && exportFilterParams && (
          <ExportPanel
            title="Transações"
            filePrefix="transacoes"
            filtersText={exportFiltersText}
            filterParams={exportFilterParams}
            count={transactionsData.summary?.total_transactions ?? transactionsData.total}
            summary={transactionsData.summary}
            selection={exportSelectionIds
              ? { ids: exportSelectionIds, count: exportSelectionIds.length, summary: selectionSummary.data, error: selectionSummary.error }
              : null}
            onClose={closeExport}
          />
        )}
      </div>

      {/* Celular: o cartão de resumo (B7, opção A) vem logo abaixo do título, em todo mês, antes da busca. */}
      {isMobile && (
        <TransactionsSummaryCardMobile
          pageGap={14}
          resultado={saldo}
          receita={totalReceita}
          despesa={totalDespesaLiquido}
          debtPaydown={debtMovementsBlock?.paydown ?? null}
          received={debtMovementsBlock?.received ?? null}
          showDebtPaydown={showDebtPaydown}
          showReceived={showReceived}
          dateStart={debtMovementsRange.date_start}
          dateEnd={debtMovementsRange.date_end}
          unknown={tagFilterBlocked || listNeverLoaded || resumoSemConversao}
          fmt={fmtResumo}
          cardRef={summaryCardRef}
          collapsed={summaryCardCollapsed}
          onCollapsedChange={setSummaryCardCollapsed}
        />
      )}

      {/* A faixa de cards de views salvas saiu: ela virou o chip da barra de
          comando (`savedViewsChip`). O formulário de salvar/atualizar continua
          aqui, montado só quando aberto — ele precisa de largura, e como chip
          não caberia. */}
      {saveViewFormOpen && (
        <div ref={savedViewsSectionRef}>
          <SavedViewsCards
            items={[]}
            active={null}
            onActivate={() => {}}
            onDelete={() => {}}
            onOpenSaveForm={openSaveViewForm}
            onSaveView={handleSaveViewForm}
            activeFacets={activeFacetsForSavedViews}
            compact={isMobile}
            saveFormMode={saveViewFormMode}
            saveFormInitialName={
              saveViewFormMode === "update" ? activeSavedView?.label ?? "" : ""
            }
            saveFormInitialIcon={activeSavedView?.icon ?? "bookmark"}
            saveFormInitialColor={activeSavedView?.color}
            updateViewLabel={activeSavedView?.label ?? ""}
            newFormOpen={saveViewFormOpen}
            onNewFormOpenChange={setSaveViewFormOpen}
          />
        </div>
      )}

      {/* ── Row 2 (mobile): Search compacto + botão Filtros que abre o bottom sheet ─ */}
      {isMobile && (
        <div style={{ display:"flex", gap:8 }}>
          <div style={{ flex:1, minWidth:0, display:"flex", alignItems:"center", gap:8,
            background:T.surface, border:`1px solid ${T.border}`, borderRadius:10, padding:"9px 14px" }}>
            <Search size={14} color={T.inkMid}/>
            <input value={searchInput} onChange={e=>{setSearchInput(e.target.value);setVisible(PAGE_SIZE);}}
              placeholder="Buscar por descrição, categoria ou tag…"
              style={{ ...G, flex:1, minWidth:0, border:"none", outline:"none",
                background:"transparent", fontSize:13, color:T.ink }}/>
            {searchInput && <button onClick={()=>setSearchInput("")} style={{ background:"none", border:"none",
              cursor:"pointer", padding:2, display:"flex" }}><X size={12} color={T.inkLight}/></button>}
          </div>
          {/* O botão ALTERNA. Antes só abria: com o sheet aberto ele já dizia
              "Ocultar" e não fazia nada, e o rótulo novo ("Fechar filtros")
              tornou a mentira explícita. Fechar passa por `onSheetClose` para a
              animação de saída rodar — `setFiltersOpen(false)` cru desmontaria
              o sheet no meio dela. */}
          {filtersToggleButton(filtersOpen, () => {
            if (filtersOpen) { onSheetClose(); return; }
            setFiltersOpen(true);
            setSnapFull(true);
            snapFullRef.current = true;
          })}
        </div>
      )}

      {/* ── Desktop compacto (md): busca + toggle na mesma linha; facets abaixo quando expandido ─ */}
      {isDesktopCompact && (
        <>
          <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <TransactionsFilterBar
                valueReadCurrency={valueReadCurrency}
                {...filterBarCommonProps}
                hideSavedViews
                hideFacets
                barLeading={savedViewsChip}
                barChips={commandBarChipsCompact}
                /* Os atalhos valem em TODO desktop, então a busca e o "?"
                   precisam existir aqui também: sem o ref, "/" engolia a tecla
                   e focava um `null`. */
                searchInputRef={buscaRef}
                /* Sem "?" solto quando os utilitários viram menu: ele está
                   DENTRO do "⋯". Dois caminhos para a mesma ajuda, um deles
                   escondido, é pior que um só. */
                onHelp={faixaDaBarra.utilitariosSoltos ? () => setAjudaAberta(true) : undefined}
                /* Densidade, agrupamento e recarregar existem AQUI TAMBÉM.
                   Eram exclusivos do desktop largo, e o gate para "largo" é
                   `largura < 1280 OU altura < 820` — a altura é o que dispara
                   num laptop 1366×768, onde sobra largura de sobra. O
                   resultado: três controles sumiam por um motivo que não tem
                   nada a ver com eles caberem, e sumiam SEM SAÍDA — não existe
                   menu de estouro, nenhum ⋯, nada que diga para onde foram.
                   Um controle inalcançável é pior que um controle apertado. */
                barTrailing={listPrefsButtons}
                sortSoIcone={!faixaDaBarra.rotuloDosBotoes}
              />
            </div>
          </div>
        </>
      )}

      <UndoToast
        toast={undoToast}
        onUndo={undoLastAction}
        /* "Ver" tira o RECORTE, não a liquidação: a pessoa quis pagar, e o que
           ela perdeu de vista foi a linha. Desfazer o pagamento para poder
           vê-la seria trocar um problema por outro. */
        onVer={() => { filter.setSettlement("todas"); setUndoToast(null); }}
        onDismiss={() => setUndoToast(null)}
      />

      {/* ── Desktop largo: MESMA barra de comando do compacto ────
          O artefato substitui a faixa permanente de nove cards de faceta por
          uma linha só — busca, chips do que está filtrando e "+ Filtros". A
          faixa custava 57 px de altura o tempo todo para mostrar sobretudo
          "Todas / Todos / Qualquer": nove rótulos que só informam quando algum
          deles sai do padrão, que é justamente o que os chips já dizem. */}
      {!isMobile && !isDesktopCompact && (
        <>
          <TransactionsFilterBar
                valueReadCurrency={valueReadCurrency}
            {...filterBarCommonProps}
            hideSavedViews
            hideFacets
            barLeading={savedViewsChip}
            onChipsBudget={setChipsBudget}
            searchInputRef={buscaRef}
            onHelp={faixaDaBarra.utilitariosSoltos ? () => setAjudaAberta(true) : undefined}
            barChips={commandBarChips}
            barTrailing={listPrefsButtons}
          />
        </>
      )}

      {ajudaAberta && <ShortcutsModal onClose={() => setAjudaAberta(false)} />}

      {confirmAcao && (() => {
        const ConfirmDialog = confirmAcao.kind === "delete" && isDebtInstallment(confirmAcao.tx) ? DebtInstallmentDeleteConfirm : ConfirmActionModal;
        return (
        <ConfirmDialog
          kind={confirmAcao.kind}
          desc={confirmAcao.tx.desc}
          /* O cartão da transação dentro do modal responde "qual delas?" sem a
             pessoa depender da memória de qual linha clicou. */
          tx={{
            icon: confirmAcao.tx.icon,
            desc: confirmAcao.tx.desc,
            date: confirmAcao.tx.date,
            cat: confirmAcao.tx.cat,
            method: confirmAcao.tx.method,
            type: confirmAcao.tx.type,
            valorFormatado: fmtValorDaLinha(confirmAcao.tx.val, confirmAcao.tx.currency),
            parcela: confirmAcao.tx.parcela,
            currency: confirmAcao.tx.currency,
            debtLink: confirmAcao.tx.debtLink,
          }}
          busy={deletingBusy}
          onCancel={() => setConfirmAcao(null)}
          onConfirm={async () => {
            const tx = confirmAcao.tx;
            if (confirmAcao.kind !== "delete") {
              setConfirmAcao(null);
              await quickActions.onSettleConfirmado(tx);
              return;
            }
            setDeletingBusy(true);
            setExcluindoId(tx.id);
            try {
              if (shouldUseRealData) {
                await transactionsData.removeTransaction(tx.id);
                if (isDebtInstallment(tx)) notifyDebtChanged(organizationId, tx.debtLink.debt_id);
              } else {
                setMockTxList((prev) => prev.filter((item) => item.id !== tx.id));
              }
            } catch (_) {
              setDeletingBusy(false);
              setExcluindoId(null);
              return;
            }
            setDeletingBusy(false);
            setExcluindoId(null);
            setConfirmAcao(null);
            setSelected((cur) => (cur && cur.id === tx.id ? null : cur));
            /* A linha colapsa ANTES do refetch: sem isso a lista se
               reorganizaria de um quadro para o outro e o olho perderia onde
               estava.
               `startRowLeave`, não `onRowLeave`: este handler vive na PÁGINA,
               e `onRowLeave` é o nome do prop lá dentro do painel de detalhe.
               Aqui ele era um identificador livre — cada exclusão pelo modal
               lançava ReferenceError e o colapso nunca rodava, engolido pelo
               fato de a linha sumir no refetch logo em seguida. */
            startRowLeave(tx.id);
          }}
        />
        );
      })()}

      {/* ── MOBILE FILTER BOTTOM SHEET ───────────────────────────────── */}
      {isMobile && (filtersOpen || sheetClosing) && (
        <div style={{ position:"fixed", inset:0, zIndex:500, display:"flex",
          flexDirection:"column", justifyContent:"flex-end" }}
          onClick={e=>{ if(e.target===e.currentTarget) onSheetClose(); }}>
          {/* Backdrop */}
          <div onClick={onSheetClose}
            style={{ position:"absolute", inset:0, background:"rgba(0,0,0,0.45)",
              animation: sheetClosing
                ? "backdropOut 0.38s ease-in both"
                : "backdropIn 0.22s ease-out both" }}/>
          {/* Sheet */}
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label="Filtros"
            style={{ position:"relative", background:T.surface,
              /* Cantos QUADRAM no cheio. É o sinal de que o sheet deixou de ser
                 camada sobre a lista e virou tela — e o único disponível, já
                 que o fundo escurecido some junto. */
              borderRadius: snapFull ? "0" : "24px 24px 0 0",
              /* 100dvh, não 92: o painel de Período mede 669 px e o corpo a
                 92% deixa a última fileira do calendário fora. Em 100% sobram
                 712 px de corpo e ele cabe inteiro.
                 As DUAS saídas continuam de pé, e é o que autoriza chegar a
                 100%: o ✕ do cabeçalho nunca sai da tela (ele mora fora da
                 região que rola) e o puxador continua reduzindo o sheet no
                 arrasto para baixo. */
              maxHeight: snapFull ? "100dvh" : "72dvh",
              paddingTop: snapFull ? SAFE_TOP : 0,
              transition: "max-height 0.38s cubic-bezier(0.32,0.72,0,1), border-radius 0.2s ease",
              display:"flex", flexDirection:"column",
              animation: sheetClosing
                ? "sheetDown 0.38s cubic-bezier(0.32,0.72,0,1) both"
                : "sheetUp 0.5s cubic-bezier(0.32,0.72,0,1) both",
              willChange:"transform",
              boxShadow:"0 -2px 0 rgba(0,0,0,0.05), 0 -8px 32px rgba(0,0,0,0.14), 0 -24px 80px rgba(0,0,0,0.08)" }}>
            {/* Handle — ONLY drag zone. Touch here = dismiss/expand. Content scroll is unaffected. */}
            <div
              onTouchStart={onSheetTouchStart}
              style={{ padding:"12px 0 8px", flexShrink:0, cursor:"grab", userSelect:"none",
                touchAction:"none", display:"flex", flexDirection:"column",
                alignItems:"center", gap:4,
                minHeight:44 }}>
              <div style={{ width:36, height:4, borderRadius:99,
                background:"rgba(0,0,0,0.18)" }}/>
              <DisclosureChevron open={!snapFull} size={12}
                style={{ color:"rgba(0,0,0,0.2)" }} />
            </div>
            {/* Header */}
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
              padding:"4px 20px 10px", borderBottom:`1px solid ${T.border}`, flexShrink:0 }}>
              <div style={{ ...G, fontSize:16, fontWeight:800, color:T.ink }}>Filtros</div>
              <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                {/* Mesma definição do contador do botão. Com `filter.hasAnyActive`
                    a busca não contava — e ela é externa nesta página
                    (`searchInput`/`debouncedSearch`), então um filtro só de busca
                    deixava o botão preto com "1" e o sheet sem "Limpar tudo". */}
                {activeFilterCount > 0 && (
                  <button onClick={clearAll}
                    style={{ ...G, background:T.redLight, border:"none", cursor:"pointer",
                      fontSize:12, color:T.red, fontWeight:700, padding:"6px 12px",
                      borderRadius:8 }}>
                    Limpar tudo
                  </button>
                )}
                {/* Este é o ÚNICO controle de fechar visível com o sheet aberto:
                    o botão da barra fica atrás do backdrop. */}
                <button onClick={onSheetClose}
                  aria-label="Fechar filtros"
                  style={{ background:"none", border:"none", cursor:"pointer", padding:6,
                    borderRadius:8, display:"flex" }}>
                  <X size={18} color={T.inkMid}/>
                </button>
              </div>
            </div>
            {/* Scrollable content — Variação C inteira dentro do sheet */}
            <div style={{ overflowY:"auto", flex:1, padding:"16px 16px 20px",
              overscrollBehavior:"contain" }}>
              <TransactionsFilterBar
                valueReadCurrency={valueReadCurrency}
                {...filterBarCommonProps}
                compact
                hideSearch
                /* Uma visualização É um filtro, então ela mora junto dos
                   filtros — no TOPO do sheet, antes das facetas. Estava só no
                   menu `⋯`, que é sobre COMO a lista aparece, não sobre QUAIS
                   transações aparecem. E quem tem uma view quase sempre quer
                   aplicá-la inteira, não montar filtro do zero. */
                hideSavedViews={false}
                savedViews={savedViewsProp}
              />
            </div>
            {/* Footer CTA — safe area aware. fincla-frontend#109 rodada 3,
                achado 4 + rodada 4, achado 6: espelha o `FacetApplyFooter`
                do desktop no RÓTULO (enquanto `resultsLoading`, "Ver 0
                transações" seria uma afirmação falsa), mas — diferente do
                desktop — NUNCA desabilita. Este é o controle de FECHAR o
                sheet em tela cheia, o mais óbvio pra sair; travá-lo (mesmo
                achando que é transitório) deixa a pessoa sem saída óbvia se
                o estado "carregando" persistir (1ª carga falhou, filtro de
                tag bloqueado). O X e o backdrop já fecham de qualquer jeito
                — só o texto/opacidade avisam que a contagem pode mudar. */}
            <div style={{ padding:"12px 20px", paddingBottom:"calc(12px + env(safe-area-inset-bottom, 0px))",
              borderTop:`1px solid ${T.border}`, background:T.surface, flexShrink:0 }}>
              <button onClick={onSheetClose}
                style={{ ...G, width:"100%", background:T.ink, color:"#fff",
                  border:"none", borderRadius:12, padding:"15px",
                  fontSize:15, fontWeight:800, cursor:"pointer",
                  opacity: filterBarApplyProps.resultsLoading ? 0.7 : 1,
                  display:"flex", alignItems:"center", justifyContent:"center", gap:8 }}>
                {filterBarApplyProps.resultsLoading ? "Atualizando…" : <>Ver {fmtCount(filteredCount)} transaç{filteredCount!==1?"ões":"ão"}</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {bulkMoveRows ? (
        <BulkMoveDialog
          isMobile={isMobile}
          organizationId={organizationId}
          accounts={accountsForFilter}
          transactions={bulkMoveRows}
          /* Moeda dos totais do servidor (a base da organização; num recorte de uma
             conta, a dela) — o fallback de uma linha sem moeda. Sem ela: inelegível. */
          baseCurrency={summaryCurrency}
          onClose={() => setBulkMoveRows(null)}
          onMoved={() => {
            // Lista, resumo e saldos (Minhas Contas, Visão Geral) releem com o token —
            // e o token limpa a seleção inteira, como no razão do cartão.
            onTransactionsInvalidate?.();
          }}
        />
      ) : null}
      {/* No MOBILE não existe faixa de KPIs. O cabeçalho da lista já carrega a
          contagem, a situação e o resultado; os outros dois totais abrem numa
          sheet a partir dele. A faixa custava ~87 px permanentes numa tela de
          844, e a alternativa antes tentada — três números atrás de uma rolagem
          lateral — escondia informação atrás de um gesto que ninguém adivinha. */}
      <TransactionsSummarySheet
        open={isMobile && statsExpanded}
        onClose={() => setStatsExpanded(false)}
        receita={totalReceita}
        despesa={totalDespesaLiquido}
        resultado={saldo}
        countReceita={countReceita}
        countDespesa={countDespesa}
        totalEstorno={totalEstorno}
        countsArePartial={countsArePartial}
        fmt={fmtResumo}
      />

            {/* Lista. O painel lateral de 320 px e o bottom sheet de detalhes
                deixaram de existir: a sanfona abre embaixo da própria linha.
                Medido antes: em 1366×768 o painel herdava a altura espremida da
                lista e sobrava com 32 px de área rolável para 233 px de
                conteúdo — Editar, Excluir e Marcar como pago ficavam fora de
                alcance sem rolar dentro dessa janela. */}
      {/* `overflow:hidden` cria um SCROLLPORT, e `position:sticky` gruda no
          scrollport mais próximo — não em quem realmente rola. No mobile quem
          rola é a página, várias camadas acima: com este `hidden` no caminho,
          o cabeçalho da lista e os rótulos de dia grudavam num container que
          nunca rola, ou seja, não grudavam em nada. Ele existe para o painel
          ancorado do desktop, que no mobile não existe. */}
      {/* Celular (M1b/M3): o chip de conciliação começada, numa linha própria entre a busca e a
          lista, fora do quadro dela. Sem conciliação começada, nada aqui. */}
      {isMobile && reconcileShortcutOn ? (
        <MobileReconcileChip
          data={reconcileShortcutData}
          accounts={accountsForFilter}
          filteredIds={effectiveAccountSel}
          onOpen={onReconcileStatement}
          onOpenStarted={(el) => setReconcileSheet({ mode: "started", origin: "chip", returnFocusTo: el })}
          expanded={reconcileSheet?.origin === "chip"}
        />
      ) : null}
      {reconcileSheetAllowed && reconcileSheet ? (
        <MobileReconcileSheet
          data={reconcileShortcutData}
          accounts={accountsForFilter}
          filteredIds={effectiveAccountSel}
          baseCurrency={orgBase.currency ?? null}
          mode={reconcileSheet.mode}
          returnFocusTo={reconcileSheet.returnFocusTo}
          onModeChange={(mode) => setReconcileSheet((cur) => (cur ? { ...cur, mode } : cur))}
          onClose={() => setReconcileSheet(null)}
          onOpen={onReconcileStatement}
        />
      ) : null}
      <div style={{ display:"flex", flex:1, minHeight:0, overflow:"hidden",
        /* Referência para a dock FLUTUANTE do desktop estreito. Ancorar no
           wrapper e não na viewport é o que a mantém dentro da área da lista,
           abaixo da barra de comando. */
        position:"relative" }}>
        <div
          ref={listScrollRef}
          data-testid="transactions-list-scroll"
          /* No mobile a lista NÃO é uma região de rolagem própria: quem rola é
             a página. Marcá-la como `.fincla-scroll` aqui aplicava
             `overscroll-behavior: contain` num container que não precisa
             rolar (o conteúdo cabe), e o `contain` ISOLA o gesto — arrastar
             em cima de um item não encadeava para o scroller de fora, então
             só dava para rolar pelas margens laterais vazias. */
          /* A lista É a região de rolagem, no mobile também. Antes ela ficava
             `visible` e quem rolava era a página inteira — o que empurrava a
             barra de comando e o botão de filtros para fora da vista bem na
             hora de procurar algo. Como agora ela REALMENTE rola, o
             `overscroll-behavior: contain` do `.fincla-scroll` deixa de ser
             problema: ele isola o gesto de um container que precisa dele.
             Foi o contrário disso — `contain` num container que NÃO rolava —
             que tinha travado a rolagem por cima dos itens. */
          className="fincla-scroll"
          style={{ flex:1, minWidth:0, minHeight:0,
            overflowY:"auto", overflowX:"hidden",
            /* A dock flutuante SOBREPÕE, sem recuo. Isso é uma reversão
               deliberada, e a troca está medida.
               Antes ela recuava a lista (padding igual à largura do painel)
               para não cobrir o valor. Resolveu o encobrimento e trocou por
               algo pior: em 1024×640 a linha caía de 761 px para 341 e a
               descrição de 448 para 28 — 20 de 20 truncadas, "Ne…", "Su…",
               "Alu…". Ou seja, "valor escondido enquanto o painel está aberto"
               virou "linha ilegível enquanto o painel está aberto".
               Medido: a descrição só para de truncar com ~620 px de linha
               (623 → 0/20; 523 → 3/20; 423 → 20/20). Somando o painel mínimo
               (420), a sidebar (195) e o respiro (28), dá 1263 px — abaixo de
               ~1280 NÃO EXISTE arranjo em que os dois caibam. Escolhido cobrir:
               o painel é transitório, e ao fechá-lo a lista volta inteira e
               legível; a linha espremida, não. */
            paddingRight: 0,
            /* A lista ANTIGA recua enquanto a nova está em voo: ela continua
               legível (quem estava lendo não perde o lugar) mas para de se
               apresentar como resposta ao filtro que acabou de mudar.
               Recuar em vez de trocar por esqueleto é de propósito — trocar
               pisca a tela inteira a cada tecla da busca. */
            opacity: listRefiltering ? 0.55 : 1,
            transition: "opacity var(--mo-fast, 120ms) var(--mo-fast-ease, ease-out),"
              + " padding-right var(--mo-panel, 300ms) var(--mo-panel-ease, cubic-bezier(.32,.72,0,1))" }}
          /* SEM `pointerEvents: none`: este elemento É o scroller, e um alvo
             que não recebe evento de ponteiro também não recebe roda — rolar
             durante uma refiltragem travava no meio do gesto. O risco que a
             trava cobria (clicar numa linha que está prestes a mudar) já é
             coberto onde importa: toda ação destrutiva passa por confirmação,
             então o pior caso de um clique perdido é abrir uma sanfona. */
          aria-busy={listRefiltering || undefined}
        >
          {/* §29: o indicador da puxada. Vive DENTRO do scroller e cresce com o
              dedo, empurrando a lista para baixo — é o movimento que faz o
              gesto parecer físico em vez de um botão escondido.

              A ALTURA não vem daqui: o hook escreve direto no nó, porque um
              `setState` por `touchmove` re-renderizaria a lista inteira na
              cadência do dedo. Este JSX só reage às FASES, que mudam meia dúzia
              de vezes por gesto. E o nó fica montado durante o recolhimento —
              desmontá-lo em `height: 0` cancelava a própria animação de volta
              que ele promete. */}
          {!puxar.inerte && (
            <div ref={puxar.indicadorRef} aria-hidden="true"
              style={{ height: 0, overflow: "hidden",
                display: "flex", alignItems: "center", justifyContent: "center",
                color: puxar.passouDoLimiar ? T.blue : T.inkLight }}>
              {puxar.aguardando
                ? <span className="fincla-spin" aria-hidden="true" />
                : (
                  <span style={{ ...G, fontSize: 11, fontWeight: 600 }}>
                    {puxar.passouDoLimiar ? "Solte para recarregar" : "Puxe para recarregar"}
                  </span>
                )}
            </div>
          )}
          {/* Fica DENTRO da região que rola e presa ao topo dela: colada na
              borda superior da lista, que é onde o conteúdo novo vai entrar. */}
          {barraCarregando && (
            <div aria-hidden="true" className="fincla-loadbar"
              /* `marginBottom: -2` zera a altura de fluxo: sticky OCUPA lugar, e
                 sem isso a lista inteira descia 2 px ao aparecer e subia ao
                 sumir — um solavanco a cada filtro, causado pelo próprio
                 indicador que existe para acalmar a espera. */
              style={{ position:"sticky", top:0, left:0, right:0, height:2,
                marginBottom:-2, zIndex:5 }} />
          )}
          {listContent}
        </div>
        {/* Ancorado: a lista COMPRIME em vez de o painel flutuar por cima dela.
            É o que permite julgar o filtro pelo resultado — a lista continua
            visível e atualizando enquanto se escolhe. */}
        {/* A dock ABRE e FECHA com transição de largura, e a lista acompanha
            porque é `flex:1` — ela recomprime no mesmo movimento em vez de
            saltar. Sem isso, a maior mudança de layout da tela era a única sem
            passo do meio: a lista pulava 396 px de uma vez e o olho perdia a
            linha que estava lendo.
            O desmonte é ADIADO pelo tempo da animação, como o sheet do mobile
            já fazia: desmontar na hora tira o elemento antes de ele ter para
            onde encolher. */}
        {/* `dockLarga` segura a montagem no quadro em que a dock fecha: sem ele o nó
           sai do DOM antes de `dockFechando` virar true e a lista salta de volta. */}
        {!isMobile && (wideDesktopFiltersOpen || dockLarga || dockFechando) && (
          <div style={{
            ...(dockFlutua
              /* FLUTUANTE abaixo de 1280. A conta: com um piso decente na
                 descrição a linha precisa de ~700 px, e sidebar 195 + dock 360
                 + respiro já somam 569 — não cabem os dois. Ancorada nessa
                 largura, a lista caía para 515 px e a descrição ia a ZERO,
                 porque é a única coluna da grade que pode encolher até sumir.
                 Flutuando, a lista mantém a largura inteira atrás do painel.
                 Sem scrim de propósito: escurecer a lista mataria justamente a
                 premissa da dock, que é julgar o filtro pelo resultado. A
                 sombra na borda esquerda é o que separa os dois planos. */
              ? { position:"absolute", top:0, right:0, bottom:0, zIndex:5,
                  width: dockLarga ? dockPanelWidth : 0,
                  boxShadow: dockLarga ? "-8px 0 24px rgba(15,15,13,0.10)" : "none" }
              : { flex:"none",
                  width: dockLarga ? dockPanelWidth : 0,
                  marginLeft: dockLarga ? 14 : 0 }),
            minHeight:0, overflow:"hidden",
            transition: "width var(--mo-panel, 300ms) var(--mo-panel-ease, cubic-bezier(.32,.72,0,1)),"
              + " margin-left var(--mo-panel, 300ms) var(--mo-panel-ease, cubic-bezier(.32,.72,0,1))" }}>
            <TransactionsFilterPanel
              valueReadCurrency={valueReadCurrency}
              filter={filter}
              facet={panelFacet}
              onFacetChange={setPanelFacet}
              categories={categoriesForFilter}
              cards={cardsForFilter}
              accounts={accountsForFilter}
              allTags={allTagsForFilter}
              tagIdByLabel={tagDisplayToId}
              allTagsLoading={shouldUseRealData && tagCatalog.loading}
              allTagsError={shouldUseRealData && Boolean(tagCatalog.error)}
              facetCounts={facetCounts}
              activeFacets={activeFilterEntries}
              onClearFacet={clearFacetAndResetPage}
              /* A busca não tem painel na dock — o campo mora na barra de
                 comando. Clicar no corpo do item "Busca" leva o cursor até
                 lá, que é o equivalente honesto de "abrir esse filtro". */
              onFocusSearch={() => buscaRef.current?.focus()}
              onClearAll={clearAll}
              onApply={() => setWideDesktopFiltersOpen(false)}
              onClose={() => setWideDesktopFiltersOpen(false)}
              resultCount={filteredCount}
              /* A MESMA regra da barra, não `listLoading` cru: com o filtro
                 de tag BLOQUEADO nenhuma busca acontece, `hasLoaded` nunca
                 vira true e o CTA ficaria "Atualizando…" para sempre — sem
                 nunca dizer quantas transações o filtro devolve. */
              resultsLoading={filterBarApplyProps.resultsLoading}
              width={dockPanelWidth}
            />
          </div>
        )}
      </div>
    </div>
  );
}
