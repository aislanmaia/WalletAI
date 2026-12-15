import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";

import { AnchoredMenu } from "../../../components/AnchoredMenu.jsx";
import { MenuItem, MenuSection } from "../../../components/MenuSection.jsx";
import { Btn } from "../../../components/primitives.jsx";
import { SegmentedControl } from "../../../components/SegmentedControl.jsx";
import { SkelBlock, SkelText } from "../../../components/Skeleton.jsx";
import { MENU_WIDTH } from "../../cards/ui/CardSettingsSheet.jsx";
import { useMobileMenu, useMobileTop } from "../../../layouts/mobileChrome.js";
import { CONTROL_H, PILL_PAD, RADIUS, SIZE, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { TYPE } from "../../../typography";
import { useUrlChoice } from "../../../routing/useUrlChoice.js";
import { familyColor } from "../model/debtFamilies.js";
import { actionAvailability, authorshipLine } from "../model/debtFormat.js";
import { PendingToday, useBlockToday } from "../../cardHub/useToday.js";
import { useDebt } from "../model/hooks/useDebt.js";
import { useDebtEvents } from "../model/hooks/useDebtEvents.js";
import { useDebtSchedule } from "../model/hooks/useDebtSchedule.js";
import { DebtActionsHost } from "../actions/DebtActionsHost.jsx";
import { DebtAmountBlock } from "./DebtAmountBlock.jsx";
import { DebtDisbursementAction } from "./DebtDisbursementAction.jsx";
import { BlockError, ParcelasTab, SummaryTab, TermsTab } from "./DebtTabs.jsx";
import { DebtSimulateTab } from "./DebtSimulateTab.jsx";
import { detailMode, metaLine, statusTag } from "./debtDetailModel.js";
import { isDeclaredOutsideBrazil, isOverdraft } from "../model/revolvingModel.js";
import { OverdraftSummary } from "./OverdraftBlocks.jsx";

const TABS = [["summary", "Resumo"], ["schedule", "Parcelas"], ["simulate", "Simular"], ["terms", "Termos e histórico"]];
const TAB_KEYS = TABS.map(([k]) => k);
/** Cheque especial não tem parcelas nem simulador de parcelas: sobram Resumo e Termos e histórico. */
const OVERDRAFT_HIDDEN_TABS = new Set(["schedule", "simulate"]);
const tabsFor = (debt) => (isOverdraft(debt) ? TABS.filter(([k]) => !OVERDRAFT_HIDDEN_TABS.has(k)) : TABS);
const DEEP_RECORD_BALANCE = "record-balance";

/** B6.0: itens do ⋯ por estado da dívida. `disabled` + motivo D79 em “conta indisponível”. */
export function menuItems(debt) {
  const av = actionAvailability(debt);
  const mode = detailMode(debt);
  if (mode === "archived") return [{ key: "unarchive", label: "Desarquivar" }, { key: "delete", label: "Excluir", tone: "danger" }];
  if (mode === "settled") return [{ key: "undoSettlement", label: "Desfazer quitação" }, { key: "edit", label: "Editar dados" }, { key: "archive", label: "Arquivar" }, { key: "delete", label: "Excluir", tone: "danger" }];
  return [
    { key: "prepayment", label: isOverdraft(debt) ? "Registrar pagamento" : "Pagamento extra", disabled: !av.prepayment },
    { key: "settle", label: "Quitar", disabled: !av.settle },
    { key: "observedBalance", label: "Informar saldo do banco" },
    { key: "payoffQuote", label: "Informar valor para quitar" },
    { key: "edit", label: "Editar dados" },
    { key: "archive", label: "Arquivar" },
    { key: "delete", label: "Excluir", tone: "danger" },
  ].map((i) => ({ ...i, reason: i.disabled ? av.reason : null }));
}

function MoreMenu({ debt, onAction }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const items = menuItems(debt);
  const pick = (key) => { setOpen(false); onAction(key); };
  return (
    <>
      <Btn ref={ref} variant="outGray" aria-label="Mais ações" aria-haspopup="menu" aria-expanded={open} data-spec="D5" onClick={() => setOpen((v) => !v)}
        style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, padding: 0, background: T.surface, borderRadius: RADIUS.control, color: T.ink }}>⋯</Btn>
      {open ? (
        <AnchoredMenu anchorRef={ref} onClose={() => setOpen(false)} width={MENU_WIDTH} scrim>
          <MenuSection title="Mais ações">
            {items.map((i) => (
              <div key={i.key} data-spec={detailMode(debt) === "unavailable" && !i.disabled ? "D80" : undefined}>
                <MenuItem label={i.label} tone={i.tone} disabled={i.disabled} onSelect={() => pick(i.key)} />
                {i.reason ? <span data-spec="D79" style={{ ...TYPE.rowMeta, color: T.inkLight, padding: `0 ${SPACE[14]}px` }}>{i.reason}</span> : null}
              </div>
            ))}
          </MenuSection>
        </AnchoredMenu>
      ) : null}
    </>
  );
}

