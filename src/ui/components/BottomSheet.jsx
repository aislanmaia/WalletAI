import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, X } from "lucide-react";

import { T } from "../tokens";
import { G } from "../typography";
import { ClientAccountStrip } from "../features/clientView/ClientAccountStrip.jsx";
import { useFocusTrap } from "./useFocusTrap.js";
import { SAFE_LEFT, SAFE_RIGHT, SAFE_TOP } from "../layouts/safeArea.js";

const SHEET_SLIDE_MS = 380;
const SHEET_EASE = "cubic-bezier(0.32,0.72,0,1)";
/** Respiro que a folha alta deixa no topo, além da área segura do aparelho (0 no navegador). */
export const SHEET_TOP_GAP = 12;
const SHEET_TALL_HEIGHT = `calc(100dvh - ${SAFE_TOP} - ${SHEET_TOP_GAP}px)`;
const SHEET_RESIZE_MS = 300;
/** Sombra do casco de Nova transação no celular (`panel`). */
const PANEL_SHADOW = "0 -2px 0 rgba(0,0,0,0.05), 0 -8px 32px rgba(0,0,0,0.14), 0 -24px 80px rgba(0,0,0,0.08)";
/** Soltar com velocidade média acima disto (px/ms) e passando de 16 px dispensa, mesmo curto. */
const FLICK_VELOCITY = 0.11;
const DRAG_NO_START = "[data-no-drag], button, a, input, select, textarea";
const prefersReducedMotion = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const currentTranslateY = (el) => {
  try {
    if (typeof DOMMatrixReadOnly !== "function") return 0;
    const t = window.getComputedStyle(el).transform;
    return !t || t === "none" ? 0 : new DOMMatrixReadOnly(t).m42 || 0;
  } catch { return 0; }
};
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Sheet de baixo do celular, PORTALIZADO no `body`: dentro do card ele herdaria o
 * `transform` da animação de entrada da grade (que vira o bloco de contenção de
 * `position: fixed`) e ficaria preso ao card, por baixo dos KPIs.
 *
 * Fecha por arrasto, fundo, Esc ou ✕. A saída anima e o desmontar vem por TIMER —
 * nunca por `onAnimationEnd`, que não é garantido e deixaria a camada presa.
 */
/** Para o conteúdo da folha fechar como Esc/véu/arrasto (com a saída animada). Fora de uma folha, não faz nada. */
const BottomSheetCloseContext = createContext(() => {});
export function useBottomSheetClose() {
  return useContext(BottomSheetCloseContext);
}

