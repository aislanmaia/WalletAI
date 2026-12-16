import React, { useMemo } from "react";

import { Switch } from "../../../components/Switch.jsx";
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { TYPE } from "../../../typography";
import { listAccounts } from "../../../../api/accounts";
import { requestKey, useKeyedResource } from "../../cards/model/hooks/requestKey.js";
import { LocaleDatePicker } from "../../../components/LocaleDatePicker.jsx";
import { APP_UI_LOCALE } from "../../../appLocale.js";
import { fmtMoney } from "../model/debtFormat.js";
import { Field, MoneyField, Note, fieldStyle, moneyWire } from "./actionsCommon.jsx";

const TYPE_LABEL = { checking: "conta corrente", savings: "poupança", investment: "investimento", wallet: "dinheiro em espécie", crypto: "cripto" };

/** Contas de “De onde saiu”: só ativas, na moeda da dívida e abertas até a data (A20). */
export function useAccountsForDebt({ organizationId, currency, date, enabled = true }) {
  const res = useKeyedResource({ key: organizationId && enabled ? requestKey("debt-accounts", organizationId) : null, load: () => listAccounts(organizationId) });
  const options = useMemo(() => (res.data ?? []).filter((a) => a.is_active !== false && a.currency === currency && (!date || !a.initial_date || a.initial_date <= date)), [res.data, currency, date]);
  return { ...res, options };
}

export const NEW_ACCOUNT_BLANK = { name: "", balance: "", balanceOn: null, includeInTotal: false };

/** Valor do seletor: `{kind:"account", accountId}` · `{kind:"new", …}` · `{kind:"none"}`. Vira o `source` do BE ou `null` se incompleto (R-A5). */
export function sourceOf(value, currency, paidOn) {
  if (!value) return null;
  if (value.kind === "account") return value.accountId ? { kind: "account", account_id: value.accountId } : null;
  if (value.kind === "none") return { kind: "none" };
  if (value.kind === "new") {
    const balance = moneyWire(value.balance, currency);
    const name = String(value.name ?? "").trim();
    if (!name || balance == null) return null;
    return { kind: "new_account", name, initial_balance: balance, initial_date: value.balanceOn ?? paidOn, include_in_total: Boolean(value.includeInTotal) };
  }
  return null;
}

function Row({ selected, onSelect, title, meta, plus = false }) {
  return (
    <button type="button" role="radio" aria-checked={selected} onClick={onSelect}
      style={{ display: "flex", alignItems: "center", gap: SPACE[10], minHeight: TOUCH_TARGET, textAlign: "left", padding: `0 ${SPACE[12]}px`, background: selected ? T.surfaceHov : T.surface, border: `${selected ? 2 : 1}px solid ${selected ? T.ink : T.border}`, borderRadius: RADIUS.panel, cursor: "pointer" }}>
      {plus ? <span aria-hidden="true" style={{ ...TYPE.rowName, color: T.inkMid }}>+</span> : null}
      <span style={{ display: "flex", flexDirection: "column" }}>
        <span style={{ ...TYPE.rowName, color: T.ink }}>{title}</span>
        {meta ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{meta}</span> : null}
      </span>
    </button>
  );
}

/**
 * B6.2 De onde saiu o dinheiro (A20–A22). `allowNew` mostra “De uma conta que ainda não está no Fincla” (conta nova na mesma
 * janela, saldo obrigatório) e o link “não quero criar conta” (`none`). `suggestName` = “FGTS” só para imóvel.
 */
