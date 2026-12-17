import React, { useEffect, useLayoutEffect, useState } from "react";
import { bandForWidth, gridStyles } from "../features/dashboard/dashboardLayout.js";
import { useDashboardModel, useDashboardMoney } from "../features/dashboard/useDashboardModel.js";
import { DashboardAlerts } from "../features/dashboard/DashboardAlerts.jsx";
import { MainCard } from "../features/dashboard/MainCard.jsx";
import { OverviewHeader } from "../features/dashboard/OverviewHeader.jsx";
import { RhythmSection } from "../features/dashboard/RhythmSection.jsx";
import { WhereItWentSection } from "../features/dashboard/WhereItWentSection.jsx";
import { RecentTransactionsSection } from "../features/dashboard/RecentTransactionsSection.jsx";
import { InvoicesCard } from "../features/dashboard/InvoicesCard.jsx";
import { UpcomingCard } from "../features/dashboard/UpcomingCard.jsx";
import { useDashboardPeriod } from "../features/dashboard/useDashboardPeriod.js";
import { UndoToast } from "../features/transactions/UndoToast.jsx";
import { useOverview } from "../features/dashboard/useOverview.js";
import { readShape, writeShape } from "../features/dashboard/dashboardShape.js";

/** `true` só depois de `ms` seguidos de `on` (a barra de progresso não pisca em carga curta). */
function useDelayedFlag(on, ms) {
  const [flag, setFlag] = useState(false);
  useEffect(() => {
    if (!on) {
      setFlag(false);
      return undefined;
    }
    const id = window.setTimeout(() => setFlag(true), ms);
    return () => window.clearTimeout(id);
  }, [on, ms]);
  return flag;
}

/**
 * Visão Geral = esqueleto de seções. Cada seção vive no próprio arquivo em
 * `features/dashboard/` e só lê o modelo (`useDashboardModel`); aqui ficam a ordem,
 * as grades e a animação de entrada.
 */
