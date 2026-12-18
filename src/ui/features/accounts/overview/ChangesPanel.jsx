import React, { useEffect, useState } from "react";

import { Btn } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { BAR_H, CARD_PAD, MOTION, RADIUS, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { monthName } from "../../portfolio/model/portfolioFormat.js";
import { ChangeBadge } from "../../portfolio/shared/ChangeBadge.jsx";
import { InfoTip } from "../../../components/primitives.jsx";
import { AccountTypeIcon } from "../accountMeta.js";
import { quietLines, selectChanges } from "./changesModel.js";

const reducedMotion = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const NO_DATA_TIP = "Falta a conferência do mês ou a resposta de colocou ou tirou dinheiro";

const groupLabel = (isMobile) => ({ ...(isMobile ? TYPE.kpiLabelMobile : TYPE.kpiLabel), color: T.inkLight, paddingTop: SPACE[10] });

/** MC13: a barra divergente (queda à esquerda do eixo, alta à direita); cresce do eixo na 1ª pintura com dados (A2 Movimento). */
function Bar({ side, widthPct, grown, index }) {
  const min = 2; // tokens-ok: largura mínima visível de uma barra com valor ≠ 0 (R-MC5, 2 px)
  const style = {
    height: BAR_H.income,
    width: `${widthPct}%`,
    minWidth: min,
    background: side === "down" ? T.red : T.green,
    borderRadius: side === "down" ? `${RADIUS.sm}px 0 0 ${RADIUS.sm}px` : `0 ${RADIUS.sm}px ${RADIUS.sm}px 0`,
    transformOrigin: side === "down" ? "right center" : "left center",
    transform: grown ? "scaleX(1)" : "scaleX(0)",
    transition: reducedMotion() ? "none" : `transform ${MOTION.duration.d500}ms ${MOTION.ease.easeOut} ${index * MOTION.stagger.base}ms`,
  };
  return <div aria-hidden="true" data-bar={side} style={{ ...style }} />;
}

function Row({ row, kind, month, isMobile, grown, index, icon, onOpen }) {
  const period = isMobile ? null : `em ${monthName(month)}`;
  const aria = kind === "investments"
    ? `${row.name}: rendeu ${row.money.amount.replace("-", "−")}`
    : `${row.name}`;
  const cols = isMobile ? "1fr 1fr" : "minmax(0,230px) minmax(0,1fr) minmax(0,1fr) minmax(150px,max-content)"; // tokens-ok: colunas da linha do “O que mudou” (MC12); a 4ª cresce para o selo caber sem cobrir as barras
  const open = () => onOpen?.(row.id);
  const badge = <ChangeBadge amount={row.money} verb={kind === "investments" ? "rendeu" : null} period={period} compact={isMobile} />;
  const name = (
    <span style={{ display: "flex", alignItems: "center", gap: SPACE[10], minWidth: 0 }}>
      <AccountTypeIcon type={icon} />
      <span style={{ ...TYPE.rowName, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.name}</span>
    </span>
  );
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={aria}
      data-change-row={row.id}
      onClick={open}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(); } }}
      style={{ display: "grid", gridTemplateColumns: cols, alignItems: "center", columnGap: SPACE[12], rowGap: SPACE[6], minHeight: 36, padding: `${isMobile ? SPACE[10] : SPACE[6]}px 0`, borderTop: `1px solid ${T.grayLight}`, cursor: "pointer" }}
    >
      {isMobile ? (
        <>
          {/* Nome elástico + selo do tamanho que tem: o nome curto aparece inteiro e só o longo ganha reticências (D9). */}
          <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], minWidth: 0 }}>
            <div style={{ flex: "1 1 auto", minWidth: 0 }}>{name}</div>
            <div style={{ flex: "none" }}>{badge}</div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", borderRight: `1px solid ${T.inkFaint}` }}>{row.side === "down" ? <Bar {...row} grown={grown} index={index} /> : null}</div>
          <div>{row.side === "up" ? <Bar {...row} grown={grown} index={index} /> : null}</div>
        </>
      ) : (
        <>
          {name}
          <div style={{ display: "flex", justifyContent: "flex-end", borderRight: `1px solid ${T.inkFaint}`, paddingBlock: SPACE[6] }}>{row.side === "down" ? <Bar {...row} grown={grown} index={index} /> : null}</div>
          <div style={{ paddingBlock: SPACE[6] }}>{row.side === "up" ? <Bar {...row} grown={grown} index={index} /> : null}</div>
          <div style={{ justifySelf: "end" }}>{badge}</div>
        </>
      )}
    </div>
  );
}

