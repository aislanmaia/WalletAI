import React, { useEffect, useRef, useState } from "react";
import { MOTION, RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { CollapsibleSection } from "../../../components/primitives.jsx";
import { G, TYPE } from "../../../typography";
import { decideIncomeConversion, getIncomeConversionPreview, undoIncomeConversion } from "../../../../api/incomeConversions";
import { LOAD_ERROR_TEXT, UNDO_FAILED_TEXT, buildEffect, CONVERSION_ERROR_TEXT, convertedNoticeText, isYieldCandidate, isYieldConverted, KEEP_NOTICE_TEXT } from "./conversionModel.js";

/**
 * Convite de conversão em Transações (SPEC-telas B7). Entra na sanfona da linha entre os 6 campos e a fila de botões.
 * O servidor decide quem é candidata (`investment_yield`, R-CV1); aqui só há o texto, as escolhas e as chamadas do E20.
 */

const FIELDS_LEFT = 107; // tokens-ok: recuo da sanfona de produção (coluna da data), o mesmo dos campos e dos botões
const PILL_H = 22; // tokens-ok: CV1, altura da pílula da linha de produção
const ACTION_H = 30; // tokens-ok: CV6, altura do AccButton de produção
const ACTION_WEIGHT = 700; // tokens-ok: CV6, peso do AccButton de produção
const ACTION_FONT = 11.5; // tokens-ok: CV6, corpo do AccButton de produção

/** A margem do convite e do "Desfazer conversão": alinhada aos campos (B7 §2 CV3 / CV-M3 nota). */
const slotMargin = (inline, isMobile) =>
  !inline ? `${SPACE[12]}px ${SPACE[20]}px 0` : isMobile ? `${SPACE[12]}px ${SPACE[12]}px 0` : `${SPACE[12]}px ${SPACE[14]}px 0 ${FIELDS_LEFT}px`;

const reducedMotion = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Quanto o convite leva para recolher (B7 §2 Movimento): a duração do `CollapsibleSection` (220 ms); com movimento reduzido
 * ele só some (0). É um tempo, não um evento: o estado "saindo" nunca depende de `onAnimationEnd` (que jsdom e movimento
 * reduzido não disparam), então o `setTimeout` é quem o limpa.
 */
export const conversionExitMs = () => (reducedMotion() ? 0 : MOTION.duration.d220);

/** Anel de foco só por teclado: 2px `T.blue` (B7 §2 Hover/foco). */
const focusRing = (e) => {
  let visible = true;
  try { visible = e.currentTarget.matches(":focus-visible"); } catch { /* sem :focus-visible: mostra */ }
  if (!visible) return;
  e.currentTarget.style.outline = `2px solid ${T.blue}`;
  e.currentTarget.style.outlineOffset = "2px";
};
const clearRing = (e) => { e.currentTarget.style.outline = ""; e.currentTarget.style.outlineOffset = ""; };

/** CV1 / CV-M1: a etiqueta da linha. "parece rendimento" na oferta; "investimento" na linha já convertida (CV8). */
export function YieldTag({ tx }) {
  const candidate = isYieldCandidate(tx);
  if (!candidate && !isYieldConverted(tx)) return null;
  return (
    <span data-spec={candidate ? "CV1" : "CV8-TAG"}
      style={{ ...G, ...TYPE.captionStrong, whiteSpace: "nowrap", flex: "0 1 auto", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis",
        display: "inline-flex", alignItems: "center", height: PILL_H, padding: `0 ${SPACE[8]}px`, borderRadius: RADIUS.pill,
        background: candidate ? T.blueLight : T.grayLight, color: candidate ? T.blueDeep : T.inkMid }}>
      {candidate ? "parece rendimento" : "investimento"}
    </span>
  );
}

const Button = ({ onClick, disabled, children, primary = false, isMobile, ...rest }) => (
  <button type="button" disabled={disabled} onClick={(e) => { e.stopPropagation(); onClick?.(e); }}
    onFocus={focusRing} onBlur={clearRing}
    onMouseEnter={(e) => { if (!disabled) { if (primary) e.currentTarget.style.background = T.surfaceHov; else e.currentTarget.style.color = T.blue; } }}
    onMouseLeave={(e) => { e.currentTarget.style.background = primary ? T.surface : "transparent"; e.currentTarget.style.color = T.blueDeep; }}
    style={{ ...G, height: isMobile ? TOUCH_TARGET : ACTION_H, padding: `0 ${SPACE[12]}px`, borderRadius: RADIUS.option, fontSize: ACTION_FONT, fontWeight: ACTION_WEIGHT,
      display: "inline-flex", alignItems: "center", justifyContent: "center", whiteSpace: "nowrap", color: T.blueDeep,
      width: isMobile ? "100%" : undefined, textDecoration: "none",
      background: primary ? T.surface : "transparent", border: primary ? `1px solid ${T.border}` : "1px solid transparent",
      cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.6 : 1 }}
    {...rest}>
    {children}
  </button>
);

const wireStatus = (error) => error?.response?.status ?? null;

/**
 * `onDecided({ decision, reviewId, text })`: a escrita deu certo (a página mostra o aviso com Desfazer e refaz a lista).
 * `onStale()`: 409, a oferta já foi decidida em outra aba ou pela consultora (a página refaz a lista).
 */
export function ConversionInvite({ tx, organizationId, isMobile = false, inline = true, onDecided, onExited, onStale }) {
  const candidate = isYieldCandidate(tx);
  // A identidade da oferta, nunca a do objeto: a lista recarregada traz um objeto novo para a MESMA oferta (revisão #523, 2 e 3).
  const offerKey = `${organizationId}:${tx?.id}:${tx?.investmentYield?.status}:${tx?.investmentYield?.review_id ?? ""}`;
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(false);
  const [gone, setGone] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const alive = useRef(true);
  const exitTimer = useRef(null);
  // Ofertas que o servidor já disse vencidas (409): não se pergunta nem se avisa de novo enquanto a lista ainda as mostrar.
  const staleOffers = useRef(new Set());
  useEffect(() => { alive.current = true; return () => { alive.current = false; clearTimeout(exitTimer.current); }; }, []);

  // Só uma OFERTA diferente leva o convite ao começo; uma recarga da mesma oferta não zera o "gravando".
  useEffect(() => { setGone(staleOffers.current.has(offerKey)); setLeaving(false); setBusy(null); setError(false); setLoadFailed(false); }, [offerKey]);

  const markStale = () => { staleOffers.current.add(offerKey); setGone(true); onStale?.(); };

  // O efeito vem do servidor antes do botão (R-CV2); a prévia antiga fica enquanto a nova chega.
  useEffect(() => {
    if (!candidate || !organizationId || staleOffers.current.has(offerKey)) return undefined;
    const controller = new AbortController();
    getIncomeConversionPreview(organizationId, tx.id, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) { setPreview(data); setLoadFailed(false); } })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (wireStatus(e) === 409) markStale();
        // A SPEC (B7 §5) não define a falha do preview que não seja 409. Decisão do orquestrador (rodada 3): uma linha curta
        // no lugar do convite, com "Tentar de novo"; a Receita segue como está.
        else setLoadFailed(true);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidate, offerKey, attempt]);

  if (!candidate || gone) return null;
  if (!preview && loadFailed) {
    return (
      <div role="alert" data-spec="CV3-LOAD-ERROR"
        style={{ ...G, ...TYPE.support, color: T.redDeep, margin: slotMargin(inline, isMobile), display: "flex", flexWrap: "wrap", alignItems: "center", gap: SPACE[8] }}>
        <span>{LOAD_ERROR_TEXT}</span>
        <Button primary isMobile={isMobile} onClick={() => { setLoadFailed(false); setAttempt((n) => n + 1); }}>Tentar de novo</Button>
      </div>
    );
  }
  if (!preview) return null;
  const effect = buildEffect(preview, tx.paidOn ?? tx.dateIsoForEdit);

  const decide = async (decision) => {
    if (busy) return;
    setBusy(decision);
    setError(false);
    try {
      const done = await decideIncomeConversion(organizationId, tx.id, decision);
      if (!alive.current) return;
      const result = { decision, reviewId: done.review_id, organizationId, text: decision === "convert" ? convertedNoticeText(preview.institution_name, preview.income_month) : KEEP_NOTICE_TEXT };
      const exit = conversionExitMs();
      if (exit === 0) { setGone(true); onExited?.(result); }
      else {
        setLeaving(true);
        exitTimer.current = setTimeout(() => { if (alive.current) { setGone(true); onExited?.(result); } }, exit);
      }
      onDecided?.(result);
    } catch (e) {
      if (!alive.current) return;
      setBusy(null);
      if (wireStatus(e) === 409) markStale(); else setError(true);
    }
  };

  const strong = (parts) => (parts ? <>{parts[0]}<b style={TYPE.supportStrong}>{parts[1]}</b></> : null);
  return (
    <CollapsibleSection open={!leaving}>
    <div role="note" aria-label="Convite para converter em rendimento" data-spec="CV3"
      style={{ ...G, ...TYPE.support, color: T.blueDeep, background: T.blueLight, borderRadius: RADIUS.control,
        padding: `${SPACE[12]}px ${SPACE[14]}px`, boxSizing: "border-box",
        margin: slotMargin(inline, isMobile),
        ...(isMobile ? { display: "flex", flexDirection: "column", gap: SPACE[8] } : { display: "grid", gridTemplateColumns: "1.25fr 1fr auto", gap: SPACE[20], alignItems: "center" }) }}>
      <div>
        <b style={TYPE.supportStrong}>Este valor parece ser o quanto seu dinheiro rendeu em {preview.institution_name}, e não uma renda nova.</b>
        <div>Quer contar como rendimento do investimento?</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2] }}>
        <div>{strong(effect.parts.income)}</div>
        {effect.parts.gain && <div>{strong(effect.parts.gain)}</div>}
        {effect.parts.value && <div>{strong(effect.parts.value)}</div>}
      </div>
      <div style={isMobile ? { display: "flex", flexDirection: "column", gap: SPACE[6] } : { display: "flex", gap: SPACE[8], alignItems: "center" }}>
        <Button primary isMobile={isMobile} disabled={busy != null} onClick={() => decide("convert")}>
          {busy === "convert" ? "…" : "Contar como rendimento"}
        </Button>
        <Button isMobile={isMobile} disabled={busy != null} onClick={() => decide("keep")}>
          {busy === "keep" ? "…" : "Deixar como receita"}
        </Button>
      </div>
      {error && (
        <div role="alert" style={{ color: T.redDeep, ...(isMobile ? null : { gridColumn: "1 / -1" }) }}>{CONVERSION_ERROR_TEXT}</div>
      )}
    </div>
    </CollapsibleSection>
  );
}

