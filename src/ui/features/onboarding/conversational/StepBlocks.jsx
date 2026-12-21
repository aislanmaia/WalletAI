import React, { useState } from "react";
import { SPACE, T } from "../../../tokens";
import { OnboardingTimezoneSummary } from "../../timezone/onboarding/OnboardingTimezoneSummary.jsx";
import { G, NUM } from "../../../typography";
import { AnaBubble, Em, Hint, UserBubble } from "./ChatBubbles.jsx";
import { ChoiceBubbles } from "./ChoiceBubbles.jsx";
import { ChipSelect, DayPicker, FormCard, SelectField, TextField } from "./OnboardingFields.jsx";
import { WhatsAppStep } from "./WhatsAppStep.jsx";
import {
  ACCOUNT_TYPES,
  ACTIONS,
  CARD_BRANDS,
  CLOSING_DAY_CHIPS,
  DEFAULT_CATEGORIES_TEXT,
  LIFE_OPTIONS,
  suggestedCategories,
  selectedCategories,
  DUE_DAY_CHIPS,
  GOAL_OPTIONS,
  INCOME_DAY_CHIPS,
  LATER_TEXT,
  MOTIVES,
  NO_GOAL_TEXT,
  GOAL_AMOUNT_MISSING,
  GOAL_TERMS,
  MONTHS_LONG,
  goalMonthly,
  goalText,
  accountErrors,
  cardErrors,
  incomeErrors,
  currentYear,
  goalErrors,
  summaryRows,
  brl,
} from "./flowModel.js";

const labelOf = (list, key, prop = "value") => list.find((x) => x[prop] === key)?.label ?? "";

/** Respostas do usuário já dadas, em texto (cada item vira um balão do usuário). */
export function answersFor(stepId, state) {
  switch (stepId) {
    case "motive":
      if (state.skipAll) return ["Prefiro configurar por conta própria"];
      return state.motives.length ? state.motives.map((k) => labelOf(MOTIVES, k, "key")) : ["Pular por agora"];
    case "account": {
      if (state.skipped.account) return [LATER_TEXT];
      const a = state.account;
      return [`${a.name.trim()} · ${labelOf(ACCOUNT_TYPES, a.type)} · saldo ${brl(a.balance)}`];
    }
    case "card": {
      if (state.skipped.card) return [LATER_TEXT];
      const c = state.card;
      if (c.hasCard === false) return ["Não uso cartão"];
      if (c.hasCard === true) {
        return [
          `${c.nickname.trim()} · ${labelOf(CARD_BRANDS, c.brand)} · final ${c.last4}`,
          `Fecha dia ${c.closingDay}, vence dia ${c.dueDay}${c.limit.trim() ? ` · limite ${brl(c.limit)}` : ""}`,
        ];
      }
      return [];
    }
    case "income": {
      if (state.skipped.income) return [LATER_TEXT];
      const out = [];
      const i = state.income;
      if (i.kind === "fixed") out.push(`Sim, um valor fixo: ${brl(i.amount)}, dia ${i.day}`);
      else if (i.kind === "varies") out.push("Varia todo mês");
      else if (i.kind === "skip") out.push("Prefiro não informar");
      return out;
    }
    case "goal": {
      if (state.skipped.goal) return [LATER_TEXT];
      if (state.goal.none) return [NO_GOAL_TEXT];
      if (state.goal.name) return [Object.keys(goalErrors(state)).length === 0 ? goalText(state) : state.goal.name];
      return [];
    }
    case "life":
      if (state.skipped.life || !state.life.length) return [LATER_TEXT];
      return [state.life.map((id) => labelOf(LIFE_OPTIONS, id, "id")).join(", ")];
    case "categories":
      if (state.skipped.categories) return [DEFAULT_CATEGORIES_TEXT];
      return [selectedCategories(state).map((c) => c.label).join(", ")];
    case "whatsapp":
      return [state.whatsappActive ? "WhatsApp conectado" : "Conectar depois"];
    default:
      return [];
  }
}

function Answers({ stepId, state }) {
  return answersFor(stepId, state).map((text, i) => <UserBubble key={`${i}-${text}`}>{text}</UserBubble>);
}

