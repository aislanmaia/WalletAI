import React, { useState } from "react";

import { Btn, Card } from "../../components/primitives.jsx";
import { RowGroup } from "../../components/RowGroup.jsx";
import { SegmentedBar } from "../../components/SegmentedBar.jsx";
import { SkelBlock } from "../../components/Skeleton.jsx";
import { BAR_H, CARD_PAD, PILL_PAD, RADIUS, SPACE, T, TOUCH_TARGET } from "../../tokens.js";
import { MONEY_SIZES, TYPE } from "../../typography.js";
import { DebtDetailScreen } from "../debts/detail/DebtDetailScreen.jsx";
import { DEBT_FAMILY_COLOR, familyLabel } from "../debts/model/debtFamilies.js";
import { ABSENT, amortizationLabel, fmtDate, fmtDayMonth, fmtMoney, fmtMonthName } from "../debts/model/debtFormat.js";
import { PendingToday } from "../cardHub/useToday.js";
import { useConsultantClients } from "./useConsultantClients.js";
import { useDebts } from "../debts/model/hooks/useDebts.js";
import { DebtPaidSplitCard } from "../debts/paidSplit/DebtPaidSplitCard.jsx";
import { ClosedDebtsPanel } from "../debts/list/ClosedDebtsPanel.jsx";
import { CardOverdueWarnings } from "../debts/list/CardOverdueWarnings.jsx";
import { ListError, ListSkeleton } from "../debts/list/ListBlocks.jsx";
import {
  aggregateText, currencyBreakdown, familyBarParts, groupItems, isEmptyList, isUnconverted, monthCountParts, rateText, rowTotalText,
} from "../debts/list/listModel.js";
import { fmtMoney0 } from "./consultantFormat";

const READ_ONLY_BADGE = "Só leitura · quem edita é o cliente";
const CARDS_ERROR_TEXT = "Não foi possível carregar os cartões. As dívidas acima estão certas.";

const COLS = "minmax(0, 2.4fr) minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 0.8fr) minmax(0, 1.2fr) minmax(0, 1.2fr) 16px";

const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] ?? "";
const Chevron = () => <span aria-hidden="true" style={{ ...TYPE.lead, color: T.inkGhost }}>›</span>;

/** Parcelas do mês ÷ renda mensal do relatório. Sem renda, ou em outra moeda: `null` (a tela põe "—", nunca 0%). */
export function installmentsOverIncome(dueThisMonth, income, incomeCurrency) {
  const total = dueThisMonth?.total;
  const amount = total ? Number(total.amount) : NaN;
  const rent = Number(income);
  if (!Number.isFinite(amount) || !(rent > 0)) return null;
  if (!incomeCurrency || total.currency !== incomeCurrency) return null;
  return (amount / rent) * 100;
}

const fmtPctPt = (pct) => `${pct.toFixed(1).replace(".", ",")}%`;

function Stat({ label, value, sub, narrow, spec }) {
  return (
    <Card data-spec={spec} style={{ padding: narrow ? CARD_PAD.mobile : CARD_PAD.desktop, borderRadius: RADIUS.card, display: "flex", flexDirection: "column", gap: SPACE[6], minWidth: 0 }}>
      <span style={{ ...(narrow ? TYPE.kpiLabelMobile : TYPE.kpiLabel), color: T.inkLight }}>{label}</span>
      <span style={{ ...(narrow ? MONEY_SIZES.figure : MONEY_SIZES.metric), color: T.ink, overflowWrap: "anywhere" }}>{value}</span>
      <span style={{ ...(narrow ? TYPE.rowMeta : TYPE.support), color: T.inkLight }}>{sub}</span>
    </Card>
  );
}