/**
 * CV8: na sanfona da linha convertida, o "Desfazer conversão" ocupa o lugar do convite (E20c, pelo `review_id` da linha).
 * `onUndone()` só depois do 200: a página refaz a lista e o convite volta.
 */
export function ConvertedUndo({ tx, organizationId, isMobile = false, inline = true, onUndone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const reviewId = tx?.investmentYield?.review_id ?? null;
  if (!isYieldConverted(tx) || !reviewId) return null;
  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      await undoIncomeConversion(organizationId, reviewId);
      onUndone?.();
    } catch (e) {
      // 404 REVIEW_NOT_FOUND / 409: a conversão já não existe (desfeita em outra aba ou pela consultora). A lista é que está velha.
      if ([404, 409].includes(wireStatus(e))) onUndone?.();
      else setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div data-spec="CV8-UNDO"
      style={{ ...G, ...TYPE.support, margin: slotMargin(inline, isMobile),
        display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", gap: SPACE[8] }}>
      <Button primary isMobile={isMobile} disabled={busy} onClick={run}>{busy ? "…" : "Desfazer conversão"}</Button>
      {error && <div role="alert" style={{ color: T.redDeep }}>{UNDO_FAILED_TEXT}</div>}
    </div>
  );
}

/**
 * A ligação do convite ao aviso com Desfazer que a página de Transações já tem (`UndoToast`, estado `undoToast`).
 * - `onDecided` põe o aviso (CV10 / "Convite dispensado.") e refaz a lista: os totais vêm do servidor, nunca recalculados aqui.
 * - `undo(toast)` chama o E20c e refaz a lista; se falhar, o aviso fica com a frase de erro e o Desfazer tenta de novo.
 * - Troca de organização: o aviso sai (molde `useClearDebtNoticeOnOrganizationChange`), porque o Desfazer é da anterior.
 */
export function useConversionNotice({ organizationId, setUndoToast, reload }) {
  const previous = useRef(organizationId);
  // A organização de AGORA: o que termina depois da troca é da anterior e não pode reabrir aviso nem recarregar a lista nova.
  const current = useRef(organizationId);
  current.current = organizationId;
  useEffect(() => {
    if (previous.current !== organizationId) setUndoToast((t) => (t?.conversion ? null : t));
    previous.current = organizationId;
  }, [organizationId, setUndoToast]);

  const onDecided = ({ reviewId, text, organizationId: org = organizationId }) => {
    if (org !== current.current) return;
    setUndoToast({ id: `conversion:${reviewId}`, label: text, nota: null, conversion: { reviewId, organizationId: org, text } });
    reload?.();
  };
  const undo = async (toast) => {
    const { reviewId, organizationId: org, text } = toast.conversion;
    setUndoToast(null);
    try {
      await undoIncomeConversion(org, reviewId);
      if (org === current.current) reload?.();
    } catch {
      if (org !== current.current) return;
      setUndoToast({ id: `conversion:${reviewId}:failed`, label: UNDO_FAILED_TEXT, nota: null, conversion: { reviewId, organizationId: org, text } });
    }
  };
  return { onDecided, undo, onStale: () => reload?.(), onUndone: () => reload?.() };
}
