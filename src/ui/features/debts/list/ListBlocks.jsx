import React from "react";

import { Btn, Card } from "../../../components/primitives.jsx";
import { SkelBlock, SkelText } from "../../../components/Skeleton.jsx";
import { PILL_PAD, RADIUS, SIZE, SPACE, T, TOUCH_TARGET, CARD_PAD } from "../../../tokens.js";
import { MONEY_SIZES, TYPE } from "../../../typography.js";
import { CardOverdueWarnings } from "./CardOverdueWarnings.jsx";
import { InstallmentProgress } from "../shared/InstallmentProgress.jsx";
import { CARDS_FAMILY, DEBT_FAMILY_COLOR, familyColor, familyLabel } from "../model/debtFamilies.js";
import { ABSENT, fmtMoney, productTypeLabel } from "../model/debtFormat.js";
import { isDeclaredOutsideBrazil } from "../model/revolvingModel.js";
import {
  aggregateText, annualRateText, groupCountText, groupItems, groupMonthPaid, nextDueText, overdueSinceText, overdueStripText, itemProgressText, rateText, rowMeta, rowTotalText,
} from "./listModel.js";

const Chevron = () => <span aria-hidden="true" style={{ ...TYPE.lead, color: T.inkGhost }}>›</span>;
const bold = (text, color = T.ink) => <span style={{ ...TYPE.supportStrong, color }}>{text}</span>;
const tag = (text, fg, bg) => <span style={{ ...TYPE.stateTag, color: fg, background: bg, borderRadius: RADIUS.pill, padding: PILL_PAD, whiteSpace: "nowrap" }}>{text}</span>;

const COLS = "minmax(0, 2.2fr) minmax(0, 1.5fr) minmax(0, 0.9fr) minmax(0, 0.8fr) minmax(0, 1fr) minmax(0, 1.3fr)";
const COLS_COMPACT = "minmax(0, 2.2fr) minmax(0, 1.5fr) minmax(0, 0.8fr) minmax(0, 1fr) minmax(0, 1.3fr)";
const RANK_COLS = `${SIZE.swatchLg * 2}px minmax(0, 2.2fr) minmax(0, 1.2fr) minmax(0, 1.5fr) minmax(0, 0.8fr) minmax(0, 1fr) minmax(0, 1.3fr)`;

const rowBase = (hover) => ({
  display: "grid", alignItems: "center", gap: SPACE[12], minHeight: TOUCH_TARGET, padding: `${SPACE[10]}px ${SPACE[16]}px`, boxSizing: "border-box",
  borderTop: `1px solid ${T.grayLight}`, background: hover ? T.surfaceHov : "transparent", cursor: "pointer", textAlign: "left", width: "100%", color: T.ink,
});

function useHover() {
  const [hover, setHover] = React.useState(false);
  return [hover, { onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false), onFocus: () => setHover(true), onBlur: () => setHover(false) }];
}

/** A linha clicável (R: `role="row"`, o nome é o `<a>`); Enter/Espaço e clique abrem a dívida. */
function ClickableRow({ item, onOpen, columns, children, dataSpec }) {
  const [hover, handlers] = useHover();
  const open = (e) => { e.preventDefault?.(); onOpen(item.id); };
  return (
    <div role="row" data-spec={dataSpec} data-debt-id={item.id} tabIndex={0} {...handlers} onClick={open}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") open(e); }}
      style={{ ...rowBase(hover), gridTemplateColumns: columns }}>
      {children}
    </div>
  );
}

