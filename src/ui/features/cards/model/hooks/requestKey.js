import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Chave de um pedido de Cartões: organização + cartão + fatura/período + o que mais muda a resposta.
 * Toda parte ausente vira `null` (nunca "undefined" no texto da chave).
 */
export const requestKey = (...parts) => JSON.stringify(parts.map((p) => (p === undefined ? null : p)));

// Dado em memória por chave (situação 2: revisita). A chave carrega a organização: uma organização nunca lê a memória da outra.
const MEMORY = new Map();

// "Geração" da memória: sobe quando ela é esquecida. Um pedido que saiu ANTES do esquecimento (resposta pré-mutação) não pode voltar a ela.
let EPOCH = 0;
const GENERATION = new Map();
const organizationOf = (key) => { try { return JSON.parse(key)[1] ?? null; } catch { return null; } };
const generationOf = (key) => `${EPOCH}:${GENERATION.get(organizationOf(key)) ?? 0}`;

// Pedido em voo por chave: quem pede a mesma chave enquanto ele voa recebe a mesma resposta, sem um segundo pedido ao
// servidor (a home pedia os compromissos do cartão duas vezes ao mesmo tempo: o bloco e os avisos). Só vale dentro da
// mesma geração: depois de uma mutação, o pedido de antes não serve a quem pede agora.
const INFLIGHT = new Map();

const sharedLoad = (key, load) => {
  const generation = generationOf(key);
  const running = INFLIGHT.get(key);
  if (running && running.generation === generation) return running.promise;
  const promise = Promise.resolve()
    .then(load)
    .finally(() => { if (INFLIGHT.get(key)?.promise === promise) INFLIGHT.delete(key); });
  INFLIGHT.set(key, { generation, promise });
  return promise;
};

/**
 * Um pedido fora de `useKeyedResource` (um hook que junta várias fontes) que entra na mesma memória: junta-se a um pedido
 * igual em voo e guarda a resposta para quem abrir aquela chave depois.
 */
export const fetchShared = (key, load) => {
  const generation = generationOf(key);
  return sharedLoad(key, load).then((data) => {
    if (generationOf(key) === generation) MEMORY.set(key, { data });
    return data;
  });
};

/**
 * Guarda na memória respostas que vieram juntas num pedido só (a home de Cartões traz as partes que cada rota daria), sob a chave
 * de cada uma: quem abrir aquela chave depois (o painel do cartão) já nasce pronto. `generation` = `memoryGeneration(chave)` lida
 * ANTES do pedido sair: se a organização foi esquecida enquanto ele voava (mutação), nada entra.
 */
export const memoryGeneration = (key) => generationOf(key);
export const rememberAll = (generation, entries) => {
  for (const [key, data] of entries) if (generationOf(key) === generation) MEMORY.set(key, { data });
};

/** Esquece tudo (troca de usuário, sair da conta). */
export const clearRequestMemory = () => { EPOCH += 1; MEMORY.clear(); INFLIGHT.clear(); };

/** Esquece as respostas de uma organização (depois de uma mutação que muda o dado; o hook de escrita chama). */
export const forgetOrganization = (organizationId) => {
  GENERATION.set(organizationId, (GENERATION.get(organizationId) ?? 0) + 1);
  for (const key of [...MEMORY.keys()]) if (organizationOf(key) === organizationId) MEMORY.delete(key);
};

/** Erro de pedido, no formato que a tela lê: o status HTTP (ou null), 403 separado (sem "Tentar de novo"). */
export const toRequestError = (error) => {
  const status = error?.response?.status ?? null;
  return { status, forbidden: status === 403, notFound: status === 404, message: error?.message ?? null, cause: error };
};

const IDLE = { status: "idle", data: null, error: null };

