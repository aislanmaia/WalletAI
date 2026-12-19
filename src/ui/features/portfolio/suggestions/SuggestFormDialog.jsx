import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createSuggestion, previewSuggestion } from "../../../../api/portfolioSuggestions";
import { newIdempotencyKey } from "../../../../api/idempotency";
import { Btn, Select } from "../../../components/primitives.jsx";
import { SkelText } from "../../../components/Skeleton.jsx";
import { CONTROL_H, RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { firstNameOf } from "../../clientView/viewedAccount.js";
import { Field, MoneyField, TextField } from "../../debts/create/fields.jsx";
import { notifyPortfolioChanged } from "../model/portfolioInvalidation.js";
import { DialogFrame } from "../shared/CheckValueDialog.jsx";
import { showPortfolioNotice } from "../shared/portfolioNotice.jsx";
import { SuggestionCard } from "./SuggestionCard.jsx";
import {
  OTHER_WHERE, SUGGESTION_CLASSES, buildSuggestionBody, formCurrency, idleHelp, noticeText, validateSuggestionForm,
} from "./suggestionModel.js";

const SEND_ERROR = "Não foi possível enviar a sugestão. Tente de novo."; // B14 §5 (derivado)
const EMPTY_FORM = Object.freeze({ assetClass: null, name: "", where: "", otherName: "", amount: "", message: "" });

/** “Sair sem salvar?” (regra de janela de B5): mesma cara da pergunta das outras janelas da Carteira. */
export function LeaveConfirm({ onStay, onLeave, stay = "Continuar", leave = "Sair" }) {
  return (
    <div role="alertdialog" aria-label="Sair sem salvar?" style={{ ...TYPE.support, background: T.bg, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[14]}px`, display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      <strong style={{ ...TYPE.rowName, color: T.ink }}>Sair sem salvar?</strong>
      <span style={{ color: T.inkMid }}>Os dados digitados não serão guardados.</span>
      <div style={{ display: "flex", gap: SPACE[8] }}>
        <Btn variant="outGray" onClick={onStay}>{stay}</Btn>
        <Btn variant="dark" onClick={onLeave}>{leave}</Btn>
      </div>
    </div>
  );
}

/** Grupo “Tipo” (SG4): grade 2×2, opção de no mínimo 44, escolhida com borda de 2 px `T.ink`; setas trocam a opção. */
function ClassPicker({ value, onChange, disabled, invalid }) {
  const move = (event, index) => {
    const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = SUGGESTION_CLASSES[(index + delta + SUGGESTION_CLASSES.length) % SUGGESTION_CLASSES.length];
    onChange(next.key);
  };
  return (
    <div role="radiogroup" aria-label="Tipo" aria-invalid={invalid || undefined} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: SPACE[8] }}>
      {SUGGESTION_CLASSES.map((option, index) => {
        const selected = value === option.key;
        return (
          <button
            key={option.key} type="button" role="radio" aria-checked={selected} tabIndex={selected || (!value && index === 0) ? 0 : -1} disabled={disabled}
            onClick={() => onChange(option.key)} onKeyDown={(event) => move(event, index)}
            style={{ display: "flex", alignItems: "center", gap: SPACE[10], minHeight: TOUCH_TARGET, boxSizing: "border-box", padding: `${SPACE[10]}px ${SPACE[14]}px`, borderRadius: RADIUS.option, background: T.surface, color: T.ink, cursor: disabled ? "not-allowed" : "pointer", textAlign: "left", ...TYPE.rowText, border: selected ? `2px solid ${T.ink}` : `1px solid ${invalid ? T.redBorder : T.border}` }}
          >
            <span aria-hidden="true" style={{ flex: "none", width: SPACE[20], height: SPACE[20], boxSizing: "border-box", borderRadius: RADIUS.pill, background: T.surface, border: selected ? `${SPACE[6]}px solid ${T.ink}` : `${SPACE[2]}px solid ${T.inkGhost}` }} />
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * “Sugerir investimento” (B14): o formulário do consultor, aberto na carteira de UMA cliente (`organizationId`). A prévia
 * “Como a {Nome} vai ver” é a resposta de E19g (`card` + `legal_line_preview`): nunca monta a linha legal nem usa o nome da sessão.
 * Envia por E19b com `Idempotency-Key` (a mesma para o mesmo corpo); o aviso “Sugestão enviada para a {Nome}.” tem Desfazer (o
 * `undo` do servidor). `institutions` = `{ status, data, retry }` da leitura E1 da cliente (carregando / erro / pronta).
 */
export function SuggestFormDialog({ organizationId, clientName = "", institutions, baseCurrency = "BRL", isMobile = false, router = null, arrivePath = null, onClose, onSent = null }) {
  const first = firstNameOf(clientName) || null;
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const keyRef = useRef({ signature: null, key: null });
  const sendingRef = useRef(false);

  const loading = institutions?.status === "loading" || institutions?.status === "idle";
  const loadFailed = institutions?.status === "error";
  const list = useMemo(() => (institutions?.status === "ready" ? (institutions.data ?? []) : []), [institutions]);
  const context = useMemo(() => ({ institutions: list, baseCurrency }), [list, baseCurrency]);
  const currency = formCurrency(form, list, baseCurrency);
  const chosen = form.where && form.where !== OTHER_WHERE ? list.find((i) => i.account_id === form.where) ?? null : null;
  const help = idleHelp({ clientName: first, institution: chosen });
  const body = useMemo(() => (Object.keys(validateSuggestionForm(form, context)).length ? null : buildSuggestionBody(form, context)), [form, context]);
  const dirty = Boolean(form.assetClass || form.name || form.where || form.amount || form.message);

  // A prévia do servidor: some quando o formulário muda e volta com a resposta (nada de linha legal sem resposta do servidor).
  const signature = body ? JSON.stringify(body) : null;
  useEffect(() => {
    setPreview(null);
    if (!body) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewSuggestion(organizationId, body, { signal: controller.signal })
        .then((res) => { if (!controller.signal.aborted) setPreview(res ?? null); })
        .catch(() => { if (!controller.signal.aborted) setPreview(null); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [signature, organizationId]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = useCallback((patch) => {
    setFailed(false);
    setErrors({});
    setForm((prev) => ({ ...prev, ...patch }));
  }, []);

  const requestClose = () => { if (dirty) setLeaving(true); else onClose?.(); };

  const submit = async () => {
    if (sendingRef.current) return;
    const found = validateSuggestionForm(form, context);
    if (Object.keys(found).length) { setErrors(found); return; }
    const payload = buildSuggestionBody(form, context);
    if (!payload) { setErrors({ amount: "Informe um valor maior que zero." }); return; }
    const sig = JSON.stringify(payload);
    if (keyRef.current.signature !== sig) keyRef.current = { signature: sig, key: newIdempotencyKey() };
    sendingRef.current = true;
    setSending(true);
    setFailed(false);
    try {
      const res = await createSuggestion(organizationId, payload, { idempotencyKey: keyRef.current.key });
      keyRef.current = { signature: null, key: null };
      notifyPortfolioChanged(organizationId, {});
      showPortfolioNotice({ id: `suggestion-sent:${res?.suggestion?.suggestion_id ?? Date.now()}`, text: noticeText("sent", { clientName: first }), undo: res?.undo ?? null, organizationId, isMobile, router, arrivePath });
      onSent?.(res);
      onClose?.();
    } catch {
      setFailed(true);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const footer = (
    <>
      <Btn variant="outGray" size={isMobile ? "xl" : "md"} disabled={sending} onClick={requestClose}>Cancelar</Btn>
      <Btn variant="dark" size={isMobile ? "xl" : "md"} full={isMobile} disabled={sending} onClick={submit}>Enviar sugestão</Btn>
    </>
  );

  const fieldHeight = isMobile ? CONTROL_H.xl : CONTROL_H.lg;
  const selectStyle = { ...(isMobile ? TYPE.inputMobile : TYPE.input), width: "100%", height: fieldHeight, boxSizing: "border-box" };
  const where = (
    <Field label="Onde" htmlFor="suggest-where" error={errors.where}>
      {loading ? <SkelText sample="XP Investimentos" style={TYPE.input} /> : null}
      <Select id="suggest-where" value={form.where} disabled={loading || sending} onChange={(e) => change({ where: e.target.value })} style={{ ...selectStyle, ...(loading ? { display: "none" } : null) }}>
        <option value="">Escolha onde</option>
        {list.map((i) => <option key={i.account_id} value={i.account_id}>{i.name}</option>)}
        <option value={OTHER_WHERE}>Outra</option>
      </Select>
    </Field>
  );

  return (
    <DialogFrame title="Sugerir investimento" ariaLabel="Sugerir investimento" onClose={requestClose} isMobile={isMobile} mobile="screen" busy={sending} footer={footer}>
      <Field label="Tipo" error={errors.assetClass}>
        <ClassPicker value={form.assetClass} onChange={(assetClass) => change({ assetClass })} disabled={sending} invalid={Boolean(errors.assetClass)} />
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: SPACE[10] }}>
        <Field label="Nome do investimento" htmlFor="suggest-name" error={errors.name}>
          <TextField id="suggest-name" value={form.name} isMobile={isMobile} disabled={sending} invalid={Boolean(errors.name)} placeholder="Tesouro Selic 2029" onChange={(name) => change({ name })} />
        </Field>
        {where}
      </div>
      {loadFailed ? (
        <div role="alert" style={{ ...TYPE.support, color: T.inkMid, display: "flex", flexWrap: "wrap", gap: SPACE[8], alignItems: "center" }}>
          <span>{`Não foi possível carregar as instituições da ${first ?? "cliente"}.`}</span>
          <button type="button" onClick={() => institutions?.retry?.()} style={{ ...TYPE.link, color: T.blue, background: "transparent", border: "none", padding: 0, cursor: "pointer" }}>Tentar de novo</button>
        </div>
      ) : null}
      {form.where === OTHER_WHERE ? (
        <Field label="Nome da instituição" htmlFor="suggest-other" error={errors.otherName}>
          <TextField id="suggest-other" value={form.otherName} isMobile={isMobile} disabled={sending} invalid={Boolean(errors.otherName)} placeholder="Inter" onChange={(otherName) => change({ otherName })} />
        </Field>
      ) : null}
      <Field label="Valor sugerido" htmlFor="suggest-amount" help={help} error={errors.amount}>
        <MoneyField id="suggest-amount" value={form.amount} currency={currency} isMobile={isMobile} disabled={sending} invalid={Boolean(errors.amount)} placeholder={`${currencyInfo(currency).symbol} 0,00`} onChange={(amount) => change({ amount })} />
      </Field>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
        <label htmlFor="suggest-message" style={{ ...TYPE.link, color: T.ink }}>
          {`Mensagem para ${first ? `a ${first}` : "o cliente"}`}
          <span style={{ ...TYPE.rowText, color: T.inkGhost }}> · opcional</span>
        </label>
        <textarea
          id="suggest-message" value={form.message} disabled={sending} rows={2} aria-invalid={Boolean(errors.message) || undefined}
          onChange={(e) => change({ message: e.target.value })}
          style={{ ...(isMobile ? TYPE.inputMobile : TYPE.input), boxSizing: "border-box", width: "100%", minHeight: 64, padding: `${SPACE[10]}px ${SPACE[12]}px`, borderRadius: RADIUS.control, border: `1px solid ${errors.message ? T.redBorder : T.border}`, background: T.surface, color: T.ink, resize: "vertical" }}
        />
        {errors.message ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.message}</span> : null}
      </div>
      {preview?.card ? (
        <section aria-label={`Como ${first ? `a ${first}` : "o cliente"} vai ver`} style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
          <span style={{ ...(isMobile ? TYPE.kpiLabelMobile : TYPE.kpiLabel), color: T.inkLight }}>{`Como ${first ? `a ${first}` : "o cliente"} vai ver`}</span>
          <SuggestionCard card={preview.card} institutions={list} variant="preview" isMobile={isMobile} legalLine={preview.legal_line_preview ?? null} />
        </section>
      ) : null}
      {failed ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{SEND_ERROR}</div> : null}
      {leaving ? <LeaveConfirm onStay={() => setLeaving(false)} onLeave={() => onClose?.()} stay="Continuar editando" /> : null}
    </DialogFrame>
  );
}
