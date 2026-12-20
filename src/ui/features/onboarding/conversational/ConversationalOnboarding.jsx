import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { T } from "../../../tokens";
import { G } from "../../../typography";
import { formatOnboardingApiError } from "../../../data/onboardingAdapter";
import { resolveOnboardingOrganization } from "../onboardingApi.js";
import { initialOnboardingZone } from "../../timezone/onboarding/onboardingTimezone.js";
import { deviceTimezone } from "../../../time/timezoneCatalog.js";
import { todayInZone } from "../../../time/zonedFormat.js";
import { buildOrganizationDescription } from "../onboardingValueUtils.js";
import { AnaPopFigure, AnaPose } from "./AnaPose.jsx";
import { DOUBT_POSE, ERROR_POSE, SKIP_POSE, poseForStep } from "./anaPoses.js";
import { LivePreviewPanel } from "./LivePreviewPanel.jsx";
import { OnboardingBackdrop } from "./OnboardingBackdrop.jsx";
import { OnboardingHeader } from "./OnboardingHeader.jsx";
import { PrimaryButton, SecondaryLink } from "./OnboardingFields.jsx";
import {
  AccountStep,
  CardStep,
  CategoriesStep,
  LifeStep,
  DoneStep,
  GoalStep,
  InviteCard,
  IncomeStep,
  MotiveStep,
  WelcomeStep,
  WhatsAppBlock,
} from "./StepBlocks.jsx";
import { Thread } from "./Thread.jsx";
import { scaleVars, ux } from "./uiScale.js";
import {
  ACTIONS,
  OPEN_FINANCE_ENABLED,
  STEPS,
  canAdvance,
  cardErrors,
  initialState,
  inviteEmailStatus,
  summaryRows,
  isMotivesValid,
  reducer,
  toSubmitData,
} from "./flowModel.js";

const RESET = "reset";

/**
 * Envolve o reducer do modelo: guarda `visited` (passos que já têm balões na conversa) e aceita `reset`
 * (só aqui): "Voltar" depois de "Prefiro configurar por conta própria" recomeça limpo, guardando só os motivos.
 */
function rootReducer(state, action) {
  if (action.type === RESET) return { ...initialState(state.firstName, state.today), motives: state.motives, visited: [0] };
  const nextState = reducer(state, action);
  if (nextState === state || state.visited.includes(nextState.step)) return nextState;
  return { ...nextState, visited: [...state.visited, nextState.step].sort((x, y) => x - y) };
}
const initWithVisited = ({ firstName, today }) => ({ ...initialState(firstName, today), visited: [0] });

const firstNameOf = (fullName) => String(fullName ?? "").trim().split(/\s+/)[0] ?? "";

const CLEAN_CENTER = "radial-gradient(circle at 22% 42%, #F8F7F5 6%, rgba(248,247,245,.74) 30%, transparent 100%)";

const PAGE_IN_CSS = `
@keyframes fincla-ob-page{from{opacity:0;transform:translateY(56px)}to{opacity:1;transform:none}}
.fincla-ob-page{animation:fincla-ob-page 560ms cubic-bezier(.22,.7,.2,1) both}
@keyframes fincla-ob-step-f{from{opacity:0;transform:translateY(42px)}to{opacity:1;transform:none}}
@keyframes fincla-ob-step-b{from{opacity:0;transform:translateY(-42px)}to{opacity:1;transform:none}}
@keyframes fincla-ob-panel{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}
.fincla-ob-step-f{animation:fincla-ob-step-f 520ms cubic-bezier(.22,.7,.2,1) both}
.fincla-ob-step-b{animation:fincla-ob-step-b 520ms cubic-bezier(.22,.7,.2,1) both}
.fincla-ob-panel{animation:fincla-ob-panel 520ms cubic-bezier(.22,.7,.2,1) 100ms both}
@media (prefers-reduced-motion: reduce){.fincla-ob-page,.fincla-ob-step-f,.fincla-ob-step-b,.fincla-ob-panel{animation:none}}
`;

/** Coluna da Ana no desktop: o círculo cresce com a tela (em unidades ob). */
const DESK_ANA_W = 380;
const DESK_FLOW_W = 1280;

