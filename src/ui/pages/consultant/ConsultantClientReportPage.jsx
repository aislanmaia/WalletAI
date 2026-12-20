import React from "react";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";

import { Card } from "../../components/primitives";
import { T } from "../../tokens";
import { G } from "../../typography";
import { useConsultantClients } from "../../features/consultant/useConsultantClients";
import { useFinancialHealthData } from "../../features/health/useFinancialHealthData";
import { useClientCategories } from "../../features/consultant/useClientCategories";
import { useClientTransactions } from "../../features/consultant/useClientTransactions";
import { useClientCreditCards } from "../../features/consultant/useClientCreditCards";
import { useClientMonthlyEvolution } from "../../features/consultant/useClientMonthlyEvolution";
import { useConsultantClientProfile } from "../../features/consultant/useConsultantClientProfile";
import { useGoalsData } from "../../features/goals/useGoalsData";
import { ConsultantClientReportHeader } from "../../features/consultant/ConsultantClientReportHeader";
import { ConsultantEvaluationDrawer } from "../../features/consultant/ConsultantEvaluationDrawer.jsx";
import { useEvaluationDrawer } from "../../features/consultant/useEvaluationDrawer.js";
import { useCanEvaluateClientWithAi } from "../../features/consultant/consultantAiAccess.js";
import { ConsultantClientReportTabs } from "../../features/consultant/ConsultantClientReportTabs";
import { ConsultantClientOverviewTab } from "../../features/consultant/ConsultantClientOverviewTab";
import { ConsultantClientTransactionsTab } from "../../features/consultant/ConsultantClientTransactionsTab";
import { ConsultantClientCardsTab } from "../../features/consultant/ConsultantClientCardsTab";
import { ConsultantClientCategoriesTab } from "../../features/consultant/ConsultantClientCategoriesTab";
import { ConsultantClientDebtsTab } from "../../features/consultant/ConsultantClientDebtsTab";
import { ConsultantClientInvestmentsTab } from "../../features/consultant/ConsultantClientInvestmentsTab";
import { Icon, useIsNarrow } from "../../features/consultant/consultantUi";
import { resolveClientReportState } from "../../features/consultant/consultantClientReport";
import { DEFAULT_CLIENT_REPORT_TAB, isClientReportTab } from "../../features/consultant/consultantReportTabs";
import { LeaveDialog } from "../PortfolioCheckPage.jsx";
import { PendingToday } from "../../features/cardHub/useToday.js";
import { DashboardPeriodSelector } from "../../features/dashboard/DashboardPeriodSelector.jsx";
import {
  normalizeCustomRange,
  parseLocalYmd,
  rangeForDashboardPreset,
} from "../../features/dashboard/dashboardDateRange.js";

function EmptyState({ title, text, action }) {
  return (
    <Card style={{ padding: "40px 24px", textAlign: "center" }}>
      <div style={{ ...G, fontSize: 15, fontWeight: 800, color: T.ink, marginBottom: 6 }}>{title}</div>
      <div style={{ ...G, fontSize: 12.5, color: T.inkLight, lineHeight: 1.6, maxWidth: 380, margin: "0 auto" }}>{text}</div>
      {action}
    </Card>
  );
}

/**
 * Relatório do cliente (RF.1b, S3) — rota `/consultant/clients/$id` ($id = org do
 * cliente). O "Abrir" da carteira leva aqui. Entrega o cabeçalho (avatar/anel/
 * saúde/ações), as abas e a aba "Visão geral" fiel à referência de design, que
 * consome os reads por-org com `organization_id` = org do cliente:
 * `/financial-health/score` (KPIs+diagnóstico+metas), `/analytics/by-category`
 * (donut + aba Categorias) e `/goals` (metas). Todas as abas ativas: Visão geral
 * (RF.1b), Transações (RF.2), Cartões (RF.3), Categorias (RF.4).
 *
 * Estados: cliente na carteira → relatório; ainda carregando → "carregando";
 * erro sem lista → "erro"; carregou e o id não é cliente do consultor →
 * "não encontrado" (protege deep-links inválidos e ids fora da carteira).
 */
