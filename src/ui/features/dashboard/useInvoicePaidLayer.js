import { useCallback, useEffect, useRef, useState } from "react";
import { markInvoicePaid, unmarkInvoicePaid } from "../../../api/creditCards";
import { invoiceKey } from "./overviewInvoices.js";

/**
 * A camada LOCAL da fatura recém-paga, por cima de `invoices_due` (o servidor nunca devolve fatura paga): marcar como
 * paga é um `PATCH` e a entrada fica na tela com "Desfazer pagamento" até a pessoa sair; depois do `PATCH` quem chama
 * recarrega o overview (`onChanged`), que já vem sem a fatura. Desfazer é o `PATCH` contrário: a entrada volta ao que era
 * e a camada a solta quando chega a resposta nova.
 *
 * `layer`: `{ [cardId|ano|mês]: { entry, restoredAt? } }` (só desta organização e deste dia). `dataKey` muda a cada
 * resposta nova do overview.
 */
export function useInvoicePaidLayer({ organizationId, today, dataKey }) {
  const scope = `${organizationId ?? ""}|${today ?? ""}`;
  const [state, setState] = useState({ scope, layer: {} });
  // Outra organização (ou outro dia): nada da camada anterior sobrevive nem por um quadro.
  const layer = state.scope === scope ? state.layer : EMPTY;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  const [action, setAction] = useState({ scope: null, busyId: null, error: null });
  const busyId = action.scope === scope ? action.busyId : null;
  const actionError = action.scope === scope ? action.error : null;
  const setAct = useCallback((forScope, changes) => setAction((a) => (a.scope === forScope || changes.reset ? { scope: forScope, busyId: null, error: null, ...changes, reset: undefined } : a)), []);

  const patchLayer = useCallback((forScope, fn) => {
    if (scopeRef.current !== forScope) return;
    setState((s) => ({ scope: forScope, layer: fn(s.scope === forScope ? s.layer : {}) }));
  }, []);

  // A camada "desfeita" só existe até a próxima resposta do overview (que traz a fatura de volta).
  useEffect(() => {
    setState((s) => {
      const restored = Object.entries(s.layer).filter(([, v]) => v.restoredAt !== undefined && v.restoredAt !== dataKey);
      if (restored.length === 0) return s;
      const next = { ...s.layer };
      for (const [k] of restored) delete next[k];
      return { ...s, layer: next };
    });
  }, [dataKey]);

  // Aviso "marcada como paga · Desfazer" (só de quem pede `announce`: a frase do topo). Vive por escopo, como a camada.
  const [noticeState, setNoticeState] = useState(null);
  const notice = noticeState && noticeState.scope === scope ? noticeState : null;
  const noticeSeq = useRef(0);
  const dismissNotice = useCallback(() => setNoticeState(null), []);
  // Outra organização ou outro dia: o aviso morre (não só se esconde), para não voltar ao reabrir a organização anterior.
  useEffect(() => {
    setNoticeState((n) => (n && n.scope !== scope ? null : n));
  }, [scope]);
  const layerRef = useRef(layer);
  layerRef.current = layer;
  // Desfazeres em andamento, por fatura: dois pedidos juntos (card + aviso) chamam a API uma vez só.
  const undoing = useRef(new Set());

  /** `reportError: false` = quem chamou mostra a falha no seu lugar (o topo); o card não repete.
   *  `announce: true` = deixa o aviso com "Desfazer", que vale mesmo se o card mostra OUTRA fatura do cartão. */
  const markPaid = useCallback(async (entry, { reportError = true, announce = false } = {}) => {
    const forScope = scope;
    setAct(forScope, { reset: true, busyId: entry.cardId });
    try {
      const res = await markInvoicePaid(entry.cardId, entry.year, entry.month, organizationId, today);
      patchLayer(forScope, (l) => ({ ...l, [invoiceKey(entry)]: { entry: { ...entry, status: "paid", paidDate: res?.paid_date ?? today, wasStatus: entry.status } } }));
      setAct(forScope, { busyId: null });
      if (announce && scopeRef.current === forScope) {
        noticeSeq.current += 1;
        setNoticeState({ id: noticeSeq.current, scope: forScope, entry });
      }
      return true;
    } catch {
      setAct(forScope, { busyId: null, error: reportError ? "Não foi possível marcar a fatura como paga. Tente de novo." : null });
      return false;
    }
  }, [scope, organizationId, today, patchLayer, setAct]);

  /** Idempotente por fatura: sem pagamento local a desfazer (já desfeito, ou outro pedido em curso) não chama a API. */
  const undoPaid = useCallback(async (entry) => {
    const forScope = scope;
    const key = invoiceKey(entry);
    const closeNotice = () => setNoticeState((n) => (n && invoiceKey(n.entry) === key ? null : n));
    const local = layerRef.current[key]?.entry;
    if (undoing.current.has(key)) return true;
    if (!local || local.status !== "paid") {
      closeNotice();
      return true;
    }
    undoing.current.add(key);
    setAct(forScope, { reset: true, busyId: entry.cardId });
    try {
      await unmarkInvoicePaid(entry.cardId, entry.year, entry.month, organizationId);
      // O status de antes vem da camada (guardado ao pagar), não de quem chamou: o aviso só tem a entrada original.
      const restored = { ...local, status: local.wasStatus ?? entry.status ?? "closed", paidDate: null };
      // `restoredAt` = a resposta em tela agora: a camada se solta quando chegar a próxima.
      patchLayer(forScope, (l) => ({ ...l, [key]: { entry: restored, restoredAt: dataKeyRef.current } }));
      setAct(forScope, { busyId: null });
      closeNotice();
      return true;
    } catch {
      setAct(forScope, { busyId: null, error: "Não foi possível desfazer o pagamento. Tente de novo." });
      return false;
    } finally {
      undoing.current.delete(key);
    }
  }, [scope, organizationId, patchLayer, setAct]);

  const dataKeyRef = useRef(dataKey);
  dataKeyRef.current = dataKey;

  return { layer, busyId, actionError, markPaid, undoPaid, notice, dismissNotice };
}

const EMPTY = {};
