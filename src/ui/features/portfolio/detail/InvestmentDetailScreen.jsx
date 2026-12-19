import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";

import { deletePosition } from "../../../../api/portfolio";
import { Card, Btn } from "../../../components/primitives.jsx";
import { SegmentedControl } from "../../../components/SegmentedControl.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { useMobileMenu, useMobileTop } from "../../../layouts/mobileChrome.js";
import { CARD_PAD, RADIUS, SIZE, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { ConfirmShell } from "../../cardHome/archive/ArchiveCardDialog.jsx";
import { BlockError } from "../../debts/detail/DebtTabs.jsx";
import { DialogFooter } from "../../debts/actions/actionsCommon.jsx";
import { useInstitution } from "../model/useInstitution.js";
import { usePosition } from "../model/usePosition.js";
import { fmtDate } from "../model/portfolioFormat.js";
import { notifyPortfolioChanged } from "../model/portfolioInvalidation.js";
import { PortfolioHistoryChart } from "../shared/PortfolioHistoryChart.jsx";
import { showPortfolioNotice, useClearPortfolioNoticeOnOrganizationChange } from "../shared/portfolioNotice.jsx";
import { InvestmentChecks } from "./InvestmentChecks.jsx";
import { InvestmentConditions } from "./InvestmentConditions.jsx";
import { HeaderSkeleton, InvestmentHeader } from "./InvestmentHeader.jsx";
import { InvestmentKpis, KpisError, KpisSkeleton } from "./InvestmentKpis.jsx";
import { PositionValueSheet } from "./PositionValueSheet.jsx";
import { backTarget, chartWindow } from "./investmentDetailModel.js";

const FORBIDDEN_TEXT = "Você não tem acesso a este investimento."; // F37: sem “Tentar de novo”
const NOT_FOUND_TEXT = "Este investimento não existe mais.";
const GENERIC = "Não foi possível salvar. Tente de novo.";
const CHART_ARIA = "Gráfico de linha do valor mês a mês";
const RANGES = Object.freeze({ desktop: [["6m", "6 meses"], ["12m", "12 meses"], ["all", "Tudo"]], mobile: [["6m", "6 m"], ["12m", "12 m"], ["all", "Tudo"]] });

/** “Valor em cada conferência” (DI9, DI10, DI-M7): gráfico de linha com o seletor de período; sem gráfico com < 2 conferências (R-DI7). */
function ChartBlock({ position, today, isMobile, organizationId }) {
  const [range, setRange] = useState("6m");
  const view = chartWindow(position, range, today);
  const asked = view.status !== "hidden" && !isMobile;
  // A nota do computador (DI10) só vale quando a instituição tem dinheiro novo depois da conferência (Q-B6-3).
  const institution = useInstitution({ organizationId, accountId: position.account_id, enabled: asked && Boolean(position.account_id) });
  if (view.status === "hidden") return null;
  const note = isMobile
    ? "Um ponto por conferência."
    : institution.data?.pending_new_money ? `Sem ponto estimado: você não colocou dinheiro neste investimento depois de ${fmtDate(position.valued_on, today)}.` : null;
  const options = (isMobile ? RANGES.mobile : RANGES.desktop).map(([value, label]) => ({ value, label }));
  return (
    <Card data-block="chart" style={{ padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop, display: "flex", flexDirection: "column", gap: SPACE[12], minWidth: 0 }}>
      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", justifyContent: "space-between", alignItems: isMobile ? "stretch" : "center", gap: SPACE[10] }}>
        <h2 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>Valor em cada conferência</h2>
        <SegmentedControl size={isMobile ? "mobile" : "desktop"} ariaLabel="Período do gráfico" value={range} onChange={setRange} options={options} />
      </div>
      {view.status === "ok" ? (
        <PortfolioHistoryChart points={view.points} currency={position.currency} isMobile={isMobile} ariaLabel={CHART_ARIA} today={today} />
      ) : (
        <span data-chart-short style={{ ...TYPE.support, color: T.inkGhost }}>{view.text}</span>
      )}
      {note ? <span data-chart-note style={{ ...TYPE.note, color: T.inkGhost }}>{note}</span> : null}
    </Card>
  );
}

/** Excluir (B6 §6): pergunta com o texto da SPEC; o servidor devolve o `undo` (restore) que vira o Desfazer do aviso. */
function DeleteConfirm({ position, organizationId, isMobile, onClose, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await deletePosition(organizationId, position.position_id);
      onDeleted(res);
    } catch {
      setError(GENERIC);
      setBusy(false);
    }
  };
  return (
    <ConfirmShell title={`Excluir ${position.name}?`} isMobile={isMobile} busy={busy} onClose={onClose}>
      <p style={{ ...TYPE.rowText, margin: 0, color: T.inkMid }}>Sai da carteira e dos totais. O histórico de conferências vai junto.</p>
      {error ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{error}</span> : null}
      <DialogFooter keepCancelOnMobile isMobile={isMobile} busy={busy} onCancel={onClose} onConfirm={run} confirmLabel="Excluir" busyLabel="Excluindo…" tone="red" />
    </ConfirmShell>
  );
}

