import React from "react";

import { requestKey, useKeyedResource } from "../cards/model/hooks/requestKey.js";
import { fetchOverdueInvoices, useCardAlerts } from "../cards/model/hooks/useCardAlerts.js";
import { fetchCurrentInvoice, fetchMonthInvoice } from "../cards/model/hooks/useCardInvoice.js";
import { useCards } from "../cards/model/hooks/useCards.js";
import { addMonths } from "../cards/model/format.js";
import { toInvoice } from "../cards/model/invoiceStatus.js";
import { committedInstallments, focusInvoice, laterInvoices, nextDueParts, payBar, payableUntil } from "../cards/model/payable.js";
import { walletOrder } from "../cards/model/wallet.js";

/** Fatura aberta de hoje (fatura = mês do fechamento): antes do dia de fechamento é a do mês; NO dia e depois é a do seguinte (a compra do dia do fechamento já vai para a seguinte). Sem dia de fechamento, a do mês. */
function openInvoiceRef(card, today) {
  const [year, month, day] = today.split("-").map(Number);
  const closing = Number(card.closing_day);
  return Number.isFinite(closing) && closing > 0 && day >= closing ? addMonths({ year, month }, 1) : { year, month };
}

const same = (a, b) => a.year === b.year && a.month === b.month;

/**
 * "Fotografia" de cada cartão ativo para a carteira, o "A pagar" e os tiles (D4): fatura atual, a do mês anterior e as vencidas da
 * organização, tudo normalizado com o `today` local. Cada cartão que falha entra em `failed` (o total do "A pagar" NÃO aparece quando
 * falta algum) e as vencidas que falham derrubam todos. A chave é organização + cartões + dia: resposta de outra organização é descartada.
 */
export function useWalletEntries({ organizationId, cards, today }) {
  const ids = cards.map((c) => c.id).join(",");
  const resource = useKeyedResource({
    key: organizationId && ids ? requestKey("wallet-entries", organizationId, ids, today) : null,
    load: async () => {
      const [overdueResult, ...perCard] = await Promise.allSettled([
        fetchOverdueInvoices(organizationId),
        ...cards.map(async (card) => {
          const currentRaw = await fetchCurrentInvoice(organizationId, card.id);
          const current = currentRaw ? toInvoice(currentRaw, card.currency ?? null, { today }) : null;
          // Sem fatura aberta (nenhuma compra no ciclo) a atual vem null; a anterior ainda pode estar fechada e a pagar.
          const prevRef = addMonths(current ?? openInvoiceRef(card, today), -1);
          const prevRaw = prevRef ? await fetchMonthInvoice(organizationId, card.id, prevRef.year, prevRef.month) : null;
          return { current, previous: prevRaw ? toInvoice(prevRaw, card.currency ?? null, { today }) : null };
        }),
      ]);
      const overdueItems = overdueResult.status === "fulfilled" ? overdueResult.value.items ?? [] : [];
      const failed = cards.filter((_, i) => overdueResult.status === "rejected" || perCard[i].status === "rejected").map((c) => ({ id: c.id, name: c.description || c.brand || "Cartão" }));
      const entries = cards.map((card, i) => {
        const got = perCard[i].status === "fulfilled" ? perCard[i].value : { current: null, previous: null };
        const overdue = overdueItems.filter((x) => String(x.credit_card_id) === String(card.id)).map((x) => toInvoice(x, card.currency ?? null, { today }));
        const unpaid = [...overdue];
        for (const inv of [got.previous, got.current]) if (inv && inv.status !== "paid" && !unpaid.some((u) => same(u, inv))) unpaid.push(inv);
        return { card, focus: focusInvoice(unpaid), open: got.current && got.current.status === "open" ? got.current : null, overdue, unpaid };
      });
      return { entries, failed };
    },
  });
  return { ...resource, entries: resource.data?.entries ?? [], failed: resource.data?.failed ?? [] };
}


/**
 * Tudo o que a tela inicial lê da organização, num lugar só (D4): os cartões, a "fotografia" de cada um (`useWalletEntries`), os avisos,
 * a carteira na ordem da N40 (`?card=` primeiro) e os números dos blocos "A pagar", "Próximo vencimento" e "Comprometido em parcelas".
 * Nada aqui soma moedas nem transforma ausência em zero: o total do "A pagar" NÃO existe quando uma fatura falhou (`payState: "error"`).
 * Resposta de outra organização ou de outro dia é descartada pela chave dos pedidos.
 */
export function useCardHomeData({ organizationId, today, urlCard = null }) {
  const cardsRes = useCards({ organizationId, includeArchived: true });
  const summary = cardsRes.summary;
  const active = cardsRes.active;
  const walletRes = useWalletEntries({ organizationId, cards: active, today });
  // Só pede os avisos com a lista de cartões pronta: antes disso, "nenhum cartão" viraria "Nada pedindo sua atenção" (Owner 04/12).
  const alertsRes = useCardAlerts({ organizationId, cards: cardsRes.status === "ready" ? active : null, today });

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

  return { cardsRes, summary, active, walletRes, alertsRes, ordered, stable, loadingAll, anyFailed, payState, payable, bars, later, next, committed, failedNames: walletRes.failed.map((f) => f.name) };
}
