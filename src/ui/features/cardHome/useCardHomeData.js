import React from "react";

import { alertsFrom, alertsView } from "../cards/model/hooks/useCardAlerts.js";
import { useCardsHome } from "../cards/model/hooks/useCardsHome.js";
import { EMPTY_FUTURE_VIEW, futureView } from "../cards/model/hooks/useFutureCommitments.js";
import { toInvoice } from "../cards/model/invoiceStatus.js";
import { committedInstallments, focusInvoice, laterInvoices, nextDueParts, payBar, payableUntil } from "../cards/model/payable.js";
import { walletOrder, walletSummary } from "../cards/model/wallet.js";

const same = (a, b) => a.year === b.year && a.month === b.month;

/**
 * "Fotografia" de cada cartão ativo para a carteira, o "A pagar" e os tiles (D4), a partir da home (`useCardsHome`): fatura atual,
 * a do mês anterior e as vencidas da organização, tudo normalizado com o `today` local. Cartão cuja atual ou anterior o servidor
 * não conseguiu ler entra em `failed` (o total do "A pagar" NÃO aparece quando falta algum).
 */
export function walletFromHome(home, cards, today) {
  const byCard = new Map(home.entries.map((e) => [String(e.card_id), e]));
  const overdueItems = home.overdue?.items ?? [];
  // Sem as vencidas nenhum cartão tem a fotografia completa: todos falham (como quando eram pedidos separados).
  const overdueFailed = home.failed.includes("overdue");
  const failed = [];
  const entries = cards.map((card) => {
    const got = byCard.get(String(card.id));
    // A parte deste cartão que não veio fica vazia; as vencidas que não vieram não apagam a fatura dele, só o total (`failed`).
    const broken = !got || got.failed.includes("current_invoice") || got.failed.includes("previous_invoice");
    if (broken || overdueFailed) failed.push({ id: card.id, name: card.description || card.brand || "Cartão" });
    const current = !broken && got.current_invoice ? toInvoice(got.current_invoice, card.currency ?? null, { today }) : null;
    const previous = !broken && got.previous_invoice ? toInvoice(got.previous_invoice, card.currency ?? null, { today }) : null;
    const overdue = overdueItems.filter((x) => String(x.credit_card_id) === String(card.id)).map((x) => toInvoice(x, card.currency ?? null, { today }));
    const unpaid = [...overdue];
    for (const inv of [previous, current]) if (inv && inv.status !== "paid" && !unpaid.some((u) => same(u, inv))) unpaid.push(inv);
    return { card, focus: focusInvoice(unpaid), open: current && current.status === "open" ? current : null, overdue, unpaid };
  });
  return { entries, failed };
}

/** Os avisos (N43a) a partir da home: a mesma montagem de `useCardAlerts`, com as fontes que o servidor não leu em `failedSources`. */
export function alertsFromHome(home, active, today) {
  const byCard = new Map(home.entries.map((e) => [String(e.card_id), e]));
  const got = {};
  const failedSources = [];
  if (home.failed.includes("overdue")) failedSources.push("overdue");
  else got.overdue = home.overdue;
  for (const card of active) {
    const entry = byCard.get(String(card.id));
    if (!entry || entry.failed.includes("current_invoice")) failedSources.push(`invoice:${card.id}`);
    else got[`invoice:${card.id}`] = entry.current_invoice;
    if (!entry || entry.failed.includes("future_commitments")) failedSources.push(`future:${card.id}`);
    else got[`future:${card.id}`] = entry.future_commitments;
  }
  return alertsFrom({ active, got, failedSources, today });
}

/** A carteira de uma lista de cartões, lida da home de Cartões (um pedido só para todos). */
export function useWalletEntries({ organizationId, cards, today }) {
  const home = useCardsHome({ organizationId, today });
  const wallet = React.useMemo(() => (home.status === "ready" && home.data ? walletFromHome(home.data, cards, today) : null), [home.status, home.data, cards, today]);
  return { ...home, data: wallet, entries: wallet?.entries ?? [], failed: wallet?.failed ?? [] };
}