function Block({ id, pose, active, blockRef, page, pop, isMobile, dir, children }) {
  const isDone = id === "done";
  const isWelcome = id === "welcome";
  const solo = isDone || isWelcome;

  if (!isMobile) {
    const slide = dir < 0 ? "fincla-ob-step-b" : "fincla-ob-step-f";
    if (solo) {
      return (
        // Cabe sempre na altura disponível: a Ana é a parte elástica (encolhe antes de qualquer rolagem), o resto tem tamanho fixo.
        <section data-step-block={id} data-active="true" ref={blockRef} className={slide} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: isDone ? "flex-end" : "center", gap: ux(16), margin: "0 auto", width: "100%", maxWidth: ux(1020), height: "100%", minHeight: 0 }}>
          <div style={{ flex: `1 1 ${ux(isWelcome ? 300 : 250)}`, minHeight: 0, maxHeight: ux(isWelcome ? 330 : 270), display: "flex", justifyContent: "center", alignItems: "center", width: "100%" }}>
            <AnaPopFigure pose={pose} width="auto" style={{ height: "100%", maxHeight: "100%" }} />
          </div>
          {children}
        </section>
      );
    }
    return (
      <section data-step-block={id} data-active="true" ref={blockRef} className={slide} style={{ display: "grid", gridTemplateColumns: `${ux(DESK_ANA_W)} minmax(0, 1fr)`, columnGap: ux(28), alignItems: "start", width: "100%", maxWidth: ux(DESK_FLOW_W), margin: "auto" }}>
        <div style={{ position: "sticky", top: 8 }}>
          <AnaPopFigure pose={pose} width="100%" />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--ob-gap, 10px)", minWidth: 0 }}>{children}</div>
      </section>
    );
  }

  const center = active && (isDone || pop);
  const pageStyle = page ? { flexShrink: 0, minHeight: "100%", paddingTop: 16, paddingBottom: 24, boxSizing: "border-box", ...(isWelcome ? { justifyContent: "center" } : null) } : null;
  return (
    <section
      data-step-block={id}
      data-active={active ? "true" : "false"}
      ref={blockRef}
      style={{ display: "flex", flexDirection: "column", gap: 10, ...pageStyle }}
    >
      <div style={{ display: "flex", justifyContent: center ? "center" : "flex-start" }}>
        {active ? <AnaPopFigure pose={pose} width={solo ? (isDone ? 230 : 300) : 190} /> : <AnaPose pose={pose} size={32} style={{ borderRadius: 16 }} />}
      </div>
      {children}
    </section>
  );
}

/**
 * Onboarding conversacional com a Ana (spec qa/onboarding-SPEC.md). Substitui `OnboardingFlow`.
 * `onComplete({ ...toSubmitData(state, { timezone }), inviteEmails? })`; `inviteEmails` (opcional) leva o e-mail digitado em "Convidar alguém"; o convite sai depois que tudo foi salvo.
 *
 * Decisão sobre o WhatsApp: o vínculo precisa de organização. Ela é criada (ou reaproveitada) só quando o usuário pede o
 * código no passo 6, via `resolveOnboardingOrganization`; a saga final usa o mesmo caminho e reaproveita essa organização.
 */
