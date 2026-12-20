import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";

import { MobileChromeContext, useMobileChromeStore } from "../../layouts/mobileChrome.js";

import { Btn, Card } from "../../components/primitives.jsx";
import { SkelBlock, SkelText } from "../../components/Skeleton.jsx";
import { CARD_PAD, CONTROL_H, RADIUS, SPACE, T, TOUCH_TARGET } from "../../tokens.js";
import { MONEY_SIZES, TYPE } from "../../typography.js";
import { IdleDeclarationPage } from "../../pages/IdleDeclarationPage.jsx";
import { InvestmentCreatePage } from "../../pages/InvestmentCreatePage.jsx";
import { InvestmentDetailPage } from "../../pages/InvestmentDetailPage.jsx";
import { PortfolioCheckPage } from "../../pages/PortfolioCheckPage.jsx";
import { InstitutionChecksTable } from "../accounts/detail/InstitutionChecksTable.jsx";
import { InstitutionHoldingsList } from "../accounts/detail/InstitutionHoldingsList.jsx";
import { BackCrumb, DetailTitle } from "../accounts/detail/AccountDetailHeader.jsx";
import { ClientViewContext } from "../clientView/clientViewContext.js";
import { ACCESS_LOST_MESSAGE, firstNameOf } from "../clientView/viewedAccount.js";
import { fmtDate as fmtFullDate } from "../debts/model/debtFormat.js";
import { homeState, alertTarget, checkedColumn, institutionSeals, institutionSubtitle, mobileRowMeta, monthAbbr, monthBlock, rowGain, yearBlock } from "../portfolio/home/homeModel.js";
import { NO_DATA_TEXT, fmtDate, fmtMoney, fmtPercent, monthName } from "../portfolio/model/portfolioFormat.js";
import { useInstitution } from "../portfolio/model/useInstitution.js";
import { ConsultantSuggestionsList } from "../portfolio/suggestions/ConsultantSuggestionsList.jsx";
import { usePortfolioSummary } from "../portfolio/model/usePortfolioSummary.js";
import { alertErrorText, sortAlerts } from "../portfolio/shared/alertModel.js";
import { AuthorMeta, authorText } from "../portfolio/shared/AuthorMeta.jsx";
import { CheckValueDialog } from "../portfolio/shared/CheckValueDialog.jsx";
import { CurrencyTotals } from "../portfolio/shared/CurrencyTotals.jsx";
import { GainText } from "../portfolio/shared/GainText.jsx";
import { PastFlowAnswerDialog } from "../portfolio/shared/PastFlowAnswerDialog.jsx";
import { PortfolioAlertCard } from "../portfolio/shared/PortfolioAlertCard.jsx";
import { clearPortfolioNotice, useClearPortfolioNoticeOnOrganizationChange } from "../portfolio/shared/portfolioNotice.jsx";
import { SnoozedAlertsLine } from "../portfolio/shared/SnoozedAlertsLine.jsx";
import { SnoozedAlertsPanel } from "../portfolio/shared/SnoozedAlertsPanel.jsx";
import { useAlertActions } from "../portfolio/shared/useAlertActions.js";
import { ValueOriginTag } from "../portfolio/shared/ValueOriginTag.jsx";
import { UnsavedGuardContext } from "../portfolio/shared/unsavedGuard.js";
import { useSwipeActions } from "../transactions/useSwipeActions.js";

// ------------------------------------------------------------------ regras puras (B13 §3)

/** R-AI10: “Visto em 15/12/2026 · não muda com o período” (o hoje é o da organização do cliente). */
export const seenText = (today) => `Visto em ${fmtFullDate(today)} · não muda com o período`;

/**
 * R-AI3, coluna Conferido do computador: o texto da autoria ganha o verbo (“conferido por Ricardo”). Sem autoria (a
 * própria pessoa gravou, decisão 18a) não há texto: nunca “por Camila”.
 */
export function checkedByText(authorLabel) {
  const text = authorText(authorLabel);
  return text ? `conferido ${text}` : null;
}

/** R-AI3, meta do celular: “conferido em 30/11 · por Ricardo”; sem autoria só “conferido em 30/11”. */
export function checkedOnText(checkedOn, today, authorLabel) {
  const text = authorText(authorLabel);
  const base = `conferido em ${fmtDate(checkedOn, today)}`;
  return text ? `${base} · ${text}` : base;
}