export function AccountPicker({ accounts, value, onChange, allowNew = true, currency, isMobile, paidOn, suggestName = "", amountText = null, label = "De onde saiu o dinheiro?", loading = false }) {
  const setNew = (patch) => onChange({ ...NEW_ACCOUNT_BLANK, name: suggestName, ...(value?.kind === "new" ? value : null), kind: "new", ...patch });
  const cur = currencyInfo(currency);
  return (
    <div data-spec="A20" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      <span style={{ ...TYPE.link, color: T.ink }}>{label}</span>
      <div role="radiogroup" aria-label={label} style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
        {loading ? null : accounts.map((a) => <Row key={a.id} selected={value?.kind === "account" && value.accountId === a.id} onSelect={() => onChange({ kind: "account", accountId: a.id })} title={a.name} meta={`${TYPE_LABEL[a.type] ?? a.type}`} />)}
        {allowNew ? <Row plus selected={value?.kind === "new"} onSelect={() => setNew({})} title="De uma conta que ainda não está no Fincla" meta="ex.: FGTS, conta de outro banco" /> : null}
      </div>
      {value?.kind === "new" ? (
        <div data-spec="A21" style={{ display: "flex", flexDirection: "column", gap: SPACE[10], border: `1px solid ${T.border}`, borderRadius: RADIUS.panel, padding: SPACE[14] }}>
          <span style={{ ...TYPE.rowName, color: T.ink }}>Nova conta, sem sair daqui</span>
          <Field label="Nome" hint={suggestName && value.name === suggestName ? "sugestão · pode trocar" : null}>
            <input aria-label="Nome da conta" value={value.name} onChange={(e) => setNew({ name: e.target.value })} style={fieldStyle(isMobile)} />
          </Field>
          <div style={{ display: "flex", justifyContent: "space-between", ...TYPE.rowText, color: T.inkMid }}><span>Tipo</span><strong style={{ ...TYPE.drawerSubtitle, color: T.ink }}>Investimento</strong></div>
          <div style={{ display: "flex", justifyContent: "space-between", ...TYPE.rowText, color: T.inkMid }}><span>Moeda</span><strong style={{ ...TYPE.drawerSubtitle, color: T.ink }}>{`${cur.name} (${cur.symbol}) · a da dívida`}</strong></div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: SPACE[8] }}>
            <span style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ ...TYPE.link, color: T.ink }}>Incluir no saldo disponível</span>
              <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>FGTS não é dinheiro do mês</span>
            </span>
            <Switch checked={Boolean(value.includeInTotal)} onChange={(v) => setNew({ includeInTotal: v })} ariaLabel="Incluir no saldo disponível" />
          </div>
          <MoneyField label="Saldo atual" ariaLabel="Saldo atual" value={value.balance} onChange={(v) => setNew({ balance: v })} currency={currency} isMobile={isMobile} hint="o que o app da conta mostra" />
          {value.balance === "" ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>Digite o saldo atual da conta (pode ser {fmtMoney("0.00", currency)}).</span> : null}
          <Field label="Saldo em" hint="antes do pagamento">
            <LocaleDatePicker value={value.balanceOn ?? paidOn} onChange={(d) => setNew({ balanceOn: d })} max={paidOn} locale={APP_UI_LOCALE} variant={isMobile ? "mobile" : "desktop"} ariaLabel="Saldo em" />
          </Field>
          <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>Depois, atualize pela conferência de saldo da conta. Depósito do empregador não é renda.</span>
          {allowNew ? <button type="button" onClick={() => onChange({ kind: "none" })} style={{ ...TYPE.link, color: T.blue, background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer" }}>não quero criar conta</button> : null}
        </div>
      ) : null}
      {value?.kind === "none" ? (
        <Note data-spec="A22">
          <span>Sem conta: o pagamento fica só na dívida.</span>
          {amountText ? <span>A dívida diminui {amountText} e nenhuma conta muda. Dá para criar a conta depois.</span> : <span>Nenhuma conta muda. Dá para criar a conta depois.</span>}
          <button type="button" onClick={() => setNew({})} style={{ ...TYPE.link, color: T.blue, background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer" }}>{suggestName ? `criar a conta ${suggestName}` : "criar a conta"}</button>
        </Note>
      ) : null}
    </div>
  );
}
