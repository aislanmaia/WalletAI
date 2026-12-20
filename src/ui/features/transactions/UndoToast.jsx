import React, { useEffect, useRef } from "react";
import { RADIUS, SPACE, T, TOUCH_TARGET } from "../../tokens";
import { G, TYPE } from "../../typography";

/** Quanto tempo a torrada fica. Curto demais e o desfazer não é alcançável. */
const DEFAULT_TTL_MS = 6000;

/** Anel de foco da SPEC (§2 Convenções) só por teclado: 2px `T.blue`, offset 2. */
const focusRing = (e) => {
  let visible = true;
  try { visible = e.currentTarget.matches(":focus-visible"); } catch { /* sem :focus-visible: mostra */ }
  if (!visible) return;
  e.currentTarget.style.outline = `2px solid ${T.blue}`;
  e.currentTarget.style.outlineOffset = "2px";
};
const clearRing = (e) => {
  e.currentTarget.style.outline = "";
  e.currentTarget.style.outlineOffset = "";
};

// Barra de baixo = 1 (borda) + 6 + 52 + max(14, área segura). O toast usa 59 + max(17, área) + 12 (decisão do orquestrador).
const BAR_BODY = 59; // tokens-ok: 1 + 6 + 52, a barra sem o respiro de baixo
const BAR_PAD_FLOOR = 17; // tokens-ok: piso do respiro que o toast usa sobre a barra
const mobileBottom = `calc(${BAR_BODY}px + max(${BAR_PAD_FLOOR}px, env(safe-area-inset-bottom, 0px)) + ${SPACE[12]}px)`;

/**
 * Confirmação com desfazer para uma ação que acabou de acontecer na lista.
 *
 * Só aparece para ações REVERSÍVEIS. Liquidar tem volta pela própria API
 * (`unsettle`), então "desfazer" aqui é uma promessa que dá para cumprir.
 * Excluir não tem — e é por isso que a exclusão continua atrás de uma
 * confirmação em vez de ganhar uma torrada que mentiria sobre poder voltar.
 *
 * `role="status"` com `aria-live="polite"`: a mudança já aconteceu, então o
 * anúncio não deve interromper o que a pessoa está fazendo. O botão fica
 * dentro da região anunciada para ser alcançável logo depois dela.
 *
 * `ttlMs={null}` = SEM cronômetro (N38): o aviso fica até a próxima ação ou o fechamento; nenhum timer é criado.
 * Sem a prop vale o padrão de hoje (6 s). `variant="cards"` é o aviso de Cartões (TO.01/TO.02): "Desfazer" como link
 * `T.blueBar` com alvo 44, texto `TYPE.rowText`, `RADIUS.chip`; no celular (`isMobile`) lados 16 e 12 acima da barra
 * inferior (a conta é do próprio componente, igual à do `BottomTabBar`; quem usa só passa `isMobile`), no computador
 * centro embaixo; sem animação de entrada nem de saída (§2.L/§2.M) e sem "×" (só texto + Desfazer). Aviso sem `onUndo`
 * (ex.: "Não foi possível salvar") não mostra o botão. Sem a prop o visual é o de Transações.
 * `wrap` deixa o texto do aviso quebrar em até duas linhas em vez de cortá-lo com reticências (padrão: corta).
 */
export function UndoToast({ toast, onUndo, onVer, onDismiss, ttlMs = DEFAULT_TTL_MS, variant = "default", isMobile = false, dataSpec, wrap = false }) {
  const cards = variant === "cards";
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!toast || ttlMs === null) return undefined;
    const t = setTimeout(() => onDismissRef.current?.(), ttlMs);
    return () => clearTimeout(t);
    // Reinicia a contagem a cada torrada NOVA (o `id` muda). Sem depender de
    // `onDismiss`, que é recriado a cada render da página e reiniciaria o
    // relógio para sempre — a torrada nunca sumiria sozinha.
  }, [toast?.id, toast?.label, ttlMs]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-spec={dataSpec}
      className={cards ? undefined : "fincla-toast"}
      style={{
        position: "fixed",
        ...(cards && isMobile
          ? { left: SPACE[16], right: SPACE[16], bottom: mobileBottom }
          : {
              left: "50%",
              transform: "translateX(-50%)",
              // Acima da barra inferior do mobile, e longe do polegar em repouso.
              bottom: "max(20px, env(safe-area-inset-bottom, 0px) + 20px)",
            }),
        // Cartões: o aviso com Desfazer fica ACIMA do véu das gavetas e folhas (z 60), senão o clique não chega a ele.
        zIndex: cards ? 70 : 60,
        ...(cards ? { animation: "none" } : null),
        display: "flex",
        alignItems: "center",
        gap: cards ? SPACE[12] : 14,
        ...(cards ? { justifyContent: "space-between" } : null),
        maxWidth: cards && isMobile ? undefined : "min(92vw, 460px)",
        padding: cards ? `${SPACE[12]}px ${SPACE[16]}px` : "10px 12px 10px 16px",
        borderRadius: cards ? RADIUS.chip : 12,
        background: T.ink,
        color: "#fff",
        boxShadow: "0 8px 28px rgba(15,25,40,.28)",
      }}
    >
      <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
        <span
          style={{
            ...G,
            fontSize: 12.5,
            fontWeight: 600,
            ...(cards ? TYPE.rowText : null),
            minWidth: 0,
            // `wrap`: o texto quebra em linhas em vez de ser cortado ao lado do Desfazer (avisos da Carteira).
            ...(wrap ? { overflowWrap: "anywhere" } : { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }),
          }}
        >
          {toast.label}
        </span>
        {/* A segunda linha existe só quando a ação teve uma CONSEQUÊNCIA que a
            primeira não conta — hoje, a linha ter saído do recorte na tela. Ela
            não repete o que aconteceu; diz por que a transação sumiu. */}
        {toast.nota && (
          <span
            style={{
              ...G,
              fontSize: 11,
              fontWeight: 500,
              color: "rgba(255,255,255,0.72)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {toast.nota}
          </span>
        )}
      </span>
      {toast.nota && onVer && (
        <button
          type="button"
          onClick={onVer}
          style={{
            ...G,
            flexShrink: 0,
            padding: "5px 12px",
            borderRadius: 8,
            border: "1px solid rgba(255,255,255,0.28)",
            background: "none",
            color: "#fff",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          Ver
        </button>
      )}
      {cards && !onUndo ? null : (
      <button
        type="button"
        onClick={onUndo}
        onFocus={cards ? focusRing : undefined}
        onBlur={cards ? clearRing : undefined}
        style={
          cards
            ? { ...TYPE.rowName, flexShrink: 0, minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, padding: 0, border: "none", background: "none", color: T.blueBar, cursor: "pointer" }
            : {
                ...G,
                flexShrink: 0,
                padding: "5px 12px",
                borderRadius: 8,
                border: "none",
                background: "rgba(255,255,255,0.16)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }
        }
      >
        Desfazer
      </button>
      )}
      {cards ? null : (
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Fechar aviso"
        style={{
          flexShrink: 0,
          width: 24,
          height: 24,
          borderRadius: "50%",
          border: "none",
          background: "none",
          color: "rgba(255,255,255,0.65)",
          cursor: "pointer",
          fontSize: 14,
          lineHeight: 1,
          padding: 0,
        }}
      >
        ×
      </button>
      )}
    </div>
  );
}