function Tabs({ tab, onChange, isMobile, tabs = TABS }) {
  if (isMobile) {
    return (
      <div data-spec="D-M6">
        <SegmentedControl size="mobile" role="tablist" ariaLabel="Seções da dívida" value={tab} onChange={onChange}
          options={tabs.map(([value, label]) => ({ value, label: value === "terms" ? "Termos" : label }))} />
      </div>
    );
  }
  return (
    <div data-spec="D10" role="tablist" aria-label="Seções da dívida" style={{ display: "flex", gap: SPACE[24], borderBottom: `1px solid ${T.border}`, height: CONTROL_H.md }}>
      {tabs.map(([value, label]) => {
        const active = value === tab;
        return (
          <button key={value} type="button" role="tab" aria-selected={active} onClick={() => onChange(value)}
            style={{ ...TYPE.tab, fontWeight: active ? TYPE.cardTitle.fontWeight : TYPE.tab.fontWeight, color: active ? T.ink : T.inkLight, background: "none", border: 0, borderBottom: `2px solid ${active ? T.ink : "transparent"}`, cursor: "pointer", padding: 0 }}>{label}</button>
        );
      })}
    </div>
  );
}

/**
 * Detalhe da dívida (B3 + ⋯ de B6.0). `organizationId` na chave de todo pedido (R-G15). Erro de bloco nunca vira vazio (R-G2).
 * `readOnly`: sem ⋯, sem botão que grave, sem confirmações; a aba ativa vive em estado local (não mexe no endereço) e `onBack`
 * volta para a lista de dentro de quem hospeda a tela.
 * `audience="consultant"`: o tratamento do texto (terceira pessoa: "Já pagou", "Economia de") separado das ações; `readOnly` só diz "sem ações".
 * `embedded` (relatório do consultor, que ESCREVE com o `organizationId` do cliente): todas as ações, mas a tela mora dentro de outra
 * página. A aba ativa fica em estado local, `onBack` volta, o topo do celular é da página hospedeira e não há link para Transações
 * (a transação é da organização do cliente). Todo caminho que o piloto abriria por rota (`/debts`, `/debts/new/complete`) sai por `onNavigate`.
 */
export function DebtDetailScreen({ today: todayProp = null, ...props }) {
  // F-H2: sem o hoje da organização (ou o do cliente, no relatório do consultor) o detalhe é Carregando/Erro; nunca o dia do aparelho.
  const block = useBlockToday(todayProp);
  if (!block.today) return <PendingToday state={block.state} onRetry={block.retry} />;
  return <DebtDetailContent {...props} today={block.today} />;
}