/**
 * Tudo o que a tela inicial lê da organização, num lugar só (D4): os cartões, a "fotografia" de cada um (`useWalletEntries`), os avisos,
 * a carteira na ordem da N40 (`?card=` primeiro) e os números dos blocos "A pagar", "Próximo vencimento" e "Comprometido em parcelas".
 * Nada aqui soma moedas nem transforma ausência em zero: o total do "A pagar" NÃO existe quando uma fatura falhou (`payState: "error"`).
 * Resposta de outra organização ou de outro dia é descartada pela chave dos pedidos.
 */
export function useCardHomeData({ organizationId, today, urlCard = null }) {
  const home = useCardsHome({ organizationId, today });
  const data = home.status === "ready" ? home.data : null;
  const summary = React.useMemo(() => (data ? walletSummary(data.cards) : null), [data]);
  const active = React.useMemo(() => summary?.active ?? [], [summary]);
  // Um recurso só por trás dos três: recarregar/tentar de novo qualquer um refaz o pedido da home.
  const cardsRes = { ...home, cards: data?.cards ?? null, summary, active, archived: summary?.archived ?? [] };
  const wallet = React.useMemo(() => (data ? walletFromHome(data, active, today) : null), [data, active, today]);
  const walletRes = { ...home, data: wallet, entries: wallet?.entries ?? [], failed: wallet?.failed ?? [] };
  const alerts = React.useMemo(() => (data ? alertsFromHome(data, active, today) : null), [data, active, today]);
  const alertsRes = alertsView({ ...home, data: alerts });
  // Compromissos futuros de qualquer cartão ativo (o da frente muda ao trocar): já vieram na home, sem pedido a mais.
  const futureOf = React.useCallback((cardId) => {
    if (cardId == null) return { ...home, status: "idle", ...EMPTY_FUTURE_VIEW };
    if (!data) return { ...home, ...EMPTY_FUTURE_VIEW };
    const entry = data.entries.find((e) => String(e.card_id) === String(cardId));
    if (!entry || entry.failed.includes("future_commitments")) return { ...home, status: "error", ...EMPTY_FUTURE_VIEW };
    return { ...home, ...futureView(entry.future_commitments) };
  }, [home, data]);

  const ordered = React.useMemo(() => (walletRes.status === "ready" ? walletOrder(walletRes.entries.map((e) => ({ ...e })), { urlCard }) : []), [walletRes.status, walletRes.entries, urlCard]);
  // Ordem estável (a da lista de cartões) para a pilha e a vitrine: a N40 só decide quem nasce na frente.
  const stable = React.useMemo(() => [...ordered].sort((a, b) => active.findIndex((c) => c.id === a.card.id) - active.findIndex((c) => c.id === b.card.id)), [ordered, active]);

  const loadingAll = cardsRes.status !== "ready" || walletRes.status === "loading" || walletRes.status === "idle";
  const walletReady = walletRes.status === "ready";
  const anyFailed = walletRes.status === "error" || (walletReady && walletRes.failed.length > 0);
  const payInputs = walletReady ? walletRes.entries : [];
  const payable = walletReady && !anyFailed ? payableUntil(payInputs) : null;
  const payState = loadingAll ? "loading" : anyFailed ? "error" : "ready";
  const bars = payable ? payBar(payable) : [];
  const later = payable ? laterInvoices(payInputs, payable) : { lines: [], extra: null };
  const next = walletReady ? nextDueParts(payInputs, today) : null;
  const committed = walletReady ? committedInstallments(active.map((c) => ({ card: c, futureInstallments: c.future_installments }))) : null;

  return { homeRes: home, futureOf, cardsRes, summary, active, walletRes, alertsRes, ordered, stable, loadingAll, anyFailed, payState, payable, bars, later, next, committed, failedNames: walletRes.failed.map((f) => f.name) };
}
