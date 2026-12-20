import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";

import { Btn, PageEnter, PageTitle } from "../components/primitives.jsx";
import { useHasMobileChrome, useMobileMenu } from "../layouts/mobileChrome.js";
import { CARD_PAD, RADIUS, SPACE, T } from "../tokens";
import { TYPE } from "../typography";
import { getQuotation } from "../../api/transfers";
import { listStatementImportDrafts } from "../../api/statementImports";
import { AccountFormModal } from "../features/accounts/AccountFormModal.jsx";
import { accountsFreshnessLabel } from "../features/accounts/accountsFreshness.js";
import { TransferModal } from "../features/accounts/TransferModal.jsx";
import { useAccountsData, useAccountsOverview } from "../features/accounts/useAccountsData.js";
import { idlePositionTarget } from "../features/accounts/detail/accountDetailModel.js";
import { AccountsMobileHeader } from "../features/accounts/overview/AccountsMobileHeader.jsx";
import { AccountSummaryCards, AccountSummarySkeleton } from "../features/accounts/overview/AccountSummaryCards.jsx";
import { AccountCardGrid, AccountGridSkeleton, SectionLabel, WithoutInstitution } from "../features/accounts/overview/AccountCardGrid.jsx";
import { availableLabel, cashAccountsView } from "../features/accounts/overview/accountsOverviewModel.js";
import { ChangesPanel, ChangesPanelSkeleton } from "../features/accounts/overview/ChangesPanel.jsx";
import { CheckValueDialog } from "../features/portfolio/shared/CheckValueDialog.jsx";

// Mora em features/accounts para a Visão Geral usar a mesma regra; reexportado aqui.
export { accountsFreshnessLabel } from "../features/accounts/accountsFreshness.js";

/** Estado “Erro das contas” (B3 §5): a falha de E21 é a falha da tela inteira; os números ficam “—”. */
function LoadError({ onRetry }) {
  return (
    <div role="alert" data-state="overview-error" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, padding: CARD_PAD.desktop, display: "flex", flexDirection: "column", gap: SPACE[6], alignItems: "flex-start" }}>
      <div style={{ ...TYPE.cardTitle, color: T.ink }}>Não foi possível carregar suas contas.</div>
      <div style={{ ...TYPE.rowText, color: T.inkLight }}>Seus dados estão guardados. Confira a conexão e tente de novo.</div>
      <button type="button" onClick={onRetry} style={{ ...TYPE.link, color: T.blue, background: "none", border: "none", padding: 0, cursor: "pointer" }}>Tentar de novo</button>
    </div>
  );
}

/**
 * Minhas Contas (B3): cartões de resumo, “O que mudou” e a grade de contas, numa leitura só (E21). O cadastro da conta
 * (nova conta, transferir) segue como hoje; editar, ajustar saldo, importar extrato e desativar passaram para o ⋯ do detalhe (B4).
 */