/**
 * O motor dos hooks de leitura. `key` identifica o pedido (org + cartão + fatura + …); `load()` o executa.
 *
 * - Resposta atrasada de outra chave é descartada (nunca chega à tela); ela só entra na memória da chave dela.
 * - Dois pedidos da mesma chave ao mesmo tempo (dois blocos da tela, ou um hook e `fetchShared`) viram um só ao servidor.
 * - Troca de chave sem memória: `loading` e `data: null` (nada do cartão/organização/fatura anterior aparece).
 * - Revisita (memória da chave): `ready` com o dado anterior e `isRefreshing`, sem estado de carregamento.
 * - Erro é `status: "error"` e nunca vira vazio; se a atualização de uma revisita falha, o dado anterior fica e vem `refreshError`.
 *   Exceção: 403/404 apagam a chave da memória e entram em `error` (quem perdeu o acesso não continua vendo o dado).
 * - `retry()` refaz só este pedido (com dado na tela, ele fica e vem `isRefreshing`, sem esqueleto); `reload()` atualiza no lugar (situação 5).
 */
export function useKeyedResource({ key, load, enabled = true }) {
  const [state, setState] = useState(() => ({ key: null, ...IDLE }));
  const [tick, setTick] = useState(0);
  const [silentTick, setSilentTick] = useState(0);
  const currentKey = useRef(key);
  const sequence = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  currentKey.current = key;

  useEffect(() => {
    if (!enabled || !key) return undefined;
    const mine = ++sequence.current;
    const generation = generationOf(key);
    const remembered = MEMORY.get(key);
    setState((prev) => {
      if (remembered) return { key, status: "ready", data: remembered.data, error: null, isRefreshing: true, refreshError: null };
      if (prev.key === key && prev.status === "ready" && prev.data != null && (silentTick > 0 || tick > 0)) return { ...prev, isRefreshing: true, refreshError: null };
      return { key, status: "loading", data: null, error: null, isRefreshing: false, refreshError: null };
    });
    let alive = true;
    sharedLoad(key, () => loadRef.current())
      .then(
        (data) => {
          // Resposta de antes de uma mutação (a memória foi esquecida enquanto ela voava) ou de um pedido já superado não vira memória.
          if (sequence.current === mine && generationOf(key) === generation) MEMORY.set(key, { data });
          if (!alive || currentKey.current !== key || sequence.current !== mine) return;
          setState({ key, status: "ready", data, error: null, isRefreshing: false, refreshError: null });
        },
        (error) => {
          if (!alive || currentKey.current !== key || sequence.current !== mine) return;
          const failure = toRequestError(error);
          // Quem perdeu o acesso (403) ou cujo recurso sumiu (404) nunca continua vendo o dado de antes.
          if (failure.forbidden || failure.notFound) {
            MEMORY.delete(key);
            setState({ key, status: "error", data: null, error: failure, isRefreshing: false, refreshError: null });
            return;
          }
          setState((prev) => (prev.key === key && prev.status === "ready" && prev.data != null
            ? { ...prev, isRefreshing: false, refreshError: failure }
            : { key, status: "error", data: null, error: failure, isRefreshing: false, refreshError: null }));
        },
      );
    return () => { alive = false; };
  }, [key, enabled, tick, silentTick]);

  const retry = useCallback(() => {
    MEMORY.delete(currentKey.current);
    setTick((n) => n + 1);
  }, []);
  const reload = useCallback(() => setSilentTick((n) => n + 1), []);

  if (!enabled || !key) return { ...IDLE, key, isRefreshing: false, refreshError: null, retry, reload };
  if (state.key !== key) {
    // Renderização entre a troca de chave e o efeito: nunca mostra o dado da chave anterior.
    const remembered = MEMORY.get(key);
    if (remembered) return { key, status: "ready", data: remembered.data, error: null, isRefreshing: true, refreshError: null, retry, reload };
    return { key, status: "loading", data: null, error: null, isRefreshing: false, refreshError: null, retry, reload };
  }
  return { ...state, retry, reload };
}
