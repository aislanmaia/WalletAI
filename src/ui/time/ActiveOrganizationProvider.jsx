import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { getOrganization } from "../../api/organizations";
import { isValidTimeZone } from "./zoneId.js";
import { todayInZone } from "./zonedFormat.js";

// F-H0: a organização ativa COMPLETA (`OrganizationResponse`) num provedor único do app.
// Relê na troca de organização, na meia-noite do fuso dela, ao voltar o foco e depois de PATCH/confirm/Desfazer
// (que entregam a resposta por `replace`) e de um 409. Resposta de pedido feito para outra organização é descartada.

const MAX_TIMER_MS = 60 * 60 * 1000;

const ActiveOrganizationContext = createContext(null);
const SessionUserContext = createContext({ user: null, updateUser: () => {} });

const IDLE = { organizationId: null, organization: null, status: "idle", error: null };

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
    ? { organizationId, organization: isOrganizationFor(initialOrganization, organizationId) ? initialOrganization : null, status: isOrganizationFor(initialOrganization, organizationId) ? "ready" : "loading", error: null }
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
      ? { organizationId, organization: seeded ? initialOrganization : null, status: seeded ? "ready" : "loading", error: null }
      : IDLE);
  }

  const read = useCallback(async () => {
    const id = activeIdRef.current;
    if (!id) return null;
    const generation = (generationRef.current += 1);
    try {
      const organization = await getOrganization(id);
      if (activeIdRef.current !== id || generationRef.current !== generation || !isOrganizationFor(organization, id)) return null;
      setState({ organizationId: id, organization, status: "ready", error: null });
      return organization;
    } catch (error) {
      if (activeIdRef.current !== id || generationRef.current !== generation) return null;
      // Já tinha a organização: uma releitura que falha não a apaga (o `today` de antes continua o mais certo que há).
      setState((current) => (current.organizationId === id && current.organization
        ? { ...current, error }
        : { organizationId: id, organization: null, status: "error", error }));
      return null;
    }
  }, []);

  const replace = useCallback((organization) => {
    const id = activeIdRef.current;
    if (!id || !isOrganizationFor(organization, id)) return false;
    generationRef.current += 1;
    setState({ organizationId: id, organization, status: "ready", error: null });
    return true;
  }, []);

  // Leitura ao entrar na organização (e ao montar).
  useEffect(() => {
    if (organizationId) void read();
  }, [organizationId, read]);

  // Foco/visibilidade: relê.
  useEffect(() => {
    if (!organizationId) return undefined;
    const onFocus = () => { void read(); };
    const onVisible = () => { if (document.visibilityState === "visible") void read(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [organizationId, read]);

  // Meia-noite do fuso da organização (molde de `useToday`): a cada passo confere se o dia virou; se virou, relê.
  const timezone = state.organizationId === organizationId ? state.organization?.timezone ?? null : null;
  const shownToday = state.organizationId === organizationId ? state.organization?.today ?? null : null;
  useEffect(() => {
    if (!organizationId || !isValidTimeZone(timezone)) return undefined;
    let timer;
    const arm = () => {
      timer = setTimeout(() => {
        const now = new Date();
        if (todayInZone(now, timezone) !== shownToday) void read();
        else arm();
      }, Math.min(MAX_TIMER_MS, Math.max(1000, msUntilNextMidnight(timezone, new Date()))));
    };
    arm();
    return () => clearTimeout(timer);
  }, [organizationId, timezone, shownToday, read]);

  const current = state.organizationId === organizationId ? state : (organizationId ? { ...IDLE, organizationId, status: "loading" } : IDLE);
  const value = useMemo(
    () => ({ organization: current.organization, status: current.status, error: current.error, reload: read, replace }),
    [current.organization, current.status, current.error, read, replace],
  );

  const userValue = useMemo(() => ({ user, updateUser: onUserChange ?? (() => {}) }), [user, onUserChange]);

  return (
    <SessionUserContext.Provider value={userValue}>
      <ActiveOrganizationContext.Provider value={value}>{children}</ActiveOrganizationContext.Provider>
    </SessionUserContext.Provider>
  );
}

const NO_PROVIDER = Object.freeze({ organization: null, status: "idle", error: null, reload: async () => null, replace: () => false });

/** `{organization, status, error, reload, replace}`; sem provedor, o estado "idle" (nada de organização). */
export function useActiveOrganization() {
  return useContext(ActiveOrganizationContext) ?? NO_PROVIDER;
}

/** O usuário da sessão e como guardar a resposta de `PATCH /users/me`. */
export function useSessionUser() {
  return useContext(SessionUserContext);
}