const clientWord = (clientName) => firstNameOf(clientName) || "";
/** Vazio (B13 §5): o molde de Dívidas, “{Nome} ainda não …”. */
export const emptyText = (clientName) => `${clientWord(clientName) || "O cliente"} ainda não informou investimentos`;
/** Erro do bloco da carteira (B13 §5), `thirdPerson`. */
export const loadErrorText = (clientName) => `Não foi possível carregar os investimentos ${clientWord(clientName) ? `de ${clientWord(clientName)}` : "do cliente"}.`;

/** O que falta no ano, em 3ª pessoa, montado dos dados da pergunta (nunca por troca de texto da cópia da cliente). */
export function yearQuestionText(year, firstName) {
  const queue = year?.button?.queue ?? [];
  if (queue.length === 1) {
    const [only] = queue;
    return `Falta uma resposta — ${only.short_name ?? only.name}, ${monthName(only.month) ?? ""}: ${firstName || "o cliente"} colocou ou tirou dinheiro?`;
  }
  return year?.question?.strong ?? "";
}

/**
 * O que as telas da carteira (cadastro, conferência, janelas) leem de `useClientView()`: aqui o relatório é a visão do
 * cliente já escolhida, então a faixa roxa “Alterando a conta de {nome}” e a voz do consultor vêm sozinhas (R-AI6).
 */
export function clientViewValue({ organizationId, clientName }) {
  const noop = () => {};
  return {
    isClientView: true,
    status: "ready",
    scopeKey: organizationId,
    organizationId,
    organization: null,
    role: "consultant",
    clientOrganizationId: organizationId,
    clientName: clientName ?? "",
    clientFirstName: firstNameOf(clientName),
    origin: "report",
    notice: null,
    dismissNotice: noop,
    enterClient: noop,
    leaveClient: noop,
    retry: noop,
  };
}

/**
 * Os caminhos que as telas da carteira abririam por rota (`/investments/...`, `/accounts/{id}`) viram o estado da aba:
 * a consultora nunca sai do relatório. Caminho desconhecido (fora da aba) dá `null` e é ignorado por quem navega.
 */
export function parseInvestmentsPath(path, search = null) {
  const [to, query = ""] = String(path ?? "").split("?");
  const q = new URLSearchParams(query);
  for (const [key, value] of Object.entries(search ?? {})) if (value != null) q.set(key, String(value));
  const pick = (key) => q.get(key) || null;
  if (to === "/investments/new/quick") return { view: "create", mode: "quick", accountId: pick("account"), from: pick("from"), editId: null };
  if (to === "/investments/new/complete") return { view: "create", mode: "complete", accountId: pick("account"), from: pick("from"), editId: pick("edit") };
  if (to === "/investments/check") return { view: "check" };
  const idle = /^\/investments\/idle\/([^/]+)$/.exec(to);
  if (idle) return { view: "idle", accountId: decodeURIComponent(idle[1]), from: pick("from"), amount: pick("amount") };
  const account = /^\/accounts\/([^/]+)$/.exec(to);
  if (account) return { view: "institution", accountId: decodeURIComponent(account[1]) };
  const position = /^\/investments\/([^/]+)$/.exec(to);
  if (position) return { view: "position", positionId: decodeURIComponent(position[1]) };
  if (to === "/investments") return { view: "list" };
  return null;
}

// ------------------------------------------------------------------ peças da tela

const GRID = "minmax(0, 1.4fr) minmax(0, 1fr) 150px 150px 14px"; // tokens-ok: colunas locais da prancha (AI9)
const strong = { fontWeight: TYPE.stateTag.fontWeight, color: T.inkMid };
const card = (narrow) => ({ padding: narrow ? CARD_PAD.mobile : CARD_PAD.desktop, borderRadius: RADIUS.card, boxShadow: "none", display: "flex", flexDirection: "column", gap: SPACE[6], minWidth: 0 });
const label = (narrow) => ({ ...(narrow ? TYPE.kpiLabelMobile : TYPE.kpiLabel), color: T.inkLight });

function Actions({ narrow, disabled, onCreate, onCheck, onSuggest, suggestDisabled = false }) {
  if (narrow) {
    return (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: SPACE[8] }}>
        <Btn variant="dark" size="xl" disabled={disabled} onClick={onCreate}>+ Informar</Btn>
        <Btn variant="outGray" size="xl" disabled={disabled} onClick={onCheck}>Conferir valores</Btn>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", alignItems: "center", gap: SPACE[8], flexWrap: "wrap" }}>
      <Btn variant="dark" size="md" disabled={disabled} onClick={onCreate}>+ Informar um investimento</Btn>
      <Btn variant="outGray" size="md" disabled={disabled} onClick={onCheck}>Conferir valores do mês</Btn>
      {onSuggest ? <Btn variant="outGray" size="md" disabled={disabled || suggestDisabled} onClick={onSuggest}>Sugerir investimento</Btn> : null}
    </div>
  );
}

