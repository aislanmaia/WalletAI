import { useCallback, useEffect, useRef, useState } from "react";
import { getOverview } from "../../../api/overview";
import { BUDGETS_CHANGED_EVENT } from "../../../api/budgets";
import { onCreditCardCreated } from "../../../api/creditCardEvents";
import {
  overviewCacheGeneration,
  overviewKey,
  readOverviewCache,
  writeOverviewCache,
} from "./overviewCache.js";

/**
 * Dados da Visão Geral vindos de `GET /v1/overview`, com cache em memória (stale-while-revalidate).
 *
 *  - Revisita: devolve a resposta guardada NA HORA (sem `isLoading`) e revalida por trás (`isRefreshing`).
 *    O navegador faz o `If-None-Match`/304 sozinho.
 *  - Troca de período: o dado anterior (da MESMA organização) fica na tela enquanto o novo chega; `isPlaceholder`
 *    avisa que ele é de outro período (quem desenha esmaece). Outra organização nunca aparece, nem por um render.
 *  - Relê quando `refreshToken` muda, em `BUDGETS_CHANGED_EVENT`, em cartão criado e em `retry()`.
 *  - `retrySection(nome)` pede só aquela seção e junta SÓ a chave dela ao valor atual.
 *  - Resposta com `section_errors` é mostrada, mas não é guardada como a atual (ver `overviewCache`).
 *
 * @param {{ organizationId?: string|null, dateStart?: string, dateEnd?: string, sections?: string[]|string,
 *   recentLimit?: number, upcomingDays?: number, refreshToken?: unknown, enabled?: boolean }} params
 */
