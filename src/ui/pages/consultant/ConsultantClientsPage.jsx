import React from "react";
import { ReleaseClientDialog } from "../../features/consultant/ReleaseClientDialog.jsx";
import { useNavigate, useSearch } from "@tanstack/react-router";

import { Btn, Card, PageTitle } from "../../components/primitives";
import { T } from "../../tokens";
import { G } from "../../typography";
import { getInvestmentsOverview, regenerateClientActivationLink } from "../../../api/consultant";
import { handleApiError } from "../../../api/client";
import { useClientView } from "../../features/clientView/clientViewContext.js";
import { ACCESS_LOST_MESSAGE } from "../../features/clientView/viewedAccount.js";
import { useAddClient } from "../../features/consultant/ConsultantAddClientContext.jsx";
import { useConsultantClients } from "../../features/consultant/useConsultantClients";
import { useConsultantClientsAtRisk } from "../../features/consultant/useConsultantClientsAtRisk";
import { recomputeClientHealth } from "../../../api/consultant";
import { ConsultantClientsToolbar } from "../../features/consultant/ConsultantClientsToolbar";
import { ConsultantClientCard } from "../../features/consultant/ConsultantClientCard";
import { ConsultantClientsTable } from "../../features/consultant/ConsultantClientsTable";
import { ConsultantEvaluationDrawer } from "../../features/consultant/ConsultantEvaluationDrawer.jsx";
import { useEvaluationDrawer } from "../../features/consultant/useEvaluationDrawer.js";
import { useCanEvaluateClientWithAi } from "../../features/consultant/consultantAiAccess.js";
import { Icon } from "../../features/consultant/consultantUi";
import { useUserToday } from "../../time/useUserToday.js";
import { fmtMoney } from "../../features/consultant/consultantFormat";
import { fmtTotals } from "../../features/consultant/consultantCurrency.js";
import { withInvestmentTotals } from "../../features/consultant/consultantInvestmentsView.js";
import { SORT_OPTIONS, buildClientsCsv, countClientsByBand, defaultSortDir, hasLateDebt, lateDebtSentence, riskSituationText, selectConsultantClients, totalPatrimonio } from "../../features/consultant/consultantClientsView";

function EmptyState({ title, text }) {
  return (
    <Card style={{ padding: "40px 24px", textAlign: "center" }}>
      <div style={{ ...G, fontSize: 15, fontWeight: 800, color: T.ink, marginBottom: 6 }}>{title}</div>
      <div style={{ ...G, fontSize: 12.5, color: T.inkLight, lineHeight: 1.6, maxWidth: 380, margin: "0 auto" }}>{text}</div>
    </Card>
  );
}