function Numbers({ data, narrow, today, income, currency }) {
  const totals = data.totals;
  const cards = data.card_commitments;
  const cardsFailed = cards?.status === "error";
  const owed = totals.owed_total;
  const month = fmtMonthName(today);
  const counts = monthCountParts(totals.due_this_month_counts, month);
  const dueUnconverted = isUnconverted(totals.due_this_month);
  const dueValue = dueUnconverted ? ABSENT
    : counts.parts.length === 0 ? fmtMoney({ amount: "0.00", currency: data.items?.[0]?.currency ?? currency ?? "BRL" }) : aggregateText(totals.due_this_month);
  const pct = installmentsOverIncome(totals.due_this_month, income, currency);
  const interest = totals.future_interest;
  const interestUnconverted = isUnconverted(interest);
  return (
    <div data-testid="debts-numbers" style={{ display: "grid", gridTemplateColumns: narrow ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))", gap: narrow ? SPACE[10] : SPACE[12] }}>
      <Stat narrow={narrow} spec="C-owed" label="Quanto deve"
        value={cardsFailed || isUnconverted(owed) ? ABSENT : aggregateText(owed)}
        sub={isUnconverted(owed) ? currencyBreakdown(owed) : cardsFailed ? "cartões não carregaram" : "dívidas + cartões"} />
      <Stat narrow={narrow} spec="C-month" label={`Parcelas de ${month}`}
        value={dueValue}
        sub={dueUnconverted ? currencyBreakdown(totals.due_this_month) : counts.parts.length === 0 ? "nenhuma parcela" : counts.parts.map((p) => p.text).join(" · ")} />
      <Stat narrow={narrow} spec="C-ratio" label="Parcelas ÷ renda"
        value={pct == null ? ABSENT : fmtPctPt(pct)}
        sub={income > 0 && currency ? `renda ${narrow ? "" : "mensal "}${fmtMoney0(income, currency)}` : "sem renda no relatório"} />
      <Stat narrow={narrow} spec="C-interest" label={narrow ? "Juros a correr" : "Juros que ainda vão correr"}
        value={interestUnconverted ? ABSENT : interest?.total ? aggregateText(interest) : ABSENT}
        sub={interestUnconverted ? currencyBreakdown(interest) : narrow ? "só com taxa" : "só das dívidas com taxa"} />
    </div>
  );
}

const headCell = (label, right = false) => (
  <div key={label} role="columnheader" style={{ ...TYPE.tableHead, color: T.inkLight, textAlign: right ? "right" : "left" }}>{label}</div>
);

function Row({ onOpen, children, dataSpec, hover = false }) {
  const [over, setOver] = useState(false);
  return (
    <div role="row" tabIndex={0} data-spec={dataSpec} onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
      onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)}
      style={{ display: "grid", gridTemplateColumns: COLS, alignItems: "center", gap: SPACE[12], minHeight: TOUCH_TARGET, padding: `${SPACE[12]}px ${SPACE[16]}px`, boxSizing: "border-box", borderTop: `1px solid ${T.grayLight}`, cursor: "pointer", background: over || hover ? T.surfaceHov : "transparent", color: T.ink }}>
      {children}
    </div>
  );
}

const nameCell = (name, meta) => (
  <div role="cell" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
    <span style={{ ...TYPE.rowName, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
    <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{meta}</span>
  </div>
);
const textCell = (text, right = false, extra = null) => (
  <div role="cell" style={{ ...TYPE.rowText, color: T.inkLight, textAlign: right ? "right" : "left", whiteSpace: "nowrap", ...extra }}>{text}</div>
);
const moneyCell = (text) => <div role="cell" style={{ ...MONEY_SIZES.row, color: T.ink, textAlign: "right", whiteSpace: "nowrap" }}>{text}</div>;

/** “SAC · 0,80% a.m.” / “sem taxa” / “conta indisponível”. */
function howItCalculates(item) {
  if (item.calculation?.status === "unavailable") return "conta indisponível";
  const rate = rateText(item);
  const system = item.amortization === "sac" || item.amortization === "price" ? amortizationLabel(item.amortization, { isMobile: true }) : null;
  return rate ? [system, rate].filter(Boolean).join(" · ") : "sem taxa";
}
/** “3/12”; sem o total do contrato “—” (nunca o 0 de uma contagem que não existe); cheque especial não tem parcelas. */
const paidText = (item) => (item.product_type === "overdraft" ? "sem parcelas" : item.installments?.total != null ? `${item.installments.paid}/${item.installments.total}` : ABSENT);
const interestText = (item) => (item.future_interest && item.calculation?.status !== "unavailable" ? fmtMoney(item.future_interest) : ABSENT);
const itemMeta = (item) => [familyLabel(item.family), item.counterparty_name].filter(Boolean).join(" · ");

// Desktop: "Nome · quitada em dd/mm · pagou R$ X" (sem `settlement_paid`, sem o "pagou"). Celular, como a prancha: "Nome · dd/mm"
// (o título da linha já diz "quitadas e arquivadas"; arquivada mantém a palavra, para não parecer quitada).
function closedSubtitle(items, narrow = false) {
  const list = [...items].sort((a, b) => String(b.settled_on ?? b.archived_at ?? "").localeCompare(String(a.settled_on ?? a.archived_at ?? "")));
  const first = list[0];
  if (!first) return null;
  const archived = first.status === "archived";
  const day = fmtDayMonth(archived ? first.archived_at : first.settled_on);
  let head;
  if (narrow) {
    head = `${first.name} · ${archived ? `arquivada em ${day}` : day}`;
  } else {
    head = `${first.name} · ${archived ? "arquivada" : "quitada"} em ${day}`;
    if (!archived && first.settlement_paid) head += ` · pagou ${fmtMoney(first.settlement_paid)}`;
  }
  return list.length > 1 ? `${head} e mais ${list.length - 1}` : head;
}

/** O bloco de cartões da tabela: `{ error }` (falhou, texto do piloto), `{ total }` (linha) ou `null` (nada a mostrar). */
function cardsInfo(cards) {
  if (!cards) return null;
  if (cards.status === "error") return { error: true };
  if (cards.status !== "ok" || !cards.total?.total || Number(cards.total.total.amount) <= 0) return null;
  return { total: aggregateText(cards.total) };
}

function CardsError({ onRetry, narrow }) {
  return (
    <div role="alert" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[8], padding: `${SPACE[12]}px ${SPACE[16]}px`, borderTop: narrow ? "none" : `1px solid ${T.grayLight}` }}>
      <span style={{ ...TYPE.rowText, color: T.inkMid }}>{CARDS_ERROR_TEXT}</span>
      <Btn variant="secondary" size="lg" onClick={onRetry}>Tentar de novo</Btn>
    </div>
  );
}

