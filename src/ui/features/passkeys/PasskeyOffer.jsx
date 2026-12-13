import { WebAuthnAbortService } from "@simplewebauthn/browser";
import { useCallback, useEffect, useRef, useState } from "react";

import { SESSION_ENDED_EVENT, getSessionUserId, isSessionReady } from "../../../pwa/sessionSignal.js";
import { GESTURE_LOST, REGISTER_ALREADY, TOO_MANY_ATTEMPTS, describeRegisterError, isApiError, isTooManyAttempts, registerThisDevice, resumeRegistration } from "./passkeyActions.js";
import { PasskeyOfferSheet } from "./PasskeyOfferSheet.jsx";
import { usePasswordRequest } from "./PasskeyPasswordPrompt.jsx";
import { getOfferCopy } from "./passkeyOfferCopy.js";
import { PASSKEY_OFFER_EVENT } from "./passkeyEvents.js";
import { hasPlatformAuthenticator, isPasskeyCancel, readPasskeyEnvironment } from "./passkeyPlatform.js";

const ROUTE_RECHECK_MS = 500;
const WIDE_QUERY = "(min-width: 768px)";
export const offerDismissedKey = (userId) => `fincla_passkey_offer_dismissed:${userId}`;

/** Telas em que um convite atrapalha: pagamento, consentimento OAuth, onboarding e login. */
const BLOCKED_ROUTES = /^\/(checkout|oauth|onboarding|login)(\/|$)/;
export const offerAllowedHere = (pathname) => !BLOCKED_ROUTES.test(pathname || "");

export const NETWORK_ERROR = "Sem conexão ou erro no nosso sistema. Verifique a internet e tente de novo.";

/** Texto da caixa vermelha: o do backend quando ele respondeu com um erro do pedido; senão "sem conexão ou erro no sistema". */
function offerErrorMessage(error) {
  if (error?.gestureLost) return GESTURE_LOST;
  if (error?.name === "InvalidStateError") return REGISTER_ALREADY;
  if (isTooManyAttempts(error)) return TOO_MANY_ATTEMPTS;
  if (isApiError(error) && error.response.status < 500) return describeRegisterError(error) || NETWORK_ERROR;
  return NETWORK_ERROR;
}

// Leitura/assinatura de "o convite está aberto" para quem precisa esperar a vez dele (a pergunta única do fuso).
let offerOpen = false;
const offerListeners = new Set();
export const isPasskeyOfferOpen = () => offerOpen;
export function subscribePasskeyOffer(listener) {
  offerListeners.add(listener);
  return () => { offerListeners.delete(listener); };
}
function publishOfferOpen(open) {
  if (offerOpen === open) return;
  offerOpen = open;
  offerListeners.forEach((listener) => listener());
}

const isWide = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(WIDE_QUERY).matches;

function readDismissed(userId) {
  try { return window.localStorage.getItem(offerDismissedKey(userId)) === "1"; } catch { return false; }
}
function writeDismissed(userId) {
  try { window.localStorage.setItem(offerDismissedKey(userId), "1"); } catch { /* sem armazenamento: o convite pode voltar */ }
}

/**
 * Convite "Entrar mais rápido da próxima vez?", mostrado depois de um login por SENHA feito na TELA DE LOGIN.
 * Mora num root próprio (ver `mountPasskeyOffer`) e ouve o aviso que o `LoginPage` dispara.
 * Só abre se, na hora, a sessão estiver pronta (do mesmo usuário), com onboarding concluído e fora de
 * checkout/oauth/onboarding/login; do contrário não mostra e não guarda para depois.
 * Também exige autenticador do aparelho e que ESTE aparelho ainda não tenha ativado nem recusado (flag local por usuário,
 * gravada ao ativar com sucesso ou no "Agora não"); passkeys de outros aparelhos da conta não contam.
 * Fecha sozinho quando a sessão acaba.
 */
