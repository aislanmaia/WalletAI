import React from "react";

import { Btn, Card } from "../../../components/primitives.jsx";
import { CARD_PAD, RADIUS, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";

export const EMPTY_TITLE = "Informe seus investimentos em 30 segundos";
export const EMPTY_TEXT = "Veja todo o seu dinheiro investido num lugar só e quanto ele rende.";
export const EMPTY_STEPS = Object.freeze(["Onde está", "Quanto vale hoje", "Todo mês, confira o valor e veja quanto rendeu"]);

const BADGE = 26; // tokens-ok: círculo de passo 26 do Vazio (constante local, uso único; SPEC B2 §2)

function Step({ n, text, isMobile }) {
  return (
    <div
      data-step={n}
      style={{ display: "flex", alignItems: "center", gap: isMobile ? SPACE[10] : SPACE[12], minWidth: 0, ...(isMobile ? null : { padding: `${SPACE[16]}px ${SPACE[20]}px`, border: `1px solid ${T.border}`, borderRadius: RADIUS.panel }) }}
    >
      <span aria-hidden="true" style={{ flex: "none", width: BADGE, height: BADGE, borderRadius: RADIUS.pill, background: T.grayLight, color: T.ink, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700 /* tokens-ok: número 13/700 do passo */ }}>{n}</span>
      <span style={{ ...TYPE.cardTitleMobile, color: T.ink }}>{text}</span>
    </div>
  );
}

/**
 * Vazio (B2 V1–V6, V-M2–V-M6): só o cartão com a frase, os três passos e o botão que abre o cadastro rápido. Sem números,
 * barra, avisos nem lista. O celular 2 (“Comece pela {conta}”) não existe: a conta Investimento que já existe é uma
 * instituição estimada em Meus Investimentos (Q-C17).
 */
export function PortfolioEmptyState({ isMobile = false, onCreate }) {
  return (
    <Card data-spec={isMobile ? "V-M2" : "V2"} style={{ padding: isMobile ? CARD_PAD.mainMobile : SPACE[28], borderRadius: RADIUS.card, boxShadow: "none", display: "flex", flexDirection: "column", gap: isMobile ? SPACE[16] : SPACE[20] }}>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
        <h2 data-spec={isMobile ? "V-M3" : "V3"} style={{ ...(isMobile ? TYPE.drawerTitle : TYPE.emptyTitleMobile), margin: 0, color: T.ink }}>{EMPTY_TITLE}</h2>
        <p data-spec={isMobile ? "V-M4" : "V4"} style={{ ...(isMobile ? TYPE.rowText : TYPE.rowTextSheet), margin: 0, color: T.inkLight }}>{EMPTY_TEXT}</p>
      </div>
      <div data-spec={isMobile ? "V-M5" : "V5"} style={isMobile ? { display: "flex", flexDirection: "column", gap: SPACE[10] } : { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: SPACE[14] }}>
        {EMPTY_STEPS.map((text, index) => <Step key={text} n={index + 1} text={text} isMobile={isMobile} />)}
      </div>
      <div style={isMobile ? undefined : { alignSelf: "flex-start" }}>
        <Btn variant="dark" size={isMobile ? "xl" : "lg"} full={isMobile} data-spec={isMobile ? "V-M6" : "V6"} onClick={onCreate}>+ Informar um investimento</Btn>
      </div>
    </Card>
  );
}
