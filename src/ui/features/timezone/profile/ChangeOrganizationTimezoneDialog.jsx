import { ArrowRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Btn } from "../../../components/primitives.jsx";
import { useMinuteClock } from "../../../time/useMinuteClock.js";
import { useIsNarrow } from "../../../useIsNarrow.js";
import { RADIUS, SIZE, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { describeTimezoneChange } from "./organizationTimezoneEffects.js";

// SPEC-telas §2.3 "Janela" (título, par de cartões, efeitos, botões) e §5 "Janela troca".
// data-spec: 2.3.4 janela, 2.3.5 par de cartões, 2.3.6 lista de efeitos, 2.3.7 botões.

export const DIALOG_TITLE = "Trocar fuso da organização";

/** §5 "Janela troca": o texto de cada tipo de erro (`kind` de `classifyTimezoneError`). */
export const CHANGE_ERROR_COPY = Object.freeze({
  forbidden: "Só a dona da organização pode trocar o fuso.",
  conflict: "O fuso da organização mudou em outro aparelho. Confira e tente de novo.",
  invalid: "Esse fuso não é aceito. Escolha outro da lista.",
  unavailable: "Não foi possível trocar o fuso agora. Tente de novo.",
});

const LABEL = { ...TYPE.tableHead, letterSpacing: "0.07em", color: T.inkLight }; // tokens-ok: rótulo 11/700 maiúsculas (= rótulo de "Moeda base")

/**
 * Casco das janelas de fuso do Perfil: no computador, a janela central de 500 (molde `PaidEffectDialog`: `SIZE.dialog`,
 * `RADIUS.modal`, véu `T.scrim`, sombra `T.drawer`, Esc e véu fecham, exceto em voo); no celular, `BottomSheet`.
 * Nunca `ModalShell` (SPEC §1).
 */
/** A janela do topo: a última `aria-modal` do documento (o seletor aberto por cima é portalizado depois). */
const isTopmost = (root) => {
  const modals = document.querySelectorAll('[aria-modal="true"]');
  return modals.length === 0 || modals[modals.length - 1] === root;
};
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Prende o Tab e trata o Esc só enquanto esta janela é a do topo: com o seletor aberto por cima, ele manda
 * (Esc fecha só o seletor, Tab fica nele). Devolve o foco a quem abriu ao desmontar.
 */
function useTopmostDialog(ref, { onClose, busy, enabled }) {
  const latest = useRef({ onClose, busy });
  latest.current = { onClose, busy };
  useEffect(() => {
    if (!enabled) return undefined;
    const opener = document.activeElement;
    const onKey = (event) => {
      const root = ref.current;
      if (!root || !isTopmost(root)) return;
      if (event.key === "Escape") {
        if (!latest.current.busy) latest.current.onClose?.();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && active === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
      else if (!root.contains(active)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      if (opener && document.contains(opener) && typeof opener.focus === "function") opener.focus();
    };
  }, [ref, enabled]);
}

// Celular: a folha `native` já recua 20 px dos lados (conteúdo a 20 do canto, como a prancha); por isso o corpo não soma outro recuo.
export function TimezoneDialogShell({ title, isMobile = false, busy = false, onClose, dataSpec, gap = SPACE[16], phonePadding = `${SPACE[8]}px ${SPACE[20]}px ${SPACE[24]}px`, children }) {
  const ref = useRef(null);
  useTopmostDialog(ref, { onClose, busy, enabled: true });

  if (isMobile) {
    // Folha própria (a `BottomSheet` não deixa montar o cabeçalho da prancha: título à esquerda 17/700, ✕ de 44×44, linha embaixo).
    // Esc, Tab e foco seguem a regra da janela do topo (`useTopmostDialog`): com o seletor empilhado, a folha de baixo não reage.
    return createPortal(
      <div onClick={() => { if (!busy) onClose?.(); }} style={{ position: "fixed", inset: 0, zIndex: 400, background: T.scrim, display: "flex", alignItems: "flex-end" }}>
        <div ref={ref} data-spec={dataSpec} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onClick={(event) => event.stopPropagation()}
          style={{ background: T.surface, boxShadow: T.sheet, borderRadius: RADIUS.sheet, width: "100%", maxHeight: "85dvh", boxSizing: "border-box", display: "flex", flexDirection: "column", outline: "none", animation: "finclaSheetIn 0.5s cubic-bezier(0.32,0.72,0,1) backwards" }}> {/* tokens-ok: a entrada da folha é a da `BottomSheet` (mesma animação global) */}
          <div aria-hidden="true" style={{ display: "flex", justifyContent: "center", paddingTop: SPACE[10] }}>
            <div style={{ width: 36, height: 4, borderRadius: RADIUS.pill, background: T.borderHov }} /> {/* tokens-ok: alça 36×4 (SPEC §2.2) */}
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: `${SPACE[4]}px ${SPACE[8]}px ${SPACE[4]}px ${SPACE[20]}px`, borderBottom: `1px solid ${T.border}` }}>
            <h2 style={{ ...TYPE.sheetTitle, fontWeight: 700, margin: 0, color: T.ink }}>{title}</h2> {/* tokens-ok: título 17/700 da prancha (SPEC §2 "Valores sem token") */}
            <button type="button" aria-label="Fechar" disabled={busy} onClick={() => onClose?.()}
              style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, border: "none", background: "none", cursor: busy ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
              <X size={20} strokeWidth={1.8} color={T.inkMid} aria-hidden="true" />
            </button>
          </div>
          <div style={{ overflowY: "auto", minHeight: 0, overscrollBehavior: "contain" }}>
            <div data-testid="timezone-sheet-body" style={{ display: "flex", flexDirection: "column", gap, padding: phonePadding, paddingBottom: `calc(${SPACE[24]}px + env(safe-area-inset-bottom, 0px))` }}>{children}</div>
          </div>
        </div>
      </div>,
      document.body,
    );
  }
  return createPortal(
    <div onClick={() => { if (!busy) onClose?.(); }} style={{ position: "fixed", inset: 0, zIndex: 400, background: T.scrim, display: "flex", alignItems: "center", justifyContent: "center", padding: SPACE[16] }}>
      <div ref={ref} data-spec={dataSpec} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onClick={(event) => event.stopPropagation()}
        style={{ background: T.surface, border: `1px solid ${T.border}`, boxShadow: T.drawer, borderRadius: RADIUS.modal, width: SIZE.dialog, maxWidth: "100%", maxHeight: "100%", overflowY: "auto", boxSizing: "border-box", display: "flex", flexDirection: "column", outline: "none" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: `${SPACE[12]}px ${SPACE[12]}px ${SPACE[12]}px ${SPACE[24]}px`, borderBottom: `1px solid ${T.border}` }}>
          <h2 style={{ ...TYPE.drawerTitle, margin: 0, color: T.ink }}>{title}</h2>
          <button type="button" aria-label="Fechar" disabled={busy} onClick={() => onClose?.()}
            style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, border: "none", background: "none", cursor: busy ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: RADIUS.control }}>
            <X size={20} strokeWidth={1.8} color={T.inkMid} aria-hidden="true" />
          </button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap, padding: `${SPACE[20]}px ${SPACE[24]}px ${SPACE[24]}px` }}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}

