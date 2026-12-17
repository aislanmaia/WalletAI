import React from "react";

import { SkelBlock, SkelText } from "../../../components/Skeleton.jsx";
import { CARD_PAD, PILL_PAD, RADIUS, SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { ABSENT, fmtMoney, fmtSignedMoney, gainTone, monthName } from "../../portfolio/model/portfolioFormat.js";
import { ChangeBadge } from "../../portfolio/shared/ChangeBadge.jsx";
import { consolidationReceipt } from "../accountMeta.js";
import { availableChange, investedLines, investedRendeu } from "./accountsOverviewModel.js";

const card = (isMobile) => ({
  minWidth: 0,
  background: T.surface,
  border: `1px solid ${T.border}`,
  borderRadius: RADIUS.card,
  padding: isMobile ? SPACE[12] : CARD_PAD.mobile,
  display: "flex",
  flexDirection: "column",
  gap: isMobile ? SPACE[4] : SPACE[6],
});

const label = (isMobile) => ({ ...(isMobile ? TYPE.kpiLabelMobile : TYPE.kpiLabel), color: T.inkLight });

/** Cartões do topo (B3 MC3–MC9, MC-M4): “Saldo disponível” e “Investido”, cada um com o selo de variação. */
export function AccountSummaryCards({ overview, isMobile = false, freshness = null, lente = null, onLenteChange, currencies = [], today = null }) {
  const total = overview?.available?.total ?? null;
  const target = total?.consolidation?.target_currency ?? null;
  const change = availableChange(overview);
  const changeMonth = monthName(overview?.available?.change?.month);
  const count = overview?.available?.account_count ?? 0;
  const consolidated = total?.total ?? null;
  const receipt = consolidated ? consolidationReceipt(total.consolidation) : null;

  const lines = investedLines(overview);
  const rendeu = investedRendeu(overview);
  const investedCount = overview?.invested?.account_count ?? 0;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: isMobile ? SPACE[10] : SPACE[16] }}>
      <section data-card="available" aria-label="Saldo disponível" style={card(isMobile)}>
        <div style={label(isMobile)}>Saldo disponível</div>
        {/* R-G1: sem total (sem cotação), “—” no tamanho do valor; nunca R$ 0,00. */}
        <div style={{ ...(isMobile ? MONEY_SIZES.figure : MONEY_SIZES.metric), color: T.ink }}>{consolidated ? fmtMoney(consolidated) : ABSENT}</div>
        {change ? (
          <div style={{ display: "flex", alignItems: isMobile ? "flex-start" : "center", flexDirection: isMobile ? "column" : "row", gap: isMobile ? SPACE[4] : SPACE[10], flexWrap: "wrap" }}>
            <ChangeBadge amount={change.amount} period={isMobile ? null : `em ${changeMonth}`} compact={isMobile} />
            {isMobile ? <span style={{ ...TYPE.note, color: T.inkGhost }}>em {changeMonth}</span> : null}
          </div>
        ) : null}
        <div style={{ ...TYPE.note, color: T.inkLight, display: "flex", alignItems: "center", gap: SPACE[8], flexWrap: "wrap" }}>
          <span>{`${count} ${count === 1 ? "conta" : "contas"}${freshness ? ` · ${freshness}` : ""}`}</span>
        </div>
        {currencies.length > 1 ? (
          <label style={{ ...TYPE.note, display: "inline-flex", alignItems: "center", gap: SPACE[6], color: T.inkLight }}>
            <span>ver em</span>
            <select
              aria-label="Ver o total em"
              value={lente ?? ""}
              onChange={(e) => onLenteChange?.(e.target.value || null)}
              style={{ ...TYPE.chipLabel, color: T.ink, background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.option, padding: `${SPACE[2]}px ${SPACE[6]}px`, cursor: "pointer" }}
            >
              <option value="">{target ?? "base"} (base)</option>
              {currencies.filter((code) => code !== target).map((code) => <option key={code} value={code}>{code}</option>)}
            </select>
          </label>
        ) : null}
        {total && !consolidated && total.consolidation?.unavailable ? (
          <div style={{ ...TYPE.note, color: T.amberInk }}>Não deu para somar as moedas agora — os saldos por conta abaixo estão certos.</div>
        ) : null}
        {receipt ? <div style={{ ...TYPE.note, color: T.inkGhost }}>{receipt}</div> : null}
      </section>

      <section data-card="invested" aria-label="Investido" style={card(isMobile)}>
        <div style={label(isMobile)}>Investido</div>
        {lines.length ? (
          <div style={{ display: "flex", alignItems: "baseline", columnGap: SPACE[8], rowGap: SPACE[2], flexWrap: "wrap", flexDirection: isMobile ? "column" : "row" }}>
            {lines.map((money, i) => (
              <span key={money.currency} style={{ ...(i === 0 ? (isMobile ? MONEY_SIZES.figure : MONEY_SIZES.metric) : isMobile ? TYPE.chipLabel : MONEY_SIZES.figure), color: i === 0 ? T.ink : T.inkLight }}>
                {i === 0 ? "" : "+ "}{fmtMoney(money)}
              </span>
            ))}
          </div>
        ) : (
          <div style={{ ...(isMobile ? MONEY_SIZES.figure : MONEY_SIZES.metric), color: T.ink }}>{ABSENT}</div>
        )}
        {rendeu ? <RendeuBadge rendeu={rendeu} isMobile={isMobile} /> : null}
        <div style={{ ...TYPE.note, color: T.inkLight }}>
          {investedCount > 0 ? `${investedCount} ${investedCount === 1 ? "conta" : "contas"} · cada uma abre a instituição` : "nenhuma conta de investimento"}
        </div>
      </section>
    </div>
  );
}

/** MC9/Q-B3-16: “▲ rendeu +R$ 1.038,03 em novembro”, um valor por moeda com rendeu conhecido; a cor é a do primeiro. */
function RendeuBadge({ rendeu, isMobile }) {
  const month = monthName(rendeu.month);
  const tone = gainTone(rendeu.parts[0]);
  const palette = tone.kind === "up" ? { background: T.greenLight, color: T.greenDeep } : tone.kind === "down" ? { background: T.redLight, color: T.redDeep } : { background: T.grayLight, color: T.inkMid };
  const arrow = tone.kind === "up" ? "▲" : tone.kind === "down" ? "▼" : "=";
  const text = `${arrow} rendeu ${rendeu.parts.map((p) => fmtSignedMoney(p)).join(" · ")}${isMobile ? "" : ` em ${month}`}`;
  return (
    <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "flex-start" : "center", gap: isMobile ? SPACE[4] : SPACE[10] }}>
      <span data-change={tone.kind} style={{ ...TYPE.chipLabel, display: "inline-flex", padding: PILL_PAD, borderRadius: RADIUS.pill, ...palette }}>{text}</span>
      {isMobile ? <span style={{ ...TYPE.note, color: T.inkGhost }}>em {month}</span> : null}
    </div>
  );
}

/** Esqueleto da 1ª visita (B3 §5): rótulo, valor 200 × 31, selo 180 × 22. */
export function AccountSummarySkeleton({ isMobile = false }) {
  return (
    <div data-skeleton="summary" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: isMobile ? SPACE[10] : SPACE[16] }}>
      {[0, 1].map((i) => (
        <div key={i} style={card(isMobile)}>
          <SkelText sample="SALDO DISPONÍVEL" />
          <SkelBlock width={isMobile ? "80%" : 200} height={31} />
          <SkelBlock width={isMobile ? "70%" : 180} height={22} radius={RADIUS.pill} />
        </div>
      ))}
    </div>
  );
}