export function AccountsPage({
  organizationId,
  dataMode = "live",
  isMobile = false,
  transactionsRefreshToken = 0,
  /** “Continuar conciliação” na conta com rascunho (fincla-api#518); `null` esconde. Recebe (accountId, importId). */
  onContinueReconciliation = null,
  /** “Nova transação” com a conta preenchida (arrastar a conta no celular). Sem ela, abre Transações já filtradas na conta. */
  onNewTransaction = null,
}) {
  const enabled = !!organizationId && dataMode === "live";
  const router = useRouter({ warn: false });
  const hasChrome = useHasMobileChrome();
  // A LENTE (#138): em que moeda ler o total do saldo. `null` = a moeda base. Vive só em `useState`: recarregar a página volta
  // para a base (nenhuma preferência persistida).
  const [lente, setLente] = useState(null);
  const overviewRes = useAccountsOverview({ organizationId, lente, enabled, refreshKey: transactionsRefreshToken });
  const data = useAccountsData({ organizationId, enabled, refreshKey: transactionsRefreshToken });
  // F36-7: trocar o “ver em” muda a chave da leitura (o hook devolve `loading` sem dado). Enquanto a nova chega, o último E21 da
  // MESMA organização continua na tela (sem esqueleto, sem desmontar o seletor); a “atualizando…” do rótulo de frescor cobre o intervalo.
  const lastOverview = useRef({ organizationId: null, data: null });
  if (overviewRes.status === "ready" && overviewRes.data) lastOverview.current = { organizationId, data: overviewRes.data };
  const overview = overviewRes.data ?? (lastOverview.current.organizationId === organizationId ? lastOverview.current.data : null);

  const [showNova, setShowNova] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferEnds, setTransferEnds] = useState({ from: null, to: null });
  const [checkFor, setCheckFor] = useState(null);
  // Troca de organização: nenhuma janela aberta atravessa para a outra.
  useEffect(() => {
    setShowNova(false);
    setShowTransfer(false);
    setCheckFor(null);
    setLente(null);
  }, [organizationId]);

  // Conciliação em andamento por conta (fincla-api#518): o rascunho vive no servidor; informação acessória (se falhar, a tela segue).
  const [draftByAccount, setDraftByAccount] = useState({});
  const offersContinue = !!onContinueReconciliation;
  useEffect(() => {
    if (!enabled || !offersContinue) return undefined;
    let alive = true;
    listStatementImportDrafts(organizationId)
      .then((drafts) => {
        if (!alive) return;
        const byAccount = {};
        for (const d of drafts) if (!byAccount[d.account_id]) byAccount[d.account_id] = d.id;
        setDraftByAccount(byAccount);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [enabled, organizationId, offersContinue, transactionsRefreshToken]);

  const cash = useMemo(() => cashAccountsView(overview), [overview]);
  const institutions = overview?.investment_accounts ?? [];
  const today = overview?.today ?? null;
  const currencies = useMemo(() => {
    const base = overview?.available?.total?.consolidation?.target_currency;
    const codes = [...(overview?.available?.total?.by_currency ?? []), ...(overview?.invested?.by_currency ?? [])].map((m) => m.currency);
    return [...new Set([...(base ? [base] : []), ...codes])].sort();
  }, [overview]);

  const accounts = data.accounts ?? [];
  const accountCount = cash.length + institutions.length;
  const canTransfer = (enabled && overview ? accountCount : accounts.length) >= 2;
  const typeById = useMemo(() => Object.fromEntries(accounts.map((a) => [a.account_id, a.type])), [accounts]);
  const shortNameOf = (id) => institutions.find((i) => i.account_id === id)?.short_name ?? null;

  const openAccount = (id) => router?.navigate?.({ to: `/accounts/${encodeURIComponent(id)}` });
  const newTransactionIn = (id) => {
    if (onNewTransaction) onNewTransaction(id);
    else router?.navigate?.({ to: "/transactions", search: { fc_account: id } });
  };
  const openTransfer = (ends = {}) => { setTransferEnds({ from: ends.from ?? null, to: ends.to ?? null }); setShowTransfer(true); };

  const mobileActions = [
    { key: "new-account", label: "Nova conta", onRun: () => setShowNova(true) },
    ...(canTransfer ? [{ key: "transfer", label: "Transferir", onRun: () => openTransfer() }] : []),
  ];
  // O mesmo ⋯ vale na barra de cima (que só aparece depois de rolar) e no topo parado da tela (MC-M1).
  useMobileMenu(isMobile && hasChrome ? mobileActions : []);

  async function handleAccountSubmit(payload) {
    try {
      await data.createAccount(payload);
      setShowNova(false);
    } catch {
      /* erro fica em data.error, exibido no modal */
    }
  }

  async function handleTransfer(payload) {
    try {
      const created = await data.transfer(payload);
      // Para uma conta da carteira o modal vira “Transferência feita” (B9) e quem fecha é ele; nas outras, fecha como hoje.
      if (!(typeById[payload.to_account_id] === "investment" || typeById[payload.to_account_id] === "crypto")) setShowTransfer(false);
      return created;
    } catch {
      return null; /* erro em data.error */
    }
  }

  const loading = enabled && !overview && (overviewRes.status === "loading" || overviewRes.status === "idle");
  const failed = enabled && overviewRes.status === "error";
  const ready = enabled && overviewRes.status !== "error" && overview;
  const empty = !enabled || (ready && accountCount === 0 && !overview.invested?.without_institution);
  const freshness = accountsFreshnessLabel(
    { isLoading: overviewRes.status === "loading" || overviewRes.isRefreshing, hasLoaded: overviewRes.status === "ready", refreshFailed: Boolean(overviewRes.refreshError) },
    enabled,
  );

  const swipeCash = (a) => [
    { label: "Transferir", onRun: () => openTransfer({ from: a.id }) },
    { label: "Nova transação", onRun: () => newTransactionIn(a.id) },
  ];
  const swipeInstitution = (a) => [
    { label: "Conferir valor", onRun: () => setCheckFor(a.account_id) },
    { label: "Transferir", onRun: () => openTransfer({ to: a.account_id }) },
  ];
  const withoutInstitution = overview?.invested?.without_institution ?? null;

  return (
    <PageEnter>
      <div style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[14] : SPACE[16], minWidth: 0 }}>
        {/* Cabeçalho: no celular com o shell, título grande + ⋯ parados no topo (MC-M1; a barra de cima só aparece ao rolar); sem o shell, os botões ficam aqui. */}
        {isMobile && hasChrome ? <AccountsMobileHeader actions={mobileActions} /> : (
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE[12], flexWrap: "wrap" }}>
            <PageTitle sans="Minhas" serif="Contas" />
            <div style={{ display: "flex", gap: SPACE[8], flexWrap: "wrap" }}>
              {canTransfer ? <Btn size={isMobile ? "sm" : "md"} variant="outGray" onClick={() => openTransfer()}>⇄ Transferir</Btn> : null}
              <Btn size={isMobile ? "sm" : "md"} variant="dark" onClick={() => setShowNova(true)}>+ Nova conta</Btn>
            </div>
          </div>
        )}

        {data.error && !showNova && !showTransfer ? (
          <div role="alert" style={{ ...TYPE.note, color: T.red, background: T.redLight, borderRadius: RADIUS.controlSm, padding: `${SPACE[8]}px ${SPACE[12]}px` }}>{data.error}</div>
        ) : null}

        {loading ? (
          <>
            <AccountSummarySkeleton isMobile={isMobile} />
            <ChangesPanelSkeleton isMobile={isMobile} />
            <AccountGridSkeleton isMobile={isMobile} />
          </>
        ) : failed ? (
          <LoadError onRetry={overviewRes.retry} />
        ) : empty ? (
          <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, padding: `${SPACE[28]}px ${SPACE[20]}px`, textAlign: "center" }}>
            <div style={{ fontSize: 26 /* tokens-ok: emoji da tela vazia de hoje */ }}>🏦</div>
            <div style={{ ...TYPE.rowName, color: T.ink, marginTop: SPACE[8] }}>Nenhuma conta ainda</div>
            <div style={{ ...TYPE.support, color: T.inkLight, marginTop: SPACE[4], marginBottom: SPACE[14] }}>Cadastre sua primeira conta para acompanhar o saldo.</div>
            <Btn variant="dark" onClick={() => setShowNova(true)}>+ Criar primeira conta</Btn>
          </div>
        ) : ready ? (
          <>
            <AccountSummaryCards overview={overview} isMobile={isMobile} freshness={freshness} lente={lente} onLenteChange={setLente} currencies={currencies} today={today} />
            <ChangesPanel overview={overview} isMobile={isMobile} today={today} onOpenAccount={openAccount} />
            {cash.length ? (
              <section style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>
                <SectionLabel isMobile={isMobile}>{availableLabel("cash", overview.available.account_count)}</SectionLabel>
                <AccountCardGrid variant="cash" items={cash} today={today} isMobile={isMobile} onOpen={openAccount} draftByAccount={draftByAccount} onContinueReconciliation={onContinueReconciliation} swipeActions={isMobile ? swipeCash : null} />
              </section>
            ) : null}
            {institutions.length || withoutInstitution ? (
              <section style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>
                <SectionLabel isMobile={isMobile}>{availableLabel("invested", overview.invested.account_count)}</SectionLabel>
                <AccountCardGrid
                  variant="institution"
                  items={institutions}
                  today={today}
                  isMobile={isMobile}
                  onOpen={openAccount}
                  swipeActions={isMobile ? swipeInstitution : null}
                  trailing={withoutInstitution ? <WithoutInstitution summary={withoutInstitution} isMobile={isMobile} onOpen={() => router?.navigate?.({ to: "/investments" })} /> : null}
                />
              </section>
            ) : null}
          </>
        ) : null}
      </div>

      {showNova ? (
        <AccountFormModal account={null} onClose={() => setShowNova(false)} onSubmit={handleAccountSubmit} isSaving={data.isSaving} error={data.error} />
      ) : null}

      {showTransfer ? (
        <TransferModal
          accounts={accounts}
          onClose={() => setShowTransfer(false)}
          onSubmit={handleTransfer}
          onQuote={(base, quote) => getQuotation(organizationId, base, quote)}
          isSaving={data.isSaving}
          error={data.error}
          initialFromId={transferEnds.from}
          initialToId={transferEnds.to}
          isMobile={isMobile}
          shortNameOf={shortNameOf}
          onDeclare={({ accountId, amount }) => router?.navigate?.(idlePositionTarget(accountId, amount))}
        />
      ) : null}

      {checkFor ? <CheckValueDialog organizationId={organizationId} accountId={checkFor} isMobile={isMobile} onClose={() => setCheckFor(null)} router={router} /> : null}
    </PageEnter>
  );
}