export function BottomSheet({
  title, ariaLabel = title, role = "dialog", closeLabel = "Fechar", testIdPrefix = "bottom-sheet", footer = null, onClose, children,
  /** `false` = nada fecha (Esc, ✕, fundo, arrasto) — ex.: enquanto um lote está em voo. */
  dismissible = true,
  /** `false` = o toque no FUNDO não fecha (ex.: há valores editados); ✕/Esc seguem fechando. */
  backdropDismissible = true,
  /**
   * `true` = o foco entra na folha ao abrir (no primeiro controle do conteúdo), o Tab fica preso
   * dentro e, ao fechar, volta para `returnFocusTo` (ou para quem tinha o foco ao abrir).
   */
  trapFocus = false,
  returnFocusTo = null,
  /**
   * Com `trapFocus`: quando muda, o conteúdo trocou dentro da MESMA folha (sem remontar) e o foco
   * vai para o primeiro controle do conteúdo novo.
   */
  contentKey = null,
  /**
   * `true` = a folha "de app nativo" (final-decisoes 12): puxador de 36×5, título centralizado
   * (17/600) e o botão de texto "Fechar" no lugar do ✕, sem linha embaixo do cabeçalho. `sheetHeight`
   * fixa a altura (ex.: "62dvh"), para o conteúdo poder ancorar a ação principal embaixo.
   */
  native = false,
  sheetHeight = null,
  /** `true` = a folha cresce até a tela toda (menos a área segura e um respiro no topo): o detalhe de um aviso. A mudança de altura anima. */
  tall = false,
  /** Só com `native`: frase centralizada sob o título (ex.: "Toque num aviso para ver o detalhe"). */
  subtitle = null,
  /**
   * Só com `native`: troca o "Fechar" por "‹ <label>" à esquerda (barra de navegação de uma tela de dentro,
   * ex.: o detalhe de um aviso, "‹ Avisos | Aviso"), sem puxador e com linha fina embaixo.
   */
  back = null,
  /**
   * `true` (com `native`) = o casco do painel de Nova transação no celular, só na APARÊNCIA (o movimento é o da folha):
   * cantos de 24 px, alça 36×4, fundo azulado 0.5, topo com linha embaixo, título 16/800 à esquerda (com `subtitle`
   * sob ele) e o ✕ numa caixa cinza de 30 px. O botão "‹ voltar" do `back` fica à esquerda do título.
   */
  panel = false,
  /** `"entry"` | `"change"`: a folha GRAVA; na visão do cliente mostra a faixa de identificação (R11). */
  writes = null,
  /** `true` (com `native`) = sem a linha do título e do "Fechar": só o puxador (a pergunta única do fuso). Esc, fundo e arrasto seguem fechando. */
  hideHeader = false,
  /**
   * `true` (com `trapFocus`) = a armadilha de foco dorme sem devolver o foco a ninguém: há outra folha ou janela empilhada por cima
   * (ex.: o seletor de fuso sobre "Seu fuso") e é ela quem prende o Tab. Padrão `false`: nada muda para os outros usos.
   */
  trapSuspended = false,
  /** `true` = sem o teto de 85dvh: `sheetHeight` vale inteiro (ex.: o seletor de fuso, 100dvh - 64px). */
  uncapped = false,
}) {
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;
  const [closing, setClosing] = useState(null); // null | "animated" | "dragged"
  const closingRef = useRef(false);
  const timerRef = useRef(null);
  const sheetRef = useRef(null);
  const listenersCleanupRef = useRef(null);
  const finishAfter = useCallback((ms) => {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(onClose, ms);
  }, [onClose]);
  const requestClose = useCallback(() => {
    if (closingRef.current || !dismissibleRef.current) return;
    closingRef.current = true;
    setClosing("animated");
    finishAfter(SHEET_SLIDE_MS);
  }, [finishAfter]);
  useEffect(() => () => {
    window.clearTimeout(timerRef.current);
    listenersCleanupRef.current?.();
  }, []);
  // Suspensa, a armadilha não encontra o contêiner e deixa o Tab passar; ligar/desligar não mexe no foco (o cleanup só roda ao desmontar).
  const trapSuspendedRef = useRef(trapSuspended);
  trapSuspendedRef.current = trapSuspended;
  const trapRef = useMemo(() => ({ get current() { return trapSuspendedRef.current ? null : sheetRef.current; } }), []);
  useFocusTrap(trapRef, trapFocus);
  const returnFocusRef = useRef(returnFocusTo);
  returnFocusRef.current = returnFocusTo;
  const bodyRef = useRef(null);
  // `preventScroll`: no início da subida a folha ainda está fora da tela, e o iOS rolaria a página
  // até ela.
  const focusFirst = useCallback(() => {
    const first = bodyRef.current?.querySelector(FOCUSABLE) ?? sheetRef.current?.querySelector(FOCUSABLE);
    first?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!trapFocus) return undefined;
    const opener = document.activeElement;
    focusFirst();
    // Depois da limpeza do `useFocusTrap` (declarado antes): este destino é o que vale.
    return () => {
      const to = returnFocusRef.current ?? opener;
      if (to && document.contains(to) && typeof to.focus === "function") to.focus();
    };
    // Só na montagem: o foco inicial não acompanha re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shownContentKey = useRef(contentKey);
  useEffect(() => {
    if (shownContentKey.current === contentKey) return;
    shownContentKey.current = contentKey;
    // Conteúdo novo na mesma folha: a rolagem volta ao topo (sempre), e o foco acompanha (com trapFocus).
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    if (trapFocus) focusFirst();
  }, [trapFocus, contentKey, focusFirst]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") requestClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [requestClose]);

  const backdropRef = useRef(null);
  const heightValue = tall ? SHEET_TALL_HEIGHT : sheetHeight;
  const lastHeightRef = useRef(0);
  const prevTallRef = useRef(tall);
  const resizeTimerRef = useRef(null);
  // Altura que anima só quando `tall` alterna: `auto → valor` não interpola, então fixa a altura
  // de antes em px, força o reflow e aplica a de depois (FLIP de altura).
  useLayoutEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const height = el.getBoundingClientRect().height;
    if (prevTallRef.current !== tall) {
      prevTallRef.current = tall;
      const from = lastHeightRef.current;
      if (!prefersReducedMotion() && from > 0 && height > 0 && Math.abs(from - height) > 1) {
        el.style.transition = "none";
        el.style.maxHeight = "none";
        el.style.height = `${from}px`;
        void el.offsetHeight;
        el.style.transition = `height ${SHEET_RESIZE_MS}ms ${SHEET_EASE}`;
        el.style.height = `${height}px`;
        window.clearTimeout(resizeTimerRef.current);
        resizeTimerRef.current = window.setTimeout(() => {
          el.style.transition = "";
          el.style.height = heightValue ?? "";
          el.style.maxHeight = tall ? "none" : "85dvh";
        }, SHEET_RESIZE_MS);
      }
    }
    lastHeightRef.current = height;
  // Só quando `tall` muda: medir a cada render forçava o layout de TODA folha do app (formulário com digitação re-renderiza a cada tecla).
  }, [tall]);
  // A altura "de antes" do próximo FLIP segue o tamanho real da folha (conteúdo que cresce), sem medir em render.
  useEffect(() => {
    const el = sheetRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => {
      if (el.style.transition) return; // no meio do FLIP a altura é a intermediária
      lastHeightRef.current = el.getBoundingClientRect().height;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => window.clearTimeout(resizeTimerRef.current), []);

  const onDragStart = (event) => {
    const el = sheetRef.current;
    if (!el || closingRef.current) return;
    if (event.target?.closest?.(DRAG_NO_START)) return;
    listenersCleanupRef.current?.();
    const backdrop = backdropRef.current;
    // Pegar no ar: a posição de agora vira o ponto de partida, e as animações em curso (entrada) param.
    const fromY = currentTranslateY(el);
    el.getAnimations?.().forEach((a) => a.cancel());
    backdrop?.getAnimations?.().forEach((a) => a.cancel());
    const height = el.getBoundingClientRect().height || 1;
    const fingerStartY = event.touches[0].clientY;
    const startY = fingerStartY - fromY;
    const t0 = now();
    let delta = fromY;
    // Distância e velocidade da dispensa vêm do DEDO, não da folha: pegar uma folha que ainda sobe e soltar
    // parado não pode contar como "arrastou 120 px".
    let travelled = 0;
    el.style.animation = "none";
    el.style.transition = "none";
    el.style.transform = `translateY(${fromY}px)`;
    if (backdrop) { backdrop.style.animation = "none"; backdrop.style.transition = "none"; backdrop.style.opacity = String(1 - Math.min(1, Math.max(0, fromY) / height)); }
    const cleanup = () => {
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onCancel);
      listenersCleanupRef.current = null;
    };
    const snapBack = () => {
      el.style.transition = `transform 0.3s ${SHEET_EASE}`;
      el.style.transform = "translateY(0)";
      if (backdrop) { backdrop.style.transition = `opacity 0.3s ${SHEET_EASE}`; backdrop.style.opacity = "1"; }
    };
    function onMove(move) {
      travelled = move.touches[0].clientY - fingerStartY;
      const raw = move.touches[0].clientY - startY;
      // Para cima o dedo encontra resistência (rubber band): a folha anda menos que ele.
      delta = raw >= 0 ? raw : -((-raw * height * 0.55) / (height + 0.55 * -raw));
      el.style.transform = `translateY(${delta}px)`;
      if (backdrop) backdrop.style.opacity = String(1 - Math.min(1, Math.max(0, delta) / height));
    }
    function onEnd() {
      cleanup();
      const elapsed = Math.max(1, now() - t0);
      const flick = travelled > 16 && travelled / elapsed > FLICK_VELOCITY;
      if ((travelled > 80 || flick) && dismissibleRef.current) {
        // Fecha A PARTIR de onde o dedo soltou: transição no próprio elemento, sem keyframe
        // (que recomeçaria em 0 e daria um salto para cima).
        closingRef.current = true;
        setClosing("dragged");
        if (prefersReducedMotion()) {
          el.style.transition = "opacity 120ms ease-out";
          el.style.opacity = "0";
        } else {
          el.style.transition = `transform ${SHEET_SLIDE_MS}ms ${SHEET_EASE}`;
          el.style.transform = "translateY(105%)";
        }
        if (backdrop) { backdrop.style.transition = `opacity ${SHEET_SLIDE_MS}ms ${SHEET_EASE}`; backdrop.style.opacity = "0"; }
        finishAfter(SHEET_SLIDE_MS);
      } else snapBack();
    }
    // O sistema tomou o gesto (chamada, rolagem nativa): volta ao lugar, não fecha.
    function onCancel() {
      cleanup();
      snapBack();
    }
    listenersCleanupRef.current = cleanup;
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onCancel);
  };

  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <div ref={backdropRef} className="fincla-sheet-backdrop" data-testid={`${testIdPrefix}-backdrop`} aria-hidden="true" onClick={() => { if (backdropDismissible) requestClose(); }}
        style={{ position: "absolute", inset: 0, background: panel ? "rgba(15,23,35,0.5)" : "rgba(0,0,0,0.45)", animation: closing === "animated" ? `backdropOut ${SHEET_SLIDE_MS}ms ${SHEET_EASE} both` : closing ? "none" : "backdropIn 0.22s ease-out both" }} />
      {/* Entra e sai SÓLIDA pela borda (sem fade): `finclaSheetIn/Out` são exclusivos da primitiva. */}
      <div ref={sheetRef} className="fincla-sheet" role={role} aria-modal="true" aria-label={ariaLabel} data-closing={closing ?? ""}
        style={{ position: "relative", background: T.surface, borderRadius: native && !panel ? "20px 20px 0 0" : "24px 24px 0 0", maxHeight: tall || uncapped ? "none" : "85dvh", ...(heightValue ? { height: heightValue } : {}), display: "flex", flexDirection: "column",
          // Aparelho deitado: a folha sangra até as bordas, mas o conteúdo recua do entalhe.
          paddingLeft: SAFE_LEFT, paddingRight: SAFE_RIGHT, boxSizing: "border-box",
          animation: closing === "animated" ? `finclaSheetOut ${SHEET_SLIDE_MS}ms ${SHEET_EASE} both` : closing ? "none" : `finclaSheetIn 0.5s ${SHEET_EASE} backwards`,
          boxShadow: panel ? PANEL_SHADOW : T.sheet }}>
        {/* Área de arrasto: o puxador E a faixa do título (menos os botões). */}
        <div data-testid={`${testIdPrefix}-drag-zone`} onTouchStart={onDragStart} style={{ touchAction: "none", cursor: "grab", flex: "none" }}>
          {panel ? (
            <>
              <div data-testid={`${testIdPrefix}-handle`} aria-hidden="true" style={{ display: "flex", justifyContent: "center", padding: "10px 0 4px" }}>
                <div style={{ width: 36, height: 4, borderRadius: 99, background: T.inkFaint }} />
              </div>
              <div style={{ display: back ? "grid" : "flex", ...(back ? { gridTemplateColumns: "1fr minmax(0, auto) 1fr" } : {}), alignItems: "center", gap: 8, padding: "4px 20px 12px", borderBottom: `1px solid ${T.border}` }}>
                {back ? (
                  <button type="button" onClick={back.onClick}
                    style={{ ...G, justifySelf: "start", display: "inline-flex", alignItems: "center", gap: 4, minWidth: 44, height: 44, margin: "-7px 0", padding: "0 8px 0 0", border: "none", background: "transparent", cursor: "pointer", fontSize: 15, fontWeight: 600, color: T.ink, whiteSpace: "nowrap" }}>
                    <ChevronLeft size={20} aria-hidden="true" />{back.label}
                  </button>
                ) : null}
                {/* Com `back` é a barra de navegação do iOS: três colunas (voltar | título | fechar), as laterais iguais
                    (`1fr`) e nunca menores que o próprio conteúdo, então o título fica centrado na barra e, se for longo,
                    trunca com reticências SEM passar por baixo de um rótulo de voltar largo. */}
                <div style={{ minWidth: 0, ...(back ? { textAlign: "center" } : { flex: 1 }) }}>
                  <h2 style={{ ...G, margin: 0, fontSize: 16, fontWeight: 800, color: T.ink, ...(back ? { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } : {}) }}>{title}</h2>
                  {subtitle ? <div style={{ ...G, fontSize: 12, lineHeight: "15px", color: T.inkLight, ...(back ? { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } : {}) }}>{subtitle}</div> : null}
                </div>
                {/* Visual de 30×30 (igual à Nova transação); o toque vale 44×44 (a margem negativa devolve o espaço). */}
                <button type="button" aria-label={closeLabel} onClick={requestClose} data-testid={`${testIdPrefix}-close`}
                  style={{ justifySelf: "end", width: 44, height: 44, margin: -7, padding: 0, border: "none", background: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                  <span style={{ background: T.grayLight, borderRadius: 9, padding: 7, display: "flex" }}>
                    <X size={16} color={T.inkMid} />
                  </span>
                </button>
              </div>
            </>
          ) : back && native ? <div style={{ height: 8 }} /> : (
            <div data-testid={`${testIdPrefix}-handle`} aria-hidden="true"
              style={{ padding: native ? "10px 0 0" : "12px 0 6px", display: "flex", justifyContent: "center" }}>
              {native
                ? <div style={{ width: 36, height: 5, borderRadius: 3, background: T.borderHov }} />
                : <div style={{ width: 36, height: 4, borderRadius: 99, background: "rgba(0,0,0,0.18)" }} />}
            </div>
          )}
          {panel || (native && hideHeader && !back) ? null : native ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", margin: "0 8px", ...(back ? { borderBottom: `1px solid ${T.border}`, paddingBottom: 4 } : {}) }}>
                {back ? (
                  <button type="button" onClick={back.onClick}
                    style={{ ...G, justifySelf: "start", display: "inline-flex", alignItems: "center", gap: 6, minWidth: 44, height: 44, padding: "0 8px", border: "none", background: "transparent", cursor: "pointer", fontSize: 17, fontWeight: 500, color: T.ink }}>
                    <ChevronLeft size={22} aria-hidden="true" />{back.label}
                  </button>
                ) : <span />}
                <h2 style={{ ...G, margin: 0, fontSize: 17, fontWeight: 600, textAlign: "center", color: T.ink }}>{title}</h2>
                {back ? <span /> : (
                  <button type="button" onClick={requestClose}
                    style={{ ...G, justifySelf: "end", height: 44, padding: "0 12px", border: "none", background: "transparent", cursor: "pointer", fontSize: 17, fontWeight: 500, color: T.ink }}>
                    {closeLabel}
                  </button>
                )}
              </div>
              {subtitle ? <div style={{ ...G, textAlign: "center", fontSize: 13, color: T.inkLight, padding: "2px 20px 8px" }}>{subtitle}</div> : null}
            </>
          ) : (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "2px 18px 10px", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ ...G, fontSize: 15, fontWeight: 800, color: T.ink }}>{title}</div>
              <button type="button" aria-label={closeLabel} onClick={requestClose}
                style={{ background: "none", border: "none", cursor: "pointer", padding: 6, borderRadius: 8, display: "flex" }}>
                <X size={18} color={T.inkMid} />
              </button>
            </div>
          )}
        </div>
        {writes ? <ClientAccountStrip kind={writes} isMobile /> : null}
        <div ref={bodyRef} className="fincla-scroll" style={{ overflowY: "auto", minHeight: 0, flex: 1, display: native ? "flex" : "block", flexDirection: "column", padding: panel ? "18px 20px 0" : native ? `${back ? 12 : 0}px 20px 0` : "8px 18px", paddingBottom: native ? "calc(28px + env(safe-area-inset-bottom, 0px))" : "calc(16px + env(safe-area-inset-bottom, 0px))", overscrollBehavior: "contain" }}>
          <BottomSheetCloseContext.Provider value={requestClose}>{children}</BottomSheetCloseContext.Provider>
        </div>
        {footer ? (
          <div style={{ padding: "12px 18px", paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))", borderTop: `1px solid ${T.border}`, background: T.surface, flex: "none" }}>
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
