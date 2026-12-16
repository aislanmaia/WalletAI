import React, { useCallback, useEffect, useRef, useState } from "react";
import { T } from "../../../tokens";
import { G, NUM } from "../../../typography";
import { handleApiError } from "../../../../api/client";
import { getAssistantInfo, linkWhatsAppPhone, listWhatsAppConnections } from "../../../../api/whatsappConnections";
import { DEFAULT_PHONE_COUNTRY, PHONE_COUNTRIES, buildE164, findPhoneCountry } from "../../settings/phoneCountries.js";
import { phoneDigitsMatch } from "../../settings/whatsappPhoneMatch.js";
import { FormCard, SelectField, TextField } from "./OnboardingFields.jsx";

export const POLL_MS = 3000;
export const INCOMPLETE_NUMBER_TEXT = "Confira o número, ele parece incompleto.";
const POLL_FAIL_LIMIT = 2;

const secondsLeft = (expiresAt) => Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
const countdown = (total) => `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
const isE164 = (v) => /^\+\d{7,15}$/.test(v);

const btn = (primary, disabled) => ({
  ...G,
  minHeight: 44,
  padding: "0 16px",
  borderRadius: 12,
  border: primary ? "none" : `1.5px solid ${T.border}`,
  background: primary ? (disabled ? T.inkFaint : T.ink) : T.surface,
  color: primary ? "#fff" : T.inkMid,
  fontSize: 14,
  fontWeight: 600,
  cursor: disabled ? "not-allowed" : "pointer",
  textDecoration: "none",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
});

/**
 * Passo 6 (fluxo REAL, spec §6 e §9.11): país + número, código de 6 dígitos (10 min), copiar, abrir o WhatsApp,
 * contagem regressiva, gerar outro código e polling até o vínculo ficar ativo.
 * O vínculo precisa de organização: `ensureOrganization()` a cria (ou reaproveita) só quando o usuário pede o código.
 */
export function WhatsAppStep({ ensureOrganization, onActiveChange, onGrow, initiallyActive = false, isMobile = false }) {
  const [country, setCountry] = useState(DEFAULT_PHONE_COUNTRY);
  const [number, setNumber] = useState("");
  const [touched, setTouched] = useState(false);
  const [phase, setPhase] = useState(initiallyActive ? "active" : "form"); // form | generating | pending | active
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [pollFailed, setPollFailed] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [copied, setCopied] = useState(false);
  const [assistant, setAssistant] = useState(null);
  const orgIdRef = useRef(null);
  const fails = useRef(0);

  useEffect(() => {
    let cancelled = false;
    getAssistantInfo().then((info) => { if (!cancelled) setAssistant(info); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => { onGrow?.(); }, [phase, pollFailed, error, onGrow]);

  const e164 = buildE164(findPhoneCountry(country).dial, number);
  const numberError = touched && number.trim() && !isE164(e164) ? INCOMPLETE_NUMBER_TEXT : "";

  const generate = useCallback(async (phoneNumber) => {
    setError("");
    setPollFailed(false);
    fails.current = 0;
    setPhase("generating");
    try {
      orgIdRef.current ??= await ensureOrganization();
      const link = await linkWhatsAppPhone({ organization_id: orgIdRef.current, phone_number: phoneNumber });
      setPending(link);
      setRemaining(secondsLeft(link.expires_at));
      setPhase("pending");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : handleApiError(e));
      setPhase(pending ? "pending" : "form");
    }
  }, [ensureOrganization, pending]);

  const submitNumber = () => {
    setTouched(true);
    if (!isE164(e164)) return;
    void generate(e164);
  };

  // Contagem regressiva.
  useEffect(() => {
    if (phase !== "pending" || !pending) return undefined;
    setRemaining(secondsLeft(pending.expires_at));
    const id = setInterval(() => setRemaining(secondsLeft(pending.expires_at)), 1000);
    return () => clearInterval(id);
  }, [phase, pending]);

  const expired = phase === "pending" && remaining <= 0;

  // Polling até ativar (para quando expira).
  useEffect(() => {
    if (phase !== "pending" || !pending || expired || !orgIdRef.current) return undefined;
    let cancelled = false;
    const id = setInterval(async () => {
      try {
        const resp = await listWhatsAppConnections(orgIdRef.current);
        if (cancelled) return;
        fails.current = 0;
        setPollFailed(false);
        const active = (resp.connections ?? []).some((c) => c.is_active && phoneDigitsMatch(c.phone_number, pending.phone_number));
        if (active) {
          setPhase("active");
          onActiveChange?.(true);
        }
      } catch {
        if (cancelled) return;
        fails.current += 1;
        if (fails.current >= POLL_FAIL_LIMIT) setPollFailed(true);
      }
    }, POLL_MS);
    return () => { cancelled = true; clearInterval(id); };
  }, [phase, pending, expired, onActiveChange]);

  useEffect(() => {
    if (!copied) return undefined;
    const id = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(id);
  }, [copied]);

  const copy = async () => {
    if (!navigator.clipboard || !pending) return;
    try {
      await navigator.clipboard.writeText(pending.verification_code);
      setCopied(true);
    } catch { /* o código está na tela */ }
  };

  if (phase === "active") {
    return (
      <div role="status" style={{ ...G, alignSelf: "stretch", padding: 14, borderRadius: 16, background: T.greenLight, border: `1px solid ${T.greenBorder}`, color: T.greenDeep, fontSize: 15, fontWeight: 600 }}>
        Pronto, o WhatsApp está conectado
      </div>
    );
  }

  if (phase === "pending" && pending) {
    const waUrl = pending.wa_me_url || assistant?.wa_me_url;
    return (
      <FormCard label="Verificação do WhatsApp">
        <p style={{ ...G, margin: 0, fontSize: 14, color: T.inkMid, lineHeight: 1.5 }}>
          {expired ? "Expirou. Gerar outro código" : <>Envie este código do número que você informou (<strong style={{ color: T.ink }}>{pending.phone_number}</strong>) para a assistente no WhatsApp.</>}
        </p>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div
            aria-label={`Código de verificação: ${pending.verification_code.split("").join(" ")}`}
            style={{ ...G, ...NUM, fontFamily: "'Geist Mono',monospace", fontSize: 28, fontWeight: 800, letterSpacing: "0.24em", padding: "8px 16px", borderRadius: 12, border: `1.5px solid ${T.border}`, color: expired ? T.inkGhost : T.ink }}
          >
            {pending.verification_code}
          </div>
          <button type="button" onClick={copy} disabled={expired} style={btn(false, expired)}>{copied ? "Copiado" : "Copiar"}</button>
          <span role="timer" style={{ ...G, fontSize: 12, fontWeight: 700, color: expired ? T.red : T.inkLight }}>
            {expired ? "Código expirado" : `Expira em ${countdown(remaining)}`}
          </span>
        </div>
        {assistant?.phone_number ? (
          <p style={{ ...G, margin: 0, fontSize: 12, color: T.inkGhost }}>Número do assistente: {assistant.phone_number}</p>
        ) : null}
        {!expired && pollFailed ? (
          <p role="alert" style={{ ...G, margin: 0, fontSize: 13, color: T.amberDeep }}>Não consegui confirmar agora. Vou continuar tentando.</p>
        ) : null}
        {error ? <p role="alert" style={{ ...G, margin: 0, fontSize: 13, color: T.red }}>{error}</p> : null}
        {!expired && !pollFailed && !error ? (
          <p role="status" style={{ ...G, margin: 0, fontSize: 13, color: T.inkLight }}>Aguardando a sua mensagem…</p>
        ) : null}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!expired && waUrl ? (
            <a href={waUrl} target="_blank" rel="noopener noreferrer" style={{ ...btn(true, false), background: T.green }}>Abrir WhatsApp</a>
          ) : null}
          <button type="button" onClick={() => generate(pending.phone_number)} style={btn(false, false)}>Gerar novo código</button>
        </div>
      </FormCard>
    );
  }

  const generating = phase === "generating";
  return (
    <FormCard label="Vincular WhatsApp">
      <SelectField id="wa-country" label="País" value={country} onChange={setCountry} options={PHONE_COUNTRIES.map((c) => ({ value: c.code, label: `${c.flag} ${c.name} (+${c.dial})` }))} />
      <TextField
        id="wa-number"
        label="Número do WhatsApp"
        value={number}
        onChange={setNumber}
        placeholder={findPhoneCountry(country).placeholder}
        inputMode="tel"
        error={numberError}
        onBlur={() => setTouched(true)}
        onEnter={submitNumber}
      />
      {error ? <p role="alert" style={{ ...G, margin: 0, fontSize: 13, color: T.red }}>{error}</p> : null}
      <button type="button" disabled={generating || !number.trim()} onClick={submitNumber} style={{ ...btn(true, generating || !number.trim()), minHeight: isMobile ? 48 : 44 }}>
        {generating ? "Gerando código…" : "Gerar código"}
      </button>
    </FormCard>
  );
}
