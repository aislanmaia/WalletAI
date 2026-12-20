import React, { useRef, useState } from "react";

import { AnchoredMenu } from "../../../components/AnchoredMenu.jsx";
import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { TYPE } from "../../../typography";

const MENU_W = 220; // tokens-ok: mesma largura do menu do ⋯ da barra de cima (MobileTopBar)

/**
 * Topo parado de Minhas Contas no celular (MC-M1): título grande e “⋯” com “Nova conta / Transferir”. A barra de 44 px do shell só
 * aparece depois de rolar (tela “main”), então sem isto a tela abriria direto nos cartões. Quem rola leva o título junto, e a barra
 * assume o título e o mesmo “⋯” (as mesmas ações, registradas por `useMobileMenu` na página).
 */
export function AccountsMobileHeader({ actions }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  return (
    <div data-spec="MC-M1" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12] }}>
      <h1 style={{ ...TYPE.largeTitle, margin: 0, color: T.ink }}>Minhas Contas</h1>
      {actions.length ? (
        <>
          <button ref={ref} type="button" aria-label="Mais ações: nova conta, transferir" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}
            style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, flex: "none", border: 0, background: "transparent", color: T.ink, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", touchAction: "manipulation" }}>
            {/* tokens-ok: os 3 pontos do topo nativo (22, igual ao MobileTopBar) */}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
          </button>
          {open ? (
            <AnchoredMenu anchorRef={ref} width={MENU_W} scrim onClose={() => setOpen(false)} aria-label="Mais ações: nova conta, transferir"
              style={{ borderRadius: RADIUS.panel, boxShadow: T.panel, padding: SPACE[6], display: "flex", flexDirection: "column", gap: SPACE[2] }}>
              {actions.map((a) => (
                <button key={a.key} type="button" role="menuitem" onClick={() => { setOpen(false); a.onRun(); }}
                  style={{ ...TYPE.rowTextSheet, display: "flex", alignItems: "center", width: "100%", boxSizing: "border-box", minHeight: TOUCH_TARGET, padding: `0 ${SPACE[12]}px`, border: 0, borderRadius: RADIUS.option, background: "transparent", textAlign: "left", cursor: "pointer", color: T.ink }}>
                  {a.label}
                </button>
              ))}
            </AnchoredMenu>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
