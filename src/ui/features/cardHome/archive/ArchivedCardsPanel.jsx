import { useMemo, useRef, useState } from "react";

import { BottomSheet } from "../../../components/BottomSheet.jsx";
import { SideDrawer } from "../../../components/SideDrawer.jsx";
import { Btn } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { RADIUS, SIZE, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { cardTitle } from "../../cards/model/cardLabels.js";
import { compareInvoice, shortMonthYear } from "../../cards/model/format.js";
import { useInvoiceHistory } from "../../cards/model/hooks/useInvoiceHistory.js";
import { invoiceSituation } from "../../cards/model/invoiceStatus.js";

const WORD = { paid: "paga", overdue: "vencida", closed: "fechada", open: "aberta", empty: "sem compras", "no-value": "sem valor a pagar" };

/** "28/11": o dia do arquivamento no fuso do aparelho (`archived_at` vem em UTC, com o Z). `null` se não for uma data. */
export function archivedOn(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * D94: "arquivado em DD/MM · última fatura {mmm/aa} · {situação}". A última fatura vem do histórico do próprio cartão; enquanto chega,
 * se falha ou se o cartão nunca teve fatura, a linha traz só "arquivado em DD/MM" (nada de fatura inventada).
 */
export function archivedMeta({ card, invoices, today }) {
  const parts = [];
  const on = archivedOn(card.archived_at);
  if (on) parts.push(`arquivado em ${on}`);
  const last = [...(invoices ?? [])].sort(compareInvoice).pop();
  if (last) {
    const word = WORD[invoiceSituation(last, today).kind];
    parts.push(`última fatura ${shortMonthYear(last)}`);
    if (word) parts.push(word);
  }
  return parts.join(" · ");
}

function Row({ organizationId, card, today, busy, onOpenCard, onUnarchive }) {
  const history = useInvoiceHistory({ organizationId, card, months: 24, today });
  const meta = useMemo(() => archivedMeta({ card, invoices: history.status === "ready" ? history.invoices : [], today }), [card, history.status, history.invoices, today]);
  const name = cardTitle(card);
  return (
    <div data-testid="archived-row" style={{ display: "grid", gridTemplateColumns: `${SIZE.swatchLg}px minmax(0, 1fr) auto`, alignItems: "center", gap: SPACE[12], padding: `${SPACE[14]}px 0`, borderTop: `1px solid ${T.grayLight}` }}>
      <span aria-hidden="true" style={{ width: SIZE.swatchLg, height: SIZE.swatchLg, borderRadius: RADIUS.swatch, background: card.color || T.inkFaint }} />
      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: SPACE[2] }}>
        <span title={name} style={{ ...TYPE.rowName, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
        <span data-testid="archived-meta" style={{ ...TYPE.rowMeta, color: T.inkLight }}>{meta}</span>
      </div>
      <div style={{ display: "flex", gap: SPACE[8] }}>
        <Btn variant="secondary" size="sm" onClick={() => onOpenCard(card)}>Faturas</Btn>
        <Btn variant="secondary" size="sm" disabled={busy} onClick={() => onUnarchive(card)}>Desarquivar</Btn>
      </div>
    </div>
  );
}

/**
 * Gaveta "Cartões arquivados · N" (TI.104, TI.105; folha no celular). Uma linha por cartão arquivado com "Faturas" (abre o cartão em modo
 * só leitura: `onOpenCard`, sem escrita) e "Desarquivar" (`onUnarchive(card)` → `{ ok }`; o aviso "{cartão} de volta à carteira" com Desfazer é de
 * quem chama). Falha mostra "Não foi possível desarquivar o cartão." e o cartão continua na lista.
 */
export function ArchivedCardsPanel({ organizationId, cards, status = "ready", onRetry, today, isMobile = false, onOpenCard, onUnarchive, onClose }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const unarchive = async (card) => {
    if (running.current) return;
    running.current = true; setBusy(true); setError(null);
    let result;
    try { result = await onUnarchive(card); } catch { result = { ok: false }; }
    running.current = false; setBusy(false);
    if (!result?.ok) setError(result?.message ?? "Não foi possível desarquivar o cartão.");
  };
  const title = status === "ready" ? `Cartões arquivados · ${cards.length}` : "Cartões arquivados";
  const subtitle = "Fora da carteira e dos totais; o histórico continua";
  const skeletonRow = (key) => (
    <div key={key} data-testid="archived-skeleton-row" aria-hidden="true" style={{ display: "grid", gridTemplateColumns: `${SIZE.swatchLg}px minmax(0, 1fr)`, alignItems: "center", gap: SPACE[12], padding: `${SPACE[14]}px 0`, borderTop: `1px solid ${T.grayLight}` }}>
      <SkelBlock width={SIZE.swatchLg} height={SIZE.swatchLg} radius={RADIUS.swatch} />
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}><SkelBlock width="40%" height={SPACE[14]} /><SkelBlock width="70%" height={SPACE[12]} /></div>
    </div>
  );
  const list = status === "loading" ? (
    <div role="status" aria-busy="true" aria-label="Carregando cartões arquivados" style={{ display: "flex", flexDirection: "column" }}>{[0, 1].map(skeletonRow)}</div>
  ) : status === "error" ? (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[12] }}>
      <div role="alert" style={{ ...TYPE.note, color: T.redDeep }}>Não foi possível carregar os cartões arquivados.</div>
      <Btn variant="secondary" size="sm" onClick={onRetry}>Tentar de novo</Btn>
    </div>
  ) : (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {error ? <div role="alert" style={{ ...TYPE.note, color: T.redDeep, paddingBottom: SPACE[8] }}>{error}</div> : null}
      {cards.length === 0 ? <span style={{ ...TYPE.rowText, color: T.inkLight, padding: `${SPACE[8]}px 0` }}>Nenhum cartão arquivado.</span> : null}
      {cards.map((card) => <Row key={card.id} organizationId={organizationId} card={card} today={today} busy={busy} onOpenCard={onOpenCard} onUnarchive={unarchive} />)}
    </div>
  );
  if (isMobile) {
    return (
      <BottomSheet native trapFocus writes="change" title={title} ariaLabel={title} subtitle={subtitle} onClose={onClose}>
        <div style={{ padding: `${SPACE[8]}px ${SPACE[16]}px ${SPACE[24]}px` }}>{list}</div>
      </BottomSheet>
    );
  }
  return (
    <SideDrawer title={title} ariaLabel={title} subtitle={subtitle} appearance="panel" width={SIZE.drawerW} closeSize={TOUCH_TARGET} writes="change" onClose={onClose}>
      {list}
    </SideDrawer>
  );
}
