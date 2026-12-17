import { useCallback, useEffect, useState } from "react";
import { listCreditCards, getCurrentCreditCardInvoice, getCreditCardInvoice, markInvoicePaid, unmarkInvoicePaid } from "../api/creditCards";
import { onCreditCardCreated } from "../api/creditCardEvents";
import { buildEntries, buildRows, toFailed } from "../ui/features/dashboard/invoicesView.js";

const NO_ENTRIES = [];
const LOADING = { status: "loading", entries: NO_ENTRIES, rows: NO_ENTRIES, failedCards: 0, failed: NO_ENTRIES, cardCount: null };
const IDLE = { status: "idle", entries: NO_ENTRIES, rows: NO_ENTRIES, failedCards: 0, failed: NO_ENTRIES, cardCount: null };

/**
 * SÓ PARA TESTES (a tela usa `invoices_due` de `GET /v1/overview`): leitura por cartão das faturas, usada como harness
 * dos testes do card e da gaveta contra a API dublada por MSW, sem o cache da tela.
 * Faturas a pagar de cada cartão (Visão Geral, #374). Independente do período do seletor.
 * Por cartão lê a fatura atual (aberta) e as do mês de hoje e do anterior (a FECHADA a pagar é
 * uma delas); fica a não paga com o menor vencimento. Fatura vazia = `null` = cartão fora.
 * É a FONTE ÚNICA das faturas da tela: o card, os avisos e a frase/ação do topo leem daqui.
 * `markPaid` / `undoPaid` mexem só na entrada em tela (sem recarregar), e a paga fica na lista
 * até a próxima leitura, para dar tempo de desfazer.
 */
export function useInvoicesOverview({ organizationId, enabled = true, today, refreshKey = 0 }) {
  const live = Boolean(enabled && organizationId && today);
  const key = live ? `${organizationId}|${today}` : null;
  // O dado carrega a chave de quem o leu e a chave é conferida NO RENDER: com outra organização (ou outro
  // dia) o que estava em tela não aparece nem por um quadro (padrão do `useCardHubData`).
  const [stored, setStored] = useState({ key: null, ...LOADING });
  const state = !live ? IDLE : stored.key === key ? stored : LOADING;
  // "Ocupado" e erro da ação também são DESTA chave org|dia: ao trocar, somem (e uma resposta atrasada da
  // anterior não os escreve).
  const [action, setAction] = useState({ key: null, busyId: null, error: null });
  const busyId = action.key === key ? action.busyId : null;
  const actionError = action.key === key ? action.error : null;
  const setAct = useCallback((forKey, changes) => setAction((a) => (a.key === forKey || changes.reset ? { key: forKey, busyId: null, error: null, ...changes, reset: undefined } : a)), []);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  // "Tentar de novo": volta a carregar (o erro antigo não fica na tela) e lê as faturas de novo.
  const retry = useCallback(() => {
    setStored({ key: null, ...LOADING });
    setVersion((v) => v + 1);
  }, []);

  // Cartão criado em qualquer tela (Nova Transação, Cartões, onboarding) com esta leitura montada: a contagem
  // guardada ("0 cartões") deixou de valer. Apaga a leitura guardada e volta ao esqueleto até reler.
  useEffect(() => {
    if (!organizationId) return undefined;
    return onCreditCardCreated((createdOrgId) => {
      if (createdOrgId !== organizationId) return;
      setStored({ key: null, ...LOADING });
      setVersion((v) => v + 1);
    });
  }, [organizationId]);

  useEffect(() => {
    if (!live) return undefined;
    let cancelled = false;
    const [ty, tm] = today.split("-").map(Number);
    const prev = tm === 1 ? { y: ty - 1, m: 12 } : { y: ty, m: tm - 1 };
    const done = (next) => {
      if (cancelled) return;
      setStored({ key, ...next });
    };

    (async () => {
      let cards;
      try {
        cards = (await listCreditCards(organizationId)) || [];
      } catch {
        done({ status: "error", entries: NO_ENTRIES, rows: NO_ENTRIES, failedCards: 0, failed: NO_ENTRIES, cardCount: null });
        return;
      }
      let failedCards = 0;
      const failed = [];
      const reads = await Promise.all(
        cards.map(async (card, index) => {
          try {
            const list = await Promise.all([
              getCurrentCreditCardInvoice(card.id, organizationId, { emptyAsNull: true }),
              getCreditCardInvoice(card.id, ty, tm, organizationId, { emptyAsNull: true }),
              getCreditCardInvoice(card.id, prev.y, prev.m, organizationId, { emptyAsNull: true }),
            ]);
            const seen = new Set();
            const invoices = list.filter((i) => i && !seen.has(i.month) && seen.add(i.month));
            return { card, invoices };
          } catch {
            failedCards += 1;
            failed.push(toFailed(card, index));
            return { card, invoices: [] };
          }
        }),
      );
      done({ status: "ready", entries: buildEntries(reads), rows: buildRows(reads), failedCards, failed, cardCount: cards.length });
    })();
    return () => {
      cancelled = true;
    };
  }, [live, key, organizationId, today, refreshKey, version]);

  const patch = useCallback((match, changes) => {
    const apply = (e) => (e.cardId === match.cardId && e.year === match.year && e.month === match.month ? { ...e, ...changes } : e);
    setStored((s) => (s.key === key ? { ...s, entries: s.entries.map(apply), rows: s.rows.map(apply) } : s));
  }, [key]);

  /** `reportError: false` = quem chamou mostra a falha no seu lugar (o topo); o card não repete. */
  const markPaid = useCallback(async (entry, { reportError = true } = {}) => {
    setAct(key, { reset: true, busyId: entry.cardId });
    try {
      const res = await markInvoicePaid(entry.cardId, entry.year, entry.month, organizationId, today);
      patch(entry, { status: "paid", paidDate: res?.paid_date ?? today, wasStatus: entry.status });
      setAct(key, { busyId: null });
      return true;
    } catch {
      setAct(key, { busyId: null, error: reportError ? "Não foi possível marcar a fatura como paga. Tente de novo." : null });
      return false;
    }
  }, [key, organizationId, patch, setAct, today]);

  const undoPaid = useCallback(async (entry) => {
    setAct(key, { reset: true, busyId: entry.cardId });
    try {
      await unmarkInvoicePaid(entry.cardId, entry.year, entry.month, organizationId);
      patch(entry, { status: entry.wasStatus ?? "closed", paidDate: null });
      setAct(key, { busyId: null });
      return true;
    } catch {
      setAct(key, { busyId: null, error: "Não foi possível desfazer o pagamento. Tente de novo." });
      return false;
    }
  }, [key, organizationId, patch, setAct]);

  const hasContent = state.status === "ready" && state.entries.length > 0;
  return { ...state, hasContent, busyId, actionError, markPaid, undoPaid, reload, retry };
}