function ZoneCard({ label, card, next = false }) {
  return (
    <div style={{ boxSizing: "border-box", border: `${next ? 2 : 1}px solid ${next ? T.ink : T.border}`, borderRadius: RADIUS.chip, padding: next ? "11px 13px" : `${SPACE[12]}px ${SPACE[14]}px`, minWidth: 0 }}> {/* tokens-ok: "Novo" borda 2 e pad 11 13 (SPEC §2.3) */}
      <div style={LABEL}>{label}</div>
      <div style={{ ...TYPE.cardTitleMobile, color: T.ink }}>{card.name}</div>
      <div style={{ ...TYPE.support, color: T.inkMid }}>{card.line}</div>
    </div>
  );
}

/**
 * A janela de troca do fuso da organização (F-C2). `onConfirm()` faz o pedido e devolve `{ok}` ou `{ok:false, kind}`;
 * sucesso e `stale` quem fecha é o pai. O erro fica na janela, acima dos botões, que seguem ativos (§5).
 */
export function ChangeOrganizationTimezoneDialog({ currentZone, newZone, isMobile = false, onConfirm, onClose }) {
  const now = useMinuteClock();
  const stacked = useIsNarrow(379) && isMobile; // tokens-ok: 379 = 340 px úteis - 1 + 2 × SPACE[20] de margem da folha (SPEC §2.3)
  const [busy, setBusy] = useState(false);
  const [errorKind, setErrorKind] = useState(null);
  const cancelRef = useRef(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  // Foco inicial em "Cancelar" (§6). Depois do foco que a folha/janela dá ao abrir: por isso o adiamento.
  useEffect(() => {
    const timer = setTimeout(() => cancelRef.current?.focus({ preventScroll: true }), 0);
    return () => clearTimeout(timer);
  }, []);

  const change = describeTimezoneChange({ currentZone, newZone, now });

  const confirm = async () => {
    setBusy(true);
    setErrorKind(null);
    const result = await onConfirm();
    if (!mounted.current) return;
    setBusy(false);
    if (!result?.ok && result?.kind && result.kind !== "stale") setErrorKind(result.kind);
  };

  return (
    <TimezoneDialogShell title={DIALOG_TITLE} isMobile={isMobile} busy={busy} onClose={onClose} dataSpec="2.3.4">
      <div data-spec="2.3.5" style={{ display: "grid", gridTemplateColumns: stacked ? "1fr" : `1fr ${SPACE[24]}px 1fr`, gap: SPACE[8], alignItems: "center" }}>
        <ZoneCard label="HOJE" card={change.current} />
        <ArrowRight size={16} color={T.inkGhost} aria-hidden="true" style={{ justifySelf: "center", transform: stacked ? "rotate(90deg)" : undefined }} />
        <ZoneCard label="NOVO" card={change.next} next />
      </div>
      <ul data-spec="2.3.6" style={{ ...TYPE.rowText, color: T.inkMid, margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: SPACE[6] }}> {/* tokens-ok: pad-esq 18 da lista com marcador (SPEC §2.3) */}
        {change.items.map((item) => (
          <li key={item.key}>
            {item.parts.map((part, index) => (part.bold
              ? <b key={index} style={{ color: T.ink, fontWeight: TYPE.rowName.fontWeight }}>{part.text}</b>
              : <span key={index}>{part.text}</span>))}
          </li>
        ))}
      </ul>
      {errorKind ? (
        <div role="alert" style={{ ...TYPE.note, color: T.redDeep, background: T.redLight, borderRadius: RADIUS.chip, padding: `${SPACE[10]}px ${SPACE[12]}px` }}>{CHANGE_ERROR_COPY[errorKind] ?? CHANGE_ERROR_COPY.unavailable}</div>
      ) : null}
      <div data-spec="2.3.7" style={{ display: "flex", flexDirection: isMobile ? "column-reverse" : "row", justifyContent: "flex-end", gap: SPACE[10] }}>
        <Btn ref={cancelRef} variant="secondary" size="lg" full={isMobile} disabled={busy} onClick={onClose}>Cancelar</Btn>
        <Btn variant="dark" size="lg" full={isMobile} disabled={busy} onClick={confirm}>{busy ? "Trocando…" : `Trocar para ${change.next.name}`}</Btn>
      </div>
    </TimezoneDialogShell>
  );
}