function Skeleton({ narrow }) {
  const row = (i) => (
    <div key={i} data-testid="investments-skeleton-row" style={{ display: "flex", flexDirection: "column", gap: SPACE[6], padding: `${SPACE[10]}px 0` }}>
      <SkelText sample="XP Investimentos" style={TYPE.rowName} />
      <SkelBlock height={SPACE[12]} width="60%" />
    </div>
  );
  return (
    <div role="status" aria-busy="true" aria-label="Carregando investimentos" style={{ display: "flex", flexDirection: "column", gap: narrow ? SPACE[12] : SPACE[16] }}>
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1.3fr 1fr 1fr", gap: SPACE[14] }}>
        {[0, 1, 2].slice(0, narrow ? 1 : 3).map((i) => <SkelBlock key={i} height={84 /* tokens-ok: altura dos números (B13 §5) */} />)}
      </div>
      <Card style={{ padding: narrow ? CARD_PAD.mobile : CARD_PAD.desktop, borderRadius: RADIUS.card, boxShadow: "none" }}>{[0, 1, 2].map(row)}</Card>
    </div>
  );
}

function Notice({ role = "alert", title, children, action }) {
  return (
    <div role={role} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[8], padding: `${SPACE[16]}px 0` }}>
      <span style={{ ...TYPE.cardTitle, color: T.ink }}>{title}</span>
      {children ? <span style={{ ...TYPE.rowText, color: T.inkMid }}>{children}</span> : null}
      {action}
    </div>
  );
}

/** Os três números (AI5–AI7): Investido, Rendeu em {mês}, Rendeu no ano; o celular tem um cartão só (Q-C1). */
function Numbers({ data, narrow, clientName }) {
  const firstName = clientWord(clientName);
  const month = monthBlock(data);
  const year = yearBlock(data, data.institutions);
  const monthName2 = month.month ? monthName(month.month) : null;
  const invested = <CurrencyTotals totals={data.totals} estimatedPart={[]} today={data.today} isMobile={narrow} />;

  const monthValue = month.kind === "known"
    ? <GainText amount={month.gain} pct={month.percent} size="kpi" />
    : month.kind === "in_progress" ? <span style={{ ...TYPE.rowText, color: T.ink }}>{month.text}</span> : <GainText amount={null} missing="dash" size="kpi" reason={month.reason} />;
  const others = (month.others ?? []).map((other) => (
    <div key={other.currency} style={{ ...TYPE.rowMeta, color: T.inkGhost }}>
      {`em ${other.word}: `}
      {other.gain ? <GainText amount={other.gain} pct={other.percent} size="inline" /> : <span style={strong}>{NO_DATA_TEXT}</span>}
    </div>
  ));
  const yearValue = year.kind === "known"
    ? <GainText amount={year.gain} pct={year.percent} size="kpi" />
    : <div style={{ display: "flex", alignItems: "center", gap: SPACE[10], flexWrap: "wrap" }}><span style={{ ...MONEY_SIZES.kpi, color: T.ink }}>—</span><ValueOriginTag kind="missing_answer" label={NO_DATA_TEXT} /></div>;
  const yearNote = year.kind === "unknown" && year.question ? <div style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{yearQuestionText(year, firstName)}</div> : null;

  if (narrow) {
    return (
      <Card data-spec="AI-M4" style={card(true)}>
        {invested}
        <div style={{ ...TYPE.rowMeta, color: T.inkLight }} data-block="month">
          {month.kind === "known" ? <>{`${month.label[0].toLowerCase()}${month.label.slice(1)} `}<GainText amount={month.gain} pct={month.percent} size="inline" /></> : month.kind === "in_progress" ? month.text : <>{month.label[0].toLowerCase()}{month.label.slice(1)}{" "}<span style={strong}>{NO_DATA_TEXT}</span></>}
        </div>
      </Card>
    );
  }
  void monthName2;
  return (
    <div data-spec="AI4" style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr", gap: SPACE[14] }}>
      <Card data-spec="AI5" style={card(false)}>{invested}</Card>
      <Card data-spec="AI6" data-block="month" style={card(false)}>
        <span style={label(false)}>{month.label ?? "Rendeu no mês"}</span>
        {monthValue}
        {others}
      </Card>
      <Card data-spec="AI7" data-block="year" style={card(false)}>
        <span style={label(false)}>{year.label}</span>
        {yearValue}
        {yearNote}
      </Card>
    </div>
  );
}

