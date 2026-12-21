import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";

import { updateInstitution } from "../../../../api/portfolio";
import { Btn, Card } from "../../../components/primitives.jsx";
import { SkelBlock, SkelText } from "../../../components/Skeleton.jsx";
import { useMobileMenu, useMobileTop } from "../../../layouts/mobileChrome.js";
import { CARD_PAD, RADIUS, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { useSwipeActions } from "../../transactions/useSwipeActions.js";
import { useClientView } from "../../clientView/clientViewContext.js";
import { usePortfolioSummary } from "../model/usePortfolioSummary.js";
import { notifyPortfolioChanged } from "../model/portfolioInvalidation.js";
import { alertErrorText, sortAlerts } from "../shared/alertModel.js";
import { CheckValueDialog } from "../shared/CheckValueDialog.jsx";
import { DetailInvite } from "../shared/DetailInvite.jsx";
import { PastFlowAnswerDialog } from "../shared/PastFlowAnswerDialog.jsx";
import { PortfolioAlertCard } from "../shared/PortfolioAlertCard.jsx";
import { showPortfolioNotice, useClearPortfolioNoticeOnOrganizationChange } from "../shared/portfolioNotice.jsx";
import { SnoozedAlertsLine } from "../shared/SnoozedAlertsLine.jsx";
import { SnoozedAlertsPanel } from "../shared/SnoozedAlertsPanel.jsx";
import { useAlertActions } from "../shared/useAlertActions.js";
import { SuggestionsSection } from "../suggestions/SuggestionsSection.jsx";
import { ClassFilterList } from "./ClassFilterList.jsx";
import { InstitutionList } from "./InstitutionList.jsx";
import { PortfolioEmptyState } from "./PortfolioEmptyState.jsx";
import { PortfolioHeader } from "./PortfolioHeader.jsx";
import { PortfolioMobileMenu } from "./PortfolioMobileMenu.jsx";
import { ReturnsCard } from "./ReturnsCard.jsx";
import { TotalCard } from "./TotalCard.jsx";
import { SORT_OPTIONS, alertTarget, filterView, homeState, inviteCopy } from "./homeModel.js";

const PATH = "/investments";
const INVITE_DISMISSED_NOTICE = "Convite escondido por 30 dias.";
const REFRESH_ERROR_NOTICE = "Não foi possível atualizar a lista. Mostrando a que já estava na tela.";

/** O que a tela mostra enquanto lê a primeira vez (B1 §5): as medidas dos blocos, sem número inventado. */
function HomeSkeleton({ isMobile }) {
  const total = (
    <Card style={{ padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop, borderRadius: RADIUS.card, boxShadow: "none", display: "flex", flexDirection: "column", gap: SPACE[12] }}>
      <SkelBlock height={36} width="60%" />
      <SkelText sample="R$ 103.100,95 + US$ 1.741,20" style={TYPE.support} />
      <SkelBlock height={12} width="100%" />
    </Card>
  );
  const numbers = (
    <Card style={{ padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop, borderRadius: RADIUS.card, boxShadow: "none", display: "flex", flexDirection: "column", gap: SPACE[14] }}>
      {[0, 1, 2].map((i) => <SkelBlock key={i} height={22} width="40%" />)}
    </Card>
  );
  const list = (
    <Card style={{ padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop, borderRadius: RADIUS.card, boxShadow: "none", display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      {[0, 1, 2].map((i) => (
        <div key={i} data-testid="portfolio-skeleton-row" style={{ display: "flex", flexDirection: "column", gap: SPACE[6], padding: `${SPACE[10]}px 0` }}>
          <SkelText sample="XP Investimentos" style={TYPE.rowName} />
          <SkelBlock height={SPACE[12]} width="60%" />
        </div>
      ))}
    </Card>
  );
  return (
    <div role="status" aria-busy="true" aria-label="Carregando investimentos" style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[16] }}>
      {isMobile ? <>{total}{numbers}</> : <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.55fr) minmax(0, 1fr)", gap: SPACE[14] }}>{total}{numbers}</div>}
      {list}
    </div>
  );
}

/** Erro da leitura (B1 §5): nunca o Vazio; o título e os botões continuam. */
function HomeError({ onRetry }) {
  return (
    <div data-spec="B1-error" role="alert" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[8], padding: `${SPACE[16]}px 0` }}>
      <span aria-hidden="true" style={{ ...TYPE.cardTitle, color: T.redDeep }}>!</span>
      <span style={{ ...TYPE.cardTitle, color: T.ink }}>Não foi possível carregar seus investimentos.</span>
      <span style={{ ...TYPE.rowText, color: T.inkMid }}>Seus dados estão guardados. Confira a conexão e tente de novo.</span>
      <Btn variant="secondary" size="lg" onClick={onRetry}>Tentar de novo</Btn>
    </div>
  );
}

