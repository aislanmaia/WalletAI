import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { parseLocalYmd, rangeForDashboardPreset } from "./dashboardDateRange.js";
import { getDashboardPeriodBootstrap, writeDashboardPeriodToStorage } from "./dashboardPeriodStorage.js";
import { useOrganizationToday } from "../../time/useOrganizationToday.js";

/**
 * O período da Visão Geral: o preset escolhido, as datas do "Período…", o intervalo aplicado e o dia da organização.
 * Mora à parte do modelo porque o pedido ao servidor (`useOverview`) precisa dele ANTES: a página chama este hook,
 * depois o `useOverview` UMA vez, e entrega os dois ao `useDashboardModel`.
 *
 * "Hoje" é o da ORGANIZAÇÃO (`OrganizationResponse.today`): o período "Este mês" acompanha a virada do dia dela, não a do
 * aparelho. Sem o dia a tela fica como "sessão por chegar" e nada é pedido.
 */
export function useDashboardPeriod({ organizationId = null } = {}) {
  const { today: orgToday } = useOrganizationToday();
  const todayReady = Boolean(orgToday);
  const todayYmd = orgToday ?? "";
  const now = useMemo(() => parseLocalYmd(todayYmd) ?? new Date(0), [todayYmd]);

  /** Primeira pintura já alinhada ao localStorage (evita useEffect gravar "este mês" antes da hidratação). */
  const periodBootstrapRef = useRef(null);
  if (periodBootstrapRef.current === null) {
    periodBootstrapRef.current = getDashboardPeriodBootstrap(organizationId, orgToday);
  }
  const b0 = periodBootstrapRef.current;
  const [periodPreset, setPeriodPreset] = useState(b0.periodPreset);
  const [customStart, setCustomStart] = useState(b0.customStart);
  const [customEnd, setCustomEnd] = useState(b0.customEnd);

  /** Evita gravar no mesmo ciclo em que hidratamos do localStorage (e evita write redundante). */
  const periodPersistFingerprintRef = useRef("");

  useLayoutEffect(() => {
    if (!organizationId) {
      periodPersistFingerprintRef.current = "";
      return;
    }
    const row = getDashboardPeriodBootstrap(organizationId, orgToday);
    periodPersistFingerprintRef.current = JSON.stringify({ org: organizationId, p: row.periodPreset, s: row.customStart, e: row.customEnd });
    setPeriodPreset(row.periodPreset);
    setCustomStart(row.customStart);
    setCustomEnd(row.customEnd);
  }, [organizationId]);

  // O dia da organização chegou depois do primeiro quadro: o período "Período…" parte do mês dele (nada gravado ainda).
  useEffect(() => {
    if (!todayReady || (customStart && customEnd)) return;
    const r = rangeForDashboardPreset("este_mes", now);
    setCustomStart(r.start);
    setCustomEnd(r.end);
  }, [todayReady, now, customStart, customEnd]);

  useEffect(() => {
    if (!organizationId) return;
    const fp = JSON.stringify({ org: organizationId, p: periodPreset, s: customStart, e: customEnd });
    if (fp === periodPersistFingerprintRef.current) return;
    periodPersistFingerprintRef.current = fp;
    writeDashboardPeriodToStorage(organizationId, { presetId: periodPreset, customStart, customEnd });
  }, [organizationId, periodPreset, customStart, customEnd]);

  const appliedRange = useMemo(() => {
    if (periodPreset === "personalizado") {
      let s = customStart;
      let e = customEnd;
      if (s > e) {
        const t = s;
        s = e;
        e = t;
      }
      return { start: s, end: e };
    }
    return rangeForDashboardPreset(periodPreset, now);
  }, [periodPreset, customStart, customEnd, now]);

  const onCustomDatesChange = useCallback(({ start, end }) => {
    setCustomStart(start);
    setCustomEnd(end);
  }, []);

  return { todayReady, todayYmd, now, periodPreset, setPeriodPreset, customStart, customEnd, onCustomDatesChange, appliedRange };
}