function AuthorLine({ inst, narrow, today }) {
  const check = inst.last_check;
  if (!check) return null;
  if (narrow) return <span>{checkedOnText(check.checked_on, today, check.author_label)}</span>;
  const by = checkedByText(check.author_label);
  return by ? <div data-author-meta style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{by}</div> : null;
}

function DesktopRow({ inst, today, inProgress, onOpen }) {
  const [hover, setHover] = useState(false);
  const seals = institutionSeals(inst);
  const checked = checkedColumn(inst, today);
  const gain = rowGain(inst, { inProgress });
  const subtitle = institutionSubtitle(inst);
  const nameSeals = seals.filter((s) => s.kind === "idle" || s.kind === "unspecified");
  const checkedSeals = seals.filter((s) => s.kind === "missing_answer" || s.kind === "stale");
  return (
    <div
      role="row"
      data-institution-row={inst.account_id}
      tabIndex={0}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={() => onOpen(inst.account_id)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(inst.account_id); } }}
      style={{ display: "grid", gridTemplateColumns: GRID, gap: SPACE[16], alignItems: "center", padding: `${SPACE[10]}px ${SPACE[12]}px`, borderTop: `1px solid ${T.grayLight}`, borderRadius: RADIUS.control, background: hover ? T.surfaceHov : "transparent", cursor: "pointer", minHeight: 62 /* tokens-ok: linha mínima AI9 */ }}
    >
      <div role="cell" style={{ minWidth: 0 }}>
        <div style={{ ...TYPE.rowName, color: T.ink }}>{inst.name}</div>
        {subtitle ? <div style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{subtitle}</div> : null}
        {nameSeals.length ? <div style={{ display: "flex", flexWrap: "wrap", gap: SPACE[6], marginTop: SPACE[4] }}>{nameSeals.map((s) => <ValueOriginTag key={s.label} kind={s.kind} label={s.label} />)}</div> : null}
      </div>
      <div role="cell" style={{ ...TYPE.rowText, color: T.ink, minWidth: 0 }}>
        {checked.kind === "never" ? <ValueOriginTag kind="stale" label={checked.text} /> : checked.text}
        <AuthorLine inst={inst} narrow={false} today={today} />
        {checked.extra ? <div style={{ ...TYPE.rowMeta, color: T.inkGhost }}><span style={strong}>{checked.extra}</span>{` em ${checked.extraOn}`}</div> : null}
        {checkedSeals.length ? <div style={{ display: "flex", flexWrap: "wrap", gap: SPACE[6], marginTop: SPACE[4] }}>{checkedSeals.map((s) => <ValueOriginTag key={s.label} kind={s.kind} label={s.label} />)}</div> : null}
      </div>
      <div role="cell" style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
        {gain.known ? (
          <>
            <GainText amount={gain.gain} size="row" />
            <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{`${fmtPercent(gain.percent)}${gain.month ? ` em ${gain.month}` : ""}`}</span>
          </>
        ) : <ValueOriginTag kind="missing_answer" label={NO_DATA_TEXT} />}
      </div>
      <div role="cell" style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: SPACE[4] }}>
        <span style={{ ...MONEY_SIZES.row, color: T.ink }}>{fmtMoney(inst.value)}</span>
        {inst.value_status === "estimated" ? <ValueOriginTag kind="estimated" /> : null}
      </div>
      <ChevronRight size={14} aria-hidden="true" color={T.inkGhost} />
    </div>
  );
}

