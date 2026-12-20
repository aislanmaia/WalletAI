import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { getOrganization } from "../../api/organizations";
import { isValidTimeZone } from "./zoneId.js";
import { todayInZone } from "./zonedFormat.js";

// F-H0: a organização ativa COMPLETA (`OrganizationResponse`) num provedor único do app.
// Relê na troca de organização, na meia-noite do fuso dela, ao voltar o foco e depois de PATCH/confirm/Desfazer
// (que entregam a resposta por `replace`) e de um 409. Resposta de pedido feito para outra organização é descartada.

const MAX_TIMER_MS = 60 * 60 * 1000;
/** Espera entre tentativas quando a releitura falha ou o servidor ainda diz o dia de ontem: 30 s, 1 min, 2 min, depois a cada 5 min. */
const BACKOFF_MS = [30_000, 60_000, 120_000, 300_000];
/** Leituras seguidas que falham (a primeira e as de 30 s, 1 min e 2 min) até a organização-semente virar erro. */
const SEED_FAILURES_BEFORE_ERROR = 4;
const backoff = (attempt) => BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
/** Foco/visibilidade só releem se a última leitura boa tem mais que isto: clicar entre o DevTools (ou outra janela) e a página dispara `focus` a cada clique. */
const FOCUS_REREAD_AFTER_MS = 60_000;

const ActiveOrganizationContext = createContext(null);
const SessionUserContext = createContext({ user: null, updateUser: () => {} });

const IDLE = { organizationId: null, organization: null, status: "idle", error: null, fresh: false };

function isOrganizationFor(organization, organizationId) {
  return Boolean(organization) && organization.id === organizationId;
}

function msUntilNextMidnight(timeZone, now) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", hour: "numeric", minute: "numeric", second: "numeric" })
      .formatToParts(now).map((part) => [part.type, Number(part.value)]),
  );
  const elapsed = (parts.hour * 3600 + parts.minute * 60 + parts.second) * 1000 + (now.getTime() % 1000);
  return 24 * 3600 * 1000 - elapsed + 1000;
}

/**
 * `organizationId` = a organização ativa (a do `account` do App); `initialOrganization` = a que a sessão já tem
 * (`my-organizations`), usada só se for desta mesma organização. `user`/`onUserChange` = o usuário da sessão e como
 * guardar a resposta de `PATCH /users/me` (lido por `useUserTimezone`/`useUserToday`).
 */