function NameCell({ item, onOpen, extraMeta = null, rateInMeta = null }) {
  const meta = rowMeta(item);
  const text = [meta.text, rateInMeta].filter(Boolean).join(" · ") + (extraMeta ? ` · ${extraMeta}` : "");
  return (
    <div role="cell" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
      <a href={`/debts/${item.id}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); onOpen(item.id); }} style={{ ...TYPE.rowName, color: T.ink, textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</a>
      <span data-spec="L22" style={{ ...TYPE.rowMeta, color: meta.tone === "unavailable" ? T.amberInk : T.inkGhost }}>{text}</span>
    </div>
  );
}

function ProgressCell({ item }) {
  const { installments } = item;
  return (
    <div role="cell" style={{ display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>
      {installments?.total != null ? <InstallmentProgress paid={installments.paid} total={installments.total} remaining={installments.remaining} showCaption={false} showNumbers={false} /> : null}
      <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{itemProgressText(item)}</span>
    </div>
  );
}

function RateCell({ item }) {
  const text = rateText(item);
  return <div role="cell" style={{ ...TYPE.rowText, color: T.ink }}>{text ?? <span data-spec="L23" style={{ ...TYPE.stateTag, color: T.inkMid, background: T.grayLight, borderRadius: RADIUS.pill, padding: PILL_PAD }}>sem taxa</span>}</div>;
}

function DueCell({ item }) {
  const late = overdueSinceText(item);
  return <div role="cell" style={{ ...TYPE.rowText, color: T.ink }}>{late ? <span data-spec="L43" style={{ ...TYPE.stateTag, color: T.redDeep }}>{late}</span> : nextDueText(item)}</div>;
}

const money = (value) => <div role="cell" style={{ ...MONEY_SIZES.row, color: T.ink, textAlign: "right", whiteSpace: "nowrap" }}>{value}</div>;

function TotalCell({ item }) {
  return (
    <div role="cell" style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: SPACE[10], ...MONEY_SIZES.row, color: T.ink, whiteSpace: "nowrap" }}>
      <span>{rowTotalText(item)}</span><Chevron />
    </div>
  );
}

const headerCell = (label, key) => <div key={key} role="columnheader" style={{ ...TYPE.tableHead, color: T.inkLight, textAlign: label === "Parcela" || label === "Total a pagar" ? "right" : "left" }}>{label}</div>;

/** Grupo por família (L19–L24): cabeçalho com total e parcela do mês + tabela. */
export function FamilyGroup({ group, items, compact, onOpen, single = false }) {
  const rows = groupItems(group, items);
  const paid = groupMonthPaid(rows);
  const monthText = aggregateText(group.this_month);
  // “Parcela do mês” só vale para quem tem parcelas: um grupo só de cheque especial não a mostra (a soma do servidor é das parceladas).
  const hasInstallments = rows.some((i) => i.product_type !== "overdraft");
  return (
    <Card data-spec={single ? "L27" : "L19"} style={{ padding: 0, borderRadius: RADIUS.card, overflow: "hidden" }}>
      {single ? null : (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], padding: `${SPACE[14]}px ${SPACE[16]}px`, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[8] }}>
          <span aria-hidden="true" style={{ width: SIZE.swatchMd, height: SIZE.swatchMd, borderRadius: RADIUS.swatch, background: familyColor(group.family) }} />
          <h2 style={{ ...TYPE.cardTitle, margin: 0, color: T.ink }}>{familyLabel(group.family)}</h2>
          <span style={{ ...TYPE.support, color: T.inkGhost }}>{groupCountText(group.count)}</span>
        </div>
        <span data-spec={paid ? "L24" : undefined} style={{ ...TYPE.support, color: T.inkGhost, display: "inline-flex", alignItems: "center", gap: SPACE[6] }}>
          {"total a pagar "}{bold(aggregateText(group.remaining_total))}
          {hasInstallments ? <>{" · parcela do mês "}{bold(monthText)}</> : null}
          {paid ? <>{" "}{tag("paga", T.greenDeep, T.greenLight)}</> : null}
        </span>
      </div>
      )}
      <div role="table" aria-label={familyLabel(group.family)}>
        <div role="row" data-spec="L20" style={{ display: "grid", gridTemplateColumns: compact ? COLS_COMPACT : COLS, gap: SPACE[12], padding: `${SPACE[6]}px ${SPACE[16]}px` }}>
          {["Dívida", "Parcelas", ...(compact ? [] : ["Taxa"]), "Próximo venc.", "Parcela", "Total a pagar"].map((l) => headerCell(l, l))}
        </div>
        {rows.map((item) => (
          <ClickableRow key={item.id} item={item} onOpen={onOpen} columns={compact ? COLS_COMPACT : COLS} dataSpec="L21">
            <NameCell item={item} onOpen={onOpen} rateInMeta={compact ? (rateText(item) ?? "sem taxa") : null} />
            <ProgressCell item={item} />
            {compact ? null : <RateCell item={item} />}
            <DueCell item={item} />
            {money(fmtMoney(item.installment_amount))}
            <TotalCell item={item} />
          </ClickableRow>
        ))}
      </div>
    </Card>
  );
}

/** Fila “Mais cara primeiro” (L30–L36): uma tabela corrida na ordem do BE. */
export function RankTable({ items, onOpen, onNoteValue }) {
  const anyNoRate = items.some((i) => !i.rate);
  return (
    <>
      <Card data-spec="L31" style={{ padding: 0, borderRadius: RADIUS.card, overflow: "hidden" }}>
        <div role="table" aria-label="Dívidas, Mais cara primeiro">
          <div role="row" style={{ display: "grid", gridTemplateColumns: RANK_COLS, gap: SPACE[12], padding: `${SPACE[10]}px ${SPACE[16]}px` }}>
            {["", "Dívida", "Taxa", "Parcelas", "Próximo venc.", "Parcela", "Total a pagar"].map((l, i) => headerCell(l, i))}
          </div>
          {items.map((item, index) => {
            const rate = rateText(item);
            return (
              <ClickableRow key={item.id} item={item} onOpen={onOpen} columns={RANK_COLS} dataSpec="L21">
                <div role="cell" data-spec="L32" style={{ ...TYPE.rowName, color: T.inkLight }}>{rate ? index + 1 : ABSENT}</div>
                <div role="cell" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <a href={`/debts/${item.id}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); onOpen(item.id); }} style={{ ...TYPE.rowName, color: T.ink, textDecoration: "none" }}>{item.name}</a>
                  <span data-spec="L33" style={{ ...TYPE.rowMeta, color: T.inkGhost, display: "inline-flex", alignItems: "center", gap: SPACE[6] }}>
                    <span aria-hidden="true" style={{ width: SIZE.swatch, height: SIZE.swatch, borderRadius: RADIUS.swatch, background: familyColor(item.family) }} />
                    {[productTypeLabel(item.product_type), item.counterparty_name].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <div role="cell" data-spec="L34" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[2] }}>
                  {rate ? (
                    <>
                      <span style={{ ...TYPE.rowName, color: T.ink }}>{rate}</span>
                      {annualRateText(item) ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{annualRateText(item)}</span> : null}
                    </>
                  ) : (
                    <>
                      <span data-spec="L35" style={{ ...TYPE.stateTag, color: T.inkMid, background: T.grayLight, borderRadius: RADIUS.pill, padding: PILL_PAD }}>sem taxa</span>
                      {isDeclaredOutsideBrazil(item) ? null : <button type="button" onClick={(e) => { e.stopPropagation(); onNoteValue(item.id); }} style={{ ...TYPE.link, color: T.blue, border: 0, background: "transparent", padding: 0, cursor: "pointer" }}>{item.product_type === "overdraft" ? "Informe a taxa" : "Anotar valor do banco"}</button>}
                    </>
                  )}
                </div>
                <ProgressCell item={item} />
                <DueCell item={item} />
                {money(fmtMoney(item.installment_amount))}
                <TotalCell item={item} />
              </ClickableRow>
            );
          })}
        </div>
      </Card>
      {anyNoRate ? <span data-spec="L36" style={{ ...TYPE.note, color: T.inkLight }}>Dívida sem taxa vai para o fim. Com o valor que o banco passa para quitar, o Fincla descobre a taxa e a dívida entra na fila.</span> : null}
    </>
  );
}