function MobileRow({ inst, today, inProgress, monthLabel, onOpen }) {
  const meta = mobileRowMeta(inst, today);
  const gain = rowGain(inst, { inProgress });
  const month = gain.month ?? monthLabel;
  const estimated = inst.value_status === "estimated";
  const by = checkedOnText(inst.last_check?.checked_on, today, inst.last_check?.author_label);
  const gainNode = gain.known ? <span><GainText amount={gain.gain} size="inline" />{` ${month ? `em ${month}` : ""}`}</span> : <span>{NO_DATA_TEXT}</span>;
  return (
    <button
      type="button"
      data-institution-row={inst.account_id}
      onClick={() => onOpen(inst.account_id)}
      style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto 12px", gap: `${SPACE[2]}px ${SPACE[10]}px`, alignItems: "center", width: "100%", boxSizing: "border-box", padding: `${SPACE[10]}px ${SPACE[14]}px`, borderTop: `1px solid ${T.grayLight}`, borderLeft: 0, borderRight: 0, borderBottom: 0, background: "transparent", textAlign: "left", cursor: "pointer", font: "inherit", color: T.ink, minHeight: TOUCH_TARGET }}
    >
      <span style={{ ...TYPE.cardTitleMobile, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{inst.name}</span>
      <span style={{ ...MONEY_SIZES.row, color: T.ink, textAlign: "right", whiteSpace: "nowrap" }}>{fmtMoney(inst.value)}</span>
      <ChevronRight size={12} aria-hidden="true" color={T.inkGhost} style={{ gridColumn: 3, gridRow: "1 / -1" }} />
      <span style={{ ...TYPE.rowMeta, color: T.inkGhost, display: "flex", flexWrap: "wrap", alignItems: "center", gap: `${SPACE[4]}px ${SPACE[6]}px` }}>
        {[
          meta.never ? <ValueOriginTag key="never" kind="stale" label={meta.never} /> : <span key="by">{by}</span>,
          meta.kindWord ? <span key="kind">{meta.kindWord}</span> : null,
          ...meta.seals.map((seal) => <ValueOriginTag key={seal.label} kind={seal.kind} label={seal.label} />),
        ].filter(Boolean)}
      </span>
      <span style={{ ...TYPE.rowMeta, color: T.inkGhost, textAlign: "right", whiteSpace: "nowrap" }}>{estimated ? <ValueOriginTag kind="estimated" /> : gainNode}</span>
    </button>
  );
}

/** “Por instituição” (AI9–AI11, AI-M6): as 4 colunas de B1 mais a autoria da conferência (R-K4). */
function InstitutionTable({ data, narrow, onOpen }) {
  const inProgress = Boolean(data.month_in_progress);
  const monthLabel = inProgress ? null : monthAbbr(data.last_month?.month);
  const headMonth = monthName(data.last_month?.month);
  const rows = data.institutions ?? [];
  const count = `${data.institution_count ?? rows.length} ${(data.institution_count ?? rows.length) === 1 ? "conta de investimento" : "contas de investimento"}`;
  if (narrow) {
    return (
      <>
        <span style={{ ...TYPE.kpiLabelMobile, color: T.inkLight, padding: `${SPACE[4]}px ${SPACE[2]}px 0` }}>Por instituição</span>
        <Card data-spec="AI-M6" style={{ borderRadius: RADIUS.panel, overflow: "hidden", boxShadow: "none" }}>
          {rows.map((inst) => <MobileRow key={inst.account_id} inst={inst} today={data.today} inProgress={inProgress} monthLabel={monthLabel} onOpen={onOpen} />)}
        </Card>
      </>
    );
  }
  return (
    <Card data-spec="AI9" style={{ padding: CARD_PAD.desktop, borderRadius: RADIUS.card, boxShadow: "none", display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      <h2 style={{ margin: 0, display: "flex", alignItems: "baseline", gap: SPACE[8] }}>
        <span style={{ ...TYPE.cardTitle, color: T.ink }}>Por instituição</span>
        <span style={{ ...TYPE.support, color: T.inkGhost }}>{count}</span>
      </h2>
      <div role="table" aria-label="Por instituição">
        <div role="row" style={{ display: "grid", gridTemplateColumns: GRID, gap: SPACE[16], padding: `0 ${SPACE[12]}px`, ...TYPE.tableHead, color: T.inkLight }}>
          <span role="columnheader">Instituição</span>
          <span role="columnheader">Conferido</span>
          <span role="columnheader" style={{ textAlign: "right" }}>{inProgress || !headMonth ? "Rendeu" : `Rendeu em ${headMonth}`}</span>
          <span role="columnheader" style={{ textAlign: "right" }}>Valor hoje</span>
          <span />
        </div>
        {rows.map((inst) => <DesktopRow key={inst.account_id} inst={inst} today={data.today} inProgress={inProgress} onOpen={onOpen} />)}
      </div>
    </Card>
  );
}

/**
 * O detalhe da instituição aberto DENTRO da aba (R-AI7, molde `DebtDetailScreen embedded`): o mesmo E2 da cliente, com as
 * listas de B4 e o “Conferir valor” do consultor. A leitura é sempre da organização do cliente.
 */
function InstitutionDetail({ organizationId, accountId, narrow, onBack, onOpenPosition, onWhatsHere, onInform }) {
  const res = useInstitution({ organizationId, accountId, chartRange: "all" });
  const [modal, setModal] = useState(null); // "check" | { answer: checkId }
  const detail = res.status === "ready" ? res.data : null;
  const today = detail?.today ?? null;
  if (res.status === "error") {
    return (
      <div data-page="consultant-institution" style={{ display: "flex", flexDirection: "column", gap: SPACE[12] }}>
        <BackCrumb label="Investimentos" onBack={onBack} />
        <Notice title={res.error?.forbidden ? ACCESS_LOST_MESSAGE : res.error?.notFound ? "Conta não encontrada" : "Não foi possível carregar esta instituição."} action={res.error?.forbidden || res.error?.notFound ? null : <Btn variant="secondary" size="lg" onClick={res.retry}>Tentar de novo</Btn>} />
      </div>
    );
  }
  const answerCheck = modal?.answer ? (detail?.checks ?? []).find((c) => c.check_id === modal.answer) ?? null : null;
  return (
    <div data-page="consultant-institution" data-account-id={accountId} style={{ display: "flex", flexDirection: "column", gap: narrow ? SPACE[12] : SPACE[16], minWidth: 0 }}>
      <BackCrumb label="Investimentos" onBack={onBack} />
      {detail ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], flexWrap: "wrap" }}>
          <DetailTitle name={detail.name} type="investment" isMobile={narrow} />
          <div style={{ display: "flex", alignItems: "center", gap: SPACE[12] }}>
            <span style={{ ...MONEY_SIZES.metric, color: T.ink }}>{fmtMoney(detail.value)}</span>
            <Btn variant="dark" size={narrow ? "xl" : "md"} onClick={() => setModal("check")}>Conferir valor</Btn>
          </div>
        </div>
      ) : <SkelBlock height={CONTROL_H.lg} width="40%" />}
      <InstitutionHoldingsList resource={detail ? { status: "ready" } : res} institution={detail} today={today} isMobile={narrow} onOpenPosition={onOpenPosition} onWhatsHere={onWhatsHere} onInform={onInform} />
      <InstitutionChecksTable resource={detail ? { status: "ready" } : res} institution={detail} today={today} isMobile={narrow} onCheck={() => setModal("check")} onAnswer={(id) => setModal({ answer: id })} />
      {modal === "check" ? <CheckValueDialog organizationId={organizationId} accountId={accountId} isMobile={narrow} onClose={() => setModal(null)} /> : null}
      {modal?.answer && answerCheck ? (
        <PastFlowAnswerDialog
          organizationId={organizationId} mode="past" check={answerCheck} institutionName={detail?.name ?? null} institutionShortName={detail?.short_name ?? null}
          currency={detail?.currency ?? "BRL"} today={today} isMobile={narrow} onClose={() => setModal(null)}
        />
      ) : null}
    </div>
  );
}