function ChangeLink({ onClick, children = "Mudar resposta" }) {
  return (
    <div style={{ display: "flex", justifyContent: "flex-end" }}>
      <button type="button" onClick={onClick} style={{ ...G, minHeight: "var(--ob-h-link, 32px)", border: "none", background: "transparent", color: T.inkLight, fontSize: "var(--ob-fs-hint, 13px)", textDecoration: "underline", cursor: "pointer" }}>
        {children}
      </button>
    </div>
  );
}

/** Aplica a diferença entre duas listas como toggles do reducer. */
function applyMultiChange(prev, next, toggle) {
  next.filter((x) => !prev.includes(x)).forEach(toggle);
  prev.filter((x) => !next.includes(x)).forEach(toggle);
}

const bold = (t) => <strong style={{ fontWeight: 700 }}>{t}</strong>;

/* ─── 1. Motivo ───────────────────────────────────────────── */
export function MotiveStep({ state, dispatch, active, isMobile }) {
  return (
    <>
      <AnaBubble>O que <Em>te trouxe</Em> até aqui?<Hint>Pode escolher mais de uma.</Hint></AnaBubble>
      {active ? (
        <ChoiceBubbles
          label="O que te trouxe até aqui?"
          multiple
          hideConfirm
          isMobile={isMobile}
          options={MOTIVES.map((m) => ({ value: m.key, label: m.label }))}
          value={state.motives}
          onChange={(next) => applyMultiChange(state.motives, next, (key) => dispatch({ type: ACTIONS.TOGGLE_MOTIVE, key }))}
        />
      ) : (
        <Answers stepId="motive" state={state} />
      )}
    </>
  );
}

/* ─── 2. Conta ────────────────────────────────────────────── */
export function AccountStep({ state, dispatch, active, onEnter, isMobile }) {
  const [touched, setTouched] = useState({});
  const errors = accountErrors(state);
  const patch = (p) => dispatch({ type: ACTIONS.PATCH_ACCOUNT, patch: p });
  const touch = (k) => () => setTouched((t) => ({ ...t, [k]: true }));
  return (
    <>
      <AnaBubble>Pra começar, vamos criar sua <Em>primeira conta</Em>. Como quer chamar e qual o <Em>saldo atual</Em>?</AnaBubble>
      {active ? (
        <FormCard label="Dados da conta">
          <TextField id="ob-account-name" label="Nome da conta" value={state.account.name} onChange={(v) => patch({ name: v })} placeholder="Ex: Nubank, Itaú..." error={touched.name ? errors.name : ""} onBlur={touch("name")} onEnter={onEnter} />
          <ChipSelect label="Tipo" value={state.account.type} onChange={(v) => patch({ type: v })} options={ACCOUNT_TYPES} isMobile={isMobile} />
          <TextField id="ob-account-balance" label="Saldo inicial (R$)" value={state.account.balance} onChange={(v) => patch({ balance: v })} money={{ currency: "BRL", allowNegative: true }} placeholder="0,00" prefix="R$" error={touched.balance && state.account.balance.trim() ? errors.balance : ""} onBlur={touch("balance")} onEnter={onEnter} />
        </FormCard>
      ) : (
        <Answers stepId="account" state={state} />
      )}
    </>
  );
}

/* ─── 3. Cartão (conversa: apelido, bandeira, 4 dígitos, fecha/vence, limite) ─── */
export const CARD_QUESTIONS = [
  <>Como quer <Em>chamar</Em> esse cartão?<Hint>Um apelido, como Nubank ou Itaú.</Hint></>,
  <>Qual é a <Em>bandeira</Em>?</>,
  <>Quais são os <Em>4 últimos dígitos</Em>?<Hint>Se não souber, coloque qualquer número, ex.: 0000, e corrija depois em Cartões.</Hint></>,
  <>Em que dia a fatura <Em>fecha</Em> e em que dia <Em>vence</Em>?</>,
  <>Quer informar o <Em>limite</Em>?<Hint>É opcional.</Hint></>,
];
const CARD_INTRO = <>Você usa <Em>cartão de crédito</Em>?<Hint>Se usar, me conta quando fecha e vence.</Hint></>;

