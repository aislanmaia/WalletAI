import React, { useId } from "react";

import { RADIUS, CONTROL_H, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { LocaleDatePicker } from "../../../components/LocaleDatePicker.jsx";
import { moneyInputPlaceholder, reformatMoneyInputOnBlur } from "../../../money/moneyInput.js";
import { currencyInfo } from "../../../money/currencyRegistry.js";

/** Rótulo de campo (`TYPE.link` 13/600, `T.ink`), ajuda (`TYPE.support` `T.inkGhost`) e erro do campo; o controle vem como filho. */
export function Field({ label, help = null, error = null, children, htmlFor, dataSpec }) {
  const errorId = useId();
  return (
    <div data-spec={dataSpec} style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
      {label ? <label htmlFor={htmlFor} style={{ ...TYPE.link, color: T.ink }}>{label}</label> : null}
      {children}
      {help ? <span style={{ ...TYPE.support, color: T.inkGhost }}>{help}</span> : null}
      {error ? <span id={errorId} role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{error}</span> : null}
    </div>
  );
}

const DISABLED_OPACITY = 0.48; // tokens-ok: o mesmo esmaecido de Btn desabilitado

const inputStyle = (isMobile, invalid) => ({
  ...(isMobile ? TYPE.inputMobile : TYPE.input),
  height: isMobile ? CONTROL_H.xl : CONTROL_H.lg,
  boxSizing: "border-box",
  width: "100%",
  padding: `0 ${SPACE[12]}px`,
  borderRadius: RADIUS.control,
  border: `1px solid ${invalid ? T.redBorder : T.border}`,
  background: T.surface,
  color: T.ink,
});

export function TextField({ id, value, onChange, placeholder, isMobile, invalid = false, autoFocus = false, inputMode, maxLength, disabled = false }) {
  return (
    <input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus}
      inputMode={inputMode} maxLength={maxLength} disabled={disabled} aria-invalid={invalid || undefined} style={{ ...inputStyle(isMobile, invalid), ...(disabled ? { opacity: DISABLED_OPACITY } : null) }} />
  );
}

/** Campo de dinheiro na moeda da dívida (placeholder “R$ —” no saldo, “R$ 0,00” nos demais). */
export function MoneyField({ id, value, onChange, currency = "BRL", isMobile, invalid = false, disabled = false, placeholder, autoFocus = false, ariaLabel }) {
  return (
    <input id={id} value={value} disabled={disabled} autoFocus={autoFocus} inputMode="decimal" aria-label={ariaLabel} aria-invalid={invalid || undefined}
      placeholder={placeholder ?? `${currencyInfo(currency).symbol} 0,00`}
      onChange={(e) => onChange(e.target.value)} onBlur={() => onChange(reformatMoneyInputOnBlur(value, currency))}
      style={{ ...inputStyle(isMobile, invalid), opacity: disabled ? DISABLED_OPACITY : 1 }} />
  );
}

export const moneyPlaceholderOf = moneyInputPlaceholder;

export function DateField({ id, value, onChange, isMobile, ariaLabel, min, max, disabled = false }) {
  return (
    <LocaleDatePicker id={id} ariaLabel={ariaLabel} value={value} onChange={onChange} min={min} max={max} disabled={disabled} variant={isMobile ? "mobile" : "desktop"} popoverMode="expand" />
  );
}

/**
 * Lista de opção única (`radiogroup`): nome `TYPE.rowName`, apoio `TYPE.support` `T.inkGhost`; escolhida com borda de 2 px
 * `T.ink`, `RADIUS.option`. Cada opção: `{ key, label, hint?, right?, children?, dataSpec? }`.
 */
export function OptionList({ options, value, onChange, ariaLabel, disabled = false, dataSpec }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} data-spec={dataSpec} style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      {options.map((o) => {
        const selected = value === o.key;
        return (
          <button key={String(o.key)} type="button" role="radio" aria-checked={selected} data-spec={o.dataSpec} disabled={disabled} onClick={() => onChange(o.key)}
            style={{
              display: "flex", alignItems: "center", gap: SPACE[12], width: "100%", boxSizing: "border-box", minHeight: TOUCH_TARGET, textAlign: "left",
              padding: `${SPACE[10]}px ${SPACE[14]}px`, borderRadius: RADIUS.option, background: T.surface, color: T.ink, cursor: disabled ? "not-allowed" : "pointer",
              border: selected ? `2px solid ${T.ink}` : `1px solid ${T.border}`,
            }}>
            <span
              aria-hidden="true"
              data-radio-indicator={selected ? "checked" : "unchecked"}
              style={{
                flex: "none",
                width: SPACE[20],
                height: SPACE[20],
                boxSizing: "border-box",
                borderRadius: RADIUS.pill,
                background: T.surface,
                border: selected ? `${SPACE[6]}px solid ${T.ink}` : `${SPACE[2]}px solid ${T.inkGhost}`,
              }}
            />
            <span style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
              <span style={{ ...TYPE.rowName, color: T.ink }}>{o.label}</span>
              {o.hint ? <span style={{ ...TYPE.support, color: T.inkGhost }}>{o.hint}</span> : null}
            </span>
            {o.right ?? null}
          </button>
        );
      })}
    </div>
  );
}

/** Caixa de apoio (`T.bg`, `RADIUS.panel`). */
export function InfoBox({ children, tone = "neutral", dataSpec, role }) {
  const palette = tone === "amber" ? { bg: T.amberLight, fg: T.amberInk } : tone === "blue" ? { bg: T.blueLight, fg: T.blueDeep } : tone === "green" ? { bg: T.greenLight, fg: T.greenDeep } : { bg: T.bg, fg: T.inkMid };
  return (
    <div data-spec={dataSpec} role={role} style={{ ...TYPE.support, background: palette.bg, color: palette.fg, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[14]}px`, display: "flex", flexDirection: "column", gap: SPACE[6] }}>
      {children}
    </div>
  );
}
