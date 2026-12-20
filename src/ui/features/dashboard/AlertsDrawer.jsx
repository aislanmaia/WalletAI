import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BottomSheet } from "../../components/BottomSheet.jsx";
import { SideDrawer } from "../../components/SideDrawer.jsx";
import { SPACE, T } from "../../tokens";
import { InvoiceDetail } from "./InvoicesCard.jsx";
import { AdjustBudgetDialog } from "./AdjustBudgetDialog.jsx";
import { G, MONEY } from "../../typography";
import { BALANCE_TONES } from "./overviewTones.js";
import { BudgetBody, BudgetHistory, IncomeBody, LEVEL_TONE, LargestTransactions, OverageEffect, ResultBody, RhythmBody, TrendBody } from "./AlertDetailBodies.jsx";
import { atomicMoney } from "./atomicMoney.jsx";
import { monthLabel } from "./overviewDetailFigures.js";
import {
  LEVEL_CHIP,
  alertHeadline,
  baselineLongText,
  baselineText,
  dayOfMonth,
  RHYTHM_ID,
  POSITIVE_ID,
  SUMMARY_ID,
  listGroups,
  monthName,
  onTrackSummary,
  positiveHasDetail,
  positiveText,
  moneyRound,
  transactionsNavOpts,
} from "./overviewAlertsView.js";

export function LevelChip({ level }) {
  const colors = BALANCE_TONES[LEVEL_TONE[level]];
  return (
    <span
      style={{ ...G, display: "inline-flex", justifyContent: "center", flex: "none", minWidth: 66, boxSizing: "border-box", padding: "3px 8px", borderRadius: 999, background: colors.chipBg, color: colors.chipFg, fontSize: 11, fontWeight: 700 }}
    >
      {LEVEL_CHIP[level]}
    </span>
  );
}

export function Headline({ alert, parts = null, fontSize = 14 }) {
  return (
    <span style={{ ...G, fontSize, color: T.ink }}>
      {(parts ?? alertHeadline(alert)).map((part, i) => (part.bold ? <b key={i} style={{ whiteSpace: "nowrap" }}>{part.text}</b> : <React.Fragment key={i}>{atomicMoney(part.text)}</React.Fragment>))}
    </span>
  );
}

// Na folha do celular a prancha usa 11 e 6 px de respiro em cima (a gaveta do computador, 12).
// tokens-ok: rótulo de grupo da folha do celular, medida da prancha FinalMobile (11/700, 0,06em; não há papel em TYPE)
const SHEET_GROUP_HEADING = { ...G, margin: 0, paddingTop: SPACE[6], fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: T.inkLight };
const GROUP_HEADING = { ...G, margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: T.inkLight };

/**
 * Lista por nível (final-avisos): Urgente, Atenção e Em dia (este só quando tem item). Toda linha com detalhe é
 * tocável (os avisos, o ritmo e o positivo com orçamentos); só o positivo neutro ("Nada pede atenção hoje") é leitura.
 * Sem botões dentro das linhas: a linha inteira é o alvo.
 */
function AlertsList({ groups, onOpen, showHint, isMobile = false }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {showHint ? <div style={{ ...G, fontSize: 13, color: T.inkLight }}>Toque num aviso para ver o detalhe</div> : null}
      {groups.map((group) => (
        <section key={group.level} aria-label={group.heading} data-testid={`alerts-group-${group.level}`} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <h3 style={isMobile ? SHEET_GROUP_HEADING : GROUP_HEADING}>
            {group.heading} · {group.items.length}
          </h3>
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {group.items.map((item) => {
                const openable = item.alertId !== null;
                return (
                  <li key={item.key}>
                    <div
                      data-testid="alerts-row"
                      {...(openable
                        ? {
                            role: "button",
                            tabIndex: 0,
                            className: "fincla-press",
                            onClick: () => onOpen(item.alertId),
                            onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(item.alertId); } },
                          }
                        : {})}
                      style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 52, boxSizing: "content-box", borderTop: `1px solid ${T.grayLight}`, borderRadius: 0, ...(openable ? { cursor: "pointer" } : {}) }}
                    >
                      <LevelChip level={item.level} />
                      <span style={{ flex: 1, minWidth: 0 }}><Headline alert={item.alert} parts={item.parts ?? null} /></span>
                      {openable ? <ChevronRight size={16} color={T.inkGhost} aria-hidden /> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
        </section>
      ))}
    </div>
  );
}

