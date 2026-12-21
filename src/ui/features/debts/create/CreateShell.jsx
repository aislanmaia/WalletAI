import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { Btn } from "../../../components/primitives.jsx";
import { StepProgress } from "../../../components/StepProgress.jsx";
import { useFocusTrap } from "../../../components/useFocusTrap.js";
import { useMobileTop } from "../../../layouts/mobileChrome.js";
import { RADIUS, SIZE, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { ClientAccountStrip } from "../../clientView/ClientAccountStrip.jsx";

/**
 * Casca dos cadastros (B4 §2, B5 §2). Computador: janela de `SIZE.dialog` (`SIZE.dialogWide` com `wide`) sobre a lista,
 * véu `T.scrim`; cabeçalho “{fluxo} · passo {n} de {total}” + ✕, `StepProgress`, a pergunta como título, o corpo e o
 * rodapé (“‹ Voltar” à esquerda; ação principal à direita). Celular: página da rota, “‹” e “Cancelar” na barra de cima
 * (`useMobileTop`), a pergunta como título grande e o botão principal preso embaixo.
 * A janela não fecha por Esc nem pelo véu enquanto `busy`; fechar passa por `onClose` (quem chama confirma se há algo digitado).
 */
const DIALOG_Z = 400; // tokens-ok: a mesma camada das janelas de Cartões (ArchiveCardDialog)

export function CreateShell({ isMobile, flowLabel, step, total, question, onBack, onClose, primary, wide = false, busy = false, error = null, children, extraFooter = null }) {
  const header = `${flowLabel} · passo ${step} de ${total}`;
  const progress = <StepProgress total={total} current={step} ariaLabel={`Passo ${step} de ${total}`} />;
  const footer = (
    <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", justifyContent: "space-between", gap: SPACE[8] }}>
      {isMobile ? null : (step > 1 ? <Btn variant="ghost" size="lg" disabled={busy} onClick={onBack}>‹ Voltar</Btn> : <span />)}
      {extraFooter}
      {primary ? (
        <Btn variant="dark" size={isMobile ? "xl" : "lg"} full={isMobile} disabled={primary.disabled || busy} onClick={primary.onClick}>{primary.label}</Btn>
      ) : null}
    </div>
  );

  useMobileTop(isMobile ? { title: "", back: { label: "", run: onBack }, action: { label: "Cancelar", run: onClose } } : null);

  if (isMobile) {
    return (
      <section data-testid="create-flow" aria-label={question} style={{ display: "flex", flexDirection: "column", gap: SPACE[16], padding: `${SPACE[4]}px 0 ${SPACE[16]}px`, minHeight: "100%", boxSizing: "border-box" }}>
        <span style={{ ...TYPE.support, color: T.inkGhost }}>{header}</span>
        {progress}
        <h1 style={{ ...TYPE.largeTitle, margin: 0, color: T.ink }}>{question}</h1>
        <ClientAccountStrip isMobile kind="change" />
        {children}
        {error ? <div role="alert" style={{ ...TYPE.note, color: T.redDeep }}>{error}</div> : null}
        <div data-spec="create-footer" style={{ paddingTop: SPACE[8], marginTop: "auto" }}>{footer}</div>
      </section>
    );
  }
  return <DesktopDialog header={header} progress={progress} question={question} wide={wide} busy={busy} onClose={onClose} footer={footer} error={error}>{children}</DesktopDialog>;
}

function DesktopDialog({ header, progress, question, wide, busy, onClose, footer, error, children }) {
  const ref = useRef(null);
  useFocusTrap(ref, true);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    ref.current?.focus();
    const onKey = (event) => { if (event.key === "Escape" && !busy) closeRef.current?.(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy]);
  return createPortal(
    <div onClick={() => { if (!busy) onClose?.(); }} style={{ position: "fixed", inset: 0, zIndex: DIALOG_Z, background: T.scrim, display: "flex", alignItems: "center", justifyContent: "center", padding: SPACE[16] }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={question} tabIndex={-1} data-testid="create-flow" onClick={(e) => e.stopPropagation()}
        style={{ background: T.surface, border: `1px solid ${T.border}`, boxShadow: T.drawer, borderRadius: RADIUS.modal, width: wide ? SIZE.dialogWide : SIZE.dialog, maxWidth: "100%", maxHeight: "100%", overflowY: "auto", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: SPACE[14], padding: `${SPACE[20]}px ${SPACE[24]}px`, outline: "none" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ ...TYPE.support, color: T.inkGhost }}>{header}</span>
          <button type="button" aria-label="Fechar" disabled={busy} onClick={onClose}
            style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, margin: `-${SPACE[12]}px -${SPACE[12]}px -${SPACE[12]}px 0`, display: "inline-flex", alignItems: "center", justifyContent: "center", border: 0, background: "transparent", color: T.inkLight, cursor: "pointer" }}>
            <X size={SPACE[16]} aria-hidden="true" />
          </button>
        </div>
        {progress}
        <h2 style={{ ...TYPE.drawerTitle, margin: 0, color: T.ink }}>{question}</h2>
        <ClientAccountStrip isMobile={false} kind="change" style={{ width: "auto", margin: `0 -${SPACE[24]}px`, flexShrink: 0 }} />
        {children}
        {error ? <div role="alert" style={{ ...TYPE.note, color: T.redDeep }}>{error}</div> : null}
        {footer}
      </div>
    </div>,
    document.body,
  );
}