export function ActiveOrganizationProvider({ organizationId = null, initialOrganization = null, user = null, onUserChange = null, children }) {
  const [state, setState] = useState(() => (organizationId
    ? { organizationId, organization: isOrganizationFor(initialOrganization, organizationId) ? initialOrganization : null, status: isOrganizationFor(initialOrganization, organizationId) ? "ready" : "loading", error: null, fresh: false }
    : IDLE));

  // Quem manda é a organização que está ativa AGORA; toda resposta confere com ela antes de entrar.
  const activeIdRef = useRef(organizationId);
  activeIdRef.current = organizationId;
  // Cada leitura e cada `replace` ganham um número; uma leitura mais antiga que o último `replace` é descartada.
  const generationRef = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  // Troca de organização (sincrono, antes de qualquer render com a organização nova): nada da anterior sobrevive.
  const [trackedId, setTrackedId] = useState(organizationId);
  if (trackedId !== organizationId) {
    setTrackedId(organizationId);
    generationRef.current += 1;
    const seeded = organizationId && isOrganizationFor(initialOrganization, organizationId);
    setState(organizationId
      ? { organizationId, organization: seeded ? initialOrganization : null, status: seeded ? "ready" : "loading", error: null, fresh: false }
      : IDLE);
  }

  // Quando a última leitura boa chegou (o relógio do aparelho só mede o intervalo, nunca diz o dia).
  const lastReadAtRef = useRef(0);

  const read = useCallback(async () => {
    const id = activeIdRef.current;
    if (!id) return null;
    const generation = (generationRef.current += 1);
    try {
      const organization = await getOrganization(id);
      if (activeIdRef.current !== id || generationRef.current !== generation || !isOrganizationFor(organization, id)) return null;
      lastReadAtRef.current = Date.now();
      setState({ organizationId: id, organization, status: "ready", error: null, fresh: true });
      return organization;
    } catch (error) {
      if (activeIdRef.current !== id || generationRef.current !== generation) return null;
      // Já tinha a organização: uma releitura que falha não a apaga (o `today` de antes continua o mais certo que há).
      setState((current) => {
        if (current.organizationId !== id) return current;
        // Já leu uma vez: a releitura que falha não apaga o que há (o `today` do servidor de antes continua o mais certo).
        if (current.fresh && current.organization) return { ...current, error };
        // Semente do login (ou nada): continua "carregando" até esgotar as tentativas; sem semente, o erro é imediato.
        const failures = (current.failures ?? 0) + 1;
        const status = !current.organization || failures >= SEED_FAILURES_BEFORE_ERROR ? "error" : current.status;
        return { ...current, organization: current.organization ?? null, status, error, failures, fresh: false };
      });
      return null;
    }
  }, []);

  // Voltar para a página (foco/visibilidade): relê só se a última leitura boa já tem um minuto — clicar entre o
  // DevTools (ou outra janela) e a página dispara `focus` a cada clique — e, com uma releitura dessas em andamento,
  // não pede outra (foco e visibilidade chegam juntos ao voltar para a aba). O `reload` de quem acabou de gravar
  // não passa por aqui: ele sempre lê de novo.
  const returnReadRef = useRef(null);
  const readOnReturn = useCallback(() => {
    if (stateRef.current.fresh && Date.now() - lastReadAtRef.current < FOCUS_REREAD_AFTER_MS) return;
    if (returnReadRef.current) return;
    const pending = read().finally(() => { if (returnReadRef.current === pending) returnReadRef.current = null; });
    returnReadRef.current = pending;
  }, [read]);

  const replace = useCallback((organization) => {
    const id = activeIdRef.current;
    if (!id || !isOrganizationFor(organization, id)) return false;
    generationRef.current += 1;
    lastReadAtRef.current = Date.now();
    setState({ organizationId: id, organization, status: "ready", error: null, fresh: true });
    return true;
  }, []);

  // Leitura ao entrar na organização (e ao montar).
  useEffect(() => {
    if (organizationId) void read();
  }, [organizationId, read]);

  // Foco/visibilidade: relê (sem repetir uma leitura de menos de um minuto).
  useEffect(() => {
    if (!organizationId) return undefined;
    const onFocus = () => { readOnReturn(); };
    const onVisible = () => { if (document.visibilityState === "visible") readOnReturn(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [organizationId, readOnReturn]);

  // Releitura que sempre se rearma: na meia-noite do fuso da organização, enquanto o dia que o servidor deu for mais
  // velho que o dia local da organização, enquanto a organização ainda é a do login (semente) e depois de um erro.
  // Cada tentativa que falha, ou que não adianta o dia, espera mais (30 s, 1 min, 2 min, depois 5 min).
  const timezone = state.organizationId === organizationId ? state.organization?.timezone ?? null : null;
  const shownToday = state.organizationId === organizationId ? state.organization?.today ?? null : null;
  const fresh = state.organizationId === organizationId && state.fresh;
  const errored = state.organizationId === organizationId && state.status === "error";
  useEffect(() => {
    if (!organizationId) return undefined;
    const zoneKnown = isValidTimeZone(timezone);
    // Só um dia do servidor ATRÁS do dia local da organização é velho (ISO compara como texto); à frente é relógio do aparelho atrasado.
    const staleToday = () => zoneKnown && Boolean(shownToday) && todayInZone(new Date(), timezone) > shownToday;
    const needsRead = () => errored || !fresh || staleToday();
    let timer;
    let cancelled = false;
    let attempt = 0;
    const arm = (delay) => { timer = setTimeout(tick, delay); };
    async function tick() {
      if (cancelled) return;
      if (!needsRead()) {
        // Acordou por causa do teto de uma hora, ou antes da meia-noite: nada a ler, dorme até a próxima.
        arm(zoneKnown ? Math.min(MAX_TIMER_MS, Math.max(1000, msUntilNextMidnight(timezone, new Date()))) : MAX_TIMER_MS);
        return;
      }
      await read();
      if (cancelled) return;
      // Se a leitura resolveu, o estado muda e este efeito recomeça (este timer é limpo); senão tenta de novo, mais devagar.
      arm(backoff(attempt));
      attempt += 1;
    }
    if (!fresh || errored) arm(backoff(0)); // a leitura de agora é a do efeito de entrada; a próxima, se falhar, é a da escada
    else if (staleToday()) arm(0);
    else arm(zoneKnown ? Math.min(MAX_TIMER_MS, Math.max(1000, msUntilNextMidnight(timezone, new Date()))) : MAX_TIMER_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [organizationId, timezone, shownToday, fresh, errored, read]);

  // F-H1/F-H2: enquanto só há a semente do login, NADA dela é mostrado (nem o `today` velho, nem um dia calculado com o
  // relógio do aparelho): "carregando" até a primeira leitura dar certo; esgotadas as tentativas, "erro" com `reload`.
  const shown = state.organizationId === organizationId ? state : (organizationId ? { ...IDLE, organizationId, status: "loading" } : IDLE);
  const exposed = shown.fresh ? shown.organization : null;
  const exposedStatus = shown.fresh ? shown.status : shown.status === "error" ? "error" : organizationId ? "loading" : "idle";
  const value = useMemo(
    () => ({ organizationId: organizationId ?? null, organization: exposed, status: exposedStatus, error: shown.error, reload: read, replace }),
    [organizationId, exposed, exposedStatus, shown.error, read, replace],
  );

  const userValue = useMemo(() => ({ user, updateUser: onUserChange ?? (() => {}) }), [user, onUserChange]);

  return (
    <SessionUserContext.Provider value={userValue}>
      <ActiveOrganizationContext.Provider value={value}>{children}</ActiveOrganizationContext.Provider>
    </SessionUserContext.Provider>
  );
}

const NO_PROVIDER = Object.freeze({ organizationId: null, organization: null, status: "idle", error: null, reload: async () => null, replace: () => false });

/** `{organizationId, organization, status, error, reload, replace}`; sem provedor, o estado "idle" (nada de organização). */
export function useActiveOrganization() {
  return useContext(ActiveOrganizationContext) ?? NO_PROVIDER;
}

/** O usuário da sessão e como guardar a resposta de `PATCH /users/me`. */
export function useSessionUser() {
  return useContext(SessionUserContext);
}