/** Kicker (sobre-título) do header. */
function Kicker({ children }) {
  return (
    <div style={{ ...G, fontSize: 11, fontWeight: 700, color: T.inkLight, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
      {children}
    </div>
  );
}

/** Botão de ação real (habilitado) — ex.: "Exportar" da carteira. */
function ActionButton({ icon, label, onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{ ...G, display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 9, border: `1.5px solid ${T.border}`, background: T.surface, color: T.inkMid, fontSize: 12, fontWeight: 600, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.6 : 1, whiteSpace: "nowrap" }}
    >
      <Icon name={icon} size={14} color={T.inkMid} /> {label}
    </button>
  );
}

/**
 * Carteira de clientes do consultor (RF.6 — reimplementada fiel à referência
 * `cons-clientes.jsx`): header (kicker "{n} clientes · {patrimônio} sob
 * acompanhamento" + título + ações Exportar/Adicionar[stubs]); toolbar com busca +
 * **pills de risco coloridas com contadores** + ordenação + toggle cartões/tabela;
 * cards/linhas fiéis (Avatar + HealthRing + RiskBadge + mini-stats + ações inline
 * Avaliar/Mensagem = stubs "em breve"). Card/linha clicável → relatório
 * (`/consultant/clients/$id`, A3.1). Busca/filtro/ordenação client-side via
 * `selectConsultantClients`. Estados: erro total · carregando · carteira vazia ·
 * sem-resultado · lista.
 */
export function ConsultantClientsPage() {
  const evaluation = useEvaluationDrawer();
  const { notice, dismissNotice } = useClientView();
  const canEvaluate = useCanEvaluateClientWithAi();
  const navigate = useNavigate();
  const { openAddClient, clientsVersion, notifyClientsChanged, quota, quotaError } = useAddClient();
  const { clients, total, isLoading, error, hasLoaded, loadedOk, refresh: refreshClients } = useConsultantClients();
  // E23 (ordem "Investimentos") é recarregado junto com a lista.
  const [investmentsTick, setInvestmentsTick] = React.useState(0);
  const refresh = React.useCallback(() => {
    refreshClients();
    setInvestmentsTick((n) => n + 1);
  }, [refreshClients]);
  const risk = useConsultantClientsAtRisk({ limit: 50 });

  /**
   * Risco é OUTRO eixo que saúde: um gatilho por regras, com motivo. Um cliente
   * pode estar "Saudável" e ainda assim gastar mais do que ganha há 4 meses — o
   * selo no card é o único lugar onde isso fica visível na Carteira.
   */
  const riskAlertByOrg = React.useMemo(
    () => Object.fromEntries((risk.clients ?? []).map((c) => [c.organization_id, { uncertain: Boolean(c.uncertain), text: c.uncertain ? undefined : riskSituationText(c) ?? undefined, late: hasLateDebt(c), lateText: lateDebtSentence(c) ?? undefined }])),
    [risk.clients],
  );

  /**
   * Recalcula o snapshot canônico de UM cliente e recarrega a carteira, para o
   * anel refletir o número novo. O mesmo vale ao fechar o drawer de "Avaliar com
   * IA": a avaliação também grava o snapshot (ela lê o painel).
   */
  const recomputeHealth = React.useCallback(
    async (organizationId) => {
      await recomputeClientHealth(organizationId);
      refresh();
    },
    [refresh],
  );

  const closeEvaluation = React.useCallback(() => {
    evaluation.close();
    refresh();
  }, [evaluation, refresh]);

  // Ao criar um cliente pelo wizard, atualiza a lista para exibi-lo.
  React.useEffect(() => {
    if (clientsVersion > 0) refresh();
  }, [clientsVersion, refresh]);

  const [releaseClient, setReleaseClient] = React.useState(null);
  const [query, setQuery] = React.useState("");
  const [riskFilter, setRiskFilter] = React.useState("all");
  // `?sort=` da rota ("Ver todos ›" do Painel abre em `investments`); a chave local espelha a URL e escreve de volta.
  const routeSort = useSearch({ strict: false })?.sort;
  const initialSort = SORT_OPTIONS.some((o) => o.id === routeSort) ? routeSort : "health";
  const [sortKey, setSortKey] = React.useState(initialSort);
  const [sortDir, setSortDir] = React.useState(defaultSortDir(initialSort));
  const applySortKey = React.useCallback((key) => {
    setSortKey(key);
    setSortDir(defaultSortDir(key));
  }, []);
  // A URL mudou por fora (voltar/avançar, link): a ordem acompanha.
  const lastRouteSort = React.useRef(routeSort);
  React.useEffect(() => {
    if (lastRouteSort.current === routeSort) return;
    lastRouteSort.current = routeSort;
    if (SORT_OPTIONS.some((o) => o.id === routeSort)) applySortKey(routeSort);
  }, [routeSort, applySortKey]);
  const changeSortKey = React.useCallback((key) => {
    applySortKey(key);
    lastRouteSort.current = key;
    navigate({ to: "/consultant/clients", search: { sort: key }, replace: true });
  }, [applySortKey, navigate]);

  // E23 só serve à ordem "Investimentos": só é pedido com ela ativa. Enquanto não chega (ou se falha), a lista
  // segue na ordem do servidor e a barra diz isso — nunca uma lista sem ordem passando por ordenada.
  const wantsInvestments = sortKey === "investments";
  const [investments, setInvestments] = React.useState({ status: "idle", data: null });
  React.useEffect(() => {
    if (!wantsInvestments) return undefined;
    let cancelled = false;
    setInvestments((prev) => (prev.data ? prev : { status: "loading", data: null }));
    getInvestmentsOverview()
      .then((data) => { if (!cancelled) setInvestments({ status: "ready", data }); })
      .catch(() => { if (!cancelled) setInvestments((prev) => (prev.data ? prev : { status: "error", data: null })); });
    return () => { cancelled = true; };
  }, [wantsInvestments, investmentsTick]);
  const sortNote = !wantsInvestments || investments.status === "ready" || investments.status === "idle"
    ? null
    : investments.status === "error"
      ? { kind: "error", text: "Não foi possível carregar os investimentos para ordenar." }
      : { kind: "loading", text: "Carregando investimentos para ordenar…" };
  const [view, setView] = React.useState("card");

  const visible = React.useMemo(
    () => selectConsultantClients(sortKey === "investments" ? withInvestmentTotals(clients, investments.data) : clients, { query, riskFilter, sortKey, sortDir }),
    [clients, investments.data, query, riskFilter, sortKey, sortDir],
  );
  const counts = React.useMemo(() => countClientsByBand(clients), [clients]);
  const patrimonio = React.useMemo(() => totalPatrimonio(clients), [clients]);

  const state = clients.length > 0
    ? "list"
    : error
      ? "error"
      : !hasLoaded || isLoading
        ? "loading"
        : "empty";

  const openClient = React.useCallback((organizationId, tab) => {
    if (!organizationId) return;
    navigate({ to: "/consultant/clients/$id", params: { id: organizationId }, ...(tab ? { search: { tab } } : {}) });
  }, [navigate]);

  const [linkModal, setLinkModal] = React.useState(null); // { link } | { error }
  const onRegenerate = React.useCallback(async (organizationId) => {
    if (!organizationId) return;
    setLinkModal({ loading: true });
    try {
      const res = await regenerateClientActivationLink(organizationId);
      setLinkModal({ link: res.set_password_link });
    } catch (err) {
      setLinkModal({ error: handleApiError(err) });
    }
  }, []);

  // Cota do plano (autoritativa, do endpoint /consultant/quota).
  const limit = quota?.limit ?? null;
  const remaining = quota?.remaining ?? null;
  const isFull = quota != null && quota.remaining <= 0;

  // Exportar a carteira (a lista visível, respeitando busca/filtro) como CSV.
  // O dia do nome do arquivo é o hoje do consultor (F-H3), não o dia UTC do instante.
  const userToday = useUserToday();
  const onExportCsv = React.useCallback(() => {
    const csv = buildClientsCsv(visible);
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fincla-consultor-carteira-${userToday}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [visible, userToday]);

  return (
    <div style={{ ...G, width: "100%", boxSizing: "border-box", padding: "clamp(18px, 3.5vw, 32px) clamp(16px, 3.5vw, 40px) 48px", display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
        <div>
          <Kicker>
            {loadedOk
              ? `${limit != null ? `${total} de ${limit}` : total} ${total === 1 && limit == null ? "cliente" : "clientes"} · ${fmtTotals(patrimonio, fmtMoney)} sob acompanhamento`
              : "Sua carteira de clientes"}
          </Kicker>
          <PageTitle sans="Carteira" serif="de clientes" />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
          {loadedOk && remaining != null && (
            <span style={{ ...G, fontSize: 12, fontWeight: 600, color: isFull ? T.red : T.inkMid }}>
              {isFull ? "Limite do plano atingido" : `${remaining} ${remaining === 1 ? "vaga restante" : "vagas restantes"}`}
            </span>
          )}
          <ActionButton icon="download" label="Exportar" onClick={onExportCsv} disabled={state !== "list"} />
          <Btn variant="dark" onClick={openAddClient}><Icon name="plus" size={14} color="#fff" /> Adicionar cliente</Btn>
        </div>
      </div>

      {notice?.type === "access-lost" && (
        <div role="status" data-testid="access-lost-notice" style={{ ...G, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, background: T.amberLight, border: `1px solid ${T.amberBorder}`, borderRadius: 11, padding: "12px 14px", fontSize: 13, fontWeight: 600, color: T.ink }}>
          <span>{ACCESS_LOST_MESSAGE}</span>
          <button type="button" onClick={dismissNotice} aria-label="Dispensar aviso" style={{ ...G, minWidth: 44, minHeight: 44, background: "none", border: "none", cursor: "pointer", color: T.inkMid, fontSize: 16, lineHeight: 1 }}>✕</button>
        </div>
      )}
      {quotaError && <div role="alert"><p>{quotaError}</p><Btn onClick={notifyClientsChanged}>Atualizar vagas</Btn></div>}
      {state === "list" && (
        <>
          <ConsultantClientsToolbar
            query={query}
            onQueryChange={setQuery}
            riskFilter={riskFilter}
            onRiskFilterChange={setRiskFilter}
            sortKey={sortKey}
            onSortKeyChange={changeSortKey}
            sortDir={sortDir}
            onSortDirChange={setSortDir}
            sortNote={sortNote}
            view={view}
            onViewChange={setView}
            counts={counts}
          />

          {visible.length === 0 ? (
            <EmptyState
              title="Nenhum cliente encontrado"
              text="Nenhum cliente corresponde à busca ou ao filtro selecionado. Ajuste os critérios."
            />
          ) : view === "table" ? (
            <ConsultantClientsTable clients={visible} onRelease={setReleaseClient} onOpenClient={openClient} onRegenerate={onRegenerate} onEvaluate={canEvaluate ? evaluation.openFor : undefined} onRecomputeHealth={recomputeHealth} evaluateLocked={!canEvaluate} />
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 14, alignItems: "start" }}>
              {visible.map((client) => (
                <ConsultantClientCard key={client.organization_id} client={client} onRelease={setReleaseClient} onOpenClient={openClient} onRegenerate={onRegenerate} onEvaluate={canEvaluate ? evaluation.openFor : undefined} onRecomputeHealth={recomputeHealth} riskAlert={riskAlertByOrg[client.organization_id]?.text} riskUncertain={Boolean(riskAlertByOrg[client.organization_id]?.uncertain)} riskLate={Boolean(riskAlertByOrg[client.organization_id]?.late)} riskLateText={riskAlertByOrg[client.organization_id]?.lateText} evaluateLocked={!canEvaluate} />
              ))}
            </div>
          )}
        </>
      )}

      {state === "empty" && (
        <EmptyState
          title="Sua carteira está vazia"
          text="Você ainda não gerencia nenhum cliente. Ao adicionar clientes, eles aparecerão aqui com saúde, patrimônio e tendências."
        />
      )}
      {state === "error" && (
        <EmptyState
          title="Não foi possível carregar"
          text="Houve um erro ao buscar a sua carteira de clientes. Tente atualizar em instantes."
        />
      )}
      {state === "loading" && (
        <EmptyState title="Carregando…" text="Buscando a sua carteira de clientes." />
      )}

      {releaseClient && <ReleaseClientDialog client={releaseClient} onClose={() => setReleaseClient(null)} onReleased={() => {
        setReleaseClient(null);
        notifyClientsChanged();
      }} />}
      {linkModal && <ActivationLinkModal state={linkModal} onClose={() => setLinkModal(null)} />}

      {evaluation.target && (
        <ConsultantEvaluationDrawer
          open
          organizationId={evaluation.target.organizationId}
          clientName={evaluation.target.clientName}
          currency={evaluation.target.currency}
          onClose={closeEvaluation}
        />
      )}
    </div>
  );
}

/** Modal simples com o novo link de definição de senha (regenerado). */
function ActivationLinkModal({ state, onClose }) {
  const [copied, setCopied] = React.useState(false);
  const copy = () => {
    try {
      navigator.clipboard?.writeText(state.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard indisponível */ }
  };
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 80, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div role="presentation" onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(15,15,13,0.5)" }} />
      <Card style={{ position: "relative", width: 520, maxWidth: "100%", padding: 24, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ ...G, fontSize: 16, fontWeight: 800, color: T.ink }}>Novo link de definição de senha</div>
        {state.loading && <div style={{ ...G, fontSize: 13, color: T.inkLight }}>Gerando link…</div>}
        {state.error && <div style={{ ...G, fontSize: 13, color: T.red }}>{state.error}</div>}
        {state.link && (
          <>
            <div style={{ ...G, fontSize: 12.5, color: T.inkLight, lineHeight: 1.5 }}>
              O link anterior foi invalidado. Envie este novo link para o cliente definir a senha. Vale 3 dias e é de uso único.
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 10, padding: "9px 12px" }}>
              <input readOnly value={state.link} aria-label="Link de definição de senha" style={{ ...G, flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", fontSize: 12, color: T.inkMid }} />
              <Btn variant="outGray" small onClick={copy}>{copied ? "Copiado" : "Copiar"}</Btn>
            </div>
          </>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
          <Btn variant="dark" onClick={onClose}>Fechar</Btn>
        </div>
      </Card>
    </div>
  );
}
