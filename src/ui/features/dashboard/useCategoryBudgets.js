import { useCallback, useEffect, useState } from "react";
import { BUDGETS_CHANGED_EVENT, listBudgets } from "../../../api/budgets";
import { parseLocalYmd } from "./dashboardDateRange.js";
import { readCachedBudgets, writeCachedBudgets } from "./dashboardCache.js";

/**
 * O `amount` do orçamento (fincla-api#582) é o limite efetivo do MÊS CORRENTE, e o gasto
 * dele também é o de hoje. Só faz sentido ao lado de um período que seja este mês.
 */
export function isCurrentCalendarMonth(range, todayYmd) {
  if (!range?.start || !range?.end) return false;
  const start = parseLocalYmd(range.start);
  const end = parseLocalYmd(range.end);
  const today = parseLocalYmd(todayYmd); // o hoje da ORGANIZAÇÃO; sem ele nenhum período é "este mês"
  if (!start || !end || !today) return false;
  const same = (d) => d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth();
  return start.getDate() === 1 && same(start) && same(end);
}

/**
 * Limite mensal por categoria: `Map<tagId, { amount, currency, id, baseAmount, monthLimit, name, spent, usagePercent }>`.
 * `amount` = limite efetivo do mês; `baseAmount` = o normal; `monthLimit` = `{ month, amount }` do
 * ajuste do mês (ou `null`). Falha = mapa vazio (nenhum limite inventado). O hook lê o mês de `today`; quem o consome é que
 * só usa o mapa com o período no mês corrente (`isCurrentCalendarMonth`, em `WhereItWentSection`).
 *
 * `failed` = a leitura falhou (o mapa vazio NÃO quer dizer "sem orçamentos"); `retry` lê de novo.
 * `loaded` fica `true` quando a primeira leitura terminou (com sucesso ou não): quem mostra ações
 * que dependem do orçamento espera por ele para não ver botões entrando depois. `today` (data local)
 * é o mês de referência da leitura.
 */
export function useCategoryBudgetsState({ organizationId, enabled, today, token = 0 }) {
  // Ao voltar à tela valem os limites da última leitura até a nova chegar.
  const [limits, setLimits] = useState(() => (enabled ? readCachedBudgets(organizationId, token) : null) ?? new Map());
  const [loaded, setLoaded] = useState(() => Boolean(enabled && readCachedBudgets(organizationId, token)));
  const [, setLoadedOrg] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setFailed(false);
    setLoaded(false);
    setAttempt((n) => n + 1);
  }, []);
  useEffect(() => {
    if (!organizationId || !enabled) {
      setLimits(new Map());
      setLoaded(false);
      setFailed(false);
      return undefined;
    }
    let cancelled = false;
    const load = () => {
      listBudgets(organizationId, "monthly", true, today)
        .then((res) => {
          if (cancelled) return;
          const next = new Map();
          for (const b of res.budgets ?? []) {
            const amount = Number(b.amount);
            if (b.is_active === false || b.period_type !== "monthly" || !b.tag_id) continue;
            if (!Number.isFinite(amount) || amount <= 0) continue;
            const base = Number(b.base_amount ?? b.amount);
            next.set(String(b.tag_id), {
              amount,
              currency: b.currency ?? null,
              id: b.id ?? null,
              baseAmount: Number.isFinite(base) ? base : amount,
              name: b.tag_name ?? "",
              spent: Number.isFinite(Number(b.spent_amount)) ? Number(b.spent_amount) : null,
              usagePercent: Number.isFinite(Number(b.usage_percent)) ? Number(b.usage_percent) : null,
              monthLimit: b.month_limit ? { month: b.month_limit.month, amount: Number(b.month_limit.amount) } : null,
            });
          }
          setLimits(next);
          setFailed(false);
          setLoaded(true);
          setLoadedOrg(organizationId);
          writeCachedBudgets(organizationId, next, token, organizationId);
        })
        .catch(() => {
          if (cancelled) return;
          setLimits(new Map());
          setFailed(true);
          setLoaded(true);
        });
    };
    load();
    window.addEventListener(BUDGETS_CHANGED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(BUDGETS_CHANGED_EVENT, load);
    };
  }, [organizationId, enabled, today, attempt]);
  return { limits, loaded, failed, retry };
}

export function useCategoryBudgets(args) {
  return useCategoryBudgetsState(args).limits;
}
