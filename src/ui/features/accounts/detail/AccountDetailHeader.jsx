import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, MoreHorizontal } from "lucide-react";

import { Btn } from "../../../components/primitives.jsx";
import { SkelBlock, SkelText } from "../../../components/Skeleton.jsx";
import { CONTROL_H, RADIUS, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { accountMeta, AccountTypeIcon } from "../accountMeta.js";

/** DC1: “‹ Minhas Contas” (ou “‹ Meus Investimentos”): alvo de 32, sem sublinhado. */
export function BackCrumb({ label, onBack }) {
  return (
    <button
      type="button"
      onClick={onBack}
      style={{ ...TYPE.link, color: T.inkMid, background: "none", border: "none", cursor: "pointer", height: CONTROL_H.xs, padding: 0, display: "inline-flex", alignItems: "center", gap: SPACE[6], alignSelf: "flex-start" }}
    >
      <ChevronLeft size={16} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

/** DC2/DC-M2: ícone de tipo (32) + nome + etiqueta do tipo. No celular o nome é o título grande (`h1`). */
export function DetailTitle({ name, type, isMobile = false }) {
  const meta = accountMeta(type);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: SPACE[10], minWidth: 0, flexWrap: "wrap" }}>
      <AccountTypeIcon type={type} size={32} />
      <h1 style={{ ...(isMobile ? TYPE.screenTitle : TYPE.emptyTitleMobile), margin: 0, color: T.ink, minWidth: 0, overflowWrap: "anywhere" }}>{name}</h1>
      {isMobile ? null : <span style={{ ...TYPE.stateTag, color: T.inkMid, background: T.grayLight, borderRadius: RADIUS.pill, padding: `${SPACE[2]}px ${SPACE[8]}px` }}>{meta.label}</span>}
    </div>
  );
}

/** Cabeçalho carregando (B4 §5): 32 × 32 + nome, valor 240 × 38 e selo 200 × 22. */
export function DetailHeaderSkeleton({ isMobile = false }) {
  return (
    <div data-state="header-loading" aria-hidden="true" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      <div style={{ display: "flex", alignItems: "center", gap: SPACE[10] }}>
        <SkelBlock width={32} height={32} radius={RADIUS.control} />
        <SkelText sample="Conta principal" style={isMobile ? TYPE.screenTitle : TYPE.emptyTitleMobile} />
      </div>
      <SkelBlock width={240} height={38} />
      <SkelBlock width={200} height={22} radius={RADIUS.pill} />
    </div>
  );
}

/**
 * O ⋯ do detalhe (Q-B4-1). No computador abre um menu logo abaixo do botão (Esc e clique fora fecham); no celular o
 * menu é o do topo (`useMobileMenu`, na página), então este botão não é desenhado lá.
 * `items = [{ key, label, danger?, divider?, onRun }]`.
 */
export function MoreMenu({ items }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === "Escape") setOpen(false); };
    const onDown = (event) => { if (root.current && !root.current.contains(event.target)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [open]);
  return (
    <div ref={root} style={{ position: "relative" }}>
      <button
        type="button"
        aria-label="Mais ações"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{ width: CONTROL_H.md, height: CONTROL_H.md, borderRadius: RADIUS.control, border: `1.5px solid ${T.border}`, background: T.surface, color: T.ink, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
      >
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      {open ? (
        <div role="menu" style={{ position: "absolute", right: 0, top: `calc(100% + ${SPACE[4]}px)`, minWidth: 200, background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.control, boxShadow: T.lg, zIndex: 20, overflow: "hidden" }}>
          {items.map((item) => (
            <React.Fragment key={item.key}>
              {item.divider ? <div style={{ height: 1 /* tokens-ok: filete de 1px */, background: T.border }} /> : null}
              <button
                type="button"
                role="menuitem"
                onClick={() => { setOpen(false); item.onRun(); }}
                style={{ ...TYPE.rowText, display: "block", width: "100%", textAlign: "left", padding: `${SPACE[10]}px ${SPACE[14]}px`, background: "none", border: "none", cursor: "pointer", color: item.danger ? T.red : T.ink }}
              >
                {item.label}
              </button>
            </React.Fragment>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** DC4: os botões do cabeçalho (computador). Instituição: “+ Informar um investimento” · “Conferir valor” · ⋯; dinheiro: “⇄ Transferir” · “+ Nova transação” · ⋯. */
export function DetailActions({ variant, menu, onTransfer, onNewTransaction, onInform, onCheck, canTransfer = true }) {
  return (
    <div style={{ display: "flex", gap: SPACE[8], alignItems: "center", flexWrap: "wrap" }}>
      {variant === "cash" ? (
        <>
          {canTransfer ? <Btn size="md" variant="outGray" onClick={onTransfer}>⇄ Transferir</Btn> : null}
          <Btn size="md" variant="dark" onClick={onNewTransaction}>+ Nova transação</Btn>
        </>
      ) : (
        <>
          <Btn size="md" variant="outGray" onClick={onInform}>+ Informar um investimento</Btn>
          <Btn size="md" variant="dark" onClick={onCheck}>Conferir valor</Btn>
        </>
      )}
      <MoreMenu items={menu} />
    </div>
  );
}
