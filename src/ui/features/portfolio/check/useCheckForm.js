import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { newIdempotencyKey } from "../../../../api/idempotency";
import { previewChecks, saveChecks } from "../../../../api/portfolio";
import { investmentErrorView } from "../shared/portfolioNotice.jsx";
import { DEBOUNCE_MS, batchSummary, defaultLine, isDirty, lineIssues, previewRow, saveButtonLabel, saveRow } from "./checkModel.js";

const NO_ROWS = Object.freeze([]);
export const SAVE_FAILED_TEXT = "Não foi possível salvar as conferências. Nada foi gravado. Tente de novo.";
// Rascunho de texto (a confirmar com o Owner): são os dois textos novos desta tela.
export const NO_RESPONSE_TEXT = "Não deu para confirmar se salvou. Tente de novo.";
export const IN_FLIGHT_TEXT = "Ainda salvando. Aguarde um instante.";
// Os mesmos textos que o aviso da Carteira dá aos 409 do E14 (`portfolioNotice.jsx`, que não é exportado).
const REFUSED_TEXT = Object.freeze({
  NEWER_CHECK_EXISTS: "Desfaça primeiro a conferência mais recente desta instituição.",
  FLOW_COVERED_BY_CHECK: "Esta movimentação já entrou numa conferência. Desfaça a conferência primeiro.",
});
export const CONFLICT_TEXT = "Esta instituição foi conferida agora há pouco. Atualizamos os valores; confira e salve de novo.";

/** O índice da linha enviada de que o 422 fala: `params.row` ou o `rows[i]` do nome do campo. */
function rowIndexOf(params) {
  if (Number.isInteger(params?.row)) return params.row;
  const m = typeof params?.field === "string" ? /rows\[(\d+)\]/.exec(params.field) : null;
  return m ? Number(m[1]) : null;
}

/** Erro do salvar → `{ general, rows: { [account_id]: texto } }` (A8; 409 = alguém conferiu antes). */
export function saveErrorView(error, sent, today) {
  const status = error?.response?.status ?? null;
  const detail = error?.response?.data?.detail ?? null;
  if (status == null) return { general: NO_RESPONSE_TEXT, rows: {} };
  if (status === 409) {
    const code = detail?.error ?? null;
    if (code === "IDEMPOTENCY_KEY_IN_FLIGHT") return { general: IN_FLIGHT_TEXT, rows: {} };
    if (REFUSED_TEXT[code]) return { general: REFUSED_TEXT[code], rows: {} };
    return { general: CONFLICT_TEXT, rows: {}, conflict: true };
  }
  if (status === 422 && detail?.error) {
    const index = rowIndexOf(detail.params);
    const target = index != null ? sent[index] : null;
    const view = investmentErrorView(error, { answer: target?.flow_answer ?? null, today });
    if (view.text && view.code !== "EXCESS_ANSWER_REQUIRED" && target) return { general: null, rows: { [target.account_id]: view.text } };
    if (view.text && view.code !== "EXCESS_ANSWER_REQUIRED" && view.code) return { general: view.text, rows: {} };
  }
  return { general: SAVE_FAILED_TEXT, rows: {} };
}

/**
 * O formulário do lote (B8 lote). `draft` = E11 (`null` enquanto carrega); `today` = dia da organização.
 * - A prévia (E12) é pedida com debounce e é guardada junto da chave do corpo que a pediu: valor novo na tela nunca
 *   aparece ao lado de uma prévia antiga, e “Salvar” espera a prévia do corpo atual.
 * - Linha sem valor nunca vira 0,00; só as linhas que o servidor diz completas são gravadas (R-CF9).
 * - Salvar de novo depois de um erro reusa a mesma `Idempotency-Key` enquanto o corpo for o mesmo.
 */