/** Bloco Cartões (L25, L37, L46): só leitura, vem de `card_commitments`; erro refaz só o bloco. */
export function CardsBlock({ cards, onOpenCards, onRetry, rank = false }) {
  if (!cards) return null;
  if (cards.status === "error") {
    return (
      <Card data-spec="L46" style={{ padding: CARD_PAD.desktop, borderRadius: RADIUS.card, display: "flex", flexDirection: "column", gap: SPACE[8], alignItems: "flex-start" }}>
        <h2 style={{ ...TYPE.cardTitle, margin: 0, color: T.ink }}>Cartões <span style={{ ...TYPE.support, color: T.inkGhost }}>só leitura</span></h2>
        <div role="alert" style={{ ...TYPE.rowText, color: T.inkMid }}>Não foi possível carregar os cartões. As dívidas acima estão certas.</div>
        <Btn variant="secondary" size="lg" onClick={onRetry}>Tentar de novo</Btn>
      </Card>
    );
  }
  if (!cards.total?.total || Number(cards.total.total.amount) <= 0) return null;
  return (
    <Card data-spec={rank ? "L37" : "L25"} style={{ padding: 0, borderRadius: RADIUS.card, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], padding: `${SPACE[14]}px ${SPACE[16]}px` }}>
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[8] }}>
          <span aria-hidden="true" style={{ width: SIZE.swatchMd, height: SIZE.swatchMd, borderRadius: RADIUS.swatch, background: DEBT_FAMILY_COLOR[CARDS_FAMILY] }} />
          <h2 style={{ ...TYPE.cardTitle, margin: 0, color: T.ink }}>Cartões</h2>
          <span style={{ ...TYPE.support, color: T.inkGhost }}>{rank ? "só leitura · fora da fila, cartão não tem uma taxa só" : "só leitura · vem da tela Cartões"}</span>
        </div>
        <span style={{ ...TYPE.support, color: T.inkGhost }}>{"total "}{bold(aggregateText(cards.total))}</span>
      </div>
      <button type="button" onClick={onOpenCards} style={{ ...rowBase(false), gridTemplateColumns: "minmax(0, 1fr) auto", border: 0, borderTop: `1px solid ${T.grayLight}`, background: "transparent" }}>
        <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <span style={{ ...TYPE.rowName, color: T.ink }}>Faturas e parcelas dos cartões</span>
          <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{`${aggregateText(cards.invoices_unpaid)} a pagar nas faturas · ${aggregateText(cards.future_installments)} em parcelas futuras`}</span>
        </span>
        <span style={{ ...TYPE.rowName, color: T.blue }}>Ver em Cartões›</span>
      </button>
      <CardOverdueWarnings cards={cards} padding={`${SPACE[4]}px ${SPACE[16]}px ${SPACE[12]}px`} />
    </Card>
  );
}

