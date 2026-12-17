import { useCallback, useEffect, useRef, useState } from "react";

import { actOnAlert, undoAlertAction } from "../../../../api/portfolio";
import { notifyPortfolioChanged } from "../model/portfolioInvalidation.js";
import { alertErrorReloads, alertErrorText, alertNoticeText } from "./alertModel.js";
import { showPortfolioNotice } from "./portfolioNotice.jsx";

const errorCode = (error) => error?.response?.data?.detail?.error ?? null;

/**
 * Ações dos avisos (R-AV5..R-AV11): adiar, dispensar e trazer de volta, sempre pelas rotas do servidor (E18). O aviso some da
 * lista na hora (`hiddenKeys`) e volta se a gravação falhar. O Desfazer do aviso preto usa a rota de desfazer; “Trazer de
 * volta” desfeito adia de novo para a mesma data. `data` = a última leitura da carteira: quando muda, `hiddenKeys` zera. `ALERT_NOT_ACTIVE`/`SNOOZE_DATE_INVALID` releem a carteira. Toque duplo
 * no mesmo aviso grava uma vez.
 */
export function useAlertActions({ organizationId, today, isMobile = false, clientName = null, router = null, arrivePath = null, data = null }) {
  const [hiddenKeys, setHiddenKeys] = useState(() => new Set());
  const [busyKeys, setBusyKeys] = useState(() => new Set());
  const inFlight = useRef(new Set());

  // Leitura nova da carteira (o servidor já disse quais avisos valem): o que escondemos por otimismo não vale mais.
  useEffect(() => { if (data) setHiddenKeys((current) => (current.size ? new Set() : current)); }, [data]);

  const toggle = (setter, key, on) => setter((current) => {
    const next = new Set(current);
    if (on) next.add(key); else next.delete(key);
    return next;
  });

  const fail = useCallback((error) => {
    const code = errorCode(error);
    showPortfolioNotice({ id: `alert-error-${Date.now()}`, text: alertErrorText(code), isMobile, router, arrivePath });
    if (alertErrorReloads(code)) notifyPortfolioChanged(organizationId);
  }, [isMobile, router, arrivePath, organizationId]);

  const act = useCallback(async (alert, action, until = null) => {
    const key = alert.alert_key;
    if (inFlight.current.has(key)) return;
    inFlight.current.add(key);
    toggle(setBusyKeys, key, true);
    toggle(setHiddenKeys, key, true);
    try {
      const body = action === "snooze" ? { alert_key: key, action, snooze_until: until } : { alert_key: key, action };
      const result = await actOnAlert(organizationId, body);
      notifyPortfolioChanged(organizationId);
      showPortfolioNotice({
        id: `alert-${result.action_id}`,
        text: alertNoticeText(action, alert, { today, until, clientName }),
        undo: { run: () => undoAlertAction(organizationId, result.action_id) },
        isMobile,
        router,
        arrivePath,
        organizationId,
        onUndone: () => toggle(setHiddenKeys, key, false),
      });
    } catch (error) {
      toggle(setHiddenKeys, key, false);
      fail(error);
    } finally {
      inFlight.current.delete(key);
      toggle(setBusyKeys, key, false);
    }
  }, [organizationId, today, clientName, isMobile, router, arrivePath, fail]);

  const snooze = useCallback((alert, until) => act(alert, "snooze", until), [act]);
  const dismiss = useCallback((alert) => act(alert, "dismiss"), [act]);

  /** “Trazer de volta” (item de `snoozed.items`): desfaz o adiamento; o Desfazer adia de novo para a mesma data. */
  const restore = useCallback(async (item) => {
    const key = `restore:${item.action_id}`;
    if (inFlight.current.has(key)) return;
    inFlight.current.add(key);
    toggle(setBusyKeys, item.action_id, true);
    try {
      await undoAlertAction(organizationId, item.action_id);
      toggle(setHiddenKeys, item.alert.alert_key, false);
      notifyPortfolioChanged(organizationId);
      showPortfolioNotice({
        id: `alert-restore-${item.action_id}`,
        text: alertNoticeText("restore", item.alert, { today }),
        undo: { run: () => actOnAlert(organizationId, { alert_key: item.alert.alert_key, action: "snooze", snooze_until: item.snooze_until }) },
        isMobile,
        router,
        arrivePath,
        organizationId,
      });
    } catch (error) {
      fail(error);
    } finally {
      inFlight.current.delete(key);
      toggle(setBusyKeys, item.action_id, false);
    }
  }, [organizationId, today, isMobile, router, arrivePath, fail]);

  return { hiddenKeys, busyKeys, snooze, dismiss, restore };
}
