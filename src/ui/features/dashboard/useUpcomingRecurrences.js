import { useCallback, useEffect, useState } from "react";
import { useOrganizationToday } from "../../time/useOrganizationToday.js";
import { getRecurringProjection } from "../../../api/recurringSeries";
import { buildUpcomingRows, upcomingWindow } from "./upcomingWindow.js";
import { readCachedUpcoming, writeCachedUpcoming } from "./dashboardCache.js";
import { writeShape } from "./dashboardShape.js";

/**
 * Despesas recorrentes dos próximos 14 dias, direto da projeção (todas as ocorrências da
 * janela, não só a próxima de cada série). Independe do período escolhido na Visão Geral.
 *
 * `status`: "loading" | "ready" (`rows` pode ser vazio) | "error" (a primeira carga falhou;
 * uma recarga que falha mantém o que já se sabe). `retry()` tenta de novo.
 * `hasContent`: o card tem o que mostrar (itens ou erro) — é o que a página usa para
 * reservar, ou não, a coluna dele na grade.
 */
export function useUpcomingRecurrences({ organizationId, refreshKey = 0 }) {
  // A janela conta do hoje da ORGANIZAÇÃO; sem o dia ainda o card fica carregando e nada é pedido (nunca o relógio do aparelho).
  const { today } = useOrganizationToday();
  // `org` junto: linhas de outra organização nunca aparecem enquanto as novas não chegam.
  const [state, setState] = useState(() => {
    // Ao voltar à tela valem as linhas da última leitura (do mesmo dia e da mesma versão) até a nova chegar.
    const cached = organizationId && today ? readCachedUpcoming(organizationId, upcomingWindow(today).today, refreshKey) : null;
    return cached ? { org: organizationId, status: "ready", rows: cached } : { org: null, status: "loading", rows: [] };
  });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!organizationId) {
      setState({ org: null, status: "ready", rows: [] });
      return undefined;
    }
    if (!today) return undefined; // sem o dia da organização o card espera
    let cancelled = false;
    const window = upcomingWindow(today);
    // Janela da API: desde hoje (ela só devolve o que é depois de hoje); o corte em amanhã é nosso.
    getRecurringProjection(organizationId, window.today, window.end)
      .then((res) => {
        if (cancelled) return;
        const rows = buildUpcomingRows(res.items, window);
        setState({ org: organizationId, status: "ready", rows });
        writeCachedUpcoming(organizationId, window.today, rows, refreshKey, organizationId);
        // O formato da próxima visita (só com a leitura feita: erro não grava "0 linhas").
        writeShape(organizationId, { upcomingRows: rows.length });
      })
      .catch(() => {
        if (cancelled) return;
        setState((prev) => (prev.org === organizationId && prev.status === "ready" ? prev : { org: organizationId, status: "error", rows: [] }));
      });
    return () => { cancelled = true; };
  }, [organizationId, refreshKey, today, tick]);
  const retry = useCallback(() => {
    setState((prev) => ({ ...prev, status: "loading" }));
    setTick((n) => n + 1);
  }, []);
  const current = state.org === organizationId || !organizationId ? state : { org: organizationId, status: "loading", rows: [] };
  return {
    status: current.status,
    rows: current.rows,
    retry,
    hasContent: current.status === "error" || (current.status === "ready" && current.rows.length > 0),
  };
}
