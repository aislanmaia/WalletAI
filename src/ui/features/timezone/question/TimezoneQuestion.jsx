import { Clock } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { BottomSheet } from "../../../components/BottomSheet.jsx";
import { Btn } from "../../../components/primitives.jsx";
import { useFocusTrap } from "../../../components/useFocusTrap.js";
import { useActiveOrganization } from "../../../time/ActiveOrganizationProvider.jsx";
import { deviceTimezone } from "../../../time/timezoneCatalog.js";
import { useMinuteClock } from "../../../time/useMinuteClock.js";
import { useOrganizationTimezoneActions } from "../../../time/useOrganizationTimezoneActions.js";
import { formatDayMonth, formatHour, formatWeekday, shortZoneName } from "../../../time/zonedFormat.js";
import { RADIUS, SIZE, SPACE, T } from "../../../tokens.js";
import { G, TYPE } from "../../../typography.js";
import { UndoToast } from "../../transactions/UndoToast.jsx";
import { isPasskeyOfferOpen, subscribePasskeyOffer } from "../../passkeys/passkeyOfferOpenState.js";
import { dismissTimezoneQuestion, isTimezoneQuestionDismissed } from "./dismissedFlag.js";
import { evaluateTimezoneQuestion } from "./timezoneQuestionRule.js";

// SPEC-telas §2.5 (pergunta única), F-Q1..F-Q4, §5 "Pergunta", §6 "Pergunta".
// `data-spec="2.5.<linha>"`: 1 contêiner, 2 ícone, 3 título, 4 corpo, 5 comparação, 6 nota, 7 botões.
// Celular: folha (`BottomSheet` sem cabeçalho: arrasto/Esc/véu, e um "Fechar" só para leitor de tela). Computador: janela de 500 no molde de `PaidEffectDialog` (sem `ModalShell`).

const SAVE_ERROR = "Não foi possível salvar agora. Tente de novo.";
const UNDO_ERROR = "Não foi possível desfazer. Tente de novo.";
const FORBIDDEN = "Só a dona da organização pode trocar o fuso.";
const UNDOING = "Desfazendo…";
const NOTE = "Nenhum lançamento muda de data. Esta pergunta não aparece de novo; dá para trocar em Perfil › Organização.";
const TITLE_TRACKING = "-0.01em"; // tokens-ok: letter-spacing do título na prancha Pergunta-celular (TYPE.drawerTitle não tem; sem ele quebra em 2 linhas aos 390)
const ICON_BOX = 48; // tokens-ok: ícone 48×48 (SPEC §2.5 linha 2; valor sem token)
const ICON_SIZE = 24; // tokens-ok: relógio 24 (SPEC §2.5 linha 2)
const TITLE_BODY_GAP = 6; // tokens-ok: gap 6 do título ao corpo (SPEC §2.5 linha 4)
const LABEL_STYLE = { ...G, fontSize: 11, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: T.inkLight }; // tokens-ok: rótulo 11/700 maiúsculas (SPEC §2.5 linha 5; sem token)
// "Fechar" só para leitor de tela (a folha do celular não tem cabeçalho): fora da vista, o visual da prancha não muda.
const SR_ONLY = { position: "absolute", width: 1, height: 1, margin: -1, padding: 0, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap", border: 0 }; // tokens-ok: técnica de texto só para leitor de tela (1 px), sem token
const COMPARISON_PAD = `${SPACE[10]}px ${SPACE[14]}px`;

const asKey = (organizationId) => organizationId ?? "none";

const anotherModalOpen = () => document.querySelector('[aria-modal="true"]') !== null;

/** Muda quando outra folha ou janela (`aria-modal="true"`) abre ou fecha. Só observa enquanto a pergunta espera a vez. */
function useModalChanges(active) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const observer = new MutationObserver(() => setTick((n) => n + 1));
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-modal"] });
    return () => observer.disconnect();
  }, [active]);
  return tick;
}

function Comparison({ organizationZone, deviceZone, now }) {
  const cell = (zone) => (
    <span style={{ display: "flex", flexDirection: "column", gap: SPACE[2], minWidth: 0 }}>
      <span style={LABEL_STYLE}>{shortZoneName(zone)}</span>
      <span style={{ ...TYPE.chipValue, color: T.ink }}>{`${formatWeekday(now, zone)}, ${formatDayMonth(now, zone)} · ${formatHour(now, zone)}`}</span>
    </span>
  );
  return (
    <div data-spec="2.5.5" style={{ border: `1px solid ${T.border}`, borderRadius: RADIUS.chip, padding: COMPARISON_PAD, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: SPACE[8] }}>
      {cell(organizationZone)}
      {cell(deviceZone)}
    </div>
  );
}