/**
 * Sem a leitura nova na mão (troca de ordem), a tela continua com a última da MESMA organização (A5: nada pisca); outra
 * organização nunca herda a leitura da anterior. Erro 403/404 apaga a última leitura (quem perdeu o acesso não a vê de
 * volta ao tentar de novo); outro erro de uma troca de ordem mantém a última leitura e devolve `refreshError`.
 */
function useStickyData(resource, organizationId, sort) {
  const last = useRef({ organizationId: null, data: null, sort: null });
  const lost = resource.status === "error" && (resource.error?.forbidden || resource.error?.notFound);
  if (resource.status === "ready" && resource.data) last.current = { organizationId, data: resource.data, sort };
  else if (lost || last.current.organizationId !== organizationId) last.current = { organizationId: null, data: null, sort: null };
  const mine = last.current.organizationId === organizationId && last.current.data;
  if (resource.status === "loading" && mine) {
    return { ...resource, status: "ready", data: last.current.data, isRefreshing: true, shownSort: last.current.sort };
  }
  if (resource.status === "error" && mine) {
    return { ...resource, status: "ready", data: last.current.data, error: null, refreshError: resource.error, shownSort: last.current.sort };
  }
  return resource;
}

/**
 * Meus Investimentos (B1) e Vazio (B2). A leitura é uma só (E1): erro nunca vira Vazio e carregando nunca vira Vazio; os
 * números, a ordem e os selos vêm do servidor (`homeModel`). Avisos, resposta do mês, conferência de uma instituição e “Colocou ou
 * tirou dinheiro?” usam as peças compartilhadas; o cadastro, a conferência do lote e “O que tem aqui?” são outras rotas.
 * `navigate(path)` é injetável para testes; sem ele usa o roteador.
 */