export function cardSubAnswer(sub, c) {
  switch (sub) {
    case 0: return c.nickname.trim();
    case 1: return labelOf(CARD_BRANDS, c.brand);
    case 2: return `Final ${c.last4}`;
    case 3: return `Fecha dia ${c.closingDay}, vence dia ${c.dueDay}`;
    default: return c.limit.trim() ? brl(c.limit) : "Sem limite";
  }
}

export function CardStep({ state, dispatch, active, isMobile, cardSub, setCardSub, onEnter }) {
  const [touched, setTouched] = useState({});
  const c = state.card;
  const errors = cardErrors(state);
  const patch = (p) => dispatch({ type: ACTIONS.PATCH_CARD, patch: p });
  const touch = (k) => () => setTouched((t) => ({ ...t, [k]: true }));

  if (!active) {
    return (
      <>
        <AnaBubble>{CARD_INTRO}</AnaBubble>
        <Answers stepId="card" state={state} />
      </>
    );
  }

  const subs = [];
  if (c.hasCard === true) {
    for (let i = 0; i <= cardSub; i += 1) {
      subs.push(<AnaBubble key={`q${i}`}>{CARD_QUESTIONS[i]}</AnaBubble>);
      if (i < cardSub) {
        subs.push(<UserBubble key={`a${i}`}>{cardSubAnswer(i, c)}</UserBubble>);
      } else if (i === 0) {
        subs.push(<FormCard key="in" label="Resposta: apelido"><TextField id="ob-card-nick" label="Apelido do cartão" value={c.nickname} onChange={(v) => patch({ nickname: v })} placeholder="Ex: Nubank" autoFocus onEnter={onEnter} /></FormCard>);
      } else if (i === 1) {
        subs.push(
          <ChoiceBubbles key="in" label="Bandeira" isMobile={isMobile} options={CARD_BRANDS} value={c.brand || null} onChange={(brand) => { patch({ brand }); setCardSub(2); }} />,
        );
      } else if (i === 2) {
        subs.push(
          <FormCard key="in" label="Resposta: 4 dígitos">
            <TextField id="ob-card-last4" label="Últimos 4 dígitos" value={c.last4} onChange={(v) => patch({ last4: v.replace(/\D/g, "").slice(0, 4) })} inputMode="numeric" maxLength={4} placeholder="0000" autoFocus error={touched.last4 && c.last4 ? errors.last4 : ""} onBlur={touch("last4")} onEnter={onEnter} />
          </FormCard>,
        );
      } else if (i === 3) {
        subs.push(
          <FormCard key="in" label="Resposta: fechamento e vencimento">
            <DayPicker idPrefix="ob-card-closing" label="Fecha no dia" chips={CLOSING_DAY_CHIPS} value={String(c.closingDay)} onChange={(v) => patch({ closingDay: v })} error={c.closingDay !== "" && errors.closingDay ? errors.closingDay : ""} isMobile={isMobile} />
            <DayPicker idPrefix="ob-card-due" label="Vence no dia" chips={DUE_DAY_CHIPS} value={String(c.dueDay)} onChange={(v) => patch({ dueDay: v })} error={c.dueDay !== "" && errors.dueDay ? errors.dueDay : ""} isMobile={isMobile} />
          </FormCard>,
        );
      } else {
        subs.push(
          <FormCard key="in" label="Resposta: limite">
            <TextField id="ob-card-limit" label="Limite (opcional)" value={c.limit} onChange={(v) => patch({ limit: v })} money={{ currency: "BRL" }} prefix="R$" placeholder="0,00" error={c.limit.trim() ? errors.limit : ""} onEnter={onEnter} />
          </FormCard>,
        );
      }
    }
  }

  return (
    <>
      <AnaBubble>{CARD_INTRO}</AnaBubble>
      <ChoiceBubbles
        label="Você usa cartão de crédito?"
        isMobile={isMobile}
        options={[{ value: true, label: "Sim, uso cartão" }, { value: false, label: "Não uso cartão" }]}
        value={c.hasCard}
        onChange={(v) => patch({ hasCard: v })}
      />
      {c.hasCard !== null ? <ChangeLink onClick={() => { patch({ hasCard: null }); setCardSub(0); }} /> : null}
      {c.hasCard === false ? <AnaBubble>Sem problemas! Se quiser cadastrar um cartão depois, é só avisar no Fincla.</AnaBubble> : null}
      {subs}
    </>
  );
}

