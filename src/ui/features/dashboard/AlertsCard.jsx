import React, { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { SPACE, T } from "../../tokens";
import { G } from "../../typography";
import { SkelBlock, SkelPhase, SkelText } from "../../components/Skeleton.jsx";
import { AlertsDrawer, Headline, LevelChip } from "./AlertsDrawer.jsx";
import { readShape, writeShape } from "./dashboardShape.js";
import { useSectionHeight } from "./useSectionHeight.jsx";
import { useSkeletonGate } from "./useSkeletonGate.js";
import { atomicMoney } from "./atomicMoney.jsx";
import {
  cardLineEntries,
  hiddenText,
  isAllClear,
  onTrackSummary,
  positiveText,
  rhythmLine,
  todayLabel,
} from "./overviewAlertsView.js";

// A linha da prancha: 44 de altura de conteúdo + a borda de cima (#F3F4F6), sem padding nem raio, gap 10. O retorno
// de toque (`.fincla-press`) é só o fundo da própria caixa (o raio da classe é zerado aqui): a caixa não muda.
const LINE_STYLE = {};
const LINE_BUTTON_STYLE = {
  ...G, display: "flex", alignItems: "center", gap: SPACE[10], boxSizing: "content-box", minHeight: 44, width: "100%", margin: 0, padding: 0,
  border: "none", borderTop: `1px solid ${T.grayLight}`, borderRadius: 0, cursor: "pointer", textAlign: "left", color: "inherit", fontSize: "inherit",
};

/**
 * Uma linha do card: um <button> (nome = o texto da linha; Enter e Espaço nativos) que abre o detalhe dela
 * (`alertId`) na gaveta; a que não tem detalhe (`null`) abre a lista. O toque é da linha inteira e o `press` é por linha.
 */
function CardLine({ alertId = null, onOpenAlert, children }) {
  return (
    <li style={LINE_STYLE}>
      <button
        type="button"
        data-testid="alerts-line"
        className="fincla-press"
        style={LINE_BUTTON_STYLE}
        onClick={(e) => { e.stopPropagation(); onOpenAlert(alertId); }}
      >
        {children}
      </button>
    </li>
  );
}

/** Mesma linha e mesmo botão dos avisos de verdade, só que cinza: a caixa sai igual por construção. */
function AlertsSkeleton({ vm, phase }) {
  const shape = readShape(vm.shapeOrgId ?? vm.organizationId);
  const rows = Math.max(1, vm.isMobile ? shape.alertLinesMobile : shape.alertLines);
  // Celular: o texto quebra em duas linhas (53 px a linha, não 37); a última costuma ser curta ("1 ponto em dia: resultado").
  const wrapped = (i) => vm.isMobile && i < rows - 1;
  // A ação do estado (64 px) entra no fim do bloco: com o resumo ainda por vir vale o formato guardado; com ele pronto, o que ele disse.
  const reserveAction = vm.isMobile && (vm.sections?.overview === "loading" ? shape.hasAction : Boolean(vm.statement?.action));
  return (
    <SkelPhase.Provider value={phase}>
      <div data-testid="alerts-skeleton" aria-busy="true" style={{ display: "flex", flexDirection: "column", gap: 0, minWidth: 0 }}>
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {Array.from({ length: rows }, (_, i) => (
            <li key={i} style={LINE_STYLE}>
              <div style={{ ...LINE_BUTTON_STYLE, cursor: "default" }}>
                <SkelText sample="Atenção" style={{ ...G, display: "inline-flex", justifyContent: "center", minWidth: 58, boxSizing: "border-box", padding: "3px 10px", borderRadius: 999, fontSize: 11, fontWeight: 700 }} />
                <span style={{ ...G, fontSize: 14 }}><SkelText sample={wrapped(i) ? "Compras pessoais passou de R$ 000 do limite do orçamento do mês" : "Lazer em 86% do orçamento"} /></span>
              </div>
            </li>
          ))}
        </ul>
        {reserveAction ? (
          <div data-testid="overview-mobile-action-skeleton" aria-hidden="true" style={{ padding: "10px 0" }}><SkelBlock height={44} radius={8} /></div>
        ) : null}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, paddingTop: vm.isMobile ? 8 : 12, borderTop: `1px solid ${T.grayLight}` }}>
          <span style={{ ...G, fontSize: 12 }}>{"\u00A0"}</span>
          <span style={{ ...G, display: "inline-flex", alignItems: "center", gap: 2, margin: "0 -8px 0 0", padding: "4px 8px", fontSize: 13, fontWeight: 600 }}>
            <SkelText sample="Ver todos os avisos" /><span style={{ width: 14, height: 14 }} />
          </span>
        </div>
      </div>
    </SkelPhase.Provider>
  );
}