function DebtDetailContent({ organizationId, debtId, isMobile = false, today, onNavigate = null, readOnly = false, embedded = false, audience = null, onBack = null, backLabel = "Dívidas" }) {
  const router = useRouter({ warn: false });
  const go = onNavigate ?? ((to, search) => router?.navigate?.(search ? { to, search } : { to }));
  const debtRes = useDebt({ organizationId, debtId });
  const [tabUrl, setTabUrl] = useUrlChoice("tab", ["schedule", "simulate", "terms"]);
  const [tabLocal, setTabLocal] = useState(null);
  const hosted = readOnly || embedded;
  const thirdPerson = audience === "consultant" || readOnly; // tratamento do texto: quem lê pela cliente; ações seguem `readOnly`
  const tabRaw = (hosted ? tabLocal : tabUrl) ?? "summary";
  const setTab = hosted ? setTabLocal : setTabUrl;
  const scheduleRes = useDebtSchedule({ organizationId, debtId, enabled: Boolean(debtRes.data) && !isOverdraft(debtRes.data) });
  const events = useDebtEvents({ organizationId, debtId, enabled: tabRaw === "terms" || tabRaw === "summary" || isOverdraft(debtRes.data) });
  const [action, setAction] = useState(null);
  const [simInitial, setSimInitial] = useState(null);
  const debt = debtRes.data;

  const back = useCallback(() => (hosted ? onBack?.() : go("/debts")), [go, hosted, onBack]);
  useMobileTop(hosted ? null : { title: debt?.name ?? "", menuWidth: MENU_WIDTH, back: { label: "Dívidas", run: back } });
  const open = useCallback((kind, params = {}) => {
    if (readOnly) { if (kind === "goSimulate") { setSimInitial(params); setTab("simulate"); } return; }
    if (kind === "completeTerms") { go("/debts/new/complete", { debt: debtId }); return; }
    if (kind === "goSimulate") { setSimInitial(params); setTab("simulate"); return; }
    setAction({ kind, ...params });
  }, [go, debtId, readOnly]);
  // ⋯ do topo do celular (B6.0): as mesmas ações do computador; “Pagamento extra” (“Registrar pagamento” no cheque especial) e “Quitar” desabilitados com o motivo D79.
  useMobileMenu(isMobile && debt && !hosted ? menuItems(debt).map((i) => ({ key: i.key, label: i.label, danger: i.tone === "danger", disabled: Boolean(i.disabled), reason: i.reason ?? undefined, onRun: () => open(i.key) })) : []);
  // Atalho da Lista (L35 “Anotar valor do banco”): `/debts/{id}?action=record-balance` abre B6.6 ao carregar e limpa o parâmetro.
  const [deepAction, setDeepAction] = useUrlChoice("action", [DEEP_RECORD_BALANCE]);
  useEffect(() => {
    if (hosted || !deepAction || !debt) return;
    // “Anotar valor do banco” da lista: no cheque especial DECLARADO o que falta é a taxa; no calculado a ação principal é informar o saldo do banco.
    if (deepAction === DEEP_RECORD_BALANCE && detailMode(debt) !== "archived" && detailMode(debt) !== "settled") setAction({ kind: isOverdraft(debt) ? (debt.amortization === "declared" && !isDeclaredOutsideBrazil(debt) ? "setRate" : "observedBalance") : "payoffQuote" });
    setDeepAction(null);
  }, [deepAction, debt, setDeepAction, hosted]);

  if (debtRes.status === "error") {
    if (debtRes.error?.notFound) return <div data-page="debtDetail-notFound" style={TYPE.rowText}>Dívida não encontrada. <button type="button" onClick={back} style={{ ...TYPE.rowText, color: T.blue, background: "none", border: 0, cursor: "pointer" }}>Dívidas</button></div>;
    if (debtRes.error?.forbidden) return <div data-page="debtDetail-forbidden" style={TYPE.rowText}>{thirdPerson ? "Sem acesso a esta dívida." : "Você não tem acesso a esta dívida."}</div>;
    return <div><BlockError text="Não foi possível carregar esta dívida." onRetry={debtRes.retry} /></div>;
  }
  if (!debt) {
    return (
      <div data-testid="debt-detail-loading" style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[16] }}>
        <SkelText sample="Dívidas › Financiamento do carro" />
        <SkelBlock height={CONTROL_H.cta} />
        <SkelBlock height={SPACE[28] * 6} />
      </div>
    );
  }
  const mode = detailMode(debt);
  const tabs = tabsFor(debt);
  const tab = tabs.some(([k]) => k === tabRaw) ? tabRaw : "summary";
  const schedule = scheduleRes.data ?? null;
  const tag = statusTag(debt);
  const tagTone = debt.status === "active" ? { color: T.greenDeep, background: T.greenLight } : { color: T.inkMid, background: T.grayLight };
  const author = authorshipLine(debt);
  const body = {
    summary: isOverdraft(debt) ? <OverdraftSummary organizationId={organizationId} debt={debt} isMobile={isMobile} thirdPerson={thirdPerson} /> : <SummaryTab debt={debt} events={events} schedule={scheduleRes.status === "error" ? null : schedule} today={today} isMobile={isMobile} onAction={open} onOpenParcelas={() => setTab("schedule")} pending={false} onAcceptRate={() => open("acceptRate")} readOnly={readOnly} thirdPerson={thirdPerson} />,
    schedule: <ParcelasTab debt={debt} schedule={schedule} today={today} isMobile={isMobile} mode={mode} error={scheduleRes.status === "error"} onRetry={scheduleRes.retry} onAction={open} onOpenTransaction={hosted ? undefined : (id) => go("/transactions", { id })} readOnly={readOnly} />,
    simulate: <DebtSimulateTab debt={debt} schedule={schedule} organizationId={organizationId} today={today} isMobile={isMobile} onAction={open} initial={simInitial} readOnly={readOnly} thirdPerson={thirdPerson} />,
    terms: <TermsTab debt={debt} schedule={schedule} events={events} today={today} isMobile={isMobile} onAction={open} onRetryEvents={events.retry} onOpenTransaction={hosted ? undefined : (id) => go("/transactions", { id })} readOnly={readOnly} thirdPerson={thirdPerson} />,
  }[tab];

  return (
    <div data-page="debtDetail" data-debt-id={debtId} style={{ display: "flex", flexDirection: "column", gap: isMobile ? SPACE[12] : SPACE[16], minWidth: 0 }}>
      {hosted ? (
        <button type="button" data-spec={readOnly ? "D1-readonly" : "D1-embedded"} onClick={back} style={{ ...TYPE.rowText, color: T.blue, background: "none", border: 0, padding: 0, cursor: "pointer", alignSelf: "flex-start", minHeight: TOUCH_TARGET }}>{`‹ ${backLabel}`}</button>
      ) : isMobile ? null : (
        <nav data-spec="D1" aria-label="Trilha" style={{ ...TYPE.rowText, color: T.inkLight }}>
          <button type="button" onClick={back} style={{ ...TYPE.rowText, color: T.blue, background: "none", border: 0, padding: 0, cursor: "pointer" }}>Dívidas</button>
          {" › "}<span style={{ ...TYPE.drawerSubtitle, color: T.ink }}>{debt.name}</span>
        </nav>
      )}
      {isMobile ? (
        <header style={{ display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>
          <div data-spec="D-M1" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: SPACE[8], ...TYPE.rowMeta, color: T.inkGhost }}>
            <span aria-hidden="true" style={{ width: SIZE.swatchLg, height: SIZE.swatchLg, borderRadius: RADIUS.swatch, background: familyColor(debt.family), flex: "none" }} />
            <span>{metaLine(debt, { isMobile: true })}</span>
            {tag ? <span style={{ ...TYPE.stateTag, ...tagTone, padding: PILL_PAD, borderRadius: RADIUS.pill }}>{tag}</span> : null}
            {mode === "declared" && !debt.rate ? <span style={{ ...TYPE.stateTag, color: T.inkMid, background: T.grayLight, padding: PILL_PAD, borderRadius: RADIUS.pill }}>sem taxa</span> : null}
          </div>
          <h1 data-spec="D2" style={{ ...TYPE.largeTitle, margin: 0, color: T.ink }}>{debt.name}</h1>
          {embedded && !readOnly ? <div style={{ alignSelf: "flex-start" }}><MoreMenu debt={debt} onAction={open} /></div> : null}
        </header>
      ) : (
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: SPACE[16] }}>
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: SPACE[12] }}>
              <span aria-hidden="true" style={{ width: SIZE.swatchLg, height: SIZE.swatchLg, borderRadius: RADIUS.swatch, background: familyColor(debt.family), flex: "none" }} />
              <h1 data-spec="D2" style={{ ...TYPE.emptyTitle, margin: 0, color: T.ink }}>{debt.name}</h1>
              <div data-spec={mode === "settled" ? "D70" : "D3"} style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: SPACE[8], ...TYPE.rowText, color: T.inkLight }}>
                <span>{metaLine(debt, { isMobile: false })}</span>
                {tag ? <span style={{ ...TYPE.stateTag, ...tagTone, padding: PILL_PAD, borderRadius: RADIUS.pill }}>{tag}</span> : null}
                {mode === "declared" && !debt.rate ? <span style={{ ...TYPE.stateTag, color: T.inkMid, background: T.grayLight, padding: PILL_PAD, borderRadius: RADIUS.pill }}>sem taxa</span> : null}
              </div>
            </div>
            <span data-spec="D4" style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{author}</span>
          </div>
          {readOnly ? null : <MoreMenu debt={debt} onAction={open} />}
        </header>
      )}
      {mode === "unavailable" ? (
        <div data-spec="D76" style={{ background: T.amberLight, color: T.amberInk, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[16]}px`, display: "flex", flexDirection: "column", gap: SPACE[2] }}>
          <span style={TYPE.rowName}>O Fincla não conseguiu refazer a conta desta dívida agora.</span>
          <span style={TYPE.support}>Os valores abaixo vêm das parcelas. Juros e “se quitar hoje” voltam quando a conta for refeita.</span>
        </div>
      ) : null}
      <DebtAmountBlock debt={debt} schedule={schedule} today={today} isMobile={isMobile} onAction={open} readOnly={readOnly} thirdPerson={thirdPerson} />
      {readOnly ? null : <DebtDisbursementAction debt={debt} organizationId={organizationId} isMobile={isMobile} />}
      <Tabs tab={tab} tabs={tabs} onChange={(v) => setTab(v === "summary" ? null : v)} isMobile={isMobile} />
      <div role="tabpanel" aria-label={tabs.find(([k]) => k === tab)?.[1]}>{body}</div>
      {readOnly ? null : <DebtActionsHost
        action={action} debt={debt} schedule={schedule} organizationId={organizationId} isMobile={isMobile} today={today}
        onClose={() => setAction(null)} onNavigate={go}
        onOpenAction={open} />}
    </div>
  );
}

export { TAB_KEYS };
