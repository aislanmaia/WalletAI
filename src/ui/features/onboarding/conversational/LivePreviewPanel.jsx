import React, { useEffect, useRef } from "react";
import { T } from "../../../tokens";
import { G, S } from "../../../typography";
import { MOTIVES, LIFE_OPTIONS, STEPS, summaryRows, LATER_TEXT, NO_GOAL_TEXT, brl, goalDeadline, goalDeadlineLabel } from "./flowModel.js";
import { ux } from "./uiScale.js";

const WAITING_TEXT = "Aguardando sua resposta";

/** Cada linha do painel: o passo (índice em STEPS) e o resumo que a representa. */
const ROWS = [
  { key: "motive", step: "motive", label: "Seu foco inicial" },
  { key: "account", step: "account" },
  { key: "card", step: "card" },
  { key: "income", step: "income" },
  { key: "goal", step: "goal" },
  { key: "life", step: "life", label: "Seu dia a dia" },
  { key: "categories", step: "categories" },
  { key: "whatsapp", step: "whatsapp" },
];

/** Respostas do usuário como pedaços curtos (cada um vira uma etiqueta). */
function chipsFor(key, state, row) {
  if (key === "life") return state.life.map((id) => LIFE_OPTIONS.find((o) => o.id === id)?.label).filter(Boolean);
  if (key === "motive") return state.motives.map((k) => MOTIVES.find((m) => m.key === k)?.label).filter(Boolean);
  if (!row.done) return [row.value];
  switch (key) {
    case "account": {
      const [name, type] = row.value.split(" · ");
      const bal = state.account.balance.trim() ? brl(state.account.balance) : "";
      return [name, type, bal].filter(Boolean);
    }
    case "card": {
      const c = state.card;
      const out = [c.nickname.trim(), `final ${c.last4}`];
      if (c.closingDay) out.push(`fecha dia ${Number(c.closingDay)}`);
      if (c.dueDay) out.push(`vence dia ${Number(c.dueDay)}`);
      return out;
    }
    case "income":
      return state.income.kind === "fixed" ? [`${brl(state.income.amount)}/mês`, `dia ${Number(state.income.day)}`] : [row.value];
    case "goal":
      return [state.goal.name, brl(state.goal.amount), `até ${goalDeadlineLabel(goalDeadline(state))}`];
    case "categories":
      return row.value.split(", ");
    default:
      return [row.value];
  }
}

/**
 * Painel direito do desktop: "Seu Fincla está ficando assim". Prévia viva das escolhas e histórico: clicar numa etapa
 * já respondida volta a ela. Respostas em etiquetas discretas (peso normal; destaque só pelo fundo).
 * O véu `rgba(240,239,236,.55)` fica aqui (o fundo animado é de tela inteira, atrás das duas colunas).
 */