/**
 * Avisos de hoje DENTRO do card principal (coluna da direita, abaixo da barra da renda): até 3 de Urgente/Atenção
 * na ordem do servidor, o ritmo na posição do nível dele (Urgente → Atenção → Bom) e UMA linha resumo do "Em dia".
 * Com UMA linha só (contando as "Bom") o card e "Ver detalhes" abrem direto o detalhe dela (decisão 18); com 2 ou
 * mais abrem a LISTA completa. Toda linha é um botão e abre o próprio detalhe na mesma gaveta (as "Bom" também).
 * O card em si não é um botão (nada interativo dentro de outro): o clique no espaço vazio é só do mouse, e o
 * teclado usa as linhas e o rodapé. Sem avisos o positivo é o conteúdo.
 */
export function AlertsBlock({ vm, afterLines = null, afterLineId = null, openRef = null }) {
  const response = vm.signals?.alertsResponse ?? null;
  const status = vm.sections?.alerts ?? "ready";
  const phase = useSkeletonGate(status === "loading", "alerts");
  const skeleton = status === "loading" || phase === "blank" || phase === "skeleton";
  const { sentinel, minHeight } = useSectionHeight(vm.shapeOrgId ?? vm.organizationId, `alerts${vm.isMobile ? "-m" : ""}`, { skeleton, hidden: phase === "blank", morph: false });
  if (!skeleton && !response) return null;
  return (
    <div style={{ minWidth: 0, minHeight: skeleton ? minHeight : undefined }}>
      {sentinel}
      {skeleton ? <AlertsSkeleton vm={vm} phase={phase} /> : <AlertsLoaded vm={vm} response={response} enter={phase === "enter"} afterLines={afterLines} afterLineId={afterLineId} openRef={openRef} />}
    </div>
  );
}