export function DashboardPage({
  onNav,
  stateCtrl,
  dataMode = "live",
  onNewTx,
  organizationId = null,
  /** Renda mensal DECLARADA da organização (`null` = não declarou). */
  declaredMonthlyIncome = null,
  /** Sobe a cada transação salva (App): recarrega os cards da Visão Geral. */
  transactionsRefreshToken = 0,
  /** Lugares reservados na grade: `{ invoices, upcoming }` (nós React); só os testes de layout o passam (o app usa os cards). `null` = sem conteúdo (o bloco sai da grade). Sem slot valem o card de faturas e o de próximos 14 dias. */
  slots = {},
  /** A sessão terminou de carregar? Sem isso, "sem organização" seria confundido com "ainda carregando". */
  sessionSettled = true,
  /** `{ firstName }` na visão do cliente (consultor); `null` = conta pessoal. */
  clientView = null,
}) {
  const { mounted, isMobile } = stateCtrl;
  const [pageRef, band] = useContentBand();
  const period = useDashboardPeriod({ organizationId });
  const apiDataEnabled = Boolean(organizationId) && period.todayReady;
  const money = useDashboardMoney(organizationId, apiDataEnabled);
  // UMA chamada ao servidor para a tela inteira (SPEC § 3): o resultado desce pelo modelo.
  const overview = useOverview({
    organizationId,
    dateStart: period.appliedRange.start,
    dateEnd: period.appliedRange.end,
    recentLimit: 4,
    upcomingDays: 14,
    refreshToken: transactionsRefreshToken,
    enabled: apiDataEnabled,
    // O dado guardado só vale como atual no mesmo dia da organização e na mesma moeda base (token = `refreshToken`).
    currency: money.currency ?? null,
    day: period.todayYmd,
  });
  const model = useDashboardModel({ organizationId, transactionsRefreshToken, sessionSettled, isMobile, clientView, period, money, overview });
  // O formato da próxima visita: havia faturas dos cartões? Só leituras que se sabem completas o guardam.
  const invoiceCount = model.invoices.entries?.length ?? 0;
  const invoicesShapeKnown = model.invoices.status === "ready" && model.invoices.failedCards === 0;
  useEffect(() => {
    if (organizationId && invoicesShapeKnown) writeShape(organizationId, { invoiceRows: invoiceCount });
  }, [organizationId, invoicesShapeKnown, invoiceCount]);
  const showLoadbar = useDelayedFlag(model.isRefreshing, 180);

  const anim = (d = 0) => ({
    opacity: mounted ? 1 : 0,
    transform: mounted ? "translateY(0)" : "translateY(12px)",
    transition: `opacity 0.45s ${d}s, transform 0.45s ${d}s`,
  });
  const vm = { ...model, showLoadbar, isMobile, onNav, onNewTx, anim };

  // Presença = "tem conteúdo" (nunca "o elemento existe"): bloco sem conteúdo não reserva célula, coluna nem vão.
  // Slot explícito (inclusive `null`) vence; sem slot valem os cards, cada um com o próprio `hasContent`.
  // O card de faturas está sempre presente (com organização); os próximos 14 dias reservam o lugar se na última visita havia itens.
  const shape = readShape(model.shapeOrgId);
  const reserveUpcoming = model.upcoming.status === "loading" && shape.upcomingRows > 0;
  const invoices = "invoices" in slots
    ? slots.invoices
    : model.invoices.status !== "idle" || model.sessionPending ? <div data-testid="invoices-slot"><InvoicesCard vm={vm} /></div> : null;
  const upcoming = "upcoming" in slots ? slots.upcoming : model.upcoming.hasContent || reserveUpcoming ? <UpcomingCard vm={vm} upcoming={model.upcoming} /> : null;
  // Troca de período: o que é do período fica no lugar, esmaecido (nunca esvazia).
  const dim = (testId, node) => (
    <div data-testid={testId} aria-busy={model.isRefreshing ? "true" : undefined} style={model.dimStyle}>{node}</div>
  );
  const nodes = {
    rhythm: dim("period-dim", <RhythmSection vm={vm} />),
    where: dim("period-dim-where", <WhereItWentSection vm={vm} />),
    recent: <RecentTransactionsSection vm={vm} />,
    invoices,
    upcoming,
  };
  const present = Object.keys(nodes).filter((k) => nodes[k]);
  const g = gridStyles(band, present);
  const delay = { rhythm: 0.14, where: 0.14, invoices: 0.16, recent: 0.18, upcoming: 0.18 };
  const cell = (k) => (nodes[k] ? <Cell key={k} k={k} g={g} style={anim(delay[k])}>{nodes[k]}</Cell> : null);

  return (
    <div data-testid="dashboard-page" data-layout={band} ref={pageRef} style={{ display: "flex", flexDirection: "column", gap: 20, position: "relative", minWidth: 0 }}>
      {/* Bloco sem conteúdo (seção que devolve null) não ocupa vão na grade. */}
      <style>{"[data-dash-cell]:empty{display:none!important}"}</style>
      <OverviewHeader vm={vm} />

      <DashboardAlerts vm={vm} />

      <div style={{ ...anim(0.06), position: "relative", zIndex: 1 }}>
        <MainCard vm={vm} />
      </div>

      <div data-dash-grid style={g.root}>
        <div data-dash-col="main" style={g.col}>{["rhythm", "recent"].map(cell)}</div>
        <div data-dash-col="side" style={g.col}>{["where", "invoices", "upcoming"].map(cell)}</div>
      </div>

      {/* Pagar pela frase do topo tem volta mesmo se o card mostra OUTRA fatura do cartão (nada some sem desfazer). */}
      <UndoToast
        toast={model.invoices.notice ? {
          id: model.invoices.notice.id,
          label: `Fatura do ${model.invoices.notice.entry.shortName} marcada como paga`,
          // Só fecha quando a API confirma: se falhar, o aviso fica com o erro e o mesmo "Desfazer" tenta de novo.
          nota: model.invoices.actionError ?? undefined,
        } : null}
        onUndo={async () => {
          if (await model.invoices.undoPaid(model.invoices.notice.entry)) model.invoices.reload();
        }}
        onDismiss={model.invoices.dismissNotice}
        ttlMs={null}
        isMobile={isMobile}
      />
    </div>
  );
}

/** Lugar de um bloco na grade (nível do módulo: nunca definido dentro de outro componente). */
function Cell({ k, g, style, children }) {
  return (
    <div data-dash-cell={k} style={{ ...g.cell(k), ...style }}>
      {children}
    </div>
  );
}

/** Faixa de layout pela largura da ÁREA DE CONTEÚDO: mede o elemento e acompanha o redimensionamento. */
function useContentBand() {
  const [el, setEl] = useState(null); // ref por callback: o elemento só existe depois do 1º quadro
  const [band, setBand] = useState(() => bandForWidth(typeof window === "undefined" ? 1200 : window.innerWidth));
  useLayoutEffect(() => {
    if (!el) return undefined;
    const measure = () => {
      const w = Math.round(el.clientWidth);
      if (w > 0) setBand(bandForWidth(w));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, band];
}