function DesktopTable({ data, closedLine, onOpen, onOpenCards, onOpenClosed, onRetry }) {
  const items = data.items ?? [];
  const groups = data.groups ?? [];
  const rows = groups.flatMap((g) => groupItems(g, items));
  const cards = cardsInfo(data.card_commitments);
  return (
    <Card style={{ padding: 0, borderRadius: RADIUS.card, overflow: "hidden" }}>
      <div role="table" aria-label="Dívidas do cliente">
        {rows.length === 0 ? null : <div role="row" style={{ display: "grid", gridTemplateColumns: COLS, gap: SPACE[12], padding: `${SPACE[10]}px ${SPACE[16]}px` }}>
          {[headCell("Dívida"), headCell("Como calcula"), headCell("Parcela", true), headCell("Pagas", true), headCell("Total a pagar", true), headCell("Juros que faltam", true), <span key="x" />]}
        </div>}
        {rows.map((item) => (
          <Row key={item.id} dataSpec="C-row" onOpen={() => onOpen(item.id)}>
            {nameCell(item.name, itemMeta(item))}
            {textCell(howItCalculates(item))}
            {moneyCell(fmtMoney(item.installment_amount))}
            {textCell(paidText(item), true, { color: T.ink, ...TYPE.rowName })}
            {moneyCell(rowTotalText(item))}
            {moneyCell(interestText(item))}
            <Chevron />
          </Row>
        ))}
        {cards?.error ? <CardsError onRetry={onRetry} /> : null}
        {cards?.total ? (
          <Row dataSpec="C-cards" onOpen={onOpenCards}>
            {nameCell("Cartões", "faturas + parcelas futuras")}
            {textCell("vem de Cartões")}
            {moneyCell(ABSENT)}
            {textCell(ABSENT, true, { color: T.ink, ...TYPE.rowName })}
            {moneyCell(cards.total)}
            {moneyCell(ABSENT)}
            <Chevron />
          </Row>
        ) : null}
        {cards?.total ? <CardOverdueWarnings cards={data.card_commitments} padding={`${SPACE[4]}px ${SPACE[16]}px ${SPACE[12]}px`} /> : null}
        {closedLine ? (
          <Row dataSpec="C-closed" hover onOpen={onOpenClosed}>
            <div role="cell" style={{ gridColumn: "1 / span 6", display: "flex", flexDirection: "column", minWidth: 0 }}>
              <span style={{ ...TYPE.rowName, color: T.ink }}>{closedLine.title}</span>
              {closedLine.sub ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{closedLine.sub}</span> : null}
            </div>
            <Chevron />
          </Row>
        ) : null}
      </div>
    </Card>
  );
}