/**
 * O relatório do consultor não tem o topo nativo do celular (`MobileChromeContext`): as telas de dentro da carteira pedem
 * “voltar”, “Cancelar” e o “⋯” por esse contexto e nada apareceria. Aqui a aba tem o seu contexto e desenha esse pedido
 * numa faixa própria, só no celular.
 */
function TabChrome({ narrow, children }) {
  const chrome = useMobileChromeStore();
  const { top, menu } = chrome;
  const items = Array.isArray(menu) ? menu : [];
  const bar = narrow && (top || items.length) ? (
    <div data-testid="consultant-tab-top" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[8], minHeight: TOUCH_TARGET }}>
      {top?.back ? (
        <button type="button" aria-label={top.back.label || "Voltar"} onClick={() => top.back.run?.()} style={{ ...TYPE.rowText, color: T.blue, background: "none", border: 0, padding: 0, cursor: "pointer", minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET, textAlign: "left" }}>{`‹ ${top.back.label ?? ""}`.trim()}</button>
      ) : <span />}
      {!items.length && top?.title ? <span style={{ ...TYPE.cardTitleMobile, color: T.ink }}>{top.title}</span> : null}
      <div style={{ display: "flex", alignItems: "center", gap: SPACE[12] }}>
        {items.map((item) => (
          <button key={item.key} type="button" disabled={item.disabled} onClick={() => item.onRun?.()} style={{ ...TYPE.rowText, color: item.danger ? T.red : T.blue, background: "none", border: 0, padding: 0, cursor: "pointer", minHeight: TOUCH_TARGET }}>{item.label}</button>
        ))}
        {top?.action ? <button type="button" onClick={() => top.action.run?.()} style={{ ...TYPE.rowText, color: T.blue, background: "none", border: 0, padding: 0, cursor: "pointer", minHeight: TOUCH_TARGET }}>{top.action.label}</button> : null}
      </div>
    </div>
  ) : null;
  return (
    <MobileChromeContext.Provider value={narrow ? chrome.api : null}>
      {bar}
      {children}
    </MobileChromeContext.Provider>
  );
}