export function PasskeyOffer() {
  const [userId, setUserId] = useState(null);
  // "invite" | "activating" | "error" | "success"
  const [phase, setPhase] = useState("invite");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(null);
  const acceptGen = useRef(0);
  const passwordRequest = usePasswordRequest();
  const { request: requestPassword, cancel: cancelPassword } = passwordRequest;
  const wide = isWide();
  const env = readPasskeyEnvironment();

  // Fechar por fim de sessão ou rota: a ativação em voo perde a vez (não chama o `verify` depois) e o sistema é abortado.
  const abortInFlight = useCallback(() => {
    acceptGen.current += 1;
    cancelPassword();
    WebAuthnAbortService.cancelCeremony();
  }, [cancelPassword]);

  useEffect(() => {
    let alive = true;
    const ready = (id) => isSessionReady() && getSessionUserId() === id && offerAllowedHere(window.location.pathname);
    const onOffer = async (event) => {
      const { userId: id, onboardingRequired, email: userEmail } = event.detail ?? {};
      if (!id || onboardingRequired !== false || readDismissed(id) || !ready(id)) return;
      try {
        if (!(await hasPlatformAuthenticator())) return;
        // A sessão pode ter acabado ou mudado de tela enquanto perguntávamos: confere de novo, sem fila.
        // Não olha as passkeys da conta: o convite é uma vez por APARELHO (ativou ou recusou aqui).
        if (!alive || readDismissed(id) || !ready(id)) return;
        setMessage("");
        setPending(null);
        setPhase("invite");
        setEmail(userEmail ?? "");
        setUserId(id);
      } catch {
        /* sem convite: nunca atrapalha o login */
      }
    };
    const onSessionEnded = () => { abortInFlight(); setUserId(null); setPhase("invite"); setMessage(""); setPending(null); };
    window.addEventListener(PASSKEY_OFFER_EVENT, onOffer);
    window.addEventListener(SESSION_ENDED_EVENT, onSessionEnded);
    return () => {
      alive = false;
      window.removeEventListener(PASSKEY_OFFER_EVENT, onOffer);
      window.removeEventListener(SESSION_ENDED_EVENT, onSessionEnded);
    };
  }, [abortInFlight]);

  // Um redirecionamento tardio (ex.: para /checkout) pode chegar com o convite já aberto: fecha sem recusa permanente.
  useEffect(() => {
    if (!userId) return undefined;
    const recheck = () => {
      if (isSessionReady() && getSessionUserId() === userId && offerAllowedHere(window.location.pathname)) return;
      abortInFlight();
      setUserId(null);
      setPhase("invite");
      setPending(null);
    };
    const timer = window.setInterval(recheck, ROUTE_RECHECK_MS);
    window.addEventListener("popstate", recheck);
    return () => { window.clearInterval(timer); window.removeEventListener("popstate", recheck); };
  }, [userId, abortInFlight]);

  useEffect(() => {
    publishOfferOpen(Boolean(userId));
    return () => publishOfferOpen(false);
  }, [userId]);

  const busy = phase === "activating";
  // Esc, fundo, ✕ e arrasto só fecham: voltam no próximo login por senha. Nada disso vale durante a ativação.
  const close = useCallback(() => { if (!busy) setUserId(null); }, [busy]);
  // Só o "Agora não" explícito é recusa permanente neste aparelho.
  const refuse = useCallback(() => {
    if (busy) return;
    if (userId) writeDismissed(userId);
    setUserId(null);
  }, [busy, userId]);

  const accept = useCallback(async () => {
    const gen = ++acceptGen.current;
    const isCurrent = () => acceptGen.current === gen;
    setPhase("activating");
    setMessage("");
    try {
      await (pending ? resumeRegistration(pending, { isCurrent }) : registerThisDevice({ requestPassword, isCurrent }));
      if (!isCurrent()) return;
      writeDismissed(userId);
      setPending(null);
      setPhase("success");
    } catch (error) {
      if (!isCurrent()) return;
      setPending(error?.pendingCeremony ?? null);
      // Cancelou o sistema (ou a senha): volta ao convite, sem erro.
      if (isPasskeyCancel(error) && !error?.gestureLost) {
        setPhase("invite");
        return;
      }
      setMessage(offerErrorMessage(error));
      setPhase("error");
    }
  }, [pending, requestPassword, userId]);

  if (!userId) return null;
  return (
    <PasskeyOfferSheet phase={phase} copy={getOfferCopy(env)} wide={wide} email={email} message={message}
      retryLabel={pending ? "Tocar para continuar" : "Tentar de novo"} passwordRequest={passwordRequest}
      onAccept={accept} onRefuse={refuse} onClose={close} onDone={close} />
  );
}