function Body({ organizationZone, deviceZone, now, isMobile, busy, error, onUse, onKeep, onClose }) {
  const org = shortZoneName(organizationZone);
  const device = shortZoneName(deviceZone);
  const title = `Parece que você está em ${device}`;
  const keep = (
    <Btn variant="secondary" size={isMobile ? "xl" : "lg"} full={isMobile} disabled={busy} onClick={onKeep}>{`Manter ${org}`}</Btn>
  );
  const use = (
    <Btn variant="dark" size={isMobile ? "cta" : "lg"} full={isMobile} disabled={busy} onClick={onUse} style={isMobile ? { ...TYPE.buttonMobile, borderRadius: RADIUS.chip } : undefined}>{`Usar ${device}`}</Btn>
  );
  return (
    <>
      {isMobile ? <button type="button" style={SR_ONLY} disabled={busy} onClick={onClose}>Fechar</button> : null}
      <div data-spec="2.5.2" aria-hidden="true" style={{ width: ICON_BOX, height: ICON_BOX, borderRadius: RADIUS.chip, background: T.blueLight, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Clock size={ICON_SIZE} strokeWidth={1.8} color={T.blueDeep} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: TITLE_BODY_GAP }}>
        <h2 data-spec="2.5.3" style={{ ...TYPE.drawerTitle, letterSpacing: TITLE_TRACKING, margin: 0, color: T.ink }}>{title}</h2>
        <p data-spec="2.5.4" style={{ ...TYPE.rowTextSheet, margin: 0, color: T.inkMid }}>
          {`Sua organização usa o horário de ${org}. Quer usar o de ${device}? Ele define o "hoje" e o saldo de todos da organização.`}
        </p>
      </div>
      <Comparison organizationZone={organizationZone} deviceZone={deviceZone} now={now} />
      <p data-spec="2.5.6" style={{ ...TYPE.note, margin: 0, color: T.inkMid }}>{NOTE}</p>
      {error ? <div role="alert" style={{ ...TYPE.note, color: T.redDeep }}>{error}</div> : null}
      <div data-spec="2.5.7" style={{ display: "flex", flexDirection: isMobile ? "column" : "row", justifyContent: "flex-end", gap: SPACE[10] }}>
        {isMobile ? <>{use}{keep}</> : <>{keep}{use}</>}
      </div>
    </>
  );
}

/** Conteúdo da folha do celular: o foco inicial é ele (como na janela do computador), nunca o "Usar": um Enter não troca o fuso. */
function SheetContent({ children }) {
  const ref = useRef(null);
  // O `BottomSheet` foca o 1º controle no efeito dele, que roda depois do nosso: tomamos o foco de volta logo depois.
  useEffect(() => { queueMicrotask(() => ref.current?.focus({ preventScroll: true })); }, []);
  return (
    <div ref={ref} data-spec="2.5.1" tabIndex={-1} style={{ display: "flex", flexDirection: "column", gap: SPACE[14], paddingTop: SPACE[14], position: "relative", outline: "none" }}>{children}</div>
  );
}

function Desktop({ title, busy, onDismiss, children }) {
  const ref = useRef(null);
  useFocusTrap(ref, true);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (event) => { if (event.key === "Escape" && !busy) onDismiss(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onDismiss]);
  return (
    <div onClick={() => { if (!busy) onDismiss(); }} style={{ position: "fixed", inset: 0, zIndex: 400, background: T.scrim, display: "flex", alignItems: "center", justifyContent: "center", padding: SPACE[16] }}>
      <div ref={ref} data-spec="2.5.1" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onClick={(event) => event.stopPropagation()}
        style={{ background: T.surface, border: `1px solid ${T.border}`, boxShadow: T.drawer, borderRadius: RADIUS.modal, width: SIZE.dialog, maxWidth: "100%", maxHeight: "100%", overflowY: "auto", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: SPACE[14], padding: `${SPACE[20]}px ${SPACE[24]}px`, outline: "none" }}>
        {children}
      </div>
    </div>
  );
}

/**
 * A pergunta única à dona (F-Q1): o fuso do aparelho não é o da organização, e ela ainda não o confirmou.
 * Props do App: `userId`, `organizationId` (a ativa), `role` (papel nela), `isClientView`, `sessionReady`,
 * `onboardingRequired`, `pathname`, `isMobile`; `deviceZone` só para teste (senão o do aparelho).
 * "Usar" troca (PATCH) e mostra o desfazer; "Manter" confirma o fuso atual; ✕/Esc/véu/arrasto só gravam a bandeira local.
 */
