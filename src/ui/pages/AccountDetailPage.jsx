import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";

import { InfoTip, PageEnter } from "../components/primitives.jsx";
import { UndoToast } from "../features/transactions/UndoToast.jsx";
import { useDeleteTransactions } from "../features/cards/model/hooks/useDeleteTransactions.js";
import { useUndoNotice } from "../features/cards/model/hooks/useUndoNotice.js";
import { deleteNoticeText } from "../features/cards/model/undo.js";
import { SegmentedControl } from "../components/SegmentedControl.jsx";
import { fetchAllTransactionsPages, mapApiTransactionToUi } from "../data/transactionsAdapter.js";
import { getAccountBalance } from "../../api/balances";
import { getQuotation } from "../../api/transfers";
import { listStatementImportDrafts } from "../../api/statementImports";
import { AccountFormModal } from "../features/accounts/AccountFormModal.jsx";
import { AdjustBalanceModal } from "../features/accounts/AdjustBalanceModal.jsx";
import { ConfirmDialog } from "../features/accounts/ConfirmDialog.jsx";
import { TransferModal } from "../features/accounts/TransferModal.jsx";
import { entriesCoveredBy } from "../features/accounts/balanceAnchors.js";
import { useAccountMonthEntries, useAccountsData, useAccountsOverview, useMonthEndBalances } from "../features/accounts/useAccountsData.js";
import { AccountChartPanel, BlockError } from "../features/accounts/detail/AccountChartPanel.jsx";
import { AccountMonthTransactions } from "../features/accounts/detail/AccountMonthTransactions.jsx";
import { BackCrumb, DetailActions, DetailHeaderSkeleton, DetailTitle } from "../features/accounts/detail/AccountDetailHeader.jsx";
import { InstitutionChecksTable, CumulativeLine } from "../features/accounts/detail/InstitutionChecksTable.jsx";
import { InstitutionHoldingsList } from "../features/accounts/detail/InstitutionHoldingsList.jsx";
import { backTarget, cashChartView, idlePositionTarget, detailVariant, institutionChartView, monthRange } from "../features/accounts/detail/accountDetailModel.js";
import { cashChange, cashMeta, institutionMeta } from "../features/accounts/overview/accountsOverviewModel.js";
import { estimatedTip } from "../features/accounts/overview/AccountCard.jsx";
import { canReconcile } from "../features/clientView/viewedAccount.js";
import { useClientView } from "../features/clientView/clientViewContext.js";
import { useInstitution } from "../features/portfolio/model/useInstitution.js";
import { fmtMoney, monthName, signOf } from "../features/portfolio/model/portfolioFormat.js";
import { ChangeBadge } from "../features/portfolio/shared/ChangeBadge.jsx";
import { CheckValueDialog } from "../features/portfolio/shared/CheckValueDialog.jsx";
import { PastFlowAnswerDialog } from "../features/portfolio/shared/PastFlowAnswerDialog.jsx";
import { ValueOriginTag } from "../features/portfolio/shared/ValueOriginTag.jsx";
import { useMobileMenu, useMobileTop, useHasMobileChrome } from "../layouts/mobileChrome.js";
import { FC } from "../routing/searchContract.js";
import { statementReconciliationPath } from "../routing/statementImportRoute.js";
import { useUrlChoice } from "../routing/useUrlChoice.js";
import { CONTROL_H, RADIUS, SPACE, T } from "../tokens.js";
import { MONEY_SIZES, TYPE } from "../typography.js";

const CASH_RANGES = [{ value: "6", label: "6 meses" }, { value: "12", label: "12 meses" }];
const INSTITUTION_RANGES = [{ value: "6m", label: "6 meses" }, { value: "12m", label: "12 meses" }, { value: "all", label: "Tudo" }];
const INSTITUTION_RANGES_SHORT = [{ value: "6m", label: "6 m" }, { value: "12m", label: "12 m" }, { value: "all", label: "Tudo" }];