/** Faixa de atraso (L40): não some com o período (R-G14); abre o detalhe da dívida, aba Parcelas. */
export function OverdueStrip({ overdue, onOpen }) {
  const text = overdueStripText(overdue);
  if (!text) return null;
  const first = overdue.items?.[0];
  return (
    <button type="button" data-spec="L40" onClick={() => first && onOpen(first.debt_id)}
      style={{ display: "flex", alignItems: "center", gap: SPACE[12], width: "100%", textAlign: "left", border: 0, background: T.redLight, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[16]}px`, cursor: "pointer", minHeight: TOUCH_TARGET }}>
      <span style={{ ...TYPE.stateTag, color: T.redDeep, background: T.surface, borderRadius: RADIUS.pill, padding: PILL_PAD }}>Atrasada</span>
      <span style={{ ...TYPE.rowText, color: T.redDeep }}>{text}›</span>
    </button>
  );
}

/** Esqueleto da lista (1ª visita): 3 linhas, sem cabeçalhos de grupo (A5). */
export function ListSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Carregando dívidas" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      {[0, 1, 2].map((i) => (
        <div key={i} data-testid="debt-skeleton-row" style={{ display: "flex", flexDirection: "column", gap: SPACE[6], padding: `${SPACE[10]}px 0` }}>
          <SkelText sample="Financiamento do apartamento" style={{ ...TYPE.rowName }} />
          <SkelBlock height={SPACE[12]} width="60%" />
        </div>
      ))}
    </div>
  );
}

/** Erro da lista (L44): nunca o Vazio (R-G2). */
export function ListError({ onRetry, thirdPerson = false }) {
  return (
    <div data-spec="L44" role="alert" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[8], padding: `${SPACE[16]}px 0` }}>
      <span aria-hidden="true" style={{ ...TYPE.cardTitle, color: T.redDeep }}>!</span>
      <span style={{ ...TYPE.cardTitle, color: T.ink }}>{thirdPerson ? "Não foi possível carregar as dívidas." : "Não foi possível carregar suas dívidas."}</span>
      <span style={{ ...TYPE.rowText, color: T.inkMid }}>{thirdPerson ? "Os dados estão guardados. Confira" : "Seus dados estão guardados. Confira"} a conexão e tente de novo.</span>
      <Btn variant="secondary" size="lg" onClick={onRetry}>Tentar de novo</Btn>
    </div>
  );
}