function AlertsLoaded({ vm, response, enter, afterLines, afterLineId, openRef }) {
  const { organizationId, isMobile, onNav, onNewTx, labelRange, todayYmd, periodHasToday, pace, exp, paceTone, totalsKnown, fmtAbs, monthlyIncome, baseCode, rhythmSafe } = vm;
  // Os rótulos do dado seguem o intervalo dos números em tela, não o do seletor.
  const appliedRange = labelRange ?? vm.appliedRange;
  const [drawer, setDrawer] = useState({ open: false, alertId: null });
  const allClear = isAllClear(response);
  const summary = allClear ? null : onTrackSummary(response.alerts);
  // Avisos de hoje: com período encerrado o ritmo do período não entra (só o que é de hoje).
  const rhythm = rhythmLine({ pace: periodHasToday ? pace : null, spent: exp, tone: paceTone, totalsKnown, fmtAbs, monthlyIncome, range: appliedRange, currency: baseCode, series: rhythmSafe, receipt: vm.periodMoney?.expenseReceipt ?? null, figures: vm.paceDetail });
  // Etiqueta sempre que o período não é o mês corrente em andamento (encerrado, futuro, vários meses).
  const monthKey = (ymd) => String(ymd).slice(0, 7);
  const isCurrentMonthRunning = Boolean(appliedRange?.start && appliedRange?.end)
    && periodHasToday
    && monthKey(appliedRange.start) === monthKey(todayYmd)
    && monthKey(appliedRange.end) === monthKey(todayYmd);
  const periodEnded = Boolean(appliedRange?.end) && !isCurrentMonthRunning;

  const open = (alertId = null) => setDrawer({ open: true, alertId });
  const { entries, hidden } = cardLineEntries(response, { rhythm, summary, priorityId: afterLineId });
  const single = entries.length === 1;
  // A ação do estado (celular) vai logo abaixo da linha que resolve; sem essa linha, depois de todas.
  const actionSlot = afterLines ? (
    <div data-testid="alerts-after-lines" onClick={(e) => e.stopPropagation()} style={{ cursor: "default", padding: "10px 0" }}>{afterLines}</div>
  ) : null;
  const actionAfterEntry = afterLineId && entries.some((e) => e.alertId === afterLineId) ? afterLineId : null;
  const openCard = () => open(single ? entries[0].alertId : null);
  // O card principal inteiro abre a gaveta pela mesma regra do "Ver detalhes" (o clique no card é tratado em MainCard).
  const openCardRef = useRef(openCard);
  openCardRef.current = openCard;
  useEffect(() => {
    if (!openRef) return undefined;
    openRef.current = () => openCardRef.current();
    return () => { openRef.current = null; };
  }, [openRef]);
  // O formato da próxima visita: quantas linhas o card teve.
  useEffect(() => {
    if (organizationId && entries.length > 0) writeShape(organizationId, isMobile ? { alertLinesMobile: entries.length } : { alertLines: entries.length });
  }, [organizationId, entries.length, isMobile]);

  return (
    <>
      <div
        data-testid="alerts-card"
        className={enter ? "fincla-data-in" : undefined}
        onClick={openCard}
        style={{ display: "flex", flexDirection: "column", gap: 0, cursor: "pointer", minWidth: 0 }}
      >
        {periodEnded ? (
          // Período encerrado: "AVISOS" + a etiqueta preta "hoje, DD/MM" (os avisos são de hoje, não do período).
          <div style={{ display: "flex", alignItems: "center", gap: 8, paddingBottom: 6 }}>
            <span data-testid="alerts-section-label" style={{ ...G, fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: T.inkLight }}>
              Avisos
            </span>
            <span data-testid="alerts-today-label" style={{ ...G, fontSize: 11, fontWeight: 700, color: T.surface, background: T.ink, borderRadius: 999, padding: "2px 8px" }}>
              {todayLabel(response.as_of_date)}
            </span>
          </div>
        ) : null}
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {entries.map((entry) => (
            <React.Fragment key={entry.alertId ?? entry.kind}>
            <CardLine alertId={entry.alertId} onOpenAlert={open}>
              <LevelChip level={entry.level} />
              {entry.kind === "rhythm" ? <Headline parts={rhythm.parts} /> : null}
              {entry.kind === "positive" ? <span data-testid="alerts-positive" style={{ ...G, fontSize: 14, color: T.ink }}>{atomicMoney(positiveText(response))}</span> : null}
              {entry.kind === "alert" ? <Headline alert={entry.alert} /> : null}
              {entry.kind === "summary" ? <Headline parts={summary} /> : null}
            </CardLine>
            {actionAfterEntry && entry.alertId === actionAfterEntry ? <li style={LINE_STYLE}>{actionSlot}</li> : null}
            </React.Fragment>
          ))}
        </ul>
        {/* Celular: a ação do estado, logo abaixo da linha que resolve (sem ela, depois da última) e antes do rodapé. */}
        {actionAfterEntry ? null : actionSlot}
        <div
          data-testid="alerts-footer"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, paddingTop: isMobile ? 8 : 12, borderTop: `1px solid ${T.grayLight}` }}
        >
          <span data-testid="alerts-more" style={{ ...G, fontSize: 12, color: T.inkGhost }}>{hiddenText(hidden)}</span>
          <button
            type="button"
            className="fincla-press"
            onClick={(e) => { e.stopPropagation(); openCard(); }}
            style={{ ...G, display: "inline-flex", alignItems: "center", gap: 2, margin: "0 -8px 0 0", padding: "4px 8px", border: "none", cursor: "pointer", fontSize: 13, fontWeight: 600, color: T.blue }}
          >
            {single ? "Ver detalhes" : "Ver todos os avisos"} <ChevronRight size={14} aria-hidden />
          </button>
        </div>
      </div>
      {drawer.open ? (
        <AlertsDrawer
          response={response}
          organizationId={organizationId}
          alertId={drawer.alertId}
          isMobile={isMobile}
          rhythm={rhythm}
          onNewTx={onNewTx}
          invoices={vm.invoices}
          budgets={vm.budgetsView}
          todayYmd={todayYmd}
          onInvoicePaidChanged={() => { vm.refetch?.(); vm.reloadAccounts?.(); }}
          onSelect={(alertId) => setDrawer({ open: true, alertId })}
          onClose={() => setDrawer({ open: false, alertId: null })}
          onNav={onNav}
        />
      ) : null}
    </>
  );
}
