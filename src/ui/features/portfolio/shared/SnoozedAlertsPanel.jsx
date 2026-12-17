import React from "react";

import { BottomSheet } from "../../../components/BottomSheet.jsx";
import { SideDrawer } from "../../../components/SideDrawer.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { RADIUS, SIZE, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { TYPE } from "../../../typography";
import { fmtDate } from "../model/portfolioFormat.js";
import { alertBadge, alertName } from "./alertModel.js";

function Row({ item, today, busy, isMobile, onRestore }) {
  const badge = alertBadge(item.alert, today);
  return (
    <li data-snoozed-row style={{ display: "flex", flexDirection: "column", gap: SPACE[6], padding: `${SPACE[14]}px 0`, borderBottom: `1px solid ${T.border}` }}>
      <span style={{ ...TYPE.stateTag, alignSelf: "flex-start", padding: "3px 10px", borderRadius: RADIUS.pill, background: T.amberLight, color: T.amberInk }}>{badge.label}</span> {/* tokens-ok: PILL_PAD */}
      <span style={{ ...TYPE.supportStrong, color: T.ink }}>{alertName(item.alert)}</span>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[8] }}>
        <span style={{ ...TYPE.support, color: T.inkMid }}>{`volta em ${fmtDate(item.snooze_until, today)}`}</span>
        <button
          type="button"
          aria-label={`Trazer de volta: ${alertName(item.alert)}`}
          disabled={busy}
          onClick={() => onRestore(item)}
          style={{ ...TYPE.chipValue, minHeight: isMobile ? TOUCH_TARGET : 36, padding: `0 ${SPACE[12]}px`, border: `1px solid ${T.border}`, borderRadius: RADIUS.control, background: T.surface, color: T.ink, cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1 }} // tokens-ok: CONTROL_H.sm
        >
          Trazer de volta
        </button>
      </div>
    </li>
  );
}

/**
 * Painel dos avisos adiados (R-AV7/R-AV8): gaveta no computador, folha no celular. Cada linha mostra selo, nome e quando
 * volta, com “Trazer de volta” (quem grava é `useAlertActions.restore`). Estados: carregando (esqueleto), erro com
 * “Tentar de novo”, vazio “Nenhum aviso adiado.”.
 */
export function SnoozedAlertsPanel({ snoozed, today, isMobile = false, loading = false, error = false, onRetry, busyId = null, onRestore, onClose }) {
  const items = snoozed?.items ?? [];
  const title = `Avisos adiados · ${snoozed?.count ?? items.length}`;
  let content;
  if (error) {
    content = (
      <div role="alert" style={{ display: "flex", flexDirection: "column", gap: SPACE[8], alignItems: "flex-start" }}>
        <p style={{ ...TYPE.support, color: T.inkMid, margin: 0 }}>Não foi possível carregar os avisos adiados.</p>
        <button type="button" onClick={onRetry} style={{ ...TYPE.chipValue, minHeight: TOUCH_TARGET, padding: `0 ${SPACE[14]}px`, border: `1px solid ${T.border}`, borderRadius: RADIUS.control, background: T.surface, color: T.ink, cursor: "pointer" }}>Tentar de novo</button>
      </div>
    );
  } else if (loading || !snoozed) {
    content = (
      <div data-state="loading" style={{ display: "flex", flexDirection: "column", gap: SPACE[12] }}>
        {[0, 1, 2].map((i) => <SkelBlock key={i} height={64} />)} {/* tokens-ok: altura de uma linha de aviso */}
      </div>
    );
  } else if (items.length === 0) {
    content = <p style={{ ...TYPE.support, color: T.inkMid, margin: 0 }}>Nenhum aviso adiado.</p>;
  } else {
    content = (
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {items.map((item) => <Row key={item.action_id} item={item} today={today} isMobile={isMobile} busy={busyId === item.action_id} onRestore={onRestore} />)}
      </ul>
    );
  }

  if (isMobile) {
    return <BottomSheet native title={title} onClose={onClose}>{content}</BottomSheet>;
  }
  return (
    <SideDrawer title={title} ariaLabel={title} appearance="panel" width={SIZE.drawerW} closeSize={TOUCH_TARGET} onClose={onClose}>
      {content}
    </SideDrawer>
  );
}