function Line({ title, sub, total, onPress, first, spec }) {
return (
  <button type="button" data-spec={spec} onClick={onPress}
    style={{ display: "flex", flexDirection: "column", gap: SPACE[4], width: "100%", minHeight: TOUCH_TARGET, boxSizing: "border-box", padding: `${SPACE[10]}px ${SPACE[14]}px`, border: 0, ...(first ? null : { borderTop: `1px solid ${T.grayLight}` }), background: "transparent", textAlign: "left", cursor: "pointer", color: T.ink }}>
    <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: SPACE[8] }}>
      <span style={{ ...TYPE.cardTitleMobile, color: T.ink, minWidth: 0 }}>{title}</span>
      {total ? <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6], ...MONEY_SIZES.row }}>{total}<Chevron /></span> : <Chevron />}
    </span>
    {sub ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{sub}</span> : null}
  </button>
);
}

function MobileList({ data, closedLine, onOpen, onOpenCards, onOpenClosed, onRetry }) {
  const items = data.items ?? [];
  const rows = (data.groups ?? []).flatMap((g) => groupItems(g, items));
  const cards = cardsInfo(data.card_commitments);
  return (
    <RowGroup title="">
      {rows.map((item, i) => (
        <Line key={item.id} spec="C-row" first={i === 0} title={item.name} total={rowTotalText(item)} onPress={() => onOpen(item.id)}
          sub={[howItCalculates(item), paidText(item) === ABSENT ? null : paidText(item)].filter(Boolean).join(" · ")} />
      ))}
      {cards?.error ? <CardsError onRetry={onRetry} narrow /> : null}
      {cards?.total ? <Line spec="C-cards" first={rows.length === 0} title="Cartões" sub="vem de Cartões" total={cards.total} onPress={onOpenCards} /> : null}
      {cards?.total ? <CardOverdueWarnings cards={data.card_commitments} padding={`${SPACE[4]}px ${SPACE[14]}px ${SPACE[10]}px`} /> : null}
      {closedLine ? <Line spec="C-closed" first={rows.length === 0 && !cards} title={closedLine.title} sub={closedLine.sub} onPress={onOpenClosed} /> : null}
    </RowGroup>
  );
}

/**
 * Aba "Dívidas" do relatório do cliente (consultor), SÓ LEITURA. Mostra os mesmos números da lista de Dívidas da cliente, sem
 * nenhuma ação, e abre o detalhe só leitura (`DebtDetailScreen readOnly`) dentro do próprio relatório. Os números não dependem
 * do período do relatório (por isso o "Visto em"). `monthlyIncome` é a renda do card "Renda mensal" do relatório.
 * `period` `{start, end}` é o período do relatório: só o card "Dívidas no período" (juros × abatimento do que o cliente pagou) o usa.
 */
export function ConsultantClientDebtsTab({ today: todayProp = null, ...props }) {
  // F-H4: cada cliente tem o hoje da própria organização (`today` do item de `GET /v1/consultant/clients`), nunca o do consultor
  // nem o do aparelho. Sem ele (ainda não chegou, falhou, contrato antigo) a aba é Carregando/Erro (F-H2, SPEC-telas §4).
  const roster = useConsultantClients({ enabled: !todayProp });
  const client = roster.clients.find((c) => c.organization_id === props.organizationId);
  const clientToday = todayProp ?? (typeof client?.today === "string" ? client.today : null);
  if (!clientToday) {
    const failed = roster.hasLoaded && !roster.isLoading; // chegou sem o dia deste cliente (falha, ou contrato antigo): erro do bloco
    return <PendingToday state={failed ? "error" : "loading"} onRetry={roster.refresh} />;
  }
  return <ConsultantClientDebtsContent {...props} today={clientToday} />;
}