/* ─── 4. Renda ────────────────────────────────────────────── */
const INCOME_KINDS = [
  { value: "fixed", label: "Sim, um valor fixo" },
  { value: "varies", label: "Varia todo mês" },
  { value: "skip", label: "Prefiro não informar" },
];
const INCOME_Q = <>Cai algum <Em>dinheiro todo mês</Em>, tipo salário?</>;

export function IncomeStep({ state, dispatch, active, isMobile, onEnter }) {
  const i = state.income;
  const iErr = incomeErrors(state);
  const patchIncome = (p) => dispatch({ type: ACTIONS.PATCH_INCOME, patch: p });

  if (!active) {
    return (
      <>
        <AnaBubble>{INCOME_Q}</AnaBubble>
        <Answers stepId="income" state={state} />
      </>
    );
  }
  return (
    <>
      <AnaBubble>{INCOME_Q}</AnaBubble>
      <ChoiceBubbles label="Renda mensal" isMobile={isMobile} options={INCOME_KINDS} value={i.kind} onChange={(kind) => patchIncome({ kind })} />
      {i.kind !== null ? <ChangeLink onClick={() => patchIncome({ kind: null })} /> : null}
      {i.kind === "fixed" ? (
        <FormCard label="Resposta: renda fixa">
          <TextField id="ob-income-amount" label="Valor por mês" value={i.amount} onChange={(v) => patchIncome({ amount: v })} money={{ currency: "BRL" }} prefix="R$" placeholder="0,00" error={i.amount.trim() ? iErr.amount : ""} onEnter={onEnter} />
          <DayPicker idPrefix="ob-income-day" label="Cai no dia" chips={INCOME_DAY_CHIPS} value={String(i.day)} onChange={(v) => patchIncome({ day: v })} error={i.day !== "" ? iErr.day : ""} isMobile={isMobile} />
        </FormCard>
      ) : null}
      {i.kind === "varies" ? <AnaBubble>Sem problema! A gente acompanha conforme for entrando.</AnaBubble> : null}
      {i.kind === "skip" ? <AnaBubble>Tudo bem! Você pode preencher isso depois.</AnaBubble> : null}
    </>
  );
}

/* ─── 5. Meta (etapa própria; nunca obrigatória) ──────────── */
const GOAL_Q = <>Tem alguma <Em>meta</Em> em mente?<Hint>Pode ser qualquer uma. Se não tiver, tudo bem, você define depois.</Hint></>;