function NotFound({ onBack }) {
  return (
    <div role="alert" data-state="not-found" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[8] }}>
      <h1 style={{ ...TYPE.emptyTitleMobile, margin: 0, color: T.ink }}>Conta não encontrada</h1>
      <button type="button" onClick={onBack} style={{ ...TYPE.link, color: T.blue, background: "none", border: "none", padding: 0, cursor: "pointer" }}>Voltar para Minhas Contas</button>
    </div>
  );
}

/**
 * Detalhe da conta (B4), `/accounts/$accountId`: UMA rota para a conta de dinheiro e a instituição da carteira (a mesma tela
 * venha de Minhas Contas ou de Investimentos; o “‹ voltar” segue a origem, `?from=investments`). A variante sai do tipo da conta
 * em E21. Editar, Ajustar saldo, Importar extrato, Continuar conciliação e Desativar moram no ⋯ (Q-B4-1).
 */
export function AccountDetailPage({
  isMobile = false,
  organizationId,
  accountId,
  /** “+ Nova transação” com a conta já escolhida: o abridor do modal oficial (App). Sem ele, abre Transações filtradas na conta. */
  onNewTransaction = null,
}) {
  const router = useRouter({ warn: false });
  const hasChrome = useHasMobileChrome();
  const clientView = useClientView();
  const mayReconcile = canReconcile(clientView.role);
  const [from] = useUrlChoice("from", ["investments"]);
  const back = backTarget(from);
  const goBack = () => router?.navigate?.({ to: back.to });

  const enabled = Boolean(organizationId && accountId);
  const overviewRes = useAccountsOverview({ organizationId, enabled });
  const overview = overviewRes.data;
  const today = overview?.today ?? null;
  const cashAccount = overview?.cash_accounts?.find((a) => String(a.account_id) === String(accountId)) ?? null;
  const institution = overview?.investment_accounts?.find((a) => String(a.account_id) === String(accountId)) ?? null;
  const variant = cashAccount ? detailVariant(cashAccount.type) : institution ? detailVariant(institution.account_type) : null;
  const known = overviewRes.status === "ready" && Boolean(variant);

  const data = useAccountsData({ organizationId, enabled });
  const accounts = data.accounts ?? [];
  const accountRecord = accounts.find((a) => String(a.id) === String(accountId)) ?? null;
  const accountNames = useMemo(() => Object.fromEntries(accounts.map((a) => [a.id, a.name])), [accounts]);
  const currency = (cashAccount?.balance ?? institution?.value)?.currency ?? null;

  // Gráfico + listas da conta de dinheiro.
  const [cashMonths, setCashMonths] = useState("6");
  const balances = useMonthEndBalances({ organizationId, accountId, months: Number(cashMonths), enabled: enabled && variant === "cash" });
  const month = today ? today.slice(0, 7) : null;
  const entries = useAccountMonthEntries({ organizationId, accountId, month, range: month ? monthRange(month) : null, enabled: enabled && variant === "cash" && Boolean(month) });

  // Instituição (E2): trocar a faixa só refaz o gráfico; o resto fica com o último dado lido.
  const [chartRange, setChartRange] = useState("all");
  const instRes = useInstitution({ organizationId, accountId, chartRange, enabled: enabled && variant === "institution" });
  const lastReady = useRef({ id: null, data: null });
  if (instRes.status === "ready" && instRes.data) lastReady.current = { id: accountId, data: instRes.data };
  const detail = instRes.status === "ready" ? instRes.data : lastReady.current.id === accountId ? lastReady.current.data : null;
  const notFound = overviewRes.status === "ready" && !variant || instRes.error?.notFound === true;

  // Janelas.
  const [modal, setModal] = useState(null); // edit | adjust | deactivate | transfer | check | answer
  const [answerCheckId, setAnswerCheckId] = useState(null);
  useEffect(() => { setModal(null); }, [organizationId, accountId]);

  // Conciliação em andamento (rascunho no servidor), só para quem pode conciliar.
  const [draftId, setDraftId] = useState(null);
  useEffect(() => {
    if (!enabled || !mayReconcile || variant !== "cash") { setDraftId(null); return undefined; }
    let alive = true;
    listStatementImportDrafts(organizationId).then((drafts) => { if (alive) setDraftId(drafts.find((d) => String(d.account_id) === String(accountId))?.id ?? null); }).catch(() => {});
    return () => { alive = false; };
  }, [enabled, mayReconcile, variant, organizationId, accountId]);

  // Cobertura do “Ajustar saldo”: lançamentos já liquidados que a âncora passa a cobrir.
  const [coverageEntries, setCoverageEntries] = useState([]);
  useEffect(() => {
    if (modal !== "adjust" || !enabled) { setCoverageEntries([]); return undefined; }
    let cancelled = false;
    fetchAllTransactionsPages({ organization_id: organizationId, settled: true })
      .then((response) => { if (!cancelled) setCoverageEntries((response?.data ?? []).map(mapApiTransactionToUi)); })
      .catch(() => { if (!cancelled) setCoverageEntries([]); });
    return () => { cancelled = true; };
  }, [modal, enabled, organizationId]);
  const countCoveredEntries = React.useCallback((target) => entriesCoveredBy(coverageEntries, target), [coverageEntries]);
  const loadBalanceAt = React.useCallback((id, ymd) => getAccountBalance(id, organizationId, ymd).then((row) => row?.balance), [organizationId]);

  const newTransaction = () => { if (onNewTransaction) onNewTransaction(accountId); else toTransactions(); };
  const toTransactions = (extra = {}) => router?.navigate?.({ to: "/transactions", search: { [FC.TX_ACCOUNT]: accountId, ...extra } });
  const seeAllInMonth = () => {
    const range = month ? monthRange(month) : null;
    toTransactions(range ? { [FC.TX_FROM]: range.from, [FC.TX_TO]: range.to } : {});
  };
  const openEntry = (entry) => {
    if (entry.kind === "transaction" && entry.id != null) router?.navigate?.({ to: `/transactions/${encodeURIComponent(entry.id)}` });
    else seeAllInMonth();
  };
  const openPosition = (row) => router?.navigate?.({ to: `/investments/${encodeURIComponent(row.id)}` });
  const whatsHere = () => router?.navigate?.({ to: `/investments/idle/${encodeURIComponent(accountId)}`, search: { from: "account" } });
  const inform = () => router?.navigate?.({ to: "/investments/new/quick", search: { account: accountId, from: "account" } });
  const importStatement = () => router?.navigate?.({ to: statementReconciliationPath(accountId) });
  const continueReconciliation = () => router?.navigate?.({ to: statementReconciliationPath(accountId, draftId) });

  // F36-3: excluir lançamento no arrastar = a lixeira de Cartões (BE-13) com o aviso “Desfazer”; relê o mês, o saldo e o gráfico.
  const notices = useUndoNotice();
  const trash = useDeleteTransactions({ organizationId, notices, reload: [entries.reload, overviewRes.reload, balances.reload, data.reload] });
  async function removeEntry(entry) {
    try {
      const { trashIds } = await trash.deleteTransactions({ ids: [entry.id] });
      notices.notify({ id: `deleted:${trashIds.join(",")}`, text: deleteNoticeText({ count: 1 }), undo: trashIds.length ? { run: () => trash.restore({ trashIds }) } : null });
    } catch { /* o hook já guarda a mensagem do erro; a tela não muda */ }
  }

  const menu = [
    { key: "edit", label: "Editar", onRun: () => setModal("edit") },
    ...(variant === "cash" ? [{ key: "adjust", label: "Ajustar saldo", onRun: () => setModal("adjust") }] : []),
    ...(variant === "cash" && mayReconcile ? [{ key: "import", label: "Importar extrato", onRun: importStatement }] : []),
    ...(variant === "cash" && mayReconcile && draftId ? [{ key: "continue", label: "Continuar conciliação", onRun: continueReconciliation }] : []),
    { key: "deactivate", label: "Desativar", danger: true, divider: true, onRun: () => setModal("deactivate") },
  ];
  const name = cashAccount?.name ?? institution?.name ?? "";
  useMobileTop(isMobile && known ? { title: name, back: { label: back.label, run: goBack } } : isMobile ? { title: "", back: { label: back.label, run: goBack } } : null);
  useMobileMenu(isMobile && hasChrome && known ? menu.map((i) => ({ key: i.key, label: i.label, danger: i.danger, divider: i.divider, onRun: i.onRun })) : []);

  async function submitEdit(payload) {
    try { await data.updateAccount(accountId, payload); setModal(null); } catch { /* erro em data.error */ }
  }
  async function submitAdjust(payload) {
    try { await data.adjustBalance(accountId, payload); setModal(null); } catch { /* erro em data.error */ }
  }
  async function confirmDeactivate() {
    try { await data.deactivateAccount(accountId); setModal(null); goBack(); } catch { /* erro em data.error; mantém o diálogo */ }
  }
  async function submitTransfer(payload) {
    try {
      const created = await data.transfer(payload);
      const to = accounts.find((a) => String(a.id) === String(payload.to_account_id));
      if (!(to?.type === "investment" || to?.type === "crypto")) setModal(null);
      return created;
    } catch { return null; }
  }

  // F36-1: “Responder” do acumulado abre a conferência mais nova que está sem resposta; sem nenhuma, o link some.
  const missingAnswerCheck = (detail?.checks ?? [])
    .filter((c) => c.check_id && !c.superseded && c.reason?.code === "FLOW_ANSWER_MISSING")
    .sort((a, b) => (a.checked_on < b.checked_on ? 1 : -1))[0] ?? null;
  const answerCumulative = detail?.cumulative?.reason?.code === "FLOW_ANSWER_MISSING" && missingAnswerCheck
    ? () => { setAnswerCheckId(missingAnswerCheck.check_id); setModal("answer"); }
    : null;
  // ------------------------------------------------------------ cabeçalho
  let header;
  if (!known) {
    header = <DetailHeaderSkeleton isMobile={isMobile} />;
  } else if (variant === "cash") {
    const change = cashChange(cashAccount);
    const monthLabel = monthName(change.month ?? cashAccount.change?.month);
    header = (
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
        <DetailTitle name={cashAccount.name} type={cashAccount.type} isMobile={isMobile} />
        <div style={{ ...(isMobile ? MONEY_SIZES.metric : MONEY_SIZES.display), color: cashAccount.outside_available ? T.inkLight : T.ink }}>{fmtMoney(cashAccount.balance)}</div>
        {change.kind === "amount" ? <div><ChangeBadge amount={change.amount} period={`em ${monthLabel}`} /></div> : change.kind === "stable" ? <div><ChangeBadge amount={{ amount: "0.00", currency }} period={`em ${monthLabel}`} /></div> : null}
        <div style={{ ...TYPE.note, color: T.inkGhost }}>{cashMeta(cashAccount, today)}</div>
      </div>
    );
  } else {
    const last = institution.last_month;
    const lastMonth = monthName(last?.month);
    const estimated = institution.value_status === "estimated";
    header = (
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
        <DetailTitle name={institution.name} type={institution.account_type} isMobile={isMobile} />
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[10], flexWrap: "wrap" }}>
          <div style={{ ...(isMobile ? MONEY_SIZES.metric : MONEY_SIZES.display), color: T.ink }}>{fmtMoney(institution.value)}</div>
          {estimated ? <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[4] }}><ValueOriginTag kind="estimated" /><InfoTip text={estimatedTip(institution)} /></span> : null}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[10], flexWrap: "wrap" }}>
          {last && signOf(last.gain) != null
            ? <ChangeBadge amount={last.gain} verb="rendeu" period={`em ${lastMonth}`} />
            : <ChangeBadge amount={null} reason={last?.reason ?? null} month={last?.month ?? null} />}
        </div>
        {isMobile ? null : <CumulativeLine cumulative={detail?.cumulative ?? null} today={today} onAnswer={answerCumulative} />}
        <div style={{ ...TYPE.note, color: T.inkGhost }}>{institutionMeta(institution, today)}</div>
      </div>
    );
  }

  // ------------------------------------------------------------ gráfico
  const cashView = cashChartView(balances.data?.points ?? [], today, { short: isMobile });
  const instView = institutionChartView(detail, today, { short: isMobile });
  const chartStatus = variant === "cash"
    ? balances.status === "ready" ? "ready" : balances.status === "error" ? "error" : "loading"
    : instRes.status === "ready" ? "ready" : instRes.status === "error" ? "error" : "loading";

  const actions = known ? (
    <DetailActions
      variant={variant}
      menu={menu}
      canTransfer={accounts.length >= 2}
      onTransfer={() => setModal("transfer")}
      onNewTransaction={newTransaction}
      onInform={inform}
      onCheck={() => setModal("check")}
    />
  ) : null;

  const answerCheck = (detail?.checks ?? []).find((c) => c.check_id === answerCheckId) ?? null;
  const swipeEntry = (entry) => [
    { label: "Editar", tone: "light", onRun: () => openEntry(entry) },
    { label: "Excluir", tone: "dangerLight", onRun: () => removeEntry(entry) },
  ];
  const swipePosition = (row) => [
    { label: "Conferir valor", tone: "light", onRun: () => setModal("check") },
    { label: "Editar", onRun: () => openPosition(row) },
  ];

  const [tab, setTab] = useState("holdings");
  const holdings = (
    <InstitutionHoldingsList resource={instRes.status === "ready" || detail ? { status: "ready" } : instRes} institution={detail} today={today} isMobile={isMobile} onOpenPosition={openPosition} onWhatsHere={whatsHere} onInform={inform} swipeActionsFor={swipePosition} />
  );
  const checks = (
    <InstitutionChecksTable resource={instRes.status === "ready" || detail ? { status: "ready" } : instRes} institution={detail} today={today} isMobile={isMobile} onCheck={() => setModal("check")} onAnswer={(id) => { setAnswerCheckId(id); setModal("answer"); }} />
  );

  return (
    <PageEnter>
      <div data-page="account-detail" data-account-id={accountId ?? undefined} data-variant={variant ?? undefined} style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[14] : SPACE[20], minWidth: 0 }}>
        {isMobile && hasChrome ? null : <BackCrumb label={back.label} onBack={goBack} />}

        {overviewRes.status === "error" ? (
          <BlockError what="a conta" onRetry={overviewRes.retry} />
        ) : notFound ? (
          <NotFound onBack={() => router?.navigate?.({ to: "/accounts" })} />
        ) : (
          <>
            <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "flex-start", justifyContent: "space-between", gap: SPACE[16], flexWrap: "wrap" }}>
              {header}
              {isMobile ? null : actions}
            </div>

            {isMobile && known ? (
              variant === "cash" ? (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: SPACE[8] }}>
                  {accounts.length >= 2 ? <MobileButton onClick={() => setModal("transfer")}>⇄ Transferir</MobileButton> : null}
                  <MobileButton dark onClick={newTransaction}>+ Nova transação</MobileButton>
                </div>
              ) : <MobileButton dark full onClick={() => setModal("check")}>Conferir valor</MobileButton>
            ) : null}

            {known && variant === "cash" ? (
              <>
                <AccountChartPanel
                  title={isMobile ? "Saldo no fim do mês" : "Saldo no fim de cada mês"}
                  ranges={CASH_RANGES}
                  range={cashMonths}
                  onRange={setCashMonths}
                  view={cashView}
                  status={chartStatus}
                  onRetry={balances.retry}
                  currency={currency}
                  today={today}
                  isMobile={isMobile}
                />
                <AccountMonthTransactions resource={entries} month={month} accountId={accountId} accountNames={accountNames} currency={currency} isMobile={isMobile} onOpenEntry={openEntry} onSeeAll={seeAllInMonth} swipeActionsFor={swipeEntry} />
              </>
            ) : null}

            {known && variant === "institution" ? (
              <>
                <AccountChartPanel
                  title="Valor em cada conferência"
                  ranges={isMobile ? INSTITUTION_RANGES_SHORT : INSTITUTION_RANGES}
                  range={chartRange}
                  onRange={setChartRange}
                  view={instView}
                  status={chartStatus}
                  onRetry={instRes.retry}
                  currency={currency}
                  today={today}
                  isMobile={isMobile}
                />
                {isMobile ? (
                  <>
                    <SegmentedControl role="tablist" size="mobile" ariaLabel="Investimentos ou conferências" options={[{ value: "holdings", label: "Investimentos" }, { value: "checks", label: "Conferências" }]} value={tab} onChange={setTab} />
                    <div role="tabpanel">{tab === "holdings" ? holdings : checks}</div>
                    {tab === "holdings" ? <MobileButton full onClick={inform}>+ Informar um investimento</MobileButton> : null}
                  </>
                ) : (
                  <div data-grid="institution-lists" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))", gap: SPACE[16], alignItems: "start" }}>
                    {holdings}
                    {checks}
                  </div>
                )}
              </>
            ) : null}
          </>
        )}
      </div>

      {modal === "edit" && accountRecord ? (
        <AccountFormModal account={accountRecord} onClose={() => setModal(null)} onSubmit={submitEdit} isSaving={data.isSaving} error={data.error} />
      ) : null}
      {modal === "adjust" && accountRecord ? (
        <AdjustBalanceModal
          account={accountRecord}
          onClose={() => setModal(null)}
          onSubmit={submitAdjust}
          isSaving={data.isSaving}
          error={data.error}
          loadAdjustments={data.listAdjustments}
          onDeleteAdjustment={data.deleteAdjustment}
          countCoveredEntries={countCoveredEntries}
          loadBalanceAt={loadBalanceAt}
          onEditAdjustment={async (adj, changes) => { await data.editAdjustment(adj.id, changes); data.reload(); }}
        />
      ) : null}
      {modal === "deactivate" ? (
        <ConfirmDialog
          titleSans="Desativar"
          titleSerif="conta"
          message={`Desativar a conta "${name}"? Ela deixa de aparecer no saldo. Você pode reativá-la depois.`}
          confirmLabel="Desativar"
          danger
          busy={data.isSaving}
          onConfirm={confirmDeactivate}
          onClose={() => setModal(null)}
        />
      ) : null}
      {modal === "transfer" ? (
        <TransferModal
          accounts={accounts}
          onClose={() => setModal(null)}
          onSubmit={submitTransfer}
          onQuote={(base, quote) => getQuotation(organizationId, base, quote)}
          isSaving={data.isSaving}
          error={data.error}
          initialFromId={accountId}
          isMobile={isMobile}
          shortNameOf={(id) => overview?.investment_accounts?.find((i) => i.account_id === id)?.short_name ?? null}
          onDeclare={({ accountId: target, amount }) => router?.navigate?.(idlePositionTarget(target, amount))}
        />
      ) : null}
      {modal === "check" ? <CheckValueDialog organizationId={organizationId} accountId={accountId} isMobile={isMobile} onClose={() => setModal(null)} router={router} /> : null}
      {modal === "answer" ? (
        <PastFlowAnswerDialog
          organizationId={organizationId}
          mode="past"
          check={answerCheck}
          institutionName={institution?.name ?? null}
          institutionShortName={institution?.short_name ?? null}
          currency={currency ?? "BRL"}
          today={today}
          isMobile={isMobile}
          onClose={() => { setModal(null); setAnswerCheckId(null); }}
          router={router}
        />
      ) : null}
      <UndoToast toast={notices.notice ? { id: notices.notice.id, label: notices.notice.text } : null} onUndo={notices.notice?.undo ? () => notices.undo() : undefined} ttlMs={null} variant="cards" isMobile={isMobile} />
    </PageEnter>
  );
}

function MobileButton({ children, onClick, dark = false, full = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ ...TYPE.buttonMobile, height: CONTROL_H.lg, width: full ? "100%" : undefined, borderRadius: RADIUS.control, border: `1.5px solid ${dark ? T.ink : T.border}`, background: dark ? T.ink : T.surface, color: dark ? T.surface : T.ink, cursor: "pointer" }}
    >
      {children}
    </button>
  );
}
