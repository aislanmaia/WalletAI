import React from "react";
import { ChevronRight } from "lucide-react";

import { SwipeRow } from "../../../components/SwipeRow.jsx";
import { useSwipeActions } from "../../transactions/useSwipeActions.js";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { CARD_PAD, RADIUS, SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { fmtMoney, fmtSignedMoney } from "../../portfolio/model/portfolioFormat.js";
import { BlockError } from "./AccountChartPanel.jsx";
import { monthEntries, monthFlowText, monthTitle } from "./accountDetailModel.js";

const day = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function EntryRow({ entry, isMobile, onOpen }) {
  const value = entry.value ? (entry.income ? fmtSignedMoney(entry.value) : fmtMoney(entry.value)) : "—";
  return (
    <button
      type="button"
      data-entry-kind={entry.kind}
      onClick={onOpen}
      style={{
        display: "grid",
        gridTemplateColumns: isMobile ? "44px 1fr auto 12px" : "52px 1fr auto 14px",
        gap: SPACE[12],
        alignItems: "center",
        minHeight: 52,
        width: "100%",
        textAlign: "left",
        padding: isMobile ? `${SPACE[8]}px ${SPACE[14]}px` : `${SPACE[8]}px ${SPACE[16]}px`,
        background: "none",
        border: "none",
        borderTop: `1px solid ${T.grayLight}`,
        cursor: "pointer",
      }}
    >
      <span style={{ ...TYPE.note, fontWeight: 600 /* tokens-ok: data 12/600 da prancha (DC13) */, color: T.inkLight }}>{day(entry.on)}</span>
      <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
        <span style={{ ...TYPE.rowName, color: T.ink, overflowWrap: "anywhere" }}>{entry.name}</span>
        {entry.meta ? <span style={{ ...TYPE.note, color: T.inkGhost }}>{entry.meta}</span> : null}
      </span>
      <span style={{ ...MONEY_SIZES.row, color: entry.tone === "income" ? T.greenDeep : T.ink, whiteSpace: "nowrap" }}>{value}</span>
      <ChevronRight size={isMobile ? 12 : 14} aria-hidden="true" color={T.inkFaint} />
    </button>
  );
}

/**
 * Lançamentos do mês da conta de dinheiro (DC12–DC14, DC-M7/M8): “{Mês} · {n} lançamentos”, entradas e saídas como o
 * servidor somou (E22b), mais novo primeiro, a transferência como lançamento à parte. Erro e vazio são do bloco.
 * Celular: arrastar a linha mostra “Editar” e “Excluir” (de hoje); “Ver em Transações ›” também no fim da lista (Q-B4-11).
 */
export function AccountMonthTransactions({ resource, month, accountId, accountNames, currency, isMobile = false, onOpenEntry, onSeeAll, swipeActionsFor = null }) {
  const swipe = useSwipeActions();
  const data = resource.status === "ready" ? resource.data : null;
  const rows = data ? monthEntries({ transactions: data.transactions, transfers: data.transfers, accountId, accountNames, month, currency }) : [];
  const count = data?.summary?.entries_count ?? rows.length;
  const flow = data ? monthFlowText(data.summary) : null;
  // F36-6: a lista traz até 100 lançamentos; se o servidor contou mais, a tela diz quantos mostra e leva ao resto em Transações.
  const hidden = data && Number.isFinite(Number(data.summary?.entries_count)) && Number(data.summary.entries_count) > rows.length;
  const link = (
    <button type="button" onClick={onSeeAll} style={{ ...TYPE.link, color: T.blue, background: "none", border: "none", padding: 0, cursor: "pointer" }}>Ver em Transações ›</button>
  );
  return (
    <section data-block="entries" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, overflow: "hidden", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE[12], padding: `${SPACE[14]}px ${SPACE[16]}px ${SPACE[8]}px` }}>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>
          <h2 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>{data ? monthTitle(month, count) : monthTitle(month, 0).split(" · ")[0]}</h2>
          {flow ? (
            <div style={{ ...TYPE.note, color: T.inkGhost }}>
              {"entradas "}<strong style={{ color: T.greenDeep, fontWeight: 700 /* tokens-ok: ênfase de 700 do resumo (DC12) */ }}>{flow.inflow}</strong>
              {" · saídas "}<strong style={{ color: T.ink, fontWeight: 700 /* tokens-ok: ênfase de 700 do resumo (DC12) */ }}>{flow.outflow}</strong>
            </div>
          ) : null}
        </div>
        {isMobile ? null : link}
      </div>
      {resource.status === "loading" || resource.status === "idle" ? (
        <div data-state="entries-loading" aria-hidden="true" style={{ display: "flex", flexDirection: "column", gap: SPACE[8], padding: `${SPACE[8]}px ${SPACE[16]}px ${SPACE[16]}px` }}>
          {[0, 1, 2, 3].map((i) => <SkelBlock key={i} height={52} />)}
        </div>
      ) : resource.status === "error" ? (
        <div style={{ padding: `${SPACE[8]}px ${SPACE[16]}px ${SPACE[16]}px` }}><BlockError what="os lançamentos" onRetry={resource.retry} /></div>
      ) : rows.length === 0 ? (
        <div style={{ ...TYPE.rowText, color: T.inkLight, padding: `${SPACE[8]}px ${SPACE[16]}px ${SPACE[16]}px` }}>{`Nenhum lançamento em ${monthTitle(month, 0).split(" · ")[0].toLowerCase()}.`}</div>
      ) : (
        <div>
          {rows.map((entry) => {
            const row = <EntryRow entry={entry} isMobile={isMobile} onOpen={() => onOpenEntry?.(entry)} />;
            const actions = isMobile && entry.kind === "transaction" && swipeActionsFor ? swipeActionsFor(entry) : null;
            return actions ? <SwipeRow key={`${entry.kind}:${entry.id}`} swipe={swipe} rowId={`${entry.kind}:${entry.id}`} actions={actions}>{row}</SwipeRow> : <React.Fragment key={`${entry.kind}:${entry.id}`}>{row}</React.Fragment>;
          })}
          {hidden ? <div data-state="entries-truncated" style={{ ...TYPE.note, color: T.inkMid, padding: `${SPACE[10]}px ${SPACE[16]}px`, borderTop: `1px solid ${T.grayLight}` }}>{`Mostrando ${rows.length} de ${count} lançamentos. Veja todos em Transações.`}</div> : null}
          {isMobile ? <div style={{ padding: `${SPACE[10]}px ${SPACE[14]}px`, borderTop: `1px solid ${T.grayLight}` }}>{link}</div> : null}
        </div>
      )}
    </section>
  );
}