export function GoalStep({ state, dispatch, active, isMobile, onEnter }) {
  const g = state.goal;
  const gErr = goalErrors(state);
  const patchGoal = (p) => dispatch({ type: ACTIONS.PATCH_GOAL, patch: p });
  if (!active) {
    return (
      <>
        <AnaBubble>{GOAL_Q}</AnaBubble>
        <Answers stepId="goal" state={state} />
      </>
    );
  }
  const options = [...GOAL_OPTIONS.map((x) => ({ value: x, label: x })), { value: "__none", label: "Nenhuma por enquanto" }];
  const value = g.none ? "__none" : g.name || null;
  const cleared = { name: "", amount: "", term: "", otherMonth: "", otherYear: "" };
  const monthly = goalMonthly(state);
  return (
    <>
      <AnaBubble>{GOAL_Q}</AnaBubble>
      <ChoiceBubbles
        label="Meta principal"
        inline
        isMobile={isMobile}
        options={options}
        value={value}
        onChange={(v) => (v === "__none" ? patchGoal({ ...cleared, none: true }) : patchGoal({ none: false, name: v }))}
      />
      {value !== null ? <ChangeLink onClick={() => patchGoal({ ...cleared, none: false })} /> : null}
      {g.name ? (
        <FormCard label="Resposta: valor e prazo da meta">
          <TextField id="ob-goal-amount" label="Quanto você quer juntar?" value={g.amount} onChange={(v) => patchGoal({ amount: v })} money={{ currency: "BRL" }} prefix="R$" placeholder="0,00" error={g.amount.trim() ? gErr.amount : ""} onEnter={onEnter} />
          <ChipSelect label="Em quanto tempo?" isMobile={isMobile} options={GOAL_TERMS} value={g.term} onChange={(term) => patchGoal({ term })} />
          {g.term === "other" ? <GoalOtherDate goal={g} year={currentYear(state)} patchGoal={patchGoal} error={gErr.deadline && g.otherMonth && g.otherYear ? gErr.deadline : ""} /> : null}
          {monthly ? (
            <p data-testid="goal-monthly" style={{ ...G, margin: 0, padding: "10px 12px", borderRadius: 10, background: T.blueLight, color: T.blueDeep, fontSize: "var(--ob-fs-hint, 13px)", lineHeight: 1.45 }}>
              Dá cerca de <strong>{fmtPerMonth(monthly.perMonth)} por mês</strong>, até {MONTHS_LONG[monthly.deadline.month - 1]} de {monthly.deadline.year}.
            </p>
          ) : gErr.amount === GOAL_AMOUNT_MISSING || gErr.term ? (
            <span style={{ ...G, fontSize: "var(--ob-fs-hint, 12px)", color: T.inkLight }}>Informe o valor e o prazo para continuar.</span>
          ) : null}
        </FormCard>
      ) : null}
    </>
  );
}

/** Valor por mês sem centavos: "R$ 834". */
const fmtPerMonth = (n) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(n);

/** "Outra data": mês e ano do prazo. */
function GoalOtherDate({ goal, year, patchGoal, error }) {
  const months = [{ value: "", label: "Mês" }, ...MONTHS_LONG.map((m, i) => ({ value: String(i + 1), label: m[0].toUpperCase() + m.slice(1) }))];
  const years = [{ value: "", label: "Ano" }, ...Array.from({ length: year ? 31 : 0 }, (_, i) => ({ value: String(year + i), label: String(year + i) }))];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 8 }}>
        <SelectField id="ob-goal-month" label="Mês do prazo" value={goal.otherMonth} onChange={(v) => patchGoal({ otherMonth: v })} options={months} />
        <SelectField id="ob-goal-year" label="Ano do prazo" value={goal.otherYear} onChange={(v) => patchGoal({ otherYear: v })} options={years} />
      </div>
      {error ? <span role="alert" style={{ ...G, fontSize: 12, color: T.red }}>{error}</span> : null}
    </div>
  );
}

/* ─── 5a. A vida da pessoa ────────────────────────────────── */
export function LifeStep({ state, dispatch, active, isMobile }) {
  return (
    <>
      <AnaBubble>Agora me conta: quais destes fazem parte da <Em>sua vida</Em>? Com isso eu monto suas <Em>categorias</Em>.<Hint>Mercado, moradia, saúde e lazer já vêm de fábrica.</Hint></AnaBubble>
      {active ? (
        <ChoiceBubbles
          label="O que faz parte da sua vida"
          multiple
          inline
          hideConfirm
          isMobile={isMobile}
          options={LIFE_OPTIONS.map((o) => ({ value: o.id, label: o.label }))}
          value={state.life}
          onChange={(next) => applyMultiChange(state.life, next, (id) => dispatch({ type: ACTIONS.TOGGLE_LIFE, id }))}
        />
      ) : (
        <Answers stepId="life" state={state} />
      )}
    </>
  );
}

