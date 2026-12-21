import React, { useCallback, useLayoutEffect, useRef } from "react";

import { Btn } from "../../../components/primitives.jsx";
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { moneyInputStatus, parseMoneyInputFor, moneyInputPlaceholder } from "../../../money/moneyInput.js";
import { MoneyInput } from "../../../money/MoneyInput.jsx";
import { maskMoneyText } from "../../../money/moneyMask.js";
import { CONTROL_H, RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { TYPE } from "../../../typography";
import { replayUndo } from "../../../../api/debts";
import { ActionDialogShell } from "../../cardDetail/actions/PaidEffectDialog.jsx";
import { afterWrite, useAction } from "../../cards/model/hooks/useUndoNotice.js";
import { notifyDebtChanged } from "../model/hooks/debtInvalidation.js";
import { errorMessage } from "../model/debtMessages.js";
import { ABSENT } from "../model/debtFormat.js";

/** Chave de idempotência de UMA intenção (uma janela aberta); repetir o clique reenvia a mesma chave. */
export const newIdempotencyKey = () => (globalThis.crypto?.randomUUID?.() ?? `k${Date.now()}${Math.random().toString(16).slice(2)}`).replace(/[^A-Za-z0-9._:-]/g, "");
export const useIdempotencyKey = () => {
  const ref = useRef(null);
  if (ref.current == null) ref.current = newIdempotencyKey();
  return ref.current;
};

/** Texto digitado → string decimal do fio na moeda (“10.000,00” → “10000.00”); `null` se vazio ou inválido. */
export function moneyWire(text, currency) {
  if (moneyInputStatus(text, currency) !== "ok") return null;
  const n = parseMoneyInputFor(text, currency);
  if (n == null || !Number.isFinite(n)) return null;
  return n.toFixed(currencyInfo(currency).decimalPlaces ?? 2);
}

/**
 * String decimal do fio (“50139.01”) → texto de campo de dinheiro, como o app escreve dinheiro (“50.139,01”): as duas
 * convenções de moeda leem esse texto igual, e a máscara o reescreve na convenção da moeda (“50,139.01” em US$).
 */
export function moneyInputText(amount, currency) {
  const decimals = currencyInfo(currency).decimalPlaces ?? 2;
  const [int, frac = ""] = String(amount ?? "").trim().split(".");
  if (!/^-?\d+$/.test(int) || !/^\d*$/.test(frac)) return "";
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const text = decimals > 0 ? `${grouped},${frac.padEnd(decimals, "0").slice(0, decimals)}` : grouped;
  return maskMoneyText(text, currency, { allowNegative: true }) ?? text;
}

/** Placeholder “vazio” de dinheiro na moeda da dívida (“R$ —”, “US$ —”): o símbolo vem do registro, nunca fixo. */
export const moneyBlankPlaceholder = (currency) => `${currencyInfo(currency || "BRL").symbol} —`;

/** Número de centavos de um `{amount}`/string decimal (sem ponto flutuante). */
export const centsOf = (m) => {
  const raw = m && typeof m === "object" ? m.amount : m;
  const mm = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(raw ?? "").trim());
  if (!mm) return null;
  const c = Number(mm[2]) * 100 + Number((mm[3] ?? "").padEnd(2, "0"));
  return mm[1] ? -c : c;
};
export const wireFromCents = (c) => `${c < 0 ? "-" : ""}${Math.floor(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, "0")}`;

export const fieldStyle = (isMobile) => ({ ...TYPE.input, boxSizing: "border-box", width: "100%", height: isMobile ? CONTROL_H.xl : CONTROL_H.lg, padding: `0 ${SPACE[12]}px`, borderRadius: isMobile ? RADIUS.chip : RADIUS.control, border: `1px solid ${T.border}`, background: T.surface, color: T.ink });

export function Field({ label, hint = null, children, dataSpec }) {
  return (
    <label data-spec={dataSpec} style={{ display: "flex", flexDirection: "column", gap: SPACE[6], ...TYPE.link, color: T.ink }}>
      {label}
      {children}
      {hint ? <span style={{ ...TYPE.rowMeta, color: T.inkGhost, fontWeight: TYPE.rowMeta.fontWeight }}>{hint}</span> : null}
    </label>
  );
}

export function MoneyField({ label, value, onChange, currency, isMobile, disabled, hint, placeholder, ariaLabel = label, dataSpec }) {
  return (
    <Field label={label} hint={hint} dataSpec={dataSpec}>
      <MoneyInput aria-label={ariaLabel} disabled={disabled} value={value} currency={currency} placeholder={placeholder ?? moneyInputPlaceholder(currency)} style={fieldStyle(isMobile)}
        onValueChange={onChange} />
    </Field>
  );
}

export const Note = ({ children, tone = "grey", style, ...rest }) => (
  <div {...rest} style={{ ...TYPE.support, color: tone === "amber" ? T.amberInk : tone === "blue" ? T.inkMid : T.inkMid, background: tone === "amber" ? T.amberLight : tone === "blue" ? T.blueLight : T.bg, borderRadius: RADIUS.panel, padding: `${SPACE[10]}px ${SPACE[14]}px`, display: "flex", flexDirection: "column", gap: SPACE[4], ...style }}>{children}</div>
);