function PageSkeleton({ isMobile, back, onBack }) {
  return (
    <div data-testid="investment-detail-loading" data-page="investment-detail" style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[14] : SPACE[20] }}>
      <HeaderSkeleton isMobile={isMobile} back={back} onBack={onBack} />
      <KpisSkeleton isMobile={isMobile} />
      <SkelBlock height={isMobile ? SIZE.historyChart.hMobile : 220 /* tokens-ok: SkelBlock 220 (B6 §5) */} radius={RADIUS.card} />
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1.2fr", gap: SPACE[16] }}>
        <SkelBlock height={240 /* tokens-ok: SkelBlock 240 (B6 §5) */} radius={RADIUS.card} />
        <SkelBlock height={240 /* tokens-ok: SkelBlock 240 (B6 §5) */} radius={RADIUS.card} />
      </div>
    </div>
  );
}

/**
 * `/investments/$positionId` (B6). Lê E3 pelo `usePosition`; a organização entra na chave de todo pedido e uma troca de
 * organização volta para `/investments` sem mostrar nada da anterior (A5). Estados: carregando, revisita (cache, atualiza
 * em silêncio), 404, erro (números “—” + “Tentar de novo”; conferências com `BlockError`).
 */
export function InvestmentDetailScreen({ organizationId, positionId, isMobile = false, onNavigate = null, hideNotifyLink = false }) {
  const router = useRouter({ warn: false });
  const go = useCallback((to, search) => {
    if (onNavigate) return search ? onNavigate(to, search) : onNavigate(to);
    return router?.navigate?.(search ? { to, search } : { to });
  }, [onNavigate, router]);
  const res = usePosition({ organizationId, positionId });
  const position = res.data;
  const [sheet, setSheet] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useClearPortfolioNoticeOnOrganizationChange(organizationId);

  // A5 (troca de organização → /investments) é da página: a chave remonta esta tela, então um efeito aqui nunca veria a troca.

  const back = position ? backTarget(position) : { label: "Meus Investimentos", to: "/investments" };
  const goBack = useCallback(() => go(back.to), [go, back.to]);
  const edit = useCallback(() => go("/investments/new/complete", { edit: positionId }), [go, positionId]);
  const arrivePath = `/investments/${positionId}`;

  useMobileTop({ title: position?.name ?? "", back: { label: back.label, run: goBack } });
  useMobileMenu(isMobile && position ? [
    { key: "edit", label: "Editar", onRun: edit },
    { key: "delete", label: "Excluir", danger: true, onRun: () => setConfirming(true) },
  ] : []);

  if (leaving) return <PageSkeleton isMobile={isMobile} />;
  if (res.status === "error" && res.error?.forbidden) {
    return (
      <div data-page="investment-detail-forbidden" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[12] }}>
        <span style={{ ...TYPE.rowText, color: T.ink }}>{FORBIDDEN_TEXT}</span>
        <Btn variant="outGray" size="md" onClick={() => go("/investments")}>Voltar</Btn>
      </div>
    );
  }
  if (res.status === "error" && res.error?.notFound) {
    return (
      <div data-page="investment-detail-notFound" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[12] }}>
        <span style={{ ...TYPE.rowText, color: T.ink }}>{NOT_FOUND_TEXT}</span>
        <Btn variant="outGray" size="md" onClick={() => go("/investments")}>Voltar</Btn>
      </div>
    );
  }
  if (res.status === "error" || (!position && res.status !== "loading")) {
    return (
      <div data-page="investment-detail" data-state="error" style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[14] : SPACE[20] }}>
        <HeaderSkeleton isMobile={isMobile} back={back.label} onBack={goBack} />
        <KpisError isMobile={isMobile} onRetry={res.retry} />
        <BlockError text="Não foi possível carregar as conferências." onRetry={res.retry} />
      </div>
    );
  }
  if (!position) return <PageSkeleton isMobile={isMobile} back={back.label} onBack={goBack} />;

  const today = position.today;
  const onDeleted = (deleted) => {
    setConfirming(false);
    setLeaving(true);
    showPortfolioNotice({ id: `delete:${position.position_id}`, text: `${position.name} saiu da carteira.`, undo: deleted.undo, organizationId, accountId: position.account_id, positionId: position.position_id, isMobile, router, arrivePath: back.to });
    go(back.to);
    notifyPortfolioChanged(organizationId, { accountId: position.account_id, positionId: position.position_id });
  };

  return (
    <div data-page="investment-detail" data-position-id={positionId} style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[14] : SPACE[20], minWidth: 0 }}>
      <InvestmentHeader position={position} today={today} isMobile={isMobile} onBack={goBack} onEdit={edit} onCheck={() => setSheet(true)} onDelete={() => setConfirming(true)} />
      <InvestmentKpis position={position} today={today} isMobile={isMobile} onNavigate={go} hideNotifyLink={hideNotifyLink} />
      <ChartBlock position={position} today={today} isMobile={isMobile} organizationId={organizationId} />
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1.2fr", gap: isMobile ? SPACE[14] : SPACE[16], alignItems: "start" }}>
        <InvestmentConditions position={position} today={today} isMobile={isMobile} onNavigate={go} />
        <InvestmentChecks position={position} today={today} isMobile={isMobile} />
      </div>
      {sheet ? <PositionValueSheet organizationId={organizationId} position={position} today={today} isMobile={isMobile} router={router} arrivePath={arrivePath} onClose={() => setSheet(false)} /> : null}
      {confirming ? <DeleteConfirm position={position} organizationId={organizationId} isMobile={isMobile} onClose={() => setConfirming(false)} onDeleted={onDeleted} /> : null}
    </div>
  );
}
