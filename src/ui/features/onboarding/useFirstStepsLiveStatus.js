import { useEffect, useState } from "react";
import { listBudgets } from "../../../api/budgets";
import { listGoals } from "../../../api/goals";
import { listTransactions } from "../../../api/transactions";
import { buildTransactionsQuery } from "../../data/transactionsAdapter.js";

/** `loaded`: a leitura já respondeu. Antes disso `false/false` é só o valor inicial, não uma resposta. */
const INITIAL = { completedTx: false, completedBudget: false, loaded: false };
const COMPLETE = Object.freeze({ completedTx: true, completedBudget: true, loaded: true });

// Primeiros passos são de uma vez só: depois que a organização foi vista com os dois feitos, o
// checklist não volta, então as três leituras (transação, orçamento, meta) deixam de ser feitas.
const doneKey = (organizationId) => `fincla:first-steps-done:${organizationId}`;
function readDone(organizationId) {
  try {
    return localStorage.getItem(doneKey(organizationId)) === "1";
  } catch {
    return false;
  }
}
function writeDone(organizationId) {
  try {
    localStorage.setItem(doneKey(organizationId), "1");
  } catch {
    // Sem armazenamento (modo privado restrito): só continua perguntando.
  }
}

/**
 * First-steps checklist completion from the API (live data mode).
 * Skips mock UI: only fetches when `enabled` (authenticated org + live dataMode).
 */
export function useFirstStepsLiveStatus({
  organizationId,
  enabled,
  refreshToken,
}) {
  const done = Boolean(enabled && organizationId) && readDone(organizationId);
  const [state, setState] = useState(INITIAL);

  useEffect(() => {
    if (!enabled || !organizationId) {
      setState(INITIAL);
      return;
    }
    if (done) return;

    let cancelled = false;
    const txQuery = buildTransactionsQuery({
      organizationId,
      period: "tudo",
      limit: 1,
      filterType: "todos",
      filterCat: "todas",
      filterMethod: "todos",
      sortBy: "date-desc",
    });

    Promise.all([
      listTransactions(txQuery),
      listBudgets(organizationId),
      listGoals(organizationId),
    ])
      .then(([txRes, budgetRes, goals]) => {
        if (cancelled) return;
        const total = txRes.pagination?.total ?? 0;
        const hasBudget =
          Array.isArray(budgetRes?.budgets) && budgetRes.budgets.length > 0;
        const hasGoals = Array.isArray(goals) && goals.length > 0;
        const next = { completedTx: total > 0, completedBudget: hasBudget || hasGoals, loaded: true };
        if (next.completedTx && next.completedBudget) writeDone(organizationId);
        setState(next);
      })
      .catch(() => {
        if (cancelled) return;
        setState(INITIAL);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, organizationId, refreshToken, done]);

  return done ? COMPLETE : state;
}
