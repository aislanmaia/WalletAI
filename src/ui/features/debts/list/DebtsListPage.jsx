import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";

import { newUndoKey, replayUndo, unarchiveDebt } from "../../../../api/debts";
import { SegmentedControl } from "../../../components/SegmentedControl.jsx";
import { useMobileMenu, useMobileTop } from "../../../layouts/mobileChrome.js";
import { SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { afterWrite } from "../../cards/model/hooks/useUndoNotice.js";
import { notifyDebtChanged, useRefetchOnDebtChange } from "../model/hooks/debtInvalidation.js";
import { showDebtNotice } from "../shared/debtNotice.jsx";
import { errorMessage } from "../model/debtMessages.js";
import { PendingToday, useBlockToday } from "../../cardHub/useToday.js";
import { useAdoptionCandidates } from "../model/hooks/useAdoptionCandidates.js";
import { useDebts } from "../model/hooks/useDebts.js";
import { ClosedDebtsPanel } from "./ClosedDebtsPanel.jsx";
import { CreateMenuButton, MENU_W, MobileCreateMenuButton, MobileMoreMenuButton, MobileSortMenuButton } from "./CreateMenu.jsx";
import { DebtsEmptyState } from "./DebtsEmptyState.jsx";
import { CardsBlock, FamilyGroup, ListError, ListSkeleton, OverdueStrip, RankTable } from "./ListBlocks.jsx";
import { ListSummary } from "./ListSummary.jsx";
import { MobileCards, MobileGroups, MobileRank } from "./MobileBlocks.jsx";
import {
  SORT_FAMILY, SORT_RATE, activeCountText, closedLinkText, excludedWarning, isEmptyList, readSortPreference, writeSortPreference,
} from "./listModel.js";

const COMPACT_BELOW = 960;

/** Largura do conteúdo (não da janela): 768–959 vira a lista de 5 colunas e a faixa de cartões de 2. */
function useContentWidth(ref) {
  const [width, setWidth] = useState(() => (typeof window === "undefined" ? 1440 : window.innerWidth));
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof ResizeObserver === "undefined") {
      const on = () => setWidth(el.clientWidth || window.innerWidth);
      on();
      window.addEventListener("resize", on);
      return () => window.removeEventListener("resize", on);
    }
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

const SORT_OPTIONS = [{ value: SORT_FAMILY, label: "Tipo" }, { value: SORT_RATE, label: "Mais cara primeiro" }];

/**
 * Lista de dívidas (B1) e Vazio (B2). Erro nunca vira Vazio (R-G2); o Vazio só vem com `totals = null` (R-V4).
 * `navigate(path)` é injetável para testes; sem ele usa o roteador.
 */
export function DebtsListPage({ today: todayProp = null, ...props }) {
  // F-H2: sem o hoje da organização a lista é o estado Carregando/Erro do bloco; nunca o dia do aparelho.
  const block = useBlockToday(todayProp);
  if (!block.today) return <PendingToday state={block.state} onRetry={block.retry} />;
  return <DebtsListContent {...props} today={block.today} />;
}

function DebtsListContent({ isMobile = false, organizationId, navigate: navigateProp = null, today }) {
  const router = useRouter({ warn: false });
  const go = useCallback((path) => {
    if (navigateProp) { navigateProp(path); return; }
    const [to, query] = path.split("?");
    router?.navigate(query ? { to, search: Object.fromEntries(new URLSearchParams(query)) } : { to });
  }, [navigateProp, router]);
  const rootRef = useRef(null);
  const width = useContentWidth(rootRef);
  const compact = !isMobile && width < COMPACT_BELOW;

  const [sort, setSort] = useState(() => readSortPreference());
  const changeSort = (value) => { setSort(value); writeSortPreference(value); };
  const list = useDebts({ organizationId, sort });
  const data = list.status === "ready" ? list.data : null;
  const empty = isEmptyList(data);

  const candidates = useAdoptionCandidates({ organizationId, enabled: empty });
  const [drawer, setDrawer] = useState(false);
  const closed = useDebts({ organizationId, status: "closed", enabled: drawer });
  useRefetchOnDebtChange({ organizationId, reload: list.reload });
  useRefetchOnDebtChange({ organizationId, reload: closed.reload, enabled: drawer });
  const closedLink = closedLinkText(data?.closed_counts);
  const closedCount = (data?.closed_counts?.settled ?? 0) + (data?.closed_counts?.archived ?? 0);

  const openDebt = (id) => go(`/debts/${id}`);
  const openQuick = () => go("/debts/new/quick");
  const openComplete = () => go("/debts/new/complete");
  const openCards = () => go("/cards");
  const openInstallments = (id) => go(`/debts/${id}?tab=schedule`);
  const noteValue = (id) => go(`/debts/${id}?action=record-balance`);

  const shortcuts = [];
  const overdue = data?.totals?.overdue;
  const oldestOverdue = overdue?.count
    ? ([...(overdue.items ?? [])].sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0] ?? overdue.items?.[0])
    : null;
  if (overdue?.count && oldestOverdue?.debt_id) {
    shortcuts.push({
      key: "overdue",
      label: overdue.count === 1 ? "Ver parcela atrasada" : `Ver parcelas atrasadas (${overdue.count})`,
      tone: "danger",
      onRun: () => openInstallments(oldestOverdue.debt_id),
    });
  }
  const missingRate = excludedWarning(data?.totals, data?.items);
  if (missingRate?.first?.debt_id) {
    shortcuts.push({
      key: "missing-rate",
      label: missingRate.count === 1 ? `Completar taxa · ${missingRate.first.name}` : `Completar taxa (${missingRate.count} dívidas)`,
      onRun: () => noteValue(missingRate.first.debt_id),
    });
  }
  if (closedCount > 0) {
    shortcuts.push({
      key: "closed",
      label: `Quitadas e arquivadas (${closedCount})`,
      onRun: () => setDrawer(true),
    });
  }
  if (Number(data?.card_commitments?.total?.total?.amount) > 0) {
    shortcuts.push({
      key: "cards",
      label: "Ver faturas e parcelas em Cartões",
      onRun: openCards,
    });
  }

  useMobileTop(isMobile ? { menuWidth: MENU_W } : null);
  useMobileMenu(isMobile && data && !empty ? [
    { key: "quick", label: "Cadastro rápido", onRun: openQuick },
    { key: "complete", label: "Cadastro completo", onRun: openComplete },
    ...shortcuts.map((s, index) => ({
      key: s.key,
      label: s.label,
      danger: s.tone === "danger",
      onRun: s.onRun,
      ...(index === 0 ? { divider: true, sectionLabel: "Atalhos" } : {}),
    })),
    { key: "sort-family", label: "Tipo", divider: true, sectionLabel: "Ordenar por", checked: sort === SORT_FAMILY, onRun: () => changeSort(SORT_FAMILY) },
    { key: "sort-rate", label: "Mais cara primeiro", checked: sort === SORT_RATE, onRun: () => changeSort(SORT_RATE) },
  ] : []);

  const unarchive = async (item) => {
    try {
      const out = await unarchiveDebt(organizationId, item.id);
      afterWrite(organizationId, [list.reload, closed.reload]);
      notifyDebtChanged(organizationId, item.id);
      const undoKey = newUndoKey();
      showDebtNotice({
        id: `unarchive:${item.id}`, text: `${item.name} voltou para a lista.`, isMobile, organizationId, debtId: item.id, router, arrivePath: "/debts",
        undo: out?.undo ? { run: async () => { await replayUndo(organizationId, out.undo, { idempotencyKey: undoKey }); afterWrite(organizationId, [list.reload, closed.reload]); } } : null,
      });
      return { ok: true };
    } catch (error) {
      return { ok: false, message: errorMessage(error).text };
    }
  };

  const dismissCandidates = async (ids) => {
    const out = await candidates.dismiss(ids);
    if (out.ok) showDebtNotice({ id: `dismiss:${ids.join(",")}`, text: "Aviso escondido.", undo: out.undo, isMobile, router, arrivePath: "/debts" });
  };

  const title = (
    <h1 data-spec={empty ? "V1" : isMobile ? "L-M1" : "L1"} style={{ ...(isMobile ? TYPE.largeTitle : TYPE.emptyTitle), margin: 0, color: T.ink }}>Dívidas</h1>
  );
  const header = (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12] }}>
      {title}
      {empty
        ? null
        : isMobile
          ? (data ? <MobileMoreMenuButton sort={sort} onSort={changeSort} onQuick={openQuick} onComplete={openComplete} shortcuts={shortcuts} /> : null)
          : <CreateMenuButton onQuick={openQuick} onComplete={openComplete} />}
    </div>
  );

  let body;
  if (list.status === "error") {
    body = <><ListSummary data={null} state="error" isMobile={isMobile} compact={compact} today={today} onOpenDebt={openDebt} onRetryCards={list.reload} /><ListError onRetry={list.reload} /></>;
  } else if (!data) {
    body = <><ListSummary data={null} state="loading" isMobile={isMobile} compact={compact} today={today} onOpenDebt={openDebt} onRetryCards={list.reload} /><ListSkeleton /></>;
  } else if (empty) {
    body = (
      <>
        <DebtsEmptyState candidates={candidates} isMobile={isMobile} closedLabel={closedLink} onQuick={openQuick} onComplete={openComplete}
          onOpenClosed={() => setDrawer(true)} onSeeCandidates={openQuick} onDismissCandidates={dismissCandidates} />
        {isMobile
          ? <MobileCards cards={data.card_commitments} onOpenCards={openCards} onRetry={list.reload} />
          : (data.card_commitments
              ? <div style={{ width: "100%", maxWidth: 720, alignSelf: "center" }}><CardsBlock cards={data.card_commitments} onOpenCards={openCards} onRetry={list.reload} /></div>
              : null)}
      </>
    );
  } else {
    const rank = sort === SORT_RATE;
    const cards = data.card_commitments;
    const items = data.items ?? [];
    const groups = data.groups ?? [];
    body = (
      <>
        <ListSummary data={data} state="ready" isMobile={isMobile} compact={compact} today={today} onOpenDebt={openDebt} onRetryCards={list.reload} />
        <OverdueStrip overdue={data.totals?.overdue} onOpen={openInstallments} />
        {isMobile ? (
          <div data-spec="L-M5" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], minHeight: TOUCH_TARGET }}>
            <MobileSortMenuButton sort={sort} onSort={changeSort} />
            <MobileCreateMenuButton onQuick={openQuick} onComplete={openComplete} />
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], marginTop: SPACE[8] }}>
            <div style={{ display: "flex", alignItems: "center", gap: SPACE[8], ...TYPE.support, color: T.inkLight }}>
              <span data-spec="L17" style={{ display: "inline-flex", alignItems: "center", gap: SPACE[8] }}>
                <span id="debts-sort-label">Ordenar por</span>
                <SegmentedControl ariaLabel="Ordenar por" options={SORT_OPTIONS} value={sort} onChange={changeSort} />
              </span>
              {rank ? <span data-spec="L30" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>pela taxa mensal do contrato (ou a revelada pelo valor do banco anotado)</span> : null}
            </div>
            <span data-spec="L18" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{activeCountText(data.totals?.active_count ?? items.length, Boolean(cards))}</span>
          </div>
        )}
        {rank
          ? (isMobile ? <MobileRank items={items} onOpen={openDebt} onNoteValue={noteValue} /> : <RankTable items={items} onOpen={openDebt} onNoteValue={noteValue} />)
          : (isMobile ? <MobileGroups groups={groups} items={items} onOpen={openDebt} single={groups.length === 1} /> : groups.map((g) => <FamilyGroup key={g.family} group={g} items={items} compact={compact} onOpen={openDebt} single={groups.length === 1} />))}
        {isMobile ? <MobileCards cards={cards} onOpenCards={openCards} onRetry={list.reload} /> : <CardsBlock cards={cards} onOpenCards={openCards} onRetry={list.reload} rank={rank} />}
        {data.truncated ? <span data-spec="L-truncated" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{`Mostrando ${items.length} dívidas.`}</span> : null}
      </>
    );
  }

  // O scroll da página pertence ao `data-fincla-main-scroll` do shell (como em DebtDetailScreen): um `.fincla-scroll` + `overflowY: "auto"` aninhado sem overflow próprio aplica `overscroll-behavior: contain` e trava a rolagem por toque em cima dos cartões no celular.
  return (
    <div ref={rootRef} data-page="debts" style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[16], minWidth: 0, ...(isMobile && empty ? { flex: "1 0 auto" } : null) }}>
      {header}
      {body}
      {!empty && closedLink ? (
        <button type="button" data-spec={isMobile ? "L-M10" : "L26"} onClick={() => setDrawer(true)}
          style={{ ...TYPE.tab, alignSelf: "flex-start", minHeight: TOUCH_TARGET, border: 0, background: "transparent", color: T.inkLight, cursor: "pointer", textDecoration: "none", padding: 0 }}>{closedLink}</button>
      ) : null}
      {drawer ? <ClosedDebtsPanel resource={closed} count={closedCount} isMobile={isMobile} onOpen={(id) => { setDrawer(false); openDebt(id); }} onUnarchive={unarchive} onRetry={closed.reload} onClose={() => setDrawer(false)} /> : null}
    </div>
  );
}