/* ─── 5b. Categorias sugeridas ────────────────────────────── */
export function CategoriesStep({ state, dispatch, active, isMobile, onEnter }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const suggested = suggestedCategories(state);
  const selected = selectedCategories(state);
  const addCustom = () => {
    if (name.trim()) dispatch({ type: ACTIONS.ADD_CATEGORY, name });
    setName("");
    setAdding(false);
  };
  return (
    <>
      <AnaBubble>Montei estas <Em>{suggested.length} categorias</Em> pra você. As marcadas <Em>você</Em> vieram do que você me contou.<Hint>Toque numa para tirar ou colocar de volta.</Hint></AnaBubble>
      {active ? (
        <>
          <ChoiceBubbles
            label="Categorias"
            multiple
            inline
            hideConfirm
            isMobile={isMobile}
            options={suggested.map((c) => ({ value: c.key, label: c.label, badge: c.fromYou ? "você" : undefined }))}
            value={selected.map((c) => c.key)}
            onChange={(next) => {
              const cur = selected.map((c) => c.key);
              next.filter((k) => !cur.includes(k)).forEach((key) => dispatch({ type: ACTIONS.TOGGLE_CATEGORY, key }));
              cur.filter((k) => !next.includes(k)).forEach((key) => dispatch({ type: ACTIONS.TOGGLE_CATEGORY, key }));
            }}
          />
          {adding ? (
            <FormCard label="Resposta: nova categoria">
              <TextField id="ob-category-new" label="Nome da categoria" value={name} onChange={setName} placeholder="Ex.: Presentes" onEnter={addCustom} />
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <ChangeLink onClick={addCustom}>{name.trim() ? "Adicionar" : "Cancelar"}</ChangeLink>
              </div>
            </FormCard>
          ) : (
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <ChangeLink onClick={() => setAdding(true)}>+ Criar outra categoria</ChangeLink>
            </div>
          )}
          <div aria-live="polite" style={{ ...G, ...NUM, textAlign: "right", fontSize: "var(--ob-fs-hint, 13px)", color: T.inkLight }}>
            {selected.length} {selected.length === 1 ? "selecionada" : "selecionadas"}
          </div>
        </>
      ) : (
        <Answers stepId="categories" state={state} />
      )}
    </>
  );
}

/* ─── 6. WhatsApp ─────────────────────────────────────────── */
export function WhatsAppBlock({ state, dispatch, active, isMobile, ensureOrganization, onGrow }) {
  return (
    <>
      {state.whatsappActive === true ? (
        <AnaBubble>Recebi o seu código! Seu <Em>WhatsApp</Em> está conectado. Agora é só me mandar seus gastos por lá.</AnaBubble>
      ) : (
        <AnaBubble>Quer registrar gastos conversando comigo no <Em>WhatsApp</Em>? Me diga o seu <Em>número</Em>. Eu te mostro um <Em>código</Em>, e você me envia ele pelo WhatsApp para confirmar.</AnaBubble>
      )}
      {active ? (
        <WhatsAppStep
          ensureOrganization={ensureOrganization}
          initiallyActive={state.whatsappActive === true}
          onGrow={onGrow}
          isMobile={isMobile}
          onActiveChange={(on) => dispatch({ type: ACTIONS.SET_WHATSAPP_ACTIVE, active: on })}
        />
      ) : (
        <Answers stepId="whatsapp" state={state} />
      )}
    </>
  );
}

/* ─── 7. Pronto ───────────────────────────────────────────── */
const GREEN = { bg: "#ECFDF5", border: "#A7F3D0", ink: "#065F46", accent: "#047857" };

/** O banner "nasce" no centro e abre para os dois lados (clip-path); o conteúdo aparece logo depois. Só clip-path e opacidade. */
const GROW_CSS = `
@keyframes fincla-ob-grow{from{clip-path:inset(0 50% 0 50% round 16px)}to{clip-path:inset(0 0 0 0 round 16px)}}
@keyframes fincla-ob-grow-in{from{opacity:0}to{opacity:1}}
.fincla-ob-grow{animation:fincla-ob-grow 720ms cubic-bezier(.22,.7,.2,1) 120ms both}
.fincla-ob-grow>*{animation:fincla-ob-grow-in 360ms ease-out 560ms both}
@media (prefers-reduced-motion: reduce){.fincla-ob-grow,.fincla-ob-grow>*{animation:none}}
`;

