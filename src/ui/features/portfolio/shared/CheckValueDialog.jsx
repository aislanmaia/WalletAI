import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, X } from "lucide-react";

import { getCheckDraft, previewChecks, saveChecks } from "../../../../api/portfolio";
import { newIdempotencyKey } from "../../../../api/idempotency";
import { BottomSheet } from "../../../components/BottomSheet.jsx";
import { LocaleDatePicker } from "../../../components/LocaleDatePicker.jsx";
import { Btn } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { useFocusTrap } from "../../../components/useFocusTrap.js";
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { moneyInputStatus, parseMoneyInputFor } from "../../../money/moneyInput.js";
import { CONTROL_H, PILL_PAD, RADIUS, SIZE, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { TYPE } from "../../../typography";
import { ClientAccountStrip } from "../../clientView/ClientAccountStrip.jsx";
import { useClientView } from "../../clientView/clientViewContext.js";
import { Field, MoneyField } from "../../debts/create/fields.jsx";
import { flowAnswerLabel } from "../model/flowAnswerCopy.js";
import { daysSince, fmtDate, fmtMoney, amountOf } from "../model/portfolioFormat.js";
import { notifyPortfolioChanged } from "../model/portfolioInvalidation.js";
import { FlowAnswerField } from "./FlowAnswerField.jsx";
import { GainText } from "./GainText.jsx";
import { investmentErrorView, showPortfolioNotice } from "./portfolioNotice.jsx";

const DIALOG_Z = 400; // tokens-ok: a mesma camada das janelas de Cartões e Dívidas
const SCREEN_Z = 410; // tokens-ok: a tela de dentro do celular fica acima das janelas
const GENERIC = "Não foi possível salvar. Tente de novo.";

// ---------------------------------------------------------------- casca compartilhada das janelas da Carteira

/** Janelas abertas, da mais antiga à mais nova: o Esc fecha só a última (uma pergunta sobre o formulário não fecha o formulário). */
const FRAME_STACK = [];

/**
 * A janela das folhas da Carteira. Computador: janela centrada (véu `T.scrim`, `RADIUS.modal`, sombra `T.drawer`) com
 * subtítulo, título, ✕, a faixa da visão do cliente fora da rolagem, o corpo e o rodapé. Celular: `screen` = tela de
 * dentro (barra “‹ título · Cancelar”, rodapé preso); `sheet` = folha nativa. Esc e véu fecham, a menos que `busy`.
 */
export function DialogFrame({ title, subtitle = null, ariaLabel = null, onClose, isMobile = false, mobile = "sheet", mobileTitle = null, width = SIZE.dialogWide, titleSize = "drawer", footer = null, busy = false, onBack = null, children }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const token = useRef(Symbol("dialog-frame"));
  useFocusTrap(ref, !isMobile || mobile === "screen");
  // Pilha de janelas abertas (inclusive a folha do celular, que fecha por conta própria): só a de cima responde ao Esc.
  useEffect(() => {
    const mine = token.current;
    FRAME_STACK.push(mine);
    return () => { const at = FRAME_STACK.indexOf(mine); if (at >= 0) FRAME_STACK.splice(at, 1); };
  }, []);
  useEffect(() => {
    if (isMobile && mobile !== "screen") return undefined;
    const onKey = (event) => {
      if (event.key !== "Escape" || busy || FRAME_STACK[FRAME_STACK.length - 1] !== token.current) return;
      closeRef.current?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, isMobile, mobile]);

  const label = ariaLabel ?? (typeof title === "string" ? title : undefined);
  if (isMobile && mobile === "sheet") {
    return (
      <BottomSheet native title={typeof title === "string" ? title : ""} ariaLabel={label} hideHeader={typeof title !== "string"} footer={footer} onClose={onClose} dismissible={!busy} trapFocus writes="change">
        {subtitle ? <div style={{ ...TYPE.support, color: T.inkGhost, marginBottom: SPACE[8] }}>{subtitle}</div> : null}
        {typeof title === "string" ? null : <div style={{ ...TYPE.sheetTitle, color: T.ink, marginBottom: SPACE[10] }}>{title}</div>}
        {children}
      </BottomSheet>
    );
  }
  if (isMobile) {
    return createPortal(
      <div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} style={{ position: "fixed", inset: 0, zIndex: SCREEN_Z, background: T.surface, display: "flex", flexDirection: "column", outline: "none" }}>
        <div style={{ display: "grid", gridTemplateColumns: `${TOUCH_TARGET}px 1fr auto`, alignItems: "center", height: TOUCH_TARGET, flex: "none", borderBottom: `1px solid ${T.border}`, padding: `0 ${SPACE[8]}px` }}>
          <button type="button" aria-label="Voltar" disabled={busy} onClick={onBack ?? onClose} style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, border: 0, background: "transparent", color: T.ink, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <span style={{ ...TYPE.sheetTitle, color: T.ink, textAlign: "center", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{mobileTitle ?? title}</span>
          <button type="button" disabled={busy} onClick={onClose} style={{ ...TYPE.navAction, minHeight: TOUCH_TARGET, border: 0, background: "transparent", color: T.ink, cursor: "pointer", padding: `0 ${SPACE[8]}px` }}>Cancelar</button>
        </div>
        <ClientAccountStrip isMobile kind="change" />
        <div style={{ flex: 1, overflowY: "auto", padding: `${SPACE[16]}px`, display: "flex", flexDirection: "column", gap: SPACE[14] }}>{subtitle ? <div style={{ ...TYPE.support, color: T.inkGhost }}>{subtitle}</div> : null}{children}</div>
        {footer ? <div style={{ flex: "none", padding: `${SPACE[10]}px ${SPACE[16]}px`, borderTop: `1px solid ${T.border}`, background: T.bg }}>{footer}</div> : null}
      </div>,
      document.body,
    );
  }
  return createPortal(
    <div onClick={() => { if (!busy) onClose?.(); }} style={{ position: "fixed", inset: 0, zIndex: DIALOG_Z, background: T.scrim, display: "flex", alignItems: "center", justifyContent: "center", padding: SPACE[16] }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onClick={(e) => e.stopPropagation()} style={{ background: T.surface, border: `1px solid ${T.border}`, boxShadow: T.drawer, borderRadius: RADIUS.modal, width, maxWidth: "100%", maxHeight: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", outline: "none", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE[12], flex: "none", padding: `${SPACE[14]}px ${SPACE[14]}px ${SPACE[14]}px ${SPACE[24]}px` }}>
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2], minWidth: 0 }}>
            {subtitle ? <span style={{ ...TYPE.support, color: T.inkGhost }}>{subtitle}</span> : null}
            <h2 style={{ ...(titleSize === "sheet" ? TYPE.sheetTitle : TYPE.drawerTitle), margin: 0, color: T.ink }}>{title}</h2>
          </div>
          <button type="button" aria-label="Fechar" disabled={busy} onClick={onClose} style={{ flex: "none", width: TOUCH_TARGET, height: TOUCH_TARGET, border: 0, background: "transparent", color: T.inkLight, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <ClientAccountStrip isMobile={false} kind="change" />
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: `${SPACE[16]}px ${SPACE[24]}px ${SPACE[20]}px`, display: "flex", flexDirection: "column", gap: SPACE[14] }}>{children}</div>
        {footer ? <div style={{ flex: "none", display: "flex", justifyContent: "space-between", gap: SPACE[8], padding: `${SPACE[14]}px ${SPACE[24]}px`, borderTop: `1px solid ${T.border}` }}>{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------- regras puras

/** “1000.00” → “1.000,00”: o texto do campo a partir do decimal do servidor (a pessoa pode editar). */
export function moneyFieldText(decimal, currency) {
  const text = amountOf(decimal);
  if (text == null) return "";
  const places = currencyInfo(currency).decimalPlaces;
  return Number(text).toLocaleString("pt-BR", { minimumFractionDigits: places, maximumFractionDigits: places });
}

/** O texto do campo → decimal do fio (“68.384,20” → “68384.20”); vazio, ilegível ou negativo → `null`. */
export function toDecimal(text, currency) {
  if (moneyInputStatus(text, currency) !== "ok") return null;
  const n = parseMoneyInputFor(text, currency);
  if (n == null || !Number.isFinite(n) || n < 0) return null;
  return n.toFixed(currencyInfo(currency).decimalPlaces);
}

/** R-CF17 / A8: a data da conferência travada antes de enviar (≥ última conferência, ≤ hoje); `null` = vale. */
export function checkDateError(asOf, { lastCheckedOn = null, today = null } = {}) {
  if (!asOf) return null;
  if (today && asOf > today) return "A data não pode ser depois de hoje.";
  if (lastCheckedOn && asOf < lastCheckedOn) return `A data não pode ser antes da última conferência (${fmtDate(lastCheckedOn, today)}).`;
  return null;
}

/**
 * CF24 / Q-B8-9: o “Está correto?” quando o servidor avisa `VALUE_DROP_UNUSUAL`. Razão entre 0,08 e 0,12 → “cerca de um
 * décimo”; senão “menos da metade”. Nunca bloqueia salvar. Na voz da consultora, “{Nome} tirou dinheiro, marque “Tirou””.
 */
export function valueDropText({ value, previous, ratio, since, audience = "self", clientName = null, today = null }) {
  const r = Number(ratio);
  const relation = r >= 0.08 && r <= 0.12 ? "cerca de um décimo" : "menos da metade";
  const name = typeof clientName === "string" && clientName.trim() ? clientName : "Seu cliente";
  const who = audience === "consultant" ? name : "você";
  const label = flowAnswerLabel("withdrew", audience);
  return `Está correto? ${fmtMoney(value)} é ${relation} do valor de ${fmtDate(since, today)} (${fmtMoney(previous)}). Se faltou um dígito, corrija; se ${who} tirou dinheiro, marque “${label}”. Se está certo, é só salvar.`;
}

const elapsed = (n) => (n == null || n <= 0 ? "" : ` em ${n} ${n === 1 ? "dia" : "dias"}`);

// ---------------------------------------------------------------- a janela

const labelStyle = { ...TYPE.link, color: T.ink };

function LeaveConfirm({ onStay, onLeave }) {
  return (
    <div role="alertdialog" aria-label="Sair sem salvar?" style={{ ...TYPE.support, background: T.bg, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[14]}px`, display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      <strong style={{ ...TYPE.rowName, color: T.ink }}>Sair sem salvar?</strong>
      <span style={{ color: T.inkMid }}>Os valores digitados não serão guardados.</span>
      <div style={{ display: "flex", gap: SPACE[8] }}>
        <Btn variant="outGray" onClick={onStay}>Continuar conferindo</Btn>
        <Btn variant="dark" onClick={onLeave}>Sair</Btn>
      </div>
    </div>
  );
}

/**
 * “Conferir valor” de UMA instituição (B8 CF40–CF52). Lê o rascunho (E11 com `account_id`: o servidor já traz a última
 * conferência, a data da pergunta e o pré-preenchimento), mostra “rendeu na hora” pela prévia do servidor (E12: o FE não
 * calcula) e grava por E13 com `Idempotency-Key` (a mesma chave no “Salvar de novo”). Conferir muda o valor; só “Coloquei /
 * Tirei” é dinheiro entrando ou saindo. Primeira conferência: sem pergunta (R-CF2). Erros 422 aparecem no campo certo (A8).
 * Depois de salvar fecha, relê a Carteira e mostra “Conferência salva.” com Desfazer (E14).
 */
export function CheckValueDialog({ organizationId, accountId, isMobile = false, onClose, onSaved = null, audience = null, authorName = null, router = null, arrivePath = null }) {
  const clientView = useClientView();
  const voice = audience ?? (clientView.isClientView ? "consultant" : "self");
  const [load, setLoad] = useState({ status: "loading", draft: null });
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [preview, setPreview] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const keyRef = useRef(null);

  const read = useCallback(() => {
    let alive = true;
    setLoad({ status: "loading", draft: null });
    setForm(null);
    getCheckDraft(organizationId, { accountId })
      .then((draft) => {
        if (!alive) return;
        const row = (draft.rows ?? []).find((r) => r.account_id === accountId) ?? null;
        if (!row) { setLoad({ status: "error", draft: null }); return; }
        setLoad({ status: "ready", draft: { ...draft, row } });
        const prefill = row.prefill;
        setForm({ value: "", asOf: draft.today, answer: prefill?.flow_answer ?? null, amount: prefill ? moneyFieldText(prefill.amount, row.currency) : "", touched: false });
      })
      .catch(() => { if (alive) setLoad({ status: "error", draft: null }); });
    return () => { alive = false; };
  }, [organizationId, accountId]);
  useEffect(() => read(), [read]);

  const row = load.draft?.row ?? null;
  const today = load.draft?.today ?? null;
  const currency = row?.currency ?? "BRL";
  const asks = Boolean(row?.question_since);
  const clientName = load.draft?.client_first_name ?? null;

  // Corpo da linha (a mesma forma do E12/E13); valor ilegível = ainda sem prévia, nunca zero.
  const body = useCallback(() => {
    if (!form || !row) return null;
    const value = toDecimal(form.value, currency);
    const answer = asks ? form.answer : null;
    const needsAmount = answer === "added" || answer === "withdrew";
    return { account_id: row.account_id, value, as_of: form.asOf, flow_answer: answer, flow_amount: needsAmount ? toDecimal(form.amount, currency) : null };
  }, [form, row, asks, currency]);

  useEffect(() => {
    const line = body();
    if (!line || line.value == null) { setPreview(null); return undefined; }
    // A prévia é do valor que estava na tela: trocou o valor, a velha sai na hora (nunca “Rendeu” de um valor já substituído).
    setPreview(null);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewChecks(organizationId, { rows: [line] }, { signal: controller.signal })
        .then((res) => { if (!controller.signal.aborted) setPreview((res.rows ?? [])[0] ?? null); })
        .catch(() => { if (!controller.signal.aborted) setPreview(null); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [body, organizationId]);

  const change = (patch) => {
    keyRef.current = null;
    setErrors({});
    setForm((prev) => ({ ...prev, ...patch, touched: true }));
  };
  const requestClose = () => { if (form?.touched && (form.value || form.answer)) setLeaving(true); else onClose?.(); };

  const submit = async () => {
    if (saving || !form || !row) return;
    const next = {};
    const valueText = form.value.trim();
    if (!valueText) next.value = "Informe o valor de hoje.";
    else if (moneyInputStatus(valueText, currency) !== "ok") next.value = "Valor inválido.";
    else if (toDecimal(valueText, currency) == null) next.value = "O valor não pode ser negativo.";
    const dateError = checkDateError(form.asOf, { lastCheckedOn: row.last_check?.checked_on, today });
    if (dateError) next.as_of = dateError;
    if (asks && (form.answer === "added" || form.answer === "withdrew")) {
      const amount = toDecimal(form.amount, currency);
      if (amount == null || Number(amount) <= 0) next.flow_amount = form.answer === "withdrew" ? "Informe quanto tirou." : "Informe quanto colocou.";
    }
    if (Object.keys(next).length) { setErrors(next); return; }
    const line = body();
    keyRef.current = keyRef.current ?? newIdempotencyKey();
    setSaving(true);
    setErrors({});
    try {
      const res = await saveChecks(organizationId, { rows: [line] }, { idempotencyKey: keyRef.current });
      keyRef.current = null;
      notifyPortfolioChanged(organizationId, { accountId });
      showPortfolioNotice({
        id: `check:${res.batch_id}`,
        text: voice === "consultant" && clientName ? `Conferência salva na conta de ${clientName}.` : "Conferência salva.",
        undo: res.undo, organizationId, accountId, isMobile, router, arrivePath,
      });
      onSaved?.(res);
      onClose?.();
    } catch (error) {
      const view = investmentErrorView(error, { answer: form.answer, today });
      const field = ["value", "as_of", "flow_amount", "flow_answer"].includes(view.field) ? view.field : "general";
      setErrors({ [field]: view.text ?? GENERIC });
    } finally {
      setSaving(false);
    }
  };

  const subtitle = row ? `${row.name} · ${row.last_check ? `último valor ${fmtMoney(row.last_check.value)} em ${fmtDate(row.last_check.checked_on, today)}` : "primeira conferência"}` : null;
  const warning = (preview?.warnings ?? []).find((w) => w.code === "VALUE_DROP_UNUSUAL") ?? null;
  const dropText = warning && row?.last_check
    ? valueDropText({ value: { amount: toDecimal(form?.value ?? "", currency), currency }, previous: warning.params?.previous ?? row.last_check.value, ratio: warning.params?.ratio, since: row.last_check.checked_on, audience: voice, clientName, today })
    : null;
  const days = row?.last_check ? daysSince(row.last_check.checked_on, form?.asOf ?? today) : null;
  const dateIssue = errors.as_of ?? (row && form ? checkDateError(form.asOf, { lastCheckedOn: row.last_check?.checked_on, today }) : null);

  const footer = (
    <>
      <Btn variant="outGray" size={isMobile ? "xl" : "md"} disabled={saving} onClick={requestClose}>Cancelar</Btn>
      <Btn variant="dark" size={isMobile ? "xl" : "md"} full={isMobile} disabled={saving || load.status !== "ready" || Boolean(dateIssue)} onClick={submit}>{saving ? "Salvando…" : "Salvar"}</Btn>
    </>
  );

  let content;
  if (load.status === "loading") {
    content = <div data-state="loading" style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>{[0, 1, 2].map((i) => <SkelBlock key={i} height={CONTROL_H.lg} radius={RADIUS.control} />)}</div>;
  } else if (load.status === "error") {
    content = (
      <div role="alert" style={{ display: "flex", flexDirection: "column", gap: SPACE[8], alignItems: "flex-start" }}>
        <span style={{ ...TYPE.rowText, color: T.ink }}>Não foi possível carregar esta instituição.</span>
        <button type="button" onClick={read} style={{ ...TYPE.link, color: T.blue, background: "transparent", border: "none", padding: 0, cursor: "pointer" }}>Tentar de novo</button>
      </div>
    );
  } else if (form) {
    content = (
      <>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: SPACE[10] }}>
          <Field label="Valor de hoje" htmlFor="check-value" error={errors.value}>
            <MoneyField id="check-value" value={form.value} currency={currency} isMobile={isMobile} disabled={saving} invalid={Boolean(errors.value || dropText)} placeholder={`${currencyInfo(currency).symbol} —`} onChange={(value) => change({ value })} />
          </Field>
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
            <label htmlFor="check-date" style={labelStyle}>Em que data?</label>
            <div style={{ display: "flex", alignItems: "center", gap: SPACE[8] }}>
              <LocaleDatePicker id="check-date" ariaLabel="Em que data?" value={form.asOf} onChange={(asOf) => change({ asOf })} min={row.last_check?.checked_on} max={today} disabled={saving} variant={isMobile ? "mobile" : "desktop"} popoverMode="expand" />
              {form.asOf === today ? <span style={{ ...TYPE.stateTag, color: T.inkMid, background: T.grayLight, borderRadius: RADIUS.pill, padding: PILL_PAD }}>hoje</span> : null}
            </div>
            {dateIssue ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{dateIssue}</span> : null}
          </div>
        </div>
        {dropText ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{dropText}</div> : null}
        {asks ? (
          <FlowAnswerField
            audience={voice} clientName={clientName} since={row.question_since} answer={form.answer} amount={form.amount} currency={currency}
            prefill={row.prefill} institutionShortName={row.short_name} today={today} isMobile={isMobile} compact={isMobile} disabled={saving}
            invalidAmount={Boolean(errors.flow_amount)} amountError={errors.flow_amount} idPrefix="check-flow"
            onChange={({ answer, amount }) => change({ answer, amount })}
          />
        ) : null}
        {errors.flow_answer ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.flow_answer}</span> : null}
        <div data-rendeu style={{ ...TYPE.support, background: T.bg, color: T.inkMid, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[14]}px`, display: "flex", flexDirection: "column", gap: SPACE[6] }}>
          <span>
            {row.last_check ? `Rendeu${elapsed(days)} (desde ${fmtDate(row.last_check.checked_on, today)}): ` : "Rendeu: "}
            <GainText amount={preview?.gain ?? null} pct={preview?.percent ?? null} size="inline" missing="dash" arrow reason={preview?.reason ?? (row.last_check ? null : { code: "FIRST_CHECK", params: {} })} />
          </span>
          {voice === "consultant" && authorName ? <span>{`Fica no histórico como “conferido em ${fmtDate(form.asOf, today)} · por ${authorName}”.`}</span> : null}
        </div>
        {errors.general ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.general}</div> : null}
        {leaving ? <LeaveConfirm onStay={() => setLeaving(false)} onLeave={() => onClose?.()} /> : null}
      </>
    );
  }

  return (
    <DialogFrame title="Conferir valor" mobileTitle={row ? `Conferir valor · ${row.short_name}` : "Conferir valor"} subtitle={subtitle} ariaLabel="Conferir valor" onClose={requestClose} isMobile={isMobile} mobile="screen" busy={saving} footer={footer}>
      {content}
    </DialogFrame>
  );
}
