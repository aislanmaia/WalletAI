import React, { useState } from "react";
import { ChevronRight } from "lucide-react";

import { InfoTip } from "../../../components/primitives.jsx";
import { CARD_PAD, RADIUS, SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { fmtMoney, fmtSignedMoney, monthName, signOf } from "../../portfolio/model/portfolioFormat.js";
import { ChangeBadge } from "../../portfolio/shared/ChangeBadge.jsx";
import { ValueOriginTag } from "../../portfolio/shared/ValueOriginTag.jsx";
import { AccountTypeIcon } from "../accountMeta.js";
import { cashChange, cashMeta, institutionMeta } from "./accountsOverviewModel.js";

const NO_DATA = "sem dados para calcular";
const NO_DATA_TIP = "Falta a conferência do mês ou a resposta de colocou ou tirou dinheiro";

/** L36: a ⓘ do “estimado” sempre diz de onde vem o número. */
export function estimatedTip(institution) {
  const pending = institution?.pending_new_money;
  return pending && signOf(pending.amount) != null
    ? `último valor conferido + ${fmtMoney(pending.amount)} que entrou depois; fica estimado até você conferir`
    : "ainda não há conferência: vale o saldo da conta; fica estimado até você conferir";
}

/** MC14: o texto que o leitor de tela lê no lugar do selo. */
function badgeAria(kind, change, month) {
  if (!change) return null;
  const when = month ? ` em ${month}` : "";
  if (kind === "cash") {
    if (change.kind === "stable") return `sem mudança${when}`;
    if (change.kind === "amount") return `${signOf(change.amount) < 0 ? "caiu" : "subiu"} ${fmtMoney(change.amount).replace("−", "")}${when}`;
    return null;
  }
  return change.gain ? `rendeu ${fmtSignedMoney(change.gain)}${when}` : null;
}

/**
 * Cartão de uma conta (B3 MC20–MC28, MC-M9): ícone de tipo + nome + selos + “›”, valor, selo de variação, meta. Uma entrada
 * por destino: tocar abre o detalhe (B4). `variant="cash"` = conta de dinheiro (E21 `cash_accounts`, vista de
 * `cashAccountsView`); `"institution"` = instituição da carteira (E21 `investment_accounts`). `layout="row"` = linha da
 * lista do celular. “Continuar conciliação” (Q-B3-6) fica no cartão; tocar nele não abre a conta.
 */
export function AccountCard({ variant, account, today = null, isMobile = false, layout = "card", onOpen, onContinueReconciliation = null }) {
  const [hover, setHover] = useState(false);
  const isCash = variant === "cash";
  const name = account.name;
  const value = isCash ? account.balance : account.value;
  const type = isCash ? account.type : account.account_type;
  const meta = isCash ? cashMeta(account, today) : institutionMeta(account, today);

  let badge = null;
  let ariaBadge = null;
  if (isCash && account.outside) {
    // P15: conta fora do saldo disponível não leva selo de variação (só a linha cinza da meta).
  } else if (isCash) {
    const change = cashChange(account);
    const month = monthName(change.month ?? account.change?.month);
    if (change.kind === "amount") badge = <ChangeBadge amount={change.amount} period={isMobile && layout === "row" ? `em ${month}` : `em ${month}`} compact />;
    else if (change.kind === "stable") badge = <ChangeBadge amount={{ amount: "0.00", currency: value?.currency }} period={`em ${month}`} compact />;
    ariaBadge = badgeAria("cash", change, month);
  } else {
    const last = account.last_month;
    const month = monthName(last?.month);
    if (last && signOf(last.gain) != null) {
      badge = <ChangeBadge amount={last.gain} verb="rendeu" period={`em ${month}`} compact />;
      ariaBadge = badgeAria("institution", { gain: last.gain }, month);
    } else {
      badge = (
        <span data-change-missing style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6] }}>
          <span style={{ ...TYPE.note, color: T.inkGhost }}>{NO_DATA}</span>
          <InfoTip text={NO_DATA_TIP} />
        </span>
      );
    }
  }
  const stale = !isCash && (account.flags ?? []).includes("stale");
  const estimated = !isCash && account.value_status === "estimated";
  const outside = isCash && account.outside;

  const aria = [name, fmtMoney(value), ariaBadge].filter(Boolean).join(", ");
  const open = () => onOpen?.(account.id ?? account.account_id);
  const onKeyDown = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
  };
  const row = layout === "row";

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={aria}
      data-account-card={account.id ?? account.account_id}
      data-variant={variant}
      onClick={open}
      onKeyDown={onKeyDown}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ display: "flex", flexDirection: "column", gap: SPACE[8], minWidth: 0, padding: row ? CARD_PAD.mobile : "18px 20px", /* tokens-ok: padding 18/20 medido (MC20) */ background: hover ? T.surfaceHov : T.surface, cursor: "pointer", boxSizing: "border-box" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: SPACE[10], minWidth: 0 }}>
        <AccountTypeIcon type={type} />
        <span style={{ ...TYPE.rowName, color: T.ink, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
        {estimated ? (
          <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[4] }} onClick={(e) => e.stopPropagation()}>
            <ValueOriginTag kind="estimated" />
            <InfoTip text={estimatedTip(account)} />
          </span>
        ) : null}
        {stale ? <ValueOriginTag kind="stale" /> : null}
        <ChevronRight aria-hidden="true" size={18} color={hover ? T.ink : T.inkGhost} style={{ marginLeft: "auto", flex: "none" }} />
      </div>
      <div style={{ ...(row && isMobile ? MONEY_SIZES.kpi : MONEY_SIZES.metric), color: outside ? T.inkLight : T.ink }}>{fmtMoney(value)}</div>
      {badge ? <div>{badge}</div> : null}
      {meta ? <div style={{ ...TYPE.note, color: T.inkGhost }}>{meta}</div> : null}
      {isCash && onContinueReconciliation ? (
        <div>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onContinueReconciliation(); }}
            onKeyDown={(e) => e.stopPropagation()}
            style={{ ...TYPE.chipLabel, color: T.blue, background: T.blueLight, border: "none", borderRadius: RADIUS.pill, padding: "3px 10px", cursor: "pointer" }} // tokens-ok: a pílula de hoje (3/10 = PILL_PAD)
          >
            Continuar conciliação
          </button>
        </div>
      ) : null}
    </div>
  );
}