export function InviteCard({ invite }) {
  const { open, email, status, setEmail, onEnter, setOpen, disabled } = invite;
  return (
    <div data-testid="invite-card" className="fincla-ob-grow" style={{ ...G, alignSelf: "stretch", display: "flex", flexDirection: "column", gap: 12, background: GREEN.bg, border: `1px solid ${GREEN.border}`, borderRadius: 16, padding: "12px 14px" }}>
      <style>{GROW_CSS}</style>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div aria-hidden="true" style={{ width: 40, height: 40, borderRadius: "50%", overflow: "hidden", position: "relative", flex: "none", background: "linear-gradient(160deg,#34D399,#047857)" }}>
          <img src="/ana/convidando.webp" alt="" draggable={false} style={{ position: "absolute", width: 100, left: -30, top: -4 }} />
        </div>
        <span style={{ flex: 1, fontSize: "var(--ob-fs-link, 14px)", lineHeight: 1.4, color: GREEN.ink }}>
          {open ? "Quem você quer convidar? Eu mando o convite assim que o seu Fincla estiver salvo." : "Quer organizar junto com alguém da família?"}
        </span>
        {!open ? (
          <button type="button" disabled={disabled} onClick={() => setOpen(true)} style={{ ...G, minHeight: 40, padding: "0 14px", border: "none", borderRadius: 10, background: "#fff", color: GREEN.accent, fontSize: 13, fontWeight: 700, cursor: disabled ? "default" : "pointer" }}>
            Convidar
          </button>
        ) : null}
      </div>
      {open ? (
        <>
          <TextField id="ob-invite-email" label="E-mail da pessoa" type="email" inputMode="email" value={email} onChange={setEmail} placeholder="nome@email.com" autoFocus error={status === "invalid" ? "Confira o e-mail." : ""} onEnter={onEnter} />
          <button type="button" disabled={disabled} onClick={() => setOpen(false)} style={{ ...G, alignSelf: "flex-end", minHeight: 36, border: "none", background: "transparent", color: GREEN.ink, fontSize: 13, fontWeight: 600, textDecoration: "underline", cursor: "pointer" }}>
            Agora não
          </button>
        </>
      ) : null}
    </div>
  );
}

/** Lista longa vira "A, B, C +N" (o resumo nunca cresce além do espaço). */
const compactList = (names, max = 3) => (names.length > max ? `${names.slice(0, max).join(", ")} +${names.length - max}` : names.join(", "));