/** "Em dia": cada categoria com o gasto do mês e a média; tocar numa abre os lançamentos dela. */
function OnTrackBody({ alert, isMobile, onOpenCategory }) {
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {alert.on_track_categories?.map((row) => (
        <li key={row.category.tag_id} style={{ borderTop: `1px solid ${T.grayLight}` }}>
          <button
            type="button"
            data-testid="alert-ontrack-category"
            onClick={() => onOpenCategory(row.category.tag_id)}
            style={{ ...G, display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 0", minHeight: isMobile ? 44 : undefined, border: "none", background: "none", cursor: "pointer", fontSize: 14, color: T.ink, textAlign: "left" }}
          >
            <span>{row.category.name}</span>
            <span>
              <b style={{ ...MONEY, whiteSpace: "nowrap" }}>{moneyRound(row.spent)}</b>
              <span style={{ color: T.inkGhost }}> · média <span style={{ whiteSpace: "nowrap" }}>{moneyRound(row.average)}</span></span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const wholeMoney = (value, currency) => moneyRound({ amount: String(value), currency: currency ?? "BRL" });

/** "Todos os orçamentos abaixo de 70%": cada orçamento com o % usado; tocar abre os lançamentos dele. */
function BudgetsBody({ limits, loaded, failed, onRetry, isMobile, onOpenCategory }) {
  const rows = [...limits.entries()]
    .map(([tagId, b]) => ({ tagId, ...b }))
    .filter((b) => Number.isFinite(b.usagePercent))
    .sort((a, b) => b.usagePercent - a.usagePercent);
  // Falha da leitura NÃO é "sem orçamentos": o detalhe nunca fica vazio sem dizer por quê.
  if (failed) {
    return (
      <div data-testid="alert-budgets-error" role="alert" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10 }}>
        <span style={{ ...G, fontSize: 14, color: T.ink }}>Não foi possível carregar os orçamentos.</span>
        <button
          type="button"
          onClick={onRetry}
          style={{ ...G, minHeight: 44, borderRadius: 10, padding: "0 14px", fontSize: 14, fontWeight: 600, cursor: "pointer", border: `1px solid ${T.border}`, background: T.surface, color: T.ink }}
        >
          Tentar de novo
        </button>
      </div>
    );
  }
  if (loaded && rows.length === 0) return null;
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {rows.map((b) => (
        <li key={b.tagId} style={{ borderTop: `1px solid ${T.grayLight}` }}>
          <button
            type="button"
            data-testid="alert-budget-usage"
            onClick={() => onOpenCategory(b.tagId)}
            style={{ ...G, display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 0", minHeight: isMobile ? 44 : undefined, border: "none", background: "none", cursor: "pointer", fontSize: 14, color: T.ink, textAlign: "left" }}
          >
            <span>{b.name}</span>
            <span>
              <b style={{ ...MONEY }}>{Math.round(b.usagePercent)}%</b>
              {b.spent !== null ? <span style={{ color: T.inkGhost }}> · <span style={{ whiteSpace: "nowrap" }}>{wholeMoney(b.spent, b.currency)}</span> de <span style={{ whiteSpace: "nowrap" }}>{wholeMoney(b.amount, b.currency)}</span></span> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Resumo do Em dia no card ("2 pontos em dia: …"): lista os itens; tocar num abre o detalhe dele. */
function SummaryBody({ items, onOpen }) {
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {items.map((alert) => (
        <li key={alert.id} style={{ borderTop: `1px solid ${T.grayLight}` }}>
          <button
            type="button"
            data-testid="alert-summary-item"
            onClick={() => onOpen(alert.id)}
            style={{ ...G, display: "flex", width: "100%", alignItems: "center", gap: 10, padding: "12px 0", minHeight: 44, border: "none", background: "none", cursor: "pointer", fontSize: 14, color: T.ink, textAlign: "left" }}
          >
            <span style={{ flex: 1 }}><Headline alert={alert} /></span>
            <ChevronRight size={16} color={T.inkGhost} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Ações do detalhe de um aviso: um ARRAY, para entrarem mais botões sem mudar o desenho
 * ("Ajustar orçamento" #377, "Ignorar este mês" #379, "Avisar se passar de R$ X por dia" #380).
 * Cada item: `{ key, label, variant: "primary" | "secondary", onRun }`; a ordem do array é a da tela.
 */
export function alertActions(alert, { onOpenTransactions, onAdjustBudget = null, onRegisterIncome = null, onOpenPeriod = null, onOpenGrowth = null, onCreateBudget = null }) {
  const actions = [];
  if (onOpenGrowth && alert.type === "rhythm") {
    actions.push({ key: "growth-transactions", label: "Ver lançamentos dessas categorias", variant: "primary", onRun: onOpenGrowth });
  } else if (onOpenPeriod && alert.type === "rhythm") {
    actions.push({ key: "period-transactions", label: "Ver lançamentos do período", variant: "primary", onRun: onOpenPeriod });
  }
  if (onRegisterIncome && alert.type === "no_income") {
    actions.push({ key: "register-income", label: "Registrar receita", variant: "primary", onRun: onRegisterIncome });
  }
  // Só com o orçamento da categoria em mãos: o botão não aparece se não puder salvar de ponta a ponta.
  if (onAdjustBudget && alert.budget && ["budget_exceeded", "budget_near_limit"].includes(alert.type) && alert.category) {
    actions.push({ key: "adjust-budget", label: "Ajustar orçamento", variant: "primary", onRun: onAdjustBudget });
  }
  const hasCategory = Boolean(alert.category) && ["budget_exceeded", "budget_near_limit", "category_above_average"].includes(alert.type);
  if (hasCategory) {
    // Sozinho (categoria em alta) é a ação principal; ao lado de "Ajustar orçamento" é a secundária.
    const alone = actions.length === 0;
    actions.push({
      key: "transactions",
      label: `Ver lançamentos de ${alert.category.name}`,
      variant: alone ? "primary" : "secondary",
      onRun: () => onOpenTransactions(alert.category.tag_id),
    });
  }
  // Só a categoria SEM orçamento (quem decide é a gaveta, que leu os orçamentos): abre a criação com ela escolhida.
  if (onCreateBudget && alert.type === "category_above_average" && alert.category) {
    actions.push({ key: "create-budget", label: `Criar orçamento para ${alert.category.name}`, variant: "secondary", onRun: onCreateBudget });
  }
  return actions;
}

/** A nota de cálculo (12 px, abaixo dos botões) é do detalhe e fica sempre; os botões entram quando prontos. */
function AlertActions({ actions, note }) {
  if (actions.length === 0 && !note) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: "auto", paddingTop: 8 }}>
      {actions.length > 0 ? (
        <div data-testid="alert-actions" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {actions.map((a) => (
            <button
              key={a.key}
              type="button"
              onClick={a.onRun}
              style={{ ...G, minHeight: 44, borderRadius: 10, padding: "0 14px", fontSize: 14, fontWeight: 600, cursor: "pointer", border: a.variant === "primary" ? "none" : `1px solid ${T.border}`, background: a.variant === "primary" ? T.ink : T.surface, color: a.variant === "primary" ? "#fff" : T.ink }}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
      {note ? <p data-testid="alert-note" style={{ ...G, margin: 0, fontSize: 12, lineHeight: 1.5, color: T.inkGhost }}>{atomicMoney(note)}</p> : null}
    </div>
  );
}

/** Texto de cálculo do pé do detalhe (A, B, C, D); `null` quando não há o que explicar. */
function detailNote(alert, { month, asOfDate, monthResult }) {
  if (alert.type === "category_above_average") {
    const base = baselineLongText(alert.trend?.baseline_months);
    const day = dayOfMonth(asOfDate);
    const upTo = month && day ? `${month[0].toUpperCase()}${month.slice(1)} conta até o dia ${day}.` : "";
    return [base ? `Comparação com a média de ${base}.` : "", upTo].filter(Boolean).join(" ") || null;
  }
  if (alert.type === "budget_near_limit") {
    return alert.budget?.average ? `Sua média dos últimos 3 meses é ${moneyRound(alert.budget.average)}.` : null;
  }
  if (alert.type === "budget_exceeded") {
    return alert.budget?.result_without_overage && monthResult?.result ? "O excedente não bloqueia nada: só sai do resultado do mês." : null;
  }
  if (alert.type === "rhythm") return "Como calculamos: a média diária deste mês, repetida até o fim do mês.";
  return null;
}

function AlertDetail({ alert, alerts, month, asOfDate, monthResult, isMobile, actionsReady, onAdjustBudget, onRegisterIncome, onBack, onOpenTransactions, onOpenPeriod, onOpenGrowth, onCreateBudget, onOpen, budgets, history, invoiceBody = null }) {
  const actions = alertActions(alert, { onOpenTransactions, onAdjustBudget, onRegisterIncome, onOpenPeriod, onOpenGrowth, onCreateBudget });
  let body = null;
  let subtitle = null;
  let largest = null;
  if (alert.type === "budget_exceeded" || alert.type === "budget_near_limit") {
    const exceeded = alert.type === "budget_exceeded";
    largest = { title: exceeded ? "O que mais pesou" : "Maiores lançamentos do mês" };
    body = (
      <>
        <BudgetBody alert={alert} />
        {exceeded ? null : <BudgetHistory alert={alert} history={history} month={monthLabel(asOfDate)} />}
        <LargestTransactions items={alert.largest_transactions} title={largest.title} />
        {exceeded ? <OverageEffect alert={alert} monthResult={monthResult} /> : null}
      </>
    );
  }
  else if (alert.type === "category_above_average") body = <TrendBody alert={alert} month={monthLabel(asOfDate)} />;
  else if (alert.type === "spending_above_income") body = <IncomeBody alert={alert} />;
  else if (alert.type === "result_on_track") body = <ResultBody alert={alert} />;
  else if (alert.type === "rhythm") body = <RhythmBody rhythm={alert.rhythm} alerts={alerts} />;
  else if (alert.type === "invoice_due") body = invoiceBody;
  else if (alert.type === "positive_budgets") {
    subtitle = "Quanto de cada orçamento já foi usado neste mês";
    body = <BudgetsBody limits={budgets.limits} loaded={budgets.loaded} failed={budgets.failed} onRetry={budgets.retry} isMobile={isMobile} onOpenCategory={onOpenTransactions} />;
  } else if (alert.type === "ontrack_summary") body = <SummaryBody items={alert.items} onOpen={onOpen} />;
  else if (alert.type === "categories_on_track") {
    const base = baselineText(alert.on_track_baseline_months);
    subtitle = `Gasto de ${month} até hoje${base ? ` · média de ${base}` : ""}`;
    body = <OnTrackBody alert={alert} isMobile={isMobile} onOpenCategory={onOpenTransactions} />;
  }
  return (
    <div data-testid="alert-detail" style={{ display: "flex", flexDirection: "column", gap: 18, flex: "1 0 auto" }}>
      {isMobile ? null : (
        <button
          type="button"
          onClick={onBack}
          style={{ ...G, alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 4, padding: 0, border: "none", background: "none", cursor: "pointer", fontSize: 13, fontWeight: 600, color: T.inkMid }}
        >
          <ChevronLeft size={16} strokeWidth={2.2} aria-hidden /> Avisos
        </button>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ alignSelf: "flex-start", display: "flex" }}><LevelChip level={alert.level} /></div>
        <h3 style={{ ...G, margin: 0, fontSize: 20, fontWeight: 700, color: T.ink }}>
          <Headline alert={alert} parts={alert.detailParts ?? alert.parts ?? null} fontSize={20} />
        </h3>
        {subtitle ? <span style={{ ...G, fontSize: 13, color: T.inkLight }}>{atomicMoney(subtitle)}</span> : null}
      </div>
      {body ? <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>{body}</div> : null}
      {/* As ações ficam ancoradas embaixo (margin-top: auto): quando entram, depois da leitura dos
          orçamentos, nada do que já está na tela se desloca. A nota de cálculo fica sempre. */}
      <AlertActions actions={actionsReady ? actions : []} note={detailNote(alert, { month, asOfDate, monthResult })} />
    </div>
  );
}

/**
 * Gaveta A: lista por nível → detalhe na MESMA gaveta. No computador é o painel lateral (cartão da
 * prancha); no celular, a folha que sobe de baixo (`BottomSheet`). Esc fecha, o foco fica preso dentro
 * e volta ao card ao fechar (as duas primitivas já cuidam disso).
 *
 * `alertId` = o que está aberto no detalhe (`null` = a lista): o id de um aviso do servidor ou um dos três
 * detalhes montados no FE ("rhythm", "positive", "ontrack_summary"). `rhythm` = a linha do ritmo do card (entra no
 * nível dela e abre o detalhe do ritmo). `onNewTx` abre o lançamento (a ação "Registrar receita" do aviso de falta de receita).
 */
export function AlertsDrawer({ response, organizationId = null, alertId, isMobile, rhythm = null, onSelect, onClose, onNav, onNewTx = null, invoices = null, budgets: budgetsView = null, todayYmd = "", onInvoicePaidChanged = null }) {
  const alerts = response.alerts;
  // Além dos avisos do servidor, três "detalhes" montados no FE: o ritmo, o positivo e o resumo do Em dia.
  const onTrackItems = alerts.filter((a) => a.level === "on_track");
  let selected = alertId ? alerts.find((a) => a.id === alertId) ?? null : null;
  if (!selected && alertId === RHYTHM_ID && rhythm?.detail) selected = { id: RHYTHM_ID, type: "rhythm", level: rhythm.level, parts: rhythm.parts, detailParts: rhythm.detailParts, rhythm };
  else if (!selected && alertId === POSITIVE_ID && positiveHasDetail(response)) selected = { id: POSITIVE_ID, type: "positive_budgets", level: "on_track", parts: [{ text: positiveText(response) }] };
  else if (!selected && alertId === SUMMARY_ID && onTrackItems.length > 0) selected = { id: SUMMARY_ID, type: "ontrack_summary", level: "on_track", parts: onTrackSummary(alerts).slice(0, 1), items: onTrackItems };
  // Fatura paga AGORA no detalhe: o aviso some da lista, mas o detalhe fica (com "Desfazer pagamento") até a pessoa sair.
  if (!selected && alertId?.startsWith("invoice-due-")) {
    const paid = invoices?.entries?.find((e) => `invoice-due-${e.cardId}` === alertId && e.status === "paid");
    if (paid) selected = { id: alertId, type: "invoice_due", level: "on_track", parts: [{ text: `Fatura do ${paid.shortName} ` }, { text: "paga", bold: true }], invoice: { card_id: paid.cardId } };
  }
  const month = monthName(response.as_of_date);
  const title = `Avisos de ${month}`;
  const openTransactions = (tagId) => {
    onNav("transactions", transactionsNavOpts(response, tagId));
    onClose();
  };
  const openPeriod = () => {
    const range = rhythm?.detail?.range;
    onNav("transactions", { txFrom: range?.start ?? response.period_start, txTo: range?.end ?? response.period_end });
    onClose();
  };
  // "Ver lançamentos dessas categorias" (D): as mesmas do "Onde mais cresceu", num filtro só.
  const growthIds = alertId === RHYTHM_ID && rhythm?.detail?.currency
    ? (rhythm.detail.growth ?? []).map((g) => g.tagId)
    : [];
  const openGrowth = () => {
    const range = rhythm?.detail?.range;
    onNav("transactions", { filterCat: growthIds, txFrom: range?.start ?? response.period_start, txTo: range?.end ?? response.period_end });
    onClose();
  };
  const createBudget = () => {
    onNav("planning", { area: "budgets", newBudget: true, filterCat: selected.category.tag_id });
    onClose();
  };
  const registerIncome = () => {
    onClose();
    onNewTx({ tipo: "receita" });
  };
  // Detalhe do aviso de fatura (#374): o mesmo conteúdo e as mesmas ações do card de faturas.
  const invoiceEntry = selected?.type === "invoice_due" ? invoices?.entries?.find((e) => e.cardId === selected.invoice.card_id) ?? null : null;
  const invoiceBody = invoiceEntry ? (
    <InvoiceDetail
      entry={invoiceEntry}
      today={todayYmd}
      invoices={{ ...invoices, onPaidChanged: onInvoicePaidChanged }}
      onNav={(target, opts) => { onNav(target, opts); onClose(); }}
      showAmount
      bare
    />
  ) : null;
  const [adjusting, setAdjusting] = useState(false);
  useEffect(() => { setAdjusting(false); }, [selected?.id]);
  // O botão "Ajustar orçamento" só existe com o orçamento da categoria em mãos (ele grava de ponta a
  // ponta); as ações esperam essa leitura terminar para entrarem todas de uma vez, na ordem da prancha.
  const isBudgetAlert = Boolean(selected) && (selected.type === "budget_exceeded" || selected.type === "budget_near_limit") && Boolean(selected.category);
  const isTrendAlert = Boolean(selected) && selected.type === "category_above_average" && Boolean(selected.category);
  // Orçamentos, histórico e "tem orçamento" vêm da MESMA resposta da tela (`budgets` do overview): nada é lido ao abrir o aviso.
  const limits = budgetsView?.limits ?? new Map();
  const { loaded = true, failed = false, retry = () => {} } = budgetsView ?? {};
  const history = selected?.type === "budget_near_limit" && selected.budget && selected.category
    ? budgetsView?.historyFor(selected.category.tag_id) ?? { rows: [], loaded: false, failed: false, retry }
    : { rows: [], loaded: false, failed: false, retry };
  const budgeted = budgetsView?.budgeted ?? { tagIds: new Set(), loaded: false, failed: false };
  const budgetRef = isBudgetAlert ? limits.get(String(selected.category.tag_id)) ?? null : null;
  const canAdjust = Boolean(budgetRef?.id);
  const actionsReady = !organizationId || (isBudgetAlert ? loaded : true) && (isTrendAlert ? budgeted.loaded : true);
  const canCreateBudget = isTrendAlert && Boolean(organizationId) && budgeted.loaded && !budgeted.failed && !budgeted.tagIds.has(String(selected.category.tag_id));
  const viewKey = selected?.id ?? "list";
  // Direção da troca lista ↔ detalhe (P3): decidida NA troca e guardada, para um re-render no meio do
  // deslize (a leitura dos orçamentos chegando) não cortar a animação. No primeiro render não há direção:
  // a gaveta entrando já carrega o conteúdo.
  const nav = useRef({ key: viewKey, dir: null });
  if (nav.current.key !== viewKey) nav.current = { key: viewKey, dir: viewKey === "list" ? "back" : "fwd" };
  const content = selected
    ? <AlertDetail alert={selected} alerts={alerts} month={month} asOfDate={response.as_of_date} monthResult={response.month_result ?? null} isMobile={isMobile} actionsReady={actionsReady} onAdjustBudget={canAdjust ? () => setAdjusting(true) : null} onRegisterIncome={onNewTx ? registerIncome : null} onBack={() => onSelect(null)} onOpenTransactions={openTransactions} onOpenPeriod={openPeriod} onOpenGrowth={growthIds.length > 0 ? openGrowth : null} onCreateBudget={canCreateBudget ? createBudget : null} onOpen={onSelect} budgets={{ limits, loaded, failed, retry }} history={history} invoiceBody={invoiceBody} />
    : <AlertsList groups={listGroups(response, { rhythm })} onOpen={onSelect} showHint={false} isMobile={isMobile} />;
  const wrapped = (
    <div key={viewKey} className="fincla-view" data-testid="alerts-view" data-dir={nav.current.dir ?? undefined} style={{ minHeight: "100%", display: "flex", flexDirection: "column" }}>
      {content}
    </div>
  );
  const dialog = adjusting && canAdjust ? (
    <AdjustBudgetDialog
      alert={selected}
      budget={budgetRef}
      organizationId={organizationId}
      asOfDate={response.as_of_date}
      isMobile={isMobile}
      onClose={() => setAdjusting(false)}
    />
  ) : null;
  if (isMobile) {
    // Com a folha de ajuste aberta, a de avisos não fecha nem prende o foco (a de cima é quem responde).
    return (
      <>
        <BottomSheet native panel tall={Boolean(selected)} title={selected ? "Aviso" : title} ariaLabel={title}
          subtitle={selected ? null : "Toque num aviso para ver o detalhe"}
          back={selected ? { label: "Avisos", onClick: () => onSelect(null) } : null}
          testIdPrefix="alerts-sheet" trapFocus={!dialog} dismissible={!dialog} contentKey={viewKey} onClose={onClose}>
          {wrapped}
        </BottomSheet>
        {dialog}
      </>
    );
  }
  return (
    <>
      <SideDrawer title={title} subtitle={selected ? null : "Toque num aviso para ver o detalhe"} hideHeader={Boolean(selected)} appearance="panel" width={460} testId="alerts-drawer" view={viewKey} onClose={onClose}>
        {wrapped}
      </SideDrawer>
      {dialog}
    </>
  );
}