export function useCheckForm({ organizationId, draft, today }) {
  const rows = draft?.rows ?? NO_ROWS;
  const [edits, setEdits] = useState({});
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [previewState, setPreviewState] = useState({ key: null, data: null, failed: false });
  const keyRef = useRef(null);
  const aliveRef = useRef(true);
  const todayRef = useRef(today);
  todayRef.current = today;
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  const lines = useMemo(() => rows.map((row) => edits[row.account_id] ?? defaultLine(row)), [rows, edits]);
  const lineOf = useCallback((row) => edits[row.account_id] ?? defaultLine(row), [edits]);

  const bodies = useMemo(() => rows.map((row, i) => previewRow(row, lines[i], today)), [rows, lines, today]);
  // Cada leitura do rascunho (revisita, 409, resposta de mês passado) é uma identidade nova: prévia de antes não vale.
  const draftVersion = useRef({ draft: null, n: 0 });
  if (draftVersion.current.draft !== draft) draftVersion.current = { draft, n: draftVersion.current.n + 1 };
  const bodyKey = `${draftVersion.current.n}:${JSON.stringify(bodies)}`;
  const hasValues = bodies.some((b) => b.value != null);

  useEffect(() => {
    if (!hasValues || !organizationId) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewChecks(organizationId, { rows: bodies }, { signal: controller.signal })
        .then((data) => { if (!controller.signal.aborted) setPreviewState({ key: bodyKey, data, failed: false }); })
        .catch(() => { if (!controller.signal.aborted) setPreviewState({ key: bodyKey, data: null, failed: true }); });
    }, DEBOUNCE_MS);
    return () => { clearTimeout(timer); controller.abort(); };
    // `bodies` muda junto de `bodyKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bodyKey, hasValues, organizationId]);

  const fresh = previewState.key === bodyKey;
  const preview = hasValues && fresh ? previewState.data : null;
  const previewFailed = hasValues && fresh && previewState.failed;
  const previewPending = hasValues && !fresh;

  const summary = useMemo(() => batchSummary({ preview, rows, hasValues }), [preview, rows, hasValues]);

  const previewOf = useCallback((row) => (preview?.rows ?? []).find((r) => r.account_id === row.account_id) ?? null, [preview]);

  // As linhas a gravar: as completas do servidor; com a prévia fora do ar, as que têm valor (o servidor valida).
  const toSave = useMemo(() => {
    const complete = preview ? new Set(preview.rows.filter((r) => r.complete).map((r) => r.account_id)) : null;
    return rows.filter((row, i) => (complete ? complete.has(row.account_id) : true) && saveRow(row, lines[i], today) != null);
  }, [rows, lines, preview, today]);

  const count = preview ? preview.complete_count : previewFailed ? toSave.length : null;
  const ready = hasValues && (Boolean(preview) || previewFailed);
  const issues = useMemo(() => {
    const map = {};
    rows.forEach((row, i) => { const found = lineIssues(row, lines[i]); if (Object.keys(found).length) map[row.account_id] = found; });
    return map;
  }, [rows, lines]);
  // Com algo por corrigir o botão fica ligado: tentar salvar é como a pessoa descobre o que falta (§6). Sem nada digitado, desligado (R-CF9).
  const canSave = !saving && (Object.keys(issues).length > 0 || (ready && toSave.length > 0));
  const issuesFor = useCallback((row) => ({ ...(attempted ? issues[row.account_id] : null), ...(saveError?.rows?.[row.account_id] ? { server: saveError.rows[row.account_id] } : null) }), [attempted, issues, saveError]);

  const setLine = useCallback((row, patch) => {
    setSaveError(null);
    setEdits((prev) => ({ ...prev, [row.account_id]: { ...(prev[row.account_id] ?? defaultLine(row)), ...patch } }));
  }, []);

  const submit = useCallback(async () => {
    if (saving) return { ok: false };
    if (Object.keys(issues).length) { setAttempted(true); return { ok: false, invalid: true }; }
    if (!ready || toSave.length === 0) return { ok: false };
    const sent = toSave.map((row) => saveRow(row, lineOf(row), todayRef.current));
    const body = { rows: sent };
    const serialized = JSON.stringify(body);
    if (!keyRef.current || keyRef.current.body !== serialized) keyRef.current = { key: newIdempotencyKey(), body: serialized };
    setSaving(true);
    setSaveError(null);
    try {
      const response = await saveChecks(organizationId, body, { idempotencyKey: keyRef.current.key });
      keyRef.current = null;
      return { ok: true, response, count: response?.saved_count ?? sent.length, alive: aliveRef.current };
    } catch (error) {
      const view = saveErrorView(error, sent, todayRef.current);
      if (aliveRef.current) setSaveError(view);
      return { ok: false, error: view };
    } finally {
      if (aliveRef.current) setSaving(false);
    }
  }, [saving, issues, ready, toSave, lineOf, organizationId]);

  const dirty = useMemo(() => isDirty(rows, edits), [rows, edits]);

  return {
    rows, lines, setLine, preview, previewOf, previewPending, previewFailed, summary, count,
    saveLabel: saveButtonLabel(count), canSave, saving, submit, issuesFor, attempted, saveError, dirty,
  };
}