export function TimezoneQuestion({ userId = null, organizationId = null, role = null, isClientView = false, sessionReady = false, onboardingRequired = false, pathname = "", isMobile = false, deviceZone }) {
  const { organization } = useActiveOrganization();
  const { change, confirm, undoLastChange } = useOrganizationTimezoneActions();
  const now = useMinuteClock();
  const device = useMemo(() => deviceZone ?? deviceTimezone(), [deviceZone]);
  const passkeyOpen = useSyncExternalStore(subscribePasskeyOffer, isPasskeyOfferOpen, () => false);

  const [, bump] = useState(0);
  const [latchedFor, setLatchedFor] = useState(null);
  const [closedFor, setClosedFor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const toastId = useRef(0);
  const undoing = useRef(false);

  const dismissed = isTimezoneQuestionDismissed(userId, organization?.id);
  const base = { sessionReady, onboardingRequired, isClientView, role, organizationId, organization, deviceZone: device, pathname, dismissed, now };
  const candidate = evaluateTimezoneQuestion({ ...base, otherDialogOpen: false }).show && closedFor !== organization?.id;
  const latched = candidate && latchedFor === organization?.id;
  const modalTick = useModalChanges(candidate && !latched);

  // Depois de aberta, a pergunta fica; antes, espera o convite de passkey e qualquer outra folha/janela fecharem.
  useEffect(() => {
    if (candidate && !latched && !passkeyOpen && !anotherModalOpen()) setLatchedFor(organization.id);
    else if (!candidate && latchedFor !== null) setLatchedFor(null);
  }, [candidate, latched, passkeyOpen, modalTick, latchedFor, organization?.id]);

  // Troca de organização: nada em voo nem de erro da anterior sobrevive.
  const activeId = organization?.id ?? null;
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  useEffect(() => { setBusy(false); setError(null); setToast(null); }, [activeId]);

  const showToast = useCallback((label, withUndo) => { toastId.current += 1; setToast({ id: toastId.current, label, withUndo }); }, []);

  const dismiss = useCallback(() => {
    if (busy) return;
    dismissTimezoneQuestion(userId, organization?.id);
    // Em memória também: sem armazenamento (ou sem usuário) a bandeira não grava, e a pergunta fecha do mesmo jeito.
    setClosedFor(organization?.id ?? null);
    bump((n) => n + 1);
  }, [busy, userId, organization?.id]);

  const run = useCallback(async (action) => {
    if (busy) return;
    const startedFor = activeIdRef.current;
    setBusy(true);
    setError(null);
    const result = await action();
    // A organização mudou no meio (inclusive durante a releitura de um 409): a resposta é da anterior e some sem rastro.
    if (result.kind === "stale" || activeIdRef.current !== startedFor) return;
    setBusy(false);
    if (result.ok) return result;
    if (result.kind === "conflict" && result.organization?.timezone) {
      setClosedFor(result.organization.id);
      showToast(`O fuso da organização já foi definido: ${shortZoneName(result.organization.timezone)}. Para trocar, use Perfil › Organização.`, false);
      return result;
    }
    setError(SAVE_ERROR);
    return result;
  }, [busy, showToast]);

  const onUse = () => run(() => change(device)).then((result) => { if (result?.ok) showToast(`Fuso da organização: ${shortZoneName(result.organization.timezone)}.`, true); });
  const onKeep = () => run(() => confirm(organization.timezone));
  const onUndo = async () => {
    if (undoing.current) return;
    undoing.current = true;
    // "Desfazendo…": sem botão e sem cronômetro até a resposta.
    toastId.current += 1;
    setToast({ id: toastId.current, label: UNDOING, withUndo: false, pending: true });
    const result = await undoLastChange();
    undoing.current = false;
    if (result.ok || result.kind === "stale") { setToast(null); return; }
    showToast(result.kind === "forbidden" ? FORBIDDEN : UNDO_ERROR, true);
  };

  const toastView = <UndoToast toast={toast} variant={toast?.withUndo ? "default" : "cards"} ttlMs={toast?.pending ? null : undefined} onUndo={toast?.withUndo ? onUndo : undefined} onDismiss={() => setToast(null)} isMobile={isMobile} />;
  if (!latched) return toastView;

  const title = `Parece que você está em ${shortZoneName(device)}`;
  const body = <Body organizationZone={organization.timezone} deviceZone={device} now={now} isMobile={isMobile} busy={busy} error={error} onUse={onUse} onKeep={onKeep} onClose={dismiss} />;
  return (
    <>
      {isMobile ? (
        <BottomSheet key={organization.id} native hideHeader trapFocus writes="change" title={title} ariaLabel={title} dismissible={!busy} backdropDismissible={!busy} onClose={dismiss}>
          <SheetContent>{body}</SheetContent>
        </BottomSheet>
      ) : (
        <Desktop key={organization.id} title={title} busy={busy} onDismiss={dismiss}>{body}</Desktop>
      )}
      {toastView}
    </>
  );
}
