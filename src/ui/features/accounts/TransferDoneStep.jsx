import React, { useEffect, useRef } from "react";
import { Check } from "lucide-react";

import { Btn } from "../../components/primitives.jsx";
import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../tokens";
import { MONEY_SIZES, TYPE } from "../../typography";
import { fmtDate, fmtMoney, signOf } from "../portfolio/model/portfolioFormat.js";
import { ModalShell } from "./ModalShell.jsx";

const toMoney = (value, currency) => (value == null || !currency ? null : { amount: Number(value).toFixed(2), currency });

/**
 * B9 TR5/TR7 (texto sem artigo antes do nome, O5): os trechos da frase e do convite, a partir da transferência gravada.
 * O valor do convite é o que ENTROU na conta Para, na moeda dela (R-TR3); entre moedas a frase diz os dois valores.
 * `shortName` = nome curto da instituição (“XP”); `idleBefore`/`idleAfter` = `investment_effect.idle_cash_*` (null → sem parênteses, R-TR4).
 */
export function transferDoneCopy({ created, fromName, toName, shortName = null, today = null }) {
  const out = toMoney(created?.amount, created?.from_currency);
  const into = toMoney(created?.to_amount, created?.to_currency);
  const on = fmtDate(String(created?.day ?? created?.date ?? "").slice(0, 10), today);
  const crossCurrency = out && into && out.currency !== into.currency;
  const effect = created?.investment_effect ?? null;
  const where = shortName ?? effect?.name ?? toName;
  const idleBefore = effect?.idle_cash_before ?? null;
  const idleAfter = effect?.idle_cash_after ?? null;
  const hasIdle = idleBefore && idleAfter && signOf(idleBefore) != null && signOf(idleAfter) != null;
  return {
    amountOut: out ? fmtMoney(out) : null,
    tail: crossCurrency ? ` saiu de ${fromName} e ${fmtMoney(into)} entrou em ${toName} em ${on}.` : ` saiu de ${fromName} e entrou em ${toName} em ${on}.`,
    inviteAmount: into ? fmtMoney(into) : null,
    where,
    idleRange: hasIdle ? ` (${fmtMoney(idleBefore)} → ${fmtMoney(idleAfter)})` : "",
  };
}

const Line = ({ label, before, after, isMobile }) => (
  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: SPACE[12], padding: `${SPACE[8]}px 0`, borderTop: `1px solid ${T.grayLight}` }}>
    <span style={{ ...(isMobile ? TYPE.support : TYPE.rowText), color: T.inkMid, minWidth: 0 }}>{label}</span>
    <span style={{ ...(isMobile ? TYPE.supportStrong : MONEY_SIZES.row), color: T.ink, whiteSpace: "nowrap" }}>{`${fmtMoney(before)} → ${fmtMoney(after)}`}</span>
  </div>
);

/**
 * “Transferência feita” (B9 TR2–TR8, TR-M1–TR-M3): o mesmo modal depois de transferir para uma conta da carteira. Antes → depois
 * vem da RESPOSTA do servidor (R-TR2: a tela não soma nada); sem `investment_effect` mostra só a frase e o convite. “Depois”,
 * ✕, Esc e o véu fecham; “Dizer onde apliquei” entrega a instituição e o valor para abrir “O que tem aqui?” (R-TR5).
 */
export function TransferDoneStep({ created, fromName, toName, shortName = null, today = null, isMobile = false, onClose, onDeclare }) {
  const effect = created?.investment_effect ?? null;
  const copy = transferDoneCopy({ created, fromName, toName, shortName, today });
  const body = useRef(null);
  useEffect(() => { body.current?.focus(); }, []);
  const declare = () => onDeclare?.({ accountId: effect?.account_id ?? created?.to_account_id, amount: toMoney(created?.to_amount, created?.to_currency) });
  const button = (props) => ({ full: isMobile, size: isMobile ? "lg" : "md", ...props });
  return (
    <ModalShell
      titleSans="Transferência"
      titleSerif="feita"
      onClose={onClose}
      footer={
        <div data-spec="TR8" style={{ display: "flex", flexDirection: isMobile ? "column-reverse" : "row", gap: SPACE[8], width: isMobile ? "100%" : "auto" }}>
          <Btn {...button({ variant: "outGray" })} onClick={onClose} style={isMobile ? { minHeight: TOUCH_TARGET } : undefined}>Depois</Btn>
          <Btn {...button({ variant: "dark" })} onClick={declare} style={isMobile ? { minHeight: TOUCH_TARGET } : undefined}>Dizer onde apliquei</Btn>
        </div>
      }
    >
      <div ref={body} tabIndex={-1} role="status" aria-live="polite" data-spec="TR-body" style={{ outline: "none", display: "flex", flexDirection: "column", gap: SPACE[12], paddingTop: SPACE[14], paddingBottom: SPACE[8] }}>
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[10] }}>
          <span aria-hidden="true" data-spec="TR4" style={{ width: 28, height: 28, flex: "none", borderRadius: RADIUS.pill, background: T.greenLight, color: T.greenDeep, display: "grid", placeItems: "center" }}>{/* tokens-ok: círculo do selo de feito, 28 (TR4) */}
            <Check size={14} strokeWidth={3.5} />
          </span>
          <p data-spec="TR5" style={{ ...TYPE.rowText, color: T.ink, margin: 0 }}>
            <strong style={{ fontWeight: 600 }}>{copy.amountOut}</strong>{copy.tail}
          </p>
        </div>
        {effect ? (
          <div data-spec="TR6">
            <Line label={fromName} before={effect.source_account.balance_before} after={effect.source_account.balance_after} isMobile={isMobile} />
            <Line label={effect.name} before={effect.value_before} after={effect.value_after} isMobile={isMobile} />
          </div>
        ) : null}
        <div data-spec="TR7" style={{ background: T.blueLight, color: T.blueDeep, borderRadius: RADIUS.panel, padding: `${SPACE[14]}px ${SPACE[16]}px`, display: "flex", flexDirection: "column", gap: SPACE[4] }}>
          <div style={{ ...TYPE.cardTitleMobile }}>Quer dizer onde aplicou?</div>
          <div style={{ ...TYPE.rowText }}>
            {`É opcional. Até você dizer, os ${copy.inviteAmount} ficam sem detalhe em ${copy.where}${copy.idleRange}, dentro do total.`}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