/** Estado da tela de UM cliente: troca de cliente remonta tudo (a chave é a organização), então nada vaza de um para o outro. */
function Scoped({ organizationId, clientName, today: todayProp, narrow, onSuggest, onDirtyChange }) {
  const [view, setView] = useState({ view: "list" });
  const [dialog, setDialog] = useState(null);
  const [snoozedOpen, setSnoozedOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const swipe = useSwipeActions();
  const resource = usePortfolioSummary({ organizationId });
  const state = homeState(resource);
  const data = state === "active" || state === "empty" ? resource.data : null;
  const today = todayProp ?? data?.today ?? null;
  const firstName = firstNameOf(clientName);
  const alerts = useAlertActions({ organizationId, today, isMobile: narrow, clientName: firstName || null, router: null, arrivePath: null, data });
  useClearPortfolioNoticeOnOrganizationChange(organizationId);
  useEffect(() => () => clearPortfolioNotice(), []);

  const go = useCallback((path, search = null) => {
    const next = parseInvestmentsPath(path, search);
    if (!next) return; // fora da aba (ex.: Perfil): o consultor nunca sai do relatório
    setDialog(null);
    setView(next);
  }, []);
  const toList = useCallback(() => go("/investments"), [go]);
  const create = () => go("/investments/new/quick");
  const check = () => go("/investments/check");
  const forbidden = resource.status === "error" && resource.error?.forbidden;
  const busy = state === "loading" || state === "error" || Boolean(forbidden);
  const suggestible = state === "active" || state === "empty";
  const openSuggest = () => setSuggestOpen(true);

  const common = { organizationId, isMobile: narrow, navigate: go };
  if (view.view === "check") return <PortfolioCheckPage {...common} onDirtyChange={onDirtyChange} />;
  if (view.view === "position") return <InvestmentDetailPage isMobile={narrow} organizationId={organizationId} positionId={view.positionId} onNavigate={go} hideNotifyLink />;
  if (view.view === "institution") {
    return <InstitutionDetail organizationId={organizationId} accountId={view.accountId} narrow={narrow} onBack={toList} onOpenPosition={(row) => go(`/investments/${row?.position_id ?? row?.id ?? row}`)} onWhatsHere={(accountId) => go(`/investments/idle/${accountId ?? view.accountId}?from=account`)} onInform={() => go(`/investments/new/quick?account=${view.accountId}&from=account`)} />;
  }
  if (view.view === "create" && narrow) return <InvestmentCreatePage {...common} today={today} mode={view.mode} accountId={view.accountId} from={view.from} editId={view.editId} />;
  if (view.view === "idle" && narrow) return <IdleDeclarationPage {...common} accountId={view.accountId} from={view.from} amount={view.amount} />;

  const seen = today ? seenText(today) : null;
  const top = narrow ? (
    <Actions narrow disabled={busy} onCreate={create} onCheck={check} onSuggest={onSuggest ?? openSuggest} suggestDisabled={!suggestible} />
  ) : (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], flexWrap: "wrap" }}>
      <Actions narrow={false} disabled={busy} onCreate={create} onCheck={check} onSuggest={onSuggest ?? openSuggest} suggestDisabled={!suggestible} />
      {seen ? <span style={{ ...TYPE.rowMeta, color: T.inkLight }}>{seen}</span> : null}
    </div>
  );

  let body;
  if (forbidden) {
    body = <Notice title={ACCESS_LOST_MESSAGE} />;
  } else if (state === "error") {
    body = <Notice title={loadErrorText(clientName)} action={<Btn variant="secondary" size="lg" onClick={resource.retry}>Tentar de novo</Btn>} />;
  } else if (state === "loading") {
    body = <Skeleton narrow={narrow} />;
  } else if (state === "empty") {
    body = <Card data-spec="B13-empty" style={{ padding: `${SPACE[28]}px ${SPACE[24]}px`, textAlign: "center", borderRadius: RADIUS.card }}><div style={{ ...TYPE.cardTitle, color: T.ink }}>{emptyText(clientName)}</div></Card>;
  } else {
    const active = sortAlerts(data.alerts?.active).filter((alert) => !alerts.hiddenKeys.has(alert.alert_key));
    body = (
      <>
        {active.length || data.alerts?.snoozed?.count ? (
          <div data-spec="AI8" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
            {active.map((alert) => (
              <PortfolioAlertCard
                key={alert.alert_key} alert={alert} today={data.today} isMobile={narrow} swipe={swipe} busy={alerts.busyKeys.has(alert.alert_key)}
                onOpen={() => { const target = alertTarget(alert); if (target) go(target); }}
                onPrimary={() => (alert.kind === "maturity" ? (alertTarget(alert) ? go(alertTarget(alert)) : null) : setDialog({ type: "check", accountId: alert.open_target?.id ?? alert.subject_id }))}
                onSnooze={alerts.snooze} onDismiss={alerts.dismiss}
              />
            ))}
            <SnoozedAlertsLine snoozed={data.alerts.snoozed} today={data.today} onSee={() => setSnoozedOpen(true)} />
          </div>
        ) : null}
        <Numbers data={data} narrow={narrow} clientName={clientName} />
        <InstitutionTable data={data} narrow={narrow} onOpen={(accountId) => go(`/accounts/${accountId}`)} />
        {narrow && seen ? <span style={{ ...TYPE.rowMeta, color: T.inkLight }}>{seen}</span> : null}
      </>
    );
  }

  return (
    <div data-page="consultant-investments" data-state={forbidden ? "forbidden" : state} style={{ display: "flex", flexDirection: "column", gap: narrow ? SPACE[12] : SPACE[16], minWidth: 0 }}>
      {top}
      {body}
      {state === "active" || state === "empty" ? <ConsultantSuggestionsList organizationId={organizationId} clientName={clientName} today={today} narrow={narrow} open={suggestOpen} onOpenChange={setSuggestOpen} /> : null}
      {view.view === "create" && !narrow ? <InvestmentCreatePage {...common} today={today} mode={view.mode} accountId={view.accountId} from={view.from} editId={view.editId} overlayOnly /> : null}
      {view.view === "idle" && !narrow ? <IdleDeclarationPage {...common} accountId={view.accountId} from={view.from} amount={view.amount} /> : null}
      {snoozedOpen ? <SnoozedAlertsPanel snoozed={data?.alerts?.snoozed} today={data?.today} isMobile={narrow} busyId={[...alerts.busyKeys].find((k) => !String(k).includes(":")) ?? null} onRestore={alerts.restore} onClose={() => setSnoozedOpen(false)} /> : null}
      {dialog?.type === "check" ? <CheckValueDialog organizationId={organizationId} accountId={dialog.accountId} isMobile={narrow} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}

/**
 * Aba “Investimentos” do relatório do cliente (B13, consultor). Lê e grava a carteira do cliente pelas MESMAS rotas e telas da
 * cliente (E1, E2, E11–E13), sempre com o `organizationId` do cliente; o servidor grava a autoria (a tela nunca manda autor) e
 * devolve `author_label`. Nada navega para fora do relatório (`parseInvestmentsPath`). Os números não dependem do período do
 * relatório (por isso o “Visto em”). `today` = o dia da organização do cliente. `onSuggest` abre B14 (T10 liga).
 */
export function ConsultantClientInvestmentsTab({ organizationId, clientName = "", today = null, narrow = false, onSuggest = null, onDirtyChange = null }) {
  const view = useMemo(() => clientViewValue({ organizationId, clientName }), [organizationId, clientName]);
  if (!organizationId) return null;
  return (
    <ClientViewContext.Provider value={view}>
      <UnsavedGuardContext.Provider value={onDirtyChange}>
        <TabChrome narrow={narrow}>
          <Scoped key={organizationId} organizationId={organizationId} clientName={clientName} today={today} narrow={narrow} onSuggest={onSuggest} onDirtyChange={onDirtyChange} />
        </TabChrome>
      </UnsavedGuardContext.Provider>
    </ClientViewContext.Provider>
  );
}

// Reservado para o texto de erro de escrita (E18) que o T10 reutiliza.
export { alertErrorText, AuthorMeta };