function ConsultantClientDebtsContent({ organizationId, clientName = "", currency = null, monthlyIncome = null, narrow = false, today, onOpenCards, period = null }) {
  const [openId, setOpenId] = useState(null);
  const [drawer, setDrawer] = useState(false);
  const list = useDebts({ organizationId });
  const data = list.status === "ready" ? list.data : null;
  const closedCount = (data?.closed_counts?.settled ?? 0) + (data?.closed_counts?.archived ?? 0);
  const closed = useDebts({ organizationId, status: "closed", enabled: closedCount > 0 });

  if (openId) {
    return <DebtDetailScreen readOnly key={openId} organizationId={organizationId} debtId={openId} isMobile={narrow} today={today} onBack={() => setOpenId(null)} backLabel="Dívidas" />;
  }

  const badge = (
    <span data-spec="C-badge" style={{ ...TYPE.stateTag, color: T.inkMid, background: T.grayLight, borderRadius: RADIUS.pill, padding: PILL_PAD, whiteSpace: "nowrap" }}>{READ_ONLY_BADGE}</span>
  );
  const seen = `Visto em ${fmtDate(today)} · não muda com o período`;
  const topLine = narrow ? (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[8] }}>{badge}</div>
  ) : (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], flexWrap: "wrap" }}>
      {badge}
      <span style={{ ...TYPE.rowMeta, color: T.inkLight }}>{seen}</span>
    </div>
  );

  const paidSplit = period?.start && period?.end
    ? <DebtPaidSplitCard organizationId={organizationId} start={period.start} end={period.end} subject={firstName(clientName) || "O cliente"} narrow={narrow} />
    : null;

  let body;
  if (list.status === "error") {
    body = <ListError readOnly onRetry={list.reload} />;
  } else if (!data) {
    body = (
      <>
        <div style={{ display: "grid", gridTemplateColumns: narrow ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))", gap: SPACE[12] }}>
          {[0, 1, 2, 3].map((i) => <SkelBlock key={i} height={SPACE[28] * 3} />)}
        </div>
        <ListSkeleton />
      </>
    );
  } else {
    const cards = data.card_commitments;
    const hasCards = Boolean(cardsInfo(cards)?.total);
    const closedLine = closedCount > 0 ? { title: `Dívidas quitadas e arquivadas (${closedCount})`, sub: closed.status === "ready" ? closedSubtitle(closed.data?.items ?? [], narrow) : null } : null;
    const common = { data, closedLine, onOpen: setOpenId, onOpenCards, onOpenClosed: () => setDrawer(true), onRetry: list.reload };
    if (isEmptyList(data)) {
      // Sem dívida ativa (`totals = null`): sem os quatro números. Sem nenhuma linha (nem cartões, nem quitadas) só o aviso, sem tabela;
      // só cartões: só a linha de cartões; com quitadas: aviso "não tem dívidas ativas" e depois a linha delas.
      const name = firstName(clientName) || "O cliente";
      const hasRows = hasCards || cards?.status === "error" || closedCount > 0;
      const message = !hasRows ? `${name} ainda não cadastrou dívidas` : closedCount > 0 ? `${name} não tem dívidas ativas` : null;
      body = (
        <>
          {message ? (
            <Card data-spec="C-empty" style={{ padding: hasRows ? "20px 24px" : "32px 24px", textAlign: "center", borderRadius: RADIUS.card }}>
              <div style={{ ...TYPE.cardTitle, color: T.ink }}>{message}</div>
            </Card>
          ) : null}
          {hasRows ? (narrow ? <MobileList {...common} /> : <DesktopTable {...common} />) : null}
          {narrow ? <span style={{ ...TYPE.rowMeta, color: T.inkLight }}>{seen}</span> : null}
        </>
      );
    } else {
      const parts = familyBarParts(data.groups ?? [], cards, (f) => DEBT_FAMILY_COLOR[f] ?? T.inkGhost);
      body = (
        <>
          <Numbers data={data} narrow={narrow} today={today} income={monthlyIncome} currency={currency} />
          <div data-spec="C-bar"><SegmentedBar parts={parts} height={BAR_H.split} isMobile={narrow} ariaLabel="Quanto deve por tipo" /></div>
          {narrow ? <MobileList {...common} /> : <DesktopTable {...common} />}
          {narrow ? <span style={{ ...TYPE.rowMeta, color: T.inkLight }}>{seen}</span> : null}
        </>
      );
    }
  }

  return (
    <div data-page="consultant-debts" style={{ display: "flex", flexDirection: "column", gap: narrow ? SPACE[12] : SPACE[16], minWidth: 0 }}>
      {topLine}
      {paidSplit}
      {body}
      {drawer ? (
        <ClosedDebtsPanel readOnly resource={closed} count={closedCount} isMobile={narrow}
          onOpen={(id) => { setDrawer(false); setOpenId(id); }} onUnarchive={() => ({ ok: false })} onRetry={closed.reload} onClose={() => setDrawer(false)} />
      ) : null}
    </div>
  );
}
