import React from "react";
import { Bell } from "lucide-react";

import { Btn } from "../../../components/primitives.jsx";
import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { TYPE } from "../../../typography";

/**
 * Convite para detalhar (B1 I33, receita V2/CR8): sino + título + texto sobre `T.blueLight`, textos `T.blueDeep`, o botão
 * principal (“Contar o que tem em Nubank”) e “Agora não”. `body` aceita nó (destaques). Sem `onLater` não há “Agora não”.
 * `busy` desabilita os botões enquanto grava (sem toque duplo). O texto é o mesmo nos dois tamanhos; no celular os botões
 * têm 44. Quem usa guarda o Desfazer do “Agora não” (some por 30 dias, S16).
 */
export function DetailInvite({ title, body, primaryLabel, onPrimary, onLater = null, laterLabel = "Agora não", isMobile = false, icon: Icon = Bell, busy = false }) {
  const ICON_BOX = isMobile ? 36 : 40; // tokens-ok: quadro do ícone da prancha (40 no computador, 36 no celular)
  const buttonStyle = { color: T.blueDeep, ...(isMobile ? { minHeight: TOUCH_TARGET } : null) };
  return (
    <section
      data-detail-invite
      aria-label={title}
      style={{
        display: "flex",
        flexDirection: isMobile ? "column" : "row",
        alignItems: isMobile ? "stretch" : "center",
        gap: isMobile ? SPACE[10] : SPACE[16],
        padding: isMobile ? SPACE[14] : `${SPACE[16]}px ${SPACE[20]}px`,
        borderRadius: RADIUS.panel,
        background: T.blueLight,
      }}
    >
      <span aria-hidden="true" style={{ flex: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", width: ICON_BOX, height: ICON_BOX, borderRadius: isMobile ? RADIUS.control : RADIUS.chip, background: T.surface, color: T.blueDeep }}>
        <Icon size={20} />
      </span>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: SPACE[2] }}>
        <div style={{ ...(isMobile ? TYPE.cardTitle : TYPE.sheetTitle), color: T.blueDeep }}>{title}</div>
        <div style={{ ...TYPE.rowText, color: T.blueDeep }}>{body}</div>
      </div>
      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", gap: SPACE[8], flex: "none" }}>
        <Btn variant="secondary" size={isMobile ? "xl" : "lg"} disabled={busy} onClick={onPrimary} style={buttonStyle}>{primaryLabel}</Btn>
        {onLater ? <Btn variant="ghost" size={isMobile ? "xl" : "lg"} disabled={busy} onClick={onLater} style={buttonStyle}>{laterLabel}</Btn> : null}
      </div>
    </section>
  );
}