export function ConsultantClientReportPage() {
  const evaluation = useEvaluationDrawer();
  const canEvaluate = useCanEvaluateClientWithAi();
  const { id } = useParams({ strict: false });
  const navigate = useNavigate();
  const narrow = useIsNarrow(760);
  const { clients, hasLoaded, isLoading, error } = useConsultantClients();

  const { status, client } = resolveClientReportState({ clients, id, hasLoaded, isLoading, error });

  const search = useSearch({ strict: false });
  const [tab, setTab] = React.useState(() => (isClientReportTab(search?.tab) ? search.tab : DEFAULT_CLIENT_REPORT_TAB));
  // Valores digitados na conferência do lote (aba Investimentos): trocar de aba os perderia em silêncio.
  const [investmentsUnsaved, setInvestmentsUnsaved] = React.useState(null); // null | { title, body, stay } (cópia do fluxo)
  const investmentsDirty = Boolean(investmentsUnsaved);
  const setInvestmentsDirty = React.useCallback((dirty, copy = null) => setInvestmentsUnsaved(dirty ? (copy ?? {}) : null), []);
  const [pendingTab, setPendingTab] = React.useState(null);
  const selectTab = React.useCallback((next) => {
    if (next !== tab && tab === "investments" && investmentsDirty) { setPendingTab(next); return; }
    setTab(next);
  }, [tab, investmentsDirty]);
  // F-H4: o "hoje" do relatório é o da organização DO CLIENTE (`today` do item de `GET /v1/consultant/clients`),
  // nunca o da organização ativa do consultor nem o relógio do aparelho. Sem ele ainda, nada é pedido.
  const clientToday = typeof client?.today === "string" && parseLocalYmd(client.today) ? client.today : null;
  const initialPeriod = React.useMemo(
    () => (clientToday ? rangeForDashboardPreset("este_mes", parseLocalYmd(clientToday)) : null),
    [clientToday],
  );
  const [periodPreset, setPeriodPreset] = React.useState("este_mes");
  const [customStart, setCustomStart] = React.useState("");
  const [customEnd, setCustomEnd] = React.useState("");
  React.useEffect(() => {
    if (initialPeriod && !customStart && !customEnd) {
      setCustomStart(initialPeriod.start);
      setCustomEnd(initialPeriod.end);
    }
  }, [initialPeriod, customStart, customEnd]);
  const period = React.useMemo(() => {
    if (!clientToday) return { start: "", end: "" };
    return periodPreset === "personalizado"
      ? normalizeCustomRange(customStart, customEnd) ?? initialPeriod
      : rangeForDashboardPreset(periodPreset, parseLocalYmd(clientToday));
  }, [clientToday, customEnd, customStart, initialPeriod, periodPreset]);
  const changeCustomDates = React.useCallback(({ start, end }) => {
    setCustomStart(start);
    setCustomEnd(end);
  }, []);
  // Os reads por-org só disparam quando o cliente é de fato da carteira (status
  // ready): evita buscas para um id inválido/fora da carteira.
  const ready = status === "ready" && Boolean(clientToday);
  const health = useFinancialHealthData({ organizationId: id, enabled: ready });
  const categories = useClientCategories({
    organizationId: id,
    dateStart: period.start,
    dateEnd: period.end,
    enabled: ready,
  });
  const goals = useGoalsData({ organizationId: id, enabled: ready, today: clientToday });
  // Evolução mensal (por-org) — só na aba Visão geral (default), onde o card vive.
  const evolution = useClientMonthlyEvolution({ organizationId: id, enabled: ready && tab === "overview" });
  // Perfil privado (notas/tags) do consultor sobre o cliente — aba Visão geral.
  const profile = useConsultantClientProfile({ organizationId: id, enabled: ready && tab === "overview" });
  // Transações só carregam ao abrir a aba (evita um fetch pesado no Overview).
  const transactions = useClientTransactions({
    organizationId: id,
    dateStart: period.start,
    dateEnd: period.end,
    enabled: ready && tab === "transactions",
  });
  // Cartões só carregam ao abrir a aba (a resolução de fatura corrente é pesada).
  const cards = useClientCreditCards({ organizationId: id, enabled: ready && tab === "cards", today: clientToday });

  const goToWallet = React.useCallback(() => {
    navigate({ to: "/consultant/clients" });
  }, [navigate]);

  const backLink = (
    <button
      type="button"
      onClick={goToWallet}
      style={{ ...G, marginTop: 16, background: "none", border: "none", color: T.blue, fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}
    >
      ← Voltar para a carteira
    </button>
  );

  return (
    <div style={{ ...G, width: "100%", boxSizing: "border-box", padding: "clamp(18px, 3.5vw, 32px) clamp(16px, 3.5vw, 40px) 48px", display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
      {status === "ready" && (
        <>
          <button
            type="button"
            onClick={goToWallet}
            style={{ ...G, display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: "none", color: T.inkLight, fontSize: 12.5, fontWeight: 600, cursor: "pointer", alignSelf: "flex-start", padding: 0 }}
          >
            <Icon name="chevron-left" size={15} color="currentColor" /> Clientes
          </button>
          <ConsultantClientReportHeader client={client}
            onEvaluate={canEvaluate ? evaluation.openFor : undefined} evaluateLocked={!canEvaluate} />
          <Card style={{ padding: narrow ? 14 : "14px 16px", display: "flex", alignItems: narrow ? "stretch" : "center", justifyContent: "space-between", gap: 14, flexDirection: narrow ? "column" : "row" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
              <div style={{ width: 36, height: 36, borderRadius: 10, background: T.grayLight, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icon name="calendar" size={17} color={T.inkMid} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ ...G, fontSize: 12.5, fontWeight: 800, color: T.ink }}>Período do relatório</div>
                <div style={{ ...G, marginTop: 2, fontSize: 11, color: T.inkLight, lineHeight: 1.45 }}>
                  Filtra transações e gastos por categoria deste cliente.
                </div>
              </div>
            </div>
            <div style={{ width: narrow ? "100%" : 300, flexShrink: 0 }}>
              {clientToday ? (
                <DashboardPeriodSelector
                  isMobile={narrow}
                  presetId={periodPreset}
                  onPresetChange={setPeriodPreset}
                  customStart={customStart}
                  customEnd={customEnd}
                  onCustomDatesChange={changeCustomDates}
                  todayYmd={clientToday}
                />
              ) : (
                <PendingToday state="loading" />
              )}
            </div>
          </Card>
          <ConsultantClientReportTabs active={tab} onSelect={selectTab} />
          {pendingTab ? <LeaveDialog isMobile={narrow} copy={investmentsUnsaved?.title ? investmentsUnsaved : null} onStay={() => setPendingTab(null)} onLeave={() => { const next = pendingTab; setPendingTab(null); setInvestmentsDirty(false); setTab(next); }} /> : null}
          {tab === "overview" && (
            <ConsultantClientOverviewTab client={client} health={health} categories={categories} goals={goals} evolution={evolution} profile={profile} />
          )}
          {/* A moeda base do cliente (rotulada pela carteira) vai a cada aba: um cliente em
              dólar se lê em dólar (#314). */}
          {tab === "transactions" && <ConsultantClientTransactionsTab transactions={transactions} currency={client?.currency ?? null} />}
          {tab === "cards" && <ConsultantClientCardsTab cards={cards} clientName={client?.client_name} currency={client?.currency ?? null} />}
          {tab === "categories" && <ConsultantClientCategoriesTab categories={categories} currency={client?.currency ?? null} />}
          {/* Dívidas (só leitura): busca só com a aba ativa (o componente só monta nela). A renda é a MESMA do card
              "Renda mensal" da Visão geral (`health.avg_income`). */}
          {tab === "debts" && (
            <ConsultantClientDebtsTab
              organizationId={id}
              clientName={client?.client_name}
              currency={client?.currency ?? null}
              monthlyIncome={health.data?.avg_income ?? null}
              period={period}
              narrow={narrow}
              onOpenCards={() => setTab("cards")}
            />
          )}
          {/* Investimentos (B13): lê e grava a carteira do cliente com autoria; o "hoje" é o da organização do cliente. */}
          {tab === "investments" && (
            <ConsultantClientInvestmentsTab organizationId={id} clientName={client?.client_name} today={clientToday} narrow={narrow} onDirtyChange={setInvestmentsDirty} />
          )}
        </>
      )}

      {status === "loading" && <EmptyState title="Carregando…" text="Buscando os dados do cliente." />}
      {status === "error" && (
        <EmptyState
          title="Não foi possível carregar"
          text="Houve um erro ao buscar a sua carteira de clientes. Tente atualizar em instantes."
          action={backLink}
        />
      )}
      {status === "not_found" && (
        <EmptyState
          title="Cliente não encontrado"
          text="Este cliente não está na sua carteira, ou o endereço está incorreto."
          action={backLink}
        />
      )}

      {evaluation.target && (
        <ConsultantEvaluationDrawer
          open
          organizationId={evaluation.target.organizationId}
          clientName={evaluation.target.clientName}
          currency={evaluation.target.currency}
          onClose={evaluation.close}
        />
      )}
    </div>
  );
}