export function DoneStep({ state, errorMessage, nothingDone = false, isMobile = true, dense = false, timezone = null, onTimezoneChange = null }) {
  const rows = summaryRows(state).map((r) => {
    if (r.key !== "categories" || !r.done) return { ...r, full: r.value };
    const names = selectedCategories(state).map((c) => c.label);
    return { ...r, full: r.value, value: compactList(names) };
  });
  const title = nothingDone ? (state.firstName ? `Tudo bem, ${state.firstName}!` : "Tudo bem!") : state.firstName ? `Prontinho, ${state.firstName}!` : "Prontinho!";
  const lead = nothingDone
    ? "Você configura do seu jeito. Quando quiser, é só abrir o Fincla e me chamar: eu te ajudo com a conta, o cartão e o resto."
    : "Seu Fincla já está com a sua cara. Olha o que ficou pronto:";
  return (
    <>
      {isMobile ? (
        <AnaBubble>
          <div style={{ fontSize: 17, marginBottom: 6 }}>{title}</div>
          {lead}
        </AnaBubble>
      ) : (
        <div style={{ ...G, textAlign: "center", display: "flex", flexDirection: "column", gap: 10, alignItems: "center" }}>
          <h1 data-testid="done-title" style={{ margin: 0, fontSize: "var(--ob-fs-title, 46px)", fontWeight: 800, lineHeight: 1.1, letterSpacing: "-.02em", color: T.ink }}>{title}</h1>
          <p style={{ margin: 0, fontSize: "var(--ob-fs-lead, 19px)", lineHeight: 1.5, color: T.inkMid, maxWidth: 640 }}>{lead}</p>
        </div>
      )}
      {isMobile ? (
        nothingDone ? (
          // Q3-a ("Tudo bem"): a lista de 6 some e fica só o fuso, numa lista de uma linha.
          timezone ? (
            <div role="list" aria-label="Fuso horário" data-spec="2.1.6" style={{ ...G, alignSelf: "stretch", background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, overflow: "hidden" }}>
              <OnboardingTimezoneSummary zone={timezone} onChange={onTimezoneChange} isMobile first />
            </div>
          ) : null
        ) : (
          <div role="list" aria-label="Resumo" style={{ ...G, alignSelf: "stretch", background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, overflow: "hidden" }}>
            {rows.map((r, idx) => (
              <div key={r.key} role="listitem" data-done={r.done ? "true" : "false"} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "9px 14px", borderTop: idx ? `1px solid ${T.border}` : "none", fontSize: 14 }}>
                <span style={{ color: T.inkLight, fontWeight: 600 }}>{r.label}</span>
                <span title={r.full} style={{ color: r.done ? T.ink : T.inkGhost, textAlign: "right" }}>{r.value}</span>
              </div>
            ))}
            {timezone ? <OnboardingTimezoneSummary zone={timezone} onChange={onTimezoneChange} isMobile /> : null}
          </div>
        )
      ) : (
        <div style={{ ...G, alignSelf: "stretch", display: "flex", flexDirection: "column", gap: SPACE[12], flexShrink: 0 }}>
          {nothingDone ? null : (
            <div role="list" aria-label="Resumo" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12 }}>
              {rows.map((r) => (
                <div key={r.key} role="listitem" data-done={r.done ? "true" : "false"} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: dense ? 12 : 16, padding: dense ? "8px 14px" : "14px 18px", display: "flex", flexDirection: dense ? "row" : "column", alignItems: dense ? "baseline" : "stretch", gap: dense ? 10 : 4, minWidth: 0 }}>
                  <span style={{ fontSize: "var(--ob-fs-small, 13px)", fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", color: T.inkLight }}>{r.label}</span>
                  <span title={r.full} style={{ fontSize: "var(--ob-fs-opt, 16px)", lineHeight: 1.3, fontWeight: r.done ? 600 : 400, color: r.done ? T.ink : T.inkGhost, display: "-webkit-box", WebkitLineClamp: dense ? 1 : 2, WebkitBoxOrient: "vertical", overflow: "hidden", minWidth: 0 }}>{r.value}</span>
                </div>
              ))}
            </div>
          )}
          {timezone ? <OnboardingTimezoneSummary zone={timezone} onChange={onTimezoneChange} isMobile={false} /> : null}
        </div>
      )}
      {errorMessage ? (
        <div role="alert" style={{ ...G, padding: "10px 14px", borderRadius: 12, background: T.redLight, color: T.redDeep, fontSize: 14 }}>
          Não foi possível concluir agora. {errorMessage}
        </div>
      ) : null}
    </>
  );
}

/* ─── 0. Boas-vindas (sem pergunta, como no Canvas) ───────── */
const WELCOME_CHIPS = ["Conta", "Cartão", "Renda", "Categorias", "WhatsApp"];
export function WelcomeStep({ state }) {
  return (
    <div style={{ ...G, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 16, padding: "0 12px" }}>
      <h1 className="fincla-ob-in" style={{ margin: "6px 0 0", fontSize: "var(--ob-fs-title, 28px)", fontWeight: 800, lineHeight: 1.12, letterSpacing: "-.02em", color: T.ink }}>
        {state.firstName ? `Oi, ${state.firstName}! Sou a ` : "Oi! Sou a "}
        <span style={{ fontFamily: "'Instrument Serif', serif", fontStyle: "italic", fontWeight: 400, fontSize: "1.14em" }}>Ana</span>.
      </h1>
      <p style={{ margin: 0, fontSize: "var(--ob-fs-lead, 16px)", lineHeight: 1.5, color: T.inkMid, maxWidth: 640 }}>
        Vou te fazer algumas perguntas rápidas para deixar o Fincla com a sua cara. Leva uns 2 minutos.
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
        {WELCOME_CHIPS.map((c) => (
          <span key={c} style={{ fontSize: "var(--ob-fs-small, 13px)", fontWeight: 600, color: T.inkMid, background: T.surface, border: `1px solid ${T.border}`, borderRadius: 99, padding: "6px 12px" }}>{c}</span>
        ))}
      </div>
    </div>
  );
}