export function useOverview(params) {
  const { organizationId, dateStart, dateEnd, sections, recentLimit, upcomingDays, refreshToken, enabled = true } = params;
  const active = Boolean(enabled && organizationId && dateStart && dateEnd);
  const key = overviewKey({ organizationId, dateStart, dateEnd, sections, recentLimit, upcomingDays });

  const [state, setState] = useState(() => ({
    org: organizationId ?? null,
    key,
    data: active ? readOverviewCache(key) : null,
    /** Chave a que `data` pertence (pode ser a de um período anterior, mantido enquanto o novo chega). */
    dataKey: key,
    error: null,
    fetching: active,
  }));

  // `{ name, key }`: a seção em nova tentativa e o pedido (organização incluída) a que ela pertence.
  const [retrying, setRetrying] = useState(null);

  // Sempre o último pedido: respostas de pedidos antigos (outro período, outra org) não pousam.
  const seq = useRef(0);
  // Só o pedido mais novo DE CADA chave grava no cache (uma resposta velha que chega por último não o desatualiza).
  const latestByKey = useRef(new Map());
  // Versão da base sobre a qual um `retrySection` junta: toda leitura completa nova (ou desligar) a invalida.
  const baseVersion = useRef(0);
  const retryId = useRef(0);
  const live = useRef({ params, key, active });
  live.current = { params, key, active };
  const stateRef = useRef(state);
  stateRef.current = state;

  const sameKey = state.key === key;
  const cached = active ? readOverviewCache(key) : null;
  // Dado em tela: o do próprio pedido; senão o guardado; senão o período anterior da MESMA organização.
  let data = null;
  if (active) {
    if (state.org === organizationId && state.dataKey === key) data = state.data ?? cached;
    else {
      // Erro da chamada inteira neste pedido e nada dele para mostrar: sem dado (a tela mostra o erro). O período
      // anterior só serve de apoio ENQUANTO o novo carrega; depois de falhar, não pode ficar como se fosse atual.
      const failedWithoutData = sameKey && state.error != null;
      data = cached ?? (state.org === organizationId && !failedWithoutData ? state.data : null);
    }
  }
  const error = active && sameKey ? state.error : null;
  const fetching = active && (sameKey ? state.fetching : true);

  const load = useCallback(async () => {
    const cur = live.current;
    if (!cur.active) return;
    const { organizationId: org, dateStart: ds, dateEnd: de, sections: secs, recentLimit: rl, upcomingDays: ud } = cur.params;
    const myKey = cur.key;
    const myGeneration = overviewCacheGeneration();
    const mySeq = ++seq.current;
    latestByKey.current.set(myKey, mySeq);
    baseVersion.current += 1;
    setState((prev) => {
      const sameOrg = prev.org === org;
      const hit = readOverviewCache(myKey);
      const own = sameOrg && prev.dataKey === myKey;
      return {
        org,
        key: myKey,
        data: own ? (prev.data ?? hit) : (hit ?? (sameOrg ? prev.data : null)),
        dataKey: own || hit ? myKey : sameOrg ? prev.dataKey : myKey,
        error: null,
        fetching: true,
      };
    });
    try {
      const res = await getOverview({ organizationId: org, dateStart: ds, dateEnd: de, sections: secs, recentLimit: rl, upcomingDays: ud });
      if (latestByKey.current.get(myKey) === mySeq) writeOverviewCache(myKey, res, myGeneration);
      if (mySeq !== seq.current) return;
      setState((prev) => (prev.org === org ? { org, key: myKey, data: res, dataKey: myKey, error: null, fetching: false } : prev));
    } catch (e) {
      if (mySeq !== seq.current) return;
      setState((prev) => (prev.org === org ? { ...prev, key: myKey, error: e, fetching: false } : prev));
    }
  }, []);

  /** Pede só `name` e junta SÓ essa chave ao valor atual; uma resposta parcial nunca substitui o todo. */
  const retrySection = useCallback(async (name) => {
    const cur = live.current;
    if (!cur.active || !name) return;
    const { organizationId: org, dateStart: ds, dateEnd: de, recentLimit: rl, upcomingDays: ud } = cur.params;
    const myKey = cur.key;
    const myGeneration = overviewCacheGeneration();
    const myVersion = baseVersion.current;
    const myRetry = ++retryId.current;
    setRetrying({ name, key: myKey });
    try {
      const res = await getOverview({ organizationId: org, dateStart: ds, dateEnd: de, sections: [name], recentLimit: rl, upcomingDays: ud });
      // Uma leitura completa começou depois deste pedido (token, período, evento, tentar de novo): ela vale mais.
      if (baseVersion.current !== myVersion) return;
      setState((prev) => {
        // O pedido mudou (período/organização) enquanto a seção voltava: o resultado não é mais desta tela.
        if (prev.org !== org || prev.dataKey !== myKey || !prev.data) return prev;
        const next = mergeSection(prev.data, res, name);
        // Fechou a lista de erros: virou uma resposta completa e passa a ser a atual.
        writeOverviewCache(myKey, next, myGeneration);
        return { ...prev, data: next };
      });
    } catch {
      /* a seção continua com o erro que já tinha */
    } finally {
      if (retryId.current === myRetry) setRetrying(null);
    }
  }, []);

  // Mount, mudança de pedido e `refreshToken`.
  useEffect(() => {
    if (!active) {
      seq.current += 1;
      baseVersion.current += 1;
      return;
    }
    load();
  }, [key, refreshToken, active, load]);

  // Orçamento alterado e cartão criado: o servidor já descartou o próprio cache na escrita.
  useEffect(() => {
    if (!active) return undefined;
    const onBudgets = () => load();
    window.addEventListener(BUDGETS_CHANGED_EVENT, onBudgets);
    const offCard = onCreditCardCreated((orgId) => {
      if (orgId === live.current.params.organizationId) load();
    });
    return () => {
      window.removeEventListener(BUDGETS_CHANGED_EVENT, onBudgets);
      offCard();
    };
  }, [active, load]);

  const retry = useCallback(() => load(), [load]);

  return {
    data,
    error,
    /** Primeira leitura: nada para mostrar ainda. */
    isLoading: active && data == null && error == null,
    /** Há dado em tela e uma leitura em andamento por trás. */
    isRefreshing: fetching && data != null,
    /** O dado em tela é de outro período (o novo ainda não chegou): esmaecer. */
    isPlaceholder: data != null && cached == null && !(state.org === organizationId && state.dataKey === key),
    retry,
    retrySection,
    /** Nome da seção em nova tentativa (ou `null`). */
    retryingSection: retrying && retrying.key === key ? retrying.name : null,
  };
}

/** Junta só a chave `name` de `partial` em `base`; a lista de erros troca só as entradas daquela seção. */
export function mergeSection(base, partial, name) {
  const kept = (base.section_errors ?? []).filter((e) => e.section !== name);
  const fresh = (partial.section_errors ?? []).filter((e) => e.section === name);
  const next = { ...base, section_errors: [...kept, ...fresh] };
  if (name in partial) next[name] = partial[name];
  return next;
}