export function PortfolioHomeScreen({ isMobile = false, organizationId, navigate: navigateProp = null }) {
  const router = useRouter({ warn: false });
  const clientView = useClientView();
  const clientName = clientView.isClientView ? clientView.clientFirstName || null : null;
  const go = useCallback((path) => {
    if (navigateProp) { navigateProp(path); return; }
    router?.navigate({ to: path });
  }, [navigateProp, router]);

  const [sort, setSort] = useState(SORT_OPTIONS[0].value);
  const [filter, setFilter] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [sheet, setSheet] = useState(false);
  const [snoozedOpen, setSnoozedOpen] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [hiddenInvite, setHiddenInvite] = useState(null);
  const inviteSending = useRef(false);
  const advance = useRef(false);
  const swipe = useSwipeActions();

  const resource = useStickyData(usePortfolioSummary({ organizationId, sort }), organizationId, sort);
  const state = homeState(resource);
  const data = state === "active" || state === "empty" ? resource.data : null;
  const today = data?.today ?? null;

  useClearPortfolioNoticeOnOrganizationChange(organizationId);
  // A leitura nova falhou (não por acesso): a lista que está na tela fica, a ordem volta à dela e o aviso diz o que houve.
  const refreshError = resource.refreshError ?? null;
  useEffect(() => {
    if (!refreshError) return;
    showPortfolioNotice({ id: "portfolio-refresh-error", text: REFRESH_ERROR_NOTICE, isMobile, router, arrivePath: PATH });
    if (resource.shownSort && resource.shownSort !== sort) setSort(resource.shownSort);
  }, [refreshError]); // eslint-disable-line react-hooks/exhaustive-deps
  const alerts = useAlertActions({ organizationId, today, isMobile, clientName, router, arrivePath: PATH, data });

  // Trocar de organização descarta tudo o que era da anterior: filtro, janelas e painel.
  useEffect(() => { setFilter(null); setDialog(null); setSheet(false); setSnoozedOpen(false); setHiddenInvite(null); }, [organizationId]);
  // O filtro de uma classe que sumiu da leitura (a carteira mudou) cai sozinho.
  const filtered = data && filter ? filterView(data, filter) : null;
  useEffect(() => { if (filter && data && !filtered) setFilter(null); }, [filter, data, filtered]);

  const openCreate = () => go(`${PATH}/new/quick`);
  const openCheck = () => go(`${PATH}/check`);
  const openFlow = () => setDialog({ type: "flow" });
  const openAnswer = (queue) => setDialog({ type: "answer", queue, index: 0 });
  const closeDialog = () => setDialog(null);

  const empty = state === "empty";
  useMobileTop(isMobile ? {} : null);
  useMobileMenu(isMobile && (state === "active" || state === "empty") ? [
    { key: "create", label: "Informar um investimento", onRun: openCreate },
    ...(empty ? [] : [
      { key: "check", label: "Conferir valores do mês", onRun: openCheck },
      { key: "flow", label: "Colocou ou tirou dinheiro?", onRun: openFlow },
      ...SORT_OPTIONS.map((option, index) => ({ key: `sort-${option.value}`, label: option.label[0].toUpperCase() + option.label.slice(1), checked: sort === option.value, onRun: () => setSort(option.value), ...(index === 0 ? { divider: true, sectionLabel: "Ordenar a lista" } : {}) })),
    ]),
  ] : []);

  const dismissInvite = async (invite) => {
    if (inviteSending.current) return;
    inviteSending.current = true;
    setInviteBusy(true);
    try {
      const result = await updateInstitution(organizationId, invite.account_id, { detail_invite_dismissed: true });
      setHiddenInvite(invite.account_id);
      notifyPortfolioChanged(organizationId, { accountId: invite.account_id });
      showPortfolioNotice({ id: `invite:${invite.account_id}`, text: INVITE_DISMISSED_NOTICE, undo: result?.undo ?? null, isMobile, router, arrivePath: PATH, organizationId, accountId: invite.account_id, onUndone: () => setHiddenInvite(null) });
    } catch (error) {
      showPortfolioNotice({ id: `invite-error:${Date.now()}`, text: alertErrorText(error?.response?.data?.detail?.error ?? null), isMobile, router, arrivePath: PATH });
    } finally {
      inviteSending.current = false;
      setInviteBusy(false);
    }
  };

  const header = (
    <PortfolioHeader isMobile={isMobile} actions={!empty} onCheck={openCheck} onCreate={openCreate} onMore={() => setSheet(true)} moreOpen={sheet} />
  );

  let body;
  if (state === "error") {
    body = <HomeError onRetry={resource.retry} />;
  } else if (state === "loading") {
    body = <HomeSkeleton isMobile={isMobile} />;
  } else if (empty) {
    body = (
      <>
        <PortfolioEmptyState isMobile={isMobile} onCreate={openCreate} />
        <SuggestionsSection suggestions={data.suggestions} organizationId={organizationId} institutions={data.institutions} today={today} isMobile={isMobile} />
      </>
    );
  } else {
    const activeAlerts = sortAlerts(data.alerts?.active).filter((alert) => !alerts.hiddenKeys.has(alert.alert_key));
    const invite = data.detail_invite?.account_id === hiddenInvite ? null : inviteCopy(data.detail_invite);
    const cards = [
      <TotalCard key="total" data={data} isMobile={isMobile} onClassPress={setFilter} onIdlePress={(accountId) => go(`${PATH}/idle/${accountId}`)} />,
      <ReturnsCard key="returns" data={data} isMobile={isMobile} onRespond={openAnswer} onCheckNow={openCheck} />,
    ];
    body = (
      <>
        {activeAlerts.length || data.alerts?.snoozed?.count ? (
          <div data-spec="I5" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
            {activeAlerts.map((alert) => (
              <PortfolioAlertCard
                key={alert.alert_key}
                alert={alert}
                today={today}
                isMobile={isMobile}
                swipe={swipe}
                busy={alerts.busyKeys.has(alert.alert_key)}
                onOpen={() => { const target = alertTarget(alert); if (target) go(target); }}
                onPrimary={() => (alert.kind === "maturity" ? (alertTarget(alert) ? go(alertTarget(alert)) : null) : setDialog({ type: "check", accountId: alert.open_target?.id ?? alert.subject_id }))}
                onSnooze={alerts.snooze}
                onDismiss={alerts.dismiss}
              />
            ))}
            <SnoozedAlertsLine snoozed={data.alerts.snoozed} today={today} onSee={() => setSnoozedOpen(true)} />
          </div>
        ) : null}
        {isMobile ? cards : <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.55fr) minmax(0, 1fr)", gap: SPACE[14] }}>{cards}</div>}
        {invite ? (
          <DetailInvite
            title={invite.title}
            body={<>{invite.lead}<strong>{invite.amount}</strong>{invite.mid}<strong>{invite.name}</strong>{invite.tail}</>}
            primaryLabel={invite.primary}
            onPrimary={() => go(invite.target)}
            onLater={() => dismissInvite(data.detail_invite)}
            busy={inviteBusy}
            isMobile={isMobile}
          />
        ) : null}
        {filtered ? (
          <ClassFilterList view={filtered} assetClass={filter.assetClass} isMobile={isMobile} onClear={() => setFilter(null)} onOpen={go} />
        ) : (
          <InstitutionList data={data} sort={sort} onSort={setSort} isMobile={isMobile} onOpen={(accountId) => go(`/accounts/${accountId}`)} onIdle={(accountId) => go(`${PATH}/idle/${accountId}`)} />
        )}
        {isMobile ? (
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
            <Btn variant="secondary" size="xl" full data-spec="I-M19" onClick={openCheck} style={{ borderRadius: RADIUS.chip }}>Conferir valores do mês</Btn>
            <span data-spec="I-M20" style={{ ...TYPE.rowMeta, color: T.inkGhost, textAlign: "center" }}>Você informa o valor de hoje; o Fincla soma tudo e mostra quanto rendeu.</span>
          </div>
        ) : null}
        <SuggestionsSection suggestions={data.suggestions} organizationId={organizationId} institutions={data.institutions} today={today} isMobile={isMobile} />
      </>
    );
  }

  const answer = dialog?.type === "answer" ? dialog.queue[dialog.index] : null;
  const base = data?.totals?.consolidation?.target_currency ?? "BRL";
  const common = { organizationId, today, isMobile, router, arrivePath: PATH };
  return (
    <div data-page="investments" data-state={state} style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[16], minWidth: 0 }}>
      {header}
      {body}
      {sheet && (state === "active" || state === "empty") ? (
        <PortfolioMobileMenu empty={empty} sort={sort} onSort={setSort} onCreate={openCreate} onCheck={openCheck} onFlow={openFlow} onClose={() => setSheet(false)} />
      ) : null}
      {snoozedOpen ? (
        <SnoozedAlertsPanel snoozed={data?.alerts?.snoozed} today={today} isMobile={isMobile} busyId={[...alerts.busyKeys].find((k) => !String(k).includes(":")) ?? null} onRestore={alerts.restore} onClose={() => setSnoozedOpen(false)} />
      ) : null}
      {answer ? (
        <PastFlowAnswerDialog
          key={answer.check_id}
          {...common}
          check={answer}
          institutionName={answer.name}
          institutionShortName={answer.short_name}
          accountId={answer.account_id}
          currency={base}
          onSaved={() => { advance.current = dialog.index + 1 < dialog.queue.length; }}
          onClose={() => {
            if (advance.current) { advance.current = false; setDialog({ ...dialog, index: dialog.index + 1 }); } else closeDialog();
          }}
        />
      ) : null}
      {dialog?.type === "flow" && data ? <PastFlowAnswerDialog {...common} mode="declaration" institutions={data.institutions} currency={base} onClose={closeDialog} /> : null}
      {dialog?.type === "check" ? <CheckValueDialog {...common} accountId={dialog.accountId} onClose={closeDialog} /> : null}
    </div>
  );
}