function Quiet({ line, isMobile }) {
  const color = line.kind === "stable" ? T.inkMid : T.inkGhost;
  return (
    <div data-quiet={line.kind} style={{ ...TYPE.note, color, display: "flex", alignItems: "center", gap: SPACE[6], paddingTop: SPACE[6], borderTop: `1px solid ${T.grayLight}` }}>
      {line.kind === "stable" ? <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: RADIUS.option, background: T.grayLight, color: T.inkMid, display: "grid", placeItems: "center", fontWeight: 700, flex: "none" }}>=</span> : null} {/* tokens-ok: quadrado 18 × 18 da linha “Sem mudança” (MC17) */}
      {line.kind === "no_data" ? <InfoTip text={NO_DATA_TIP} /> : null}
      <span><strong style={{ color: T.inkMid, fontWeight: 700 /* tokens-ok: ênfase inline do nome na frase */ }}>{line.label}</strong> {line.text}</span>
    </div>
  );
}

/**
 * “O que mudou” (B3 MC10–MC17, MC-M5–MC-M7): dois grupos (dinheiro em dezembro, investimentos em novembro), maior primeiro,
 * 5 linhas no computador e 3 no celular, “Ver todas ({n})” / “Mostrar menos”, e as linhas quietas. Cada linha abre a conta.
 */
export function ChangesPanel({ overview, isMobile = false, today = null, onOpenAccount }) {
  const [expanded, setExpanded] = useState(false);
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const changes = overview?.changes;
  const view = selectChanges(changes, { limit: isMobile ? 3 : 5, expanded });
  const quiet = quietLines(changes, { cashAccounts: overview?.cash_accounts ?? [], institutions: overview?.investment_accounts ?? [], today });
  const typeOf = Object.fromEntries([
    ...(overview?.cash_accounts ?? []).map((a) => [a.account_id, a.type]),
    ...(overview?.investment_accounts ?? []).map((a) => [a.account_id, a.account_type]),
  ]);
  if (view.cash.length === 0 && view.investments.length === 0 && quiet.length === 0) return null;
  let index = 0;
  const rows = (list, kind, month) => list.map((row) => <Row key={row.id} row={row} kind={kind} month={month} isMobile={isMobile} grown={grown} index={index++} icon={typeOf[row.id]} onOpen={onOpenAccount} />);
  return (
    <section data-panel="changes" aria-label="O que mudou" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop, display: "flex", flexDirection: "column", gap: SPACE[4] }}>
      <h2 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>O que mudou</h2>
      {view.cash.length ? (
        <>
          <div style={groupLabel(isMobile)}>{`Dinheiro · em ${monthName(view.cashMonth)}`}</div>
          {rows(view.cash, "cash", view.cashMonth)}
        </>
      ) : null}
      {view.investments.length ? (
        <>
          <div style={groupLabel(isMobile)}>{`Investimentos · rendeu em ${monthName(view.investmentsMonth)}`}</div>
          {rows(view.investments, "investments", view.investmentsMonth)}
        </>
      ) : null}
      {view.showAll || expanded ? (
        <div style={{ paddingTop: SPACE[6] }}>
          <Btn variant="outGray" small={isMobile} onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
            {expanded ? "Mostrar menos" : `Ver todas (${view.total}) ›`}
          </Btn>
        </div>
      ) : null}
      {quiet.length ? (
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6], paddingTop: SPACE[6] }}>
          {quiet.map((line) => <Quiet key={line.kind} line={line} isMobile={isMobile} />)}
        </div>
      ) : null}
    </section>
  );
}

/** Esqueleto da 1ª visita (B3 §5): título real + 3 linhas de altura 36. */
export function ChangesPanelSkeleton({ isMobile = false }) {
  return (
    <section data-skeleton="changes" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, padding: isMobile ? CARD_PAD.mobile : CARD_PAD.desktop, display: "flex", flexDirection: "column", gap: SPACE[10] }}>
      <h2 style={{ ...(isMobile ? TYPE.cardTitleMobile : TYPE.cardTitle), margin: 0, color: T.ink }}>O que mudou</h2>
      {[0, 1, 2].map((i) => <SkelBlock key={i} height={36} />)}
    </section>
  );
}