export function LivePreviewPanel({ state, onJump }) {
  const rows = summaryRows(state);
  const rowByKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  const current = STEPS[state.step];
  const title = state.firstName ? `Finanças de ${state.firstName}` : "Minhas finanças";

  const cards = ROWS.map((def) => {
    const stepIndex = STEPS.indexOf(def.step);
    const base = def.key === "motive"
      ? { label: def.label, value: state.skipAll ? LATER_TEXT : state.motives.length ? "ok" : WAITING_TEXT, done: state.motives.length > 0 && !state.skipAll }
      : def.key === "life"
        ? { label: def.label, value: "ok", done: !state.skipAll && !state.skipped.life && state.life.length > 0 }
        : rowByKey[def.key];
    const active = current === def.step;
    const past = stepIndex < state.step || state.skipAll;
    const answered = def.key === "motive" || def.key === "life" ? base.done : base.done || (def.key === "goal" && state.goal.none);
    const showAnswer = answered && (past || (active && answered));
    let chips;
    if (def.key === "goal" && state.goal.none && (past || active)) chips = [NO_GOAL_TEXT];
    else if (showAnswer) chips = chipsFor(def.key, state, base);
    else if (past) chips = [LATER_TEXT];
    else chips = null;
    return { key: def.key, label: base.label, chips, past: past && !state.skipAll && stepIndex < state.step, active, stepIndex, later: chips && chips[0] === LATER_TEXT };
  });

  const activeIndex = cards.findIndex((c) => c.active);
  const listRef = useRef(null);
  const activeRef = useRef(null);

  // O card do passo atual vem para o centro do painel (rolagem só dentro do painel, nunca da página).
  useEffect(() => {
    const box = listRef.current;
    const el = activeRef.current;
    if (!box || !el || typeof box.scrollTo !== "function") return;
    const top = el.offsetTop - (box.clientHeight - el.offsetHeight) / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, [state.step]);

  return (
    <aside
      aria-label="Seu Fincla está ficando assim"
      data-testid="live-preview"
      ref={listRef}
      style={{ ...G, width: "clamp(400px, 22vw, 640px)", flexShrink: 0, minHeight: 0, overflowY: "auto", padding: `${ux(40)} ${ux(32)}`, background: "rgba(240,239,236,.55)", display: "flex", flexDirection: "column", gap: ux(8) }}
      className="fincla-scroll"
    >
      <style>{`@keyframes fincla-ob-focus{from{opacity:.5;transform:scale(.93)}to{opacity:1;transform:scale(1)}}.fincla-ob-focus{animation:fincla-ob-focus 420ms cubic-bezier(.22,.7,.2,1) both}.fincla-ob-prow{transition:opacity 320ms ease,transform 320ms ease,background-color 160ms ease}.fincla-ob-prow:hover:not(:disabled){background:#fff !important}@media (prefers-reduced-motion: reduce){.fincla-ob-focus{animation:none}.fincla-ob-prow{transition:none}}`}</style>
      <div style={{ marginBottom: ux(6) }}>
        <div style={{ fontSize: ux(12), fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: T.inkMid }}>Seu Fincla está ficando assim</div>
        <h2 style={{ ...S, margin: `${ux(8)} 0 0`, fontSize: ux(34), lineHeight: 1.1, color: T.ink, fontWeight: 400 }}>{title}</h2>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: ux(8), margin: "auto 0" }}>
        {cards.map((c, i) => {
          const clickable = c.past && !c.active;
          const Tag = clickable ? "button" : "div";
          const dist = activeIndex < 0 ? 0 : Math.abs(i - activeIndex);
          const common = {
            key: c.key,
            "data-testid": `preview-${c.key}`,
            "data-active": c.active ? "true" : "false",
          };
          if (c.active) {
            return (
              <div key={c.key} ref={activeRef} {...{ "data-testid": common["data-testid"], "data-active": "true" }} className="fincla-ob-focus" style={{ ...G, display: "flex", flexDirection: "column", gap: ux(10), padding: `${ux(20)} ${ux(22)}`, margin: `${ux(8)} 0`, borderRadius: ux(20), background: T.surface, boxShadow: `0 0 0 1.5px ${T.blue}, 0 ${ux(14)} ${ux(34)} rgba(37,99,235,.14)` }}>
                <span style={{ fontSize: ux(13), fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: "#1D4ED8" }}>{c.label}</span>
                {c.chips ? (
                  <span style={{ display: "flex", flexWrap: "wrap", gap: ux(6) }}>
                    {c.chips.map((t, j) => (
                      <span key={`${j}-${t}`} style={{ fontSize: ux(16), fontWeight: 500, lineHeight: 1.3, color: c.later ? T.inkMid : T.ink, background: c.later ? "#F3F4F6" : "#EFF4FF", border: c.later ? "1px dashed #CBD1DA" : "none", borderRadius: ux(9), padding: `${ux(5)} ${ux(12)}` }}>{t}</span>
                    ))}
                  </span>
                ) : (
                  <span style={{ fontSize: ux(15), fontStyle: "italic", color: T.inkGhost }}>{WAITING_TEXT}</span>
                )}
              </div>
            );
          }
          const shown = c.chips ?? null;
          const answered = Boolean(c.chips) && !c.later;
          return (
            <Tag
              key={c.key}
              type={clickable ? "button" : undefined}
              data-testid={common["data-testid"]}
              data-active="false"
              aria-label={clickable ? `Editar ${c.label}` : undefined}
              onClick={clickable ? () => onJump?.(c.stepIndex) : undefined}
              className="fincla-ob-prow"
              style={{ ...G, textAlign: "left", display: "flex", alignItems: "center", gap: ux(12), minHeight: ux(44), padding: `${ux(8)} ${ux(14)}`, borderRadius: ux(14), background: answered ? "rgba(255,255,255,.72)" : "transparent", border: "none", boxShadow: answered ? `0 0 0 1px ${T.border}` : `inset 0 0 0 1px ${T.border}`, opacity: Math.max(0.42, (answered ? 0.88 : 0.55) - (dist > 1 ? 0.08 * (dist - 1) : 0)), transform: `scale(${dist > 1 ? 0.97 : 0.985})`, transformOrigin: "left center", cursor: clickable ? "pointer" : "default", overflow: "hidden" }}
            >
              <span style={{ flex: "0 0 auto", minWidth: ux(92), fontSize: ux(12), fontWeight: 600, letterSpacing: ".08em", textTransform: "uppercase", color: T.inkLight }}>{c.label}</span>
              {shown ? (
                <span style={{ display: "flex", alignItems: "baseline", gap: ux(8), minWidth: 0, flex: 1 }}>
                  <span style={{ minWidth: 0, flex: "0 1 auto", fontSize: ux(14), fontWeight: 500, lineHeight: 1.3, color: c.later ? T.inkLight : T.ink, fontStyle: c.later ? "italic" : "normal", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{(c.chips ?? []).join(" · ")}</span>
                </span>
              ) : (
                <span style={{ fontSize: ux(14), color: T.inkGhost }}>—</span>
              )}
            </Tag>
          );
        })}
      </div>
    </aside>
  );
}
