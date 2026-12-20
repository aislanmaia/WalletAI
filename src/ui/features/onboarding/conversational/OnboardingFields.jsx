import React, { useState } from "react";
import { T } from "../../../tokens";
import { G } from "../../../typography";
import { moneyMaskProps } from "../../../money/moneyMask.js";
import { MoneyPasteNote, MoneySignToggle } from "../../../money/MoneyInputExtras.jsx";

/* Todos os componentes ficam no nível do módulo (nunca dentro de outro componente): evita perder o foco ao digitar. */

const inputBase = {
  ...G,
  width: "100%",
  boxSizing: "border-box",
  minHeight: "var(--ob-h-input, 44px)",
  padding: "0 12px",
  borderRadius: 10,
  border: `1.5px solid ${T.border}`,
  background: T.surface,
  color: T.ink,
  fontSize: "var(--ob-fs-input, 15px)",
  outline: "none",
};

/** `money` = { currency, allowNegative? }: campo de dinheiro com a máscara de app de banco (`onChange` recebe o texto mascarado). */
export function TextField({ id, label, value, onChange, placeholder, error, inputMode, maxLength, prefix, autoFocus, onEnter, onBlur, type = "text", money = null }) {
  const [focus, setFocus] = useState(false);
  const [pasteRefused, setPasteRefused] = useState(false);
  const mask = money ? moneyMaskProps({ value, currency: money.currency, allowNegative: money.allowNegative, onValueChange: onChange, onPasteRefused: setPasteRefused }) : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <label htmlFor={id} style={{ ...G, fontSize: "var(--ob-fs-label, 12px)", fontWeight: 600, color: T.inkMid }}>{label}</label>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        {prefix ? <span aria-hidden="true" style={{ ...G, position: "absolute", left: 12, color: T.inkGhost, fontSize: "var(--ob-fs-input, 14px)" }}>{prefix}</span> : null}
        <input
          id={id}
          type={type}
          value={value}
          autoFocus={autoFocus}
          inputMode={mask ? mask.inputMode : inputMode}
          maxLength={maxLength}
          placeholder={placeholder}
          autoComplete={mask ? mask.autoComplete : undefined}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={mask ? mask.onChange : (e) => onChange(e.target.value)}
          onPaste={mask ? mask.onPaste : undefined}
          onFocus={() => setFocus(true)}
          onBlur={() => { setFocus(false); onBlur?.(); }}
          onKeyDown={(e) => { if (e.key === "Enter") onEnter?.(); }}
          style={{ ...inputBase, paddingLeft: prefix ? "calc(var(--ob-fs-input, 14px) * 2.4)" : 12, borderColor: error ? T.red : focus ? T.blue : T.border }}
        />
        {money?.allowNegative ? <MoneySignToggle value={value} onValueChange={onChange} /> : null}
      </div>
      {pasteRefused ? <MoneyPasteNote /> : null}
      {error ? <span id={`${id}-error`} role="alert" style={{ ...G, fontSize: 12, color: T.red }}>{error}</span> : null}
    </div>
  );
}

export function SelectField({ id, label, value, onChange, options }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <label htmlFor={id} style={{ ...G, fontSize: "var(--ob-fs-label, 12px)", fontWeight: 600, color: T.inkMid }}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} style={inputBase}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

/** Painel claro onde ficam os campos (parte da fala do usuário). */
export function FormCard({ children, label }) {
  return (
    <div role="group" aria-label={label} style={{ alignSelf: "stretch", display: "flex", flexDirection: "column", gap: "var(--ob-gap, 12px)", padding: "var(--ob-pad-card, 14px)", background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16 }}>
      {children}
    </div>
  );
}

const chipStyle = (on, minH) => ({
  ...G,
  minHeight: `var(--ob-h-day, ${minH}px)`,
  minWidth: `var(--ob-h-day, ${minH}px)`,
  padding: "0 12px",
  borderRadius: 12,
  border: `1.5px solid ${on ? T.blue : T.border}`,
  background: on ? T.blue : T.surface,
  color: on ? "#fff" : T.ink,
  fontSize: "var(--ob-fs-day, 14px)",
  fontWeight: on ? 600 : 500,
  cursor: "pointer",
});

/** Dia do mês: chips sugeridos + "Outro" (qualquer dia 1–31). `value` é texto. */
export function DayPicker({ idPrefix, label, chips, value, onChange, error, isMobile }) {
  const minH = isMobile ? 44 : 40;
  const inChips = chips.some((c) => String(c) === String(value));
  const [other, setOther] = useState(Boolean(value) && !inChips);
  return (
    <div role="group" aria-label={label} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ ...G, fontSize: "var(--ob-fs-label, 12px)", fontWeight: 600, color: T.inkMid }}>{label}</span>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {chips.map((c) => {
          const on = !other && String(value) === String(c);
          return (
            <button key={c} type="button" aria-pressed={on} onClick={() => { setOther(false); onChange(String(c)); }} style={chipStyle(on, minH)}>
              {c}
            </button>
          );
        })}
        <button type="button" aria-pressed={other} onClick={() => { setOther(true); if (inChips) onChange(""); }} style={chipStyle(other, minH)}>
          Outro
        </button>
      </div>
      {other ? (
        <TextField id={`${idPrefix}-other`} label={`${label} (outro dia)`} value={value} onChange={(v) => onChange(v.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" maxLength={2} placeholder="1 a 31" error={error} />
      ) : error ? (
        <span role="alert" style={{ ...G, fontSize: 12, color: T.red }}>{error}</span>
      ) : null}
    </div>
  );
}

export function PrimaryButton({ children, disabled, onClick, isMobile, style }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{ ...G, width: "100%", minHeight: "var(--ob-h-btn, 48px)", borderRadius: 12, border: "none", background: disabled ? T.inkFaint : T.ink, color: "#fff", fontSize: isMobile ? 15 : "var(--ob-fs-btn, 14px)", fontWeight: 600, cursor: disabled ? "not-allowed" : "pointer", ...style }}
    >
      {children}
    </button>
  );
}

export function SecondaryLink({ children, onClick, disabled }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} style={{ ...G, minHeight: 40, border: "none", background: "transparent", color: T.inkLight, fontSize: "var(--ob-fs-link, 14px)", fontWeight: 500, cursor: "pointer", padding: "0 8px" }}>
      {children}
    </button>
  );
}

/** Escolha única em chips (mesmo visual das respostas: sem seleção = contorno azul; selecionado = azul cheio com ✓). */
export function ChipSelect({ label, value, onChange, options, isMobile }) {
  const minH = isMobile ? 44 : 40;
  return (
    <div role="group" aria-label={label} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ ...G, fontSize: "var(--ob-fs-label, 12px)", fontWeight: 600, color: T.inkMid }}>{label}</span>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(o.value)}
              style={{ ...G, minHeight: `var(--ob-h-opt, ${minH}px)`, padding: "0 var(--ob-padx-opt, 14px)", borderRadius: 12, border: `1.5px solid ${T.blue}`, background: on ? T.blue : T.surface, color: on ? "#fff" : "#1D4ED8", fontSize: "var(--ob-fs-opt, 14px)", fontWeight: on ? 600 : 500, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              {o.label}
              {on ? <span aria-hidden="true">✓</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