/** Mensagem de erro da janela (`TYPE.note` `T.redDeep`), com o botão de ação do código quando houver (Quitar, Simular, Marcar só a parcela). */
export function ErrorLine({ error, onAction }) {
  if (!error?.text) return null;
  return (
    <div role="alert" style={{ display: "flex", flexDirection: "column", gap: SPACE[6], alignItems: "flex-start", ...TYPE.note, color: T.redDeep }}>
      <span>{error.text}</span>
      {error.action && error.action.kind !== "retry" ? <Btn variant="outGray" small onClick={() => onAction?.(error.action)}>{error.action.label}</Btn> : null}
    </div>
  );
}

/** Rodapé: “Cancelar” (computador) + ação principal. No celular só a ação, larga. */
export function DialogFooter({ isMobile, busy, onCancel, confirmLabel, busyLabel = "Salvando…", disabled, onConfirm, tone = "dark", cancelLabel = "Cancelar", dataSpec, keepCancelOnMobile = false }) {
  return (
    <div data-spec={dataSpec} style={{ display: "flex", flexDirection: isMobile ? "column" : "row", justifyContent: "flex-end", gap: SPACE[8] }}>
      {isMobile ? null : <Btn variant="outGray" size="lg" disabled={busy} onClick={onCancel}>{cancelLabel}</Btn>}
      <Btn variant={tone === "red" ? "outRed" : "dark"} size={isMobile ? "xl" : "lg"} full={isMobile} disabled={disabled || busy} onClick={onConfirm}>{busy ? busyLabel : confirmLabel}</Btn>
      {isMobile && keepCancelOnMobile ? <Btn variant="outGray" size="xl" full disabled={busy} onClick={onCancel}>{cancelLabel}</Btn> : null}
    </div>
  );
}

/** Casca B6: título, subtítulo “{nome} · {credor}” (no computador; no celular a folha mostra o dela). */
export function ActionShell({ title, subtitle, isMobile, wide = false, busy, onClose, children, dataSpec, titleSpec }) {
  // A casca compartilhada não aceita atributos: o id da linha “Título” (A1, A30, A60, A71) vai no <h2> e o da linha “Janela”
  // (A39, A50, A55) no próprio diálogo/folha, os dois elementos com caixa.
  const marker = useRef(null);
  useLayoutEffect(() => {
    const dialog = marker.current?.closest('[role="dialog"]');
    const heading = dialog?.querySelector("h2");
    const undo = [];
    if (dialog && dataSpec) { dialog.setAttribute("data-spec", dataSpec); undo.push(() => dialog.removeAttribute("data-spec")); }
    if (heading && titleSpec) { heading.setAttribute("data-spec", titleSpec); undo.push(() => heading.removeAttribute("data-spec")); }
    return () => undo.forEach((f) => f());
  }, [dataSpec, titleSpec, title]);
  return (
    <ActionDialogShell title={title} subtitle={subtitle} isMobile={isMobile} wide={wide} busy={busy} onClose={onClose}>
      <div ref={marker} style={{ display: "contents" }}>
        {isMobile || !subtitle ? null : <div style={{ ...TYPE.support, color: T.inkGhost, marginTop: -SPACE[8] }}>{subtitle}</div>}
        {children}
      </div>
    </ActionDialogShell>
  );
}

/** Vencimento seguinte ao da data do extra (A9): a 1ª parcela aberta do cronograma depois dela. */
export function nextDueAfter(schedule, date, fallback = null) {
  const row = (schedule?.rows ?? []).find((r) => r.kind !== "paid_before_group" && r.due_date > date && !["paid", "settled", "paid_before_fincla"].includes(r.status));
  return row?.due_date ?? fallback;
}

export const debtSubtitle = (debt) => [debt.name, debt.counterparty_name].filter(Boolean).join(" · ");

/**
 * Escritas de dívida (A4, R-G13): o botão fica em espera, o erro vira texto de C-Erros, e o sucesso esquece a memória da
 * organização, recarrega os blocos e abre o aviso com “Desfazer” = o `undo{method,path,body}` da resposta, reenviado como veio.
 */
export function useDebtWriter({ organizationId, debt, notices }) {
  const action = useAction();
  const run = useCallback(async ({ task, notice, spec, noticeFor, arrive = null, refresh = null, ctx = {} }) => {
    notices.leave("mutation-started");
    const result = await action.run(task, (e) => errorMessage(e, { currency: debt?.currency, calculationStatus: debt?.calculation?.status, ...ctx }));
    if (!result.ok) {
      // `reload: true` (a dívida mudou, a oferta mudou, a conta ficou indisponível): refaz o detalhe (E2) e o que a janela mostra.
      if (result.message?.reload) afterWrite(organizationId, [() => notifyDebtChanged(organizationId, debt?.id), refresh]);
      return result;
    }
    afterWrite(organizationId, [() => notifyDebtChanged(organizationId, debt?.id)]);
    const undo = result.value?.undo;
    const text = typeof notice === "function" ? notice(result.value) : notice;
    notices.notify({
      id: `debt:${debt?.id}:${Date.now()}`,
      text: text ?? noticeFor,
      spec: typeof spec === "function" ? spec(result.value) : spec,
      debtId: debt?.id,
      undo: undo ?? null,
      arrive,
    });
    return result;
  }, [action.run, organizationId, debt?.id, debt?.currency, debt?.calculation?.status, notices]);
  return { run, pending: action.pending, error: action.error };
}

export { ABSENT };