export function ConversationalOnboarding({ onComplete, isMobile = false, isSubmitting = false, errorMessage = "", ownerName = "" }) {
  const firstName = firstNameOf(ownerName);
  // F-K1: o fuso inicial é o do aparelho (sem ele, America/Sao_Paulo); a pessoa troca no resumo.
  const [timezone, setTimezone] = useState(() => initialOnboardingZone(deviceTimezone()));
  const initialTimezone = useRef(timezone).current;
  // F-H5: o "hoje" do cadastro (prazo da meta) é o dia nesse fuso, fixado ao abrir, como o fuso da organização criada.
  const [state, dispatch] = useReducer(rootReducer, { firstName, today: todayInZone(new Date(), initialTimezone) }, initWithVisited);
  const [cardSub, setCardSub] = useState(0);
  const [grow, setGrow] = useState(0);
  const [welcomed, setWelcomed] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const inviteStatus = inviteOpen ? inviteEmailStatus(inviteEmail) : "empty";
  const onGrow = useCallback(() => setGrow((g) => g + 1), []);

  const visited = state.visited;

  const blockRefs = useRef({});
  const prevStep = useRef(state.step);
  const stepChanged = prevStep.current !== state.step;
  const dirRef = useRef(1);
  if (stepChanged) dirRef.current = state.step > prevStep.current ? 1 : -1;
  useEffect(() => { prevStep.current = state.step; });

  // Organização do WhatsApp (passo 6): uma só promessa, reaproveitada.
  const orgPromise = useRef(null);
  const ensureOrganization = useCallback(() => {
    if (!orgPromise.current) {
      orgPromise.current = resolveOnboardingOrganization({
        name: firstName ? `Finanças de ${firstName}` : "Minhas finanças",
        description: buildOrganizationDescription("personal"),
        org_type: "personal",
        timezone: initialTimezone,
      })
        .then(({ organization }) => {
          if (!organization?.id) throw new Error("Não foi possível criar sua organização. Tente novamente.");
          return organization.id;
        })
        .catch((error) => {
          orgPromise.current = null;
          throw new Error(error instanceof Error && error.message.startsWith("Não foi") ? error.message : formatOnboardingApiError(error));
        });
    }
    return orgPromise.current;
  }, [firstName, initialTimezone]);

  const stepId = STEPS[state.step];
  const mode = !welcomed ? "welcome" : stepId === "done" ? "done" : "middle";
  const next = () => dispatch({ type: ACTIONS.NEXT });

  const handleBack = () => {
    if (state.step === 0 && !state.skipAll) {
      setWelcomed(false);
      return;
    }
    if (state.skipAll) {
      dispatch({ type: RESET });
      setCardSub(0);
      return;
    }
    dispatch({ type: ACTIONS.BACK });
  };
  const handleSkip = () => dispatch({ type: stepId === "motive" ? ACTIONS.NEXT : ACTIONS.SKIP_STEP });
  const skipAllNow = () => { setWelcomed(true); dispatch({ type: ACTIONS.SKIP_ALL }); };

  const finish = () => {
    if (isSubmitting || inviteStatus === "invalid") return;
    onComplete?.({ ...toSubmitData(state, { timezone }), ...(inviteStatus === "ok" ? { inviteEmails: [inviteEmail.trim()] } : {}) });
  };

  // Rodapé: botão principal e link secundário de cada passo.
  const cardErr = cardErrors(state);
  const cardSubOk = [
    Boolean(state.card.nickname.trim()),
    Boolean(state.card.brand),
    !cardErr.last4,
    !cardErr.closingDay && !cardErr.dueDay,
    !cardErr.limit,
  ];
  let footer = { primary: null, secondary: null };
  switch (stepId) {
    case "motive":
      footer = { primary: { label: "Continuar", disabled: !isMotivesValid(state), onClick: next }, secondary: null };
      break;
    case "account":
      footer.primary = { label: "Criar conta e continuar", disabled: !canAdvance(state), onClick: next };
      break;
    case "card":
      if (state.card.hasCard === false) footer.primary = { label: "Continuar sem cartão", onClick: next };
      else if (state.card.hasCard === true) {
        footer.secondary = { label: "Não tenho o cartão agora", onClick: () => { dispatch({ type: ACTIONS.PATCH_CARD, patch: { hasCard: false } }); next(); } };
        if (cardSub === 4) {
          footer.primary = { label: "Salvar cartão", disabled: !canAdvance(state), onClick: next };
          footer.secondary = { label: "Pular limite", onClick: () => { dispatch({ type: ACTIONS.PATCH_CARD, patch: { limit: "" } }); next(); } };
        } else if (cardSub !== 1) {
          footer.primary = { label: "Continuar", disabled: !cardSubOk[cardSub], onClick: () => setCardSub(cardSub + 1) };
        }
      }
      break;
    case "income":
      footer.primary = { label: "Continuar", disabled: !canAdvance(state), onClick: next };
      break;
    case "goal":
      footer = { primary: { label: "Continuar", disabled: !canAdvance(state), onClick: next }, secondary: { label: "Pular esta etapa", onClick: () => dispatch({ type: ACTIONS.SKIP_STEP }) } };
      break;
    case "life":
      footer = { primary: { label: "Montar minhas categorias", onClick: next }, secondary: { label: "Pular esta etapa", onClick: () => dispatch({ type: ACTIONS.SKIP_STEP }) } };
      break;
    case "categories":
      footer.primary = { label: "Ficou ótimo", disabled: !canAdvance(state), onClick: next };
      break;
    case "whatsapp":
      // Já conectado: "Conectar depois" contradiz a tela, só sobra Concluir.
      footer = {
        primary: { label: "Concluir", disabled: !state.whatsappActive, onClick: next },
        secondary: state.whatsappActive ? null : { label: "Conectar depois", onClick: () => dispatch({ type: ACTIONS.SKIP_STEP }) },
      };
      break;
    case "done":
      footer = {
        primary: { label: isSubmitting ? "Salvando…" : errorMessage ? "Tentar de novo" : "Ver meu Fincla", disabled: isSubmitting || inviteStatus === "invalid", onClick: () => finish() },
        secondary: null,
      };
      break;
    default:
      break;
  }
  if (!welcomed) footer = { primary: { label: "Vamos lá", onClick: () => setWelcomed(true) }, secondary: { label: "Prefiro configurar por conta própria", onClick: skipAllNow } };
  const onEnter = () => { if (footer.primary && !footer.primary.disabled) footer.primary.onClick(); };

  const nothingDone = state.skipAll || summaryRows(state).every((r) => !r.done);
  const poseFor = (index) => {
    const id = STEPS[index];
    if (id === "income" && index === state.step && (state.income.kind === "varies" || state.income.kind === "skip")) return DOUBT_POSE;
    if (id === "done" && errorMessage) return ERROR_POSE;
    if (id === "done" && nothingDone) return SKIP_POSE;
    return poseForStep(index + 1);
  };

  const renderBlock = (index) => {
    if (index === -1) {
      return (
        <Block key="welcome" id="welcome" pose="waving" active page={isMobile} pop isMobile={isMobile} dir={1} blockRef={() => {}}>
          <WelcomeStep state={state} />
        </Block>
      );
    }
    const id = STEPS[index];
    const active = index === state.step;
    const common = { state, dispatch, active, isMobile, onEnter };
    let content = null;
    switch (id) {
      case "motive": content = <MotiveStep {...common} />; break;
      case "account": content = <AccountStep {...common} />; break;
      case "card": content = <CardStep {...common} cardSub={cardSub} setCardSub={setCardSub} />; break;
      case "income": content = <IncomeStep {...common} />; break;
      case "goal": content = <GoalStep {...common} />; break;
      case "life": content = <LifeStep {...common} />; break;
      case "categories": content = <CategoriesStep {...common} />; break;
      case "whatsapp": content = <WhatsAppBlock {...common} ensureOrganization={ensureOrganization} onGrow={onGrow} />; break;
      case "done": content = <DoneStep state={state} errorMessage={errorMessage} nothingDone={nothingDone} isMobile={isMobile} dense={inviteOpen} timezone={timezone} onTimezoneChange={setTimezone} />; break;
      default: break;
    }
    return (
      <Block key={isMobile ? id : `${id}-${state.step}`} id={id} pose={poseFor(index)} active={active} page={isMobile} pop={id === "done"} isMobile={isMobile} dir={dirRef.current} blockRef={(el) => { blockRefs.current[index] = el; }}>
        {content}
      </Block>
    );
  };

  const scrollKey = `${mode}|${state.step}|${cardSub}|${state.card.hasCard}|${state.income.kind}|${state.goal.name}|${state.goal.none}|${grow}|${visited.length}|${Boolean(errorMessage)}`;
  const target = useMemo(() => (stepChanged ? () => blockRefs.current[state.step] ?? null : undefined), [stepChanged, state.step]);

  const inviteProps = { open: inviteOpen, email: inviteEmail, status: inviteStatus, setEmail: setInviteEmail, onEnter, setOpen: (v) => { setInviteOpen(v); if (!v) setInviteEmail(""); }, disabled: isSubmitting };
  const mobileFooter = (
    <footer style={{ ...G, position: "relative", zIndex: 1, display: "flex", flexDirection: "column", alignItems: "stretch", gap: 4, padding: `10px 16px calc(12px + env(safe-area-inset-bottom, 0px))`, borderTop: `1px solid ${T.border}`, background: "rgba(255,255,255,.88)" }}>
      {stepId === "done" ? <div style={{ marginBottom: 6 }}><InviteCard invite={inviteProps} /></div> : null}
      {footer.primary ? (
        <PrimaryButton isMobile disabled={footer.primary.disabled} onClick={footer.primary.onClick}>{footer.primary.label}</PrimaryButton>
      ) : null}
      {footer.secondary ? (
        <SecondaryLink disabled={footer.secondary.disabled} onClick={footer.secondary.onClick}>{footer.secondary.label}</SecondaryLink>
      ) : null}
    </footer>
  );
  // Desktop: o botão fica alinhado à coluna da conversa (à direita, largura do texto); na boas-vindas e no final, centralizado.
  const autoBtn = { width: "auto", minWidth: ux(240), padding: `0 ${ux(32)}`, borderRadius: 14 };
  const desktopPrimary = footer.primary ? <PrimaryButton disabled={footer.primary.disabled} onClick={footer.primary.onClick} style={autoBtn}>{footer.primary.label}</PrimaryButton> : null;
  const desktopSecondary = footer.secondary ? <SecondaryLink disabled={footer.secondary.disabled} onClick={footer.secondary.onClick}>{footer.secondary.label}</SecondaryLink> : null;
  const centered = mode !== "middle";
  const desktopFooter = (
    <footer style={{ ...G, position: "relative", zIndex: 1, display: "flex", justifyContent: "center", padding: `${ux(12)} ${ux(40)} ${ux(28)}` }}>
      {centered ? (
        <div style={{ width: "100%", maxWidth: ux(mode === "done" ? 1020 : 640), display: "flex", flexDirection: "column", alignItems: "center", gap: ux(10) }}>
          {stepId === "done" ? <InviteCard invite={inviteProps} /> : null}
          {desktopPrimary}
          {desktopSecondary}
        </div>
      ) : (
        <div style={{ width: "100%", maxWidth: ux(1280), paddingLeft: `calc(${ux(380)} + ${ux(28)})`, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "space-between", gap: ux(16) }}>
          <div>{desktopSecondary}</div>
          <div>{desktopPrimary}</div>
        </div>
      )}
    </footer>
  );
  const footerNode = isMobile ? mobileFooter : desktopFooter;

  const aurora = isMobile && mode !== "middle";
  // A tela de boas-vindas e a final são "exclusivas" (aparecem sozinhas); do passo 1 ao 6 formam a conversa.
  const lastIdx = STEPS.length - 1;
  // Celular: a conversa inteira (uma "página" por passo). Desktop: um passo por vez; o painel à direita guarda o histórico.
  const shown = mode === "welcome" ? [-1] : mode === "done" ? [lastIdx] : isMobile ? visited.filter((i) => i < lastIdx) : [state.step];
  const movedOnce = useRef(false);
  if (mode !== "welcome") movedOnce.current = true; // a 1ª tela entra sem animação; depois toda troca de modo desliza
  const conversation = (
    <div style={{ position: "relative", flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {!isMobile ? <div aria-hidden="true" data-testid="clean-center" style={{ position: "absolute", inset: 0, background: CLEAN_CENTER, pointerEvents: "none", zIndex: 0 }} /> : null}
      {mode !== "welcome" ? (
        <div style={{ position: "relative", zIndex: 1 }}>
          <OnboardingHeader step={state.step + 1} onBack={handleBack} onSkip={handleSkip} isMobile={isMobile} showBack minimal={mode === "done"} />
        </div>
      ) : null}
      <Thread key={mode} className={movedOnce.current && isMobile ? "fincla-ob-page" : undefined} pages={isMobile} scrollKey={scrollKey} target={target} style={{ position: "relative", zIndex: 1, ...(isMobile ? null : { padding: `${ux(8)} ${ux(40)} ${stepId === "done" ? 0 : ux(24)}` }) }}>
        <style>{PAGE_IN_CSS}</style>
        {shown.map(renderBlock)}
      </Thread>
      {footerNode}
    </div>
  );

  return (
    <div
      data-testid="conversational-onboarding"
      data-layout={isMobile ? "mobile" : "desktop"}
      data-open-finance={OPEN_FINANCE_ENABLED ? "on" : "off"}
      style={{ ...G, ...scaleVars(isMobile), position: "relative", height: "100%", width: "100%", display: "flex", flexDirection: isMobile ? "column" : "row", overflow: "hidden", background: T.bg }}
    >
      <OnboardingBackdrop variant={aurora ? "aurora" : "blobs"} isMobile={isMobile} />
      {conversation}
      {!isMobile && mode === "middle" ? <div className="fincla-ob-panel" style={{ position: "relative", zIndex: 1, display: "flex", minHeight: 0 }}><LivePreviewPanel state={state} onJump={(step) => dispatch({ type: ACTIONS.GO_TO, step })} /></div> : null}
    </div>
  );
}
