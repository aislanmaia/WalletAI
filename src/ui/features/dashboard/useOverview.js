import { useCallback, useEffect, useRef, useState } from "react";
import { getOverview } from "../../../api/overview";
import { BUDGETS_CHANGED_EVENT } from "../../../api/budgets";
import { onCreditCardCreated } from "../../../api/creditCardEvents";
import { sectionsToRetry } from "./overviewRetry.js";
import {
  overviewCacheGeneration,
  overviewKey,
  readOverviewFor,
  isStaleStamp,
  writeOverviewCache,
  nextWriteTicket,
  currentWriteTicket,
  isLatestWriteTicket,
} from "./overviewCache.js";

/**
 * Dados da Visão Geral vindos de `GET /v1/overview`, com cache em memória (stale-while-revalidate).
 *
 *  - Revisita: devolve a resposta guardada NA HORA (sem `isLoading`) e revalida por trás (`isRefreshing`).
 *    O navegador faz o `If-None-Match`/304 sozinho.
 *  - Troca de período: o dado anterior (da MESMA organização) fica na tela enquanto o novo chega; `isPlaceholder`
 *    avisa que ele é de outro período (quem desenha esmaece). Outra organização nunca aparece, nem por um render.
 *  - Relê quando `refreshToken` muda, em `BUDGETS_CHANGED_EVENT`, em cartão criado e em `retry()`.
 *  - `retrySection(nome)` pede só aquela seção e junta SÓ a chave dela ao valor atual. Com uma lista de nomes faz UM pedido
 *    com todas e junta cada chave (seções que dependem uma da outra, ex.: `invoices_due` e a projeção em `balance`).
 *  - Resposta com `section_errors` é mostrada, mas não é guardada como a atual (ver `overviewCache`).
 *
 * @param {{ organizationId?: string|null, dateStart?: string, dateEnd?: string, sections?: string[]|string,
 *   recentLimit?: number, upcomingDays?: number, refreshToken?: unknown, enabled?: boolean }} params
 */
export function useOverview(params) {
  const { organizationId, dateStart, dateEnd, sections, recentLimit, upcomingDays, refreshToken, enabled = true, currency = null, day } = params;
  const active = Boolean(enabled && organizationId && dateStart && dateEnd);
  const key = overviewKey({ organizationId, dateStart, dateEnd, sections, recentLimit, upcomingDays });
  // Em que contexto o dado em tela vale como atual: a versão (token), a moeda base e o dia da organização.
  const stamp = { token: refreshToken, currency, day };
  const initialHit = active ? readOverviewFor(key, stamp) : null;

  const [state, setState] = useState(() => ({
    org: organizationId ?? null,
    key,
    data: initialHit?.value ?? null,
    /** Carimbo do dado vindo do cache (`null` = veio de uma leitura desta tela: sempre atual). */
    dataStamp: initialHit?.stamp ?? null,
    /** Dia da organização em que `data` foi lido: dado de outro dia nunca vale como atual (esmaece até o novo chegar). */
    dataDay: initialHit?.stamp.day ?? day,
    /** Chave a que `data` pertence (pode ser a de um período anterior, mantido enquanto o novo chega). */
    dataKey: key,
    error: null,
    fetching: active,
  }));

  // `{ name, key }`: a seção em nova tentativa e o pedido (organização incluída) a que ela pertence.
  const [retrying, setRetrying] = useState(null);

  // Sempre o último pedido: respostas de pedidos antigos (outro período, outra org) não pousam.
  const seq = useRef(0);
  // Versão da base sobre a qual um `retrySection` junta: toda leitura completa nova (ou desligar) a invalida.
  const baseVersion = useRef(0);
  const retryId = useRef(0);
  const live = useRef({ params, key, active });
  live.current = { params, key, active, stamp };
  const stateRef = useRef(state);
  stateRef.current = state;

  const sameKey = state.key === key;
  const cachedHit = active ? readOverviewFor(key, stamp) : null;
  const cached = cachedHit?.value ?? null;
  // Dado em tela: o do próprio pedido; senão o guardado; senão o período anterior da MESMA organização.
  let data = null;
  // O dado em tela é provisório (esmaecer): de outro período, ou lido num contexto (token, moeda) que já não vale.
  let placeholder = false;
  if (active) {
    if (state.org === organizationId && state.dataKey === key) {
      data = state.data ?? cached;
      placeholder = state.data != null ? isStaleStamp(state.dataStamp, stamp) || dayMoved(state.dataDay, day) : Boolean(cachedHit?.stale);
    } else {
      // Erro da chamada inteira neste pedido e nada dele para mostrar: sem dado (a tela mostra o erro). O período
      // anterior só serve de apoio ENQUANTO o novo carrega; depois de falhar, não pode ficar como se fosse atual.
      const failedWithoutData = sameKey && state.error != null;
      data = cached ?? (state.org === organizationId && !failedWithoutData ? state.data : null);
      placeholder = cached != null ? Boolean(cachedHit?.stale) : data != null;
    }
  }
  const error = active && sameKey ? state.error : null;
  const fetching = active && (sameKey ? state.fetching : true);

  const load = useCallback(async () => {
    const cur = live.current;
    if (!cur.active) return;
    const { organizationId: org, dateStart: ds, dateEnd: de, sections: secs, recentLimit: rl, upcomingDays: ud } = cur.params;
    const myKey = cur.key;
    // O contexto de QUANDO o pedido sai (não de quando a resposta chega): é o que o dado guardado vale.
    const myStamp = cur.stamp;
    const myGeneration = overviewCacheGeneration();
    const mySeq = ++seq.current;
    const myTicket = nextWriteTicket(myKey);
    baseVersion.current += 1;
    setState((prev) => {
      const sameOrg = prev.org === org;
      const hit = readOverviewFor(myKey, cur.stamp);
      const own = sameOrg && prev.dataKey === myKey;
      const keepsPrev = own ? prev.data != null : !hit && sameOrg;
      return {
        org,
        key: myKey,
        data: own ? (prev.data ?? hit?.value ?? null) : (hit?.value ?? (sameOrg ? prev.data : null)),
        dataStamp: keepsPrev ? prev.dataStamp : hit?.stamp ?? null,
        dataDay: keepsPrev || (own && prev.data != null) ? prev.dataDay : hit?.stamp.day ?? (sameOrg ? prev.dataDay : myStamp.day),
        dataKey: own || hit ? myKey : sameOrg ? prev.dataKey : myKey,
        error: null,
        fetching: true,
      };
    });
    try {
      const res = await getOverview({ organizationId: org, dateStart: ds, dateEnd: de, sections: secs, recentLimit: rl, upcomingDays: ud });
      // Moeda ainda desconhecida quando o pedido saiu: vale a de agora (nada diz que mudou). Conhecida e outra: vale a do pedido.
      const settled = settleStamp(myStamp, live.current.stamp);
      if (isLatestWriteTicket(myKey, myTicket)) writeOverviewCache(myKey, res, myGeneration, settled);
      if (mySeq !== seq.current) return;
      // Respondeu num contexto que já não vale (a moeda base mudou no caminho): fica esmaecido até a leitura nova.
      const arrivedStale = isStaleStamp(settled, live.current.stamp);
      setState((prev) => (prev.org === org ? { org, key: myKey, data: res, dataStamp: arrivedStale ? settled : null, dataDay: myStamp.day, dataKey: myKey, error: null, fetching: false } : prev));
      // Chegou num contexto que já não vale e nada mais vai pedir de novo (a moeda não está no efeito): UMA leitura nova,
      // com o contexto de agora. Se mudar de novo no caminho, chega esmaecida e pede outra; sem mudar, não há laço.
      if (arrivedStale) load();
    } catch (e) {
      if (mySeq !== seq.current) return;
      setState((prev) => (prev.org === org ? { ...prev, key: myKey, error: e, fetching: false } : prev));
    }
  }, []);

  /** Pede só `name` (ou a lista) e junta SÓ essas chaves ao valor atual; uma resposta parcial nunca substitui o todo. */
  const retrySection = useCallback(async (name) => {
    const cur = live.current;
    const asked = [].concat(name ?? []);
    if (!cur.active || asked.length === 0) return;
    // Junto vão as seções que leem a retentada por dentro (humor, frase, avisos, ritmo): ver `overviewRetry`.
    const names = sectionsToRetry(asked, stateRef.current.data?.section_errors);
    const { organizationId: org, dateStart: ds, dateEnd: de, recentLimit: rl, upcomingDays: ud } = cur.params;
    const myKey = cur.key;
    const myStamp = cur.stamp;
    const myGeneration = overviewCacheGeneration();
    const myVersion = baseVersion.current;
    const myRetry = ++retryId.current;
    const myTicket = currentWriteTicket(myKey);
    // Só a primeira (a pedida pela pessoa) mostra "carregando"; as que vão junto só se atualizam por trás.
    setRetrying({ name: names[0], key: myKey });
    try {
      const res = await getOverview({ organizationId: org, dateStart: ds, dateEnd: de, sections: names, recentLimit: rl, upcomingDays: ud });
      // Uma leitura completa começou depois deste pedido (token, período, evento, tentar de novo): ela vale mais.
      if (baseVersion.current !== myVersion) return;
      setState((prev) => {
        // O pedido mudou (período/organização) enquanto a seção voltava: o resultado não é mais desta tela.
        if (prev.org !== org || prev.dataKey !== myKey || !prev.data) return prev;
        const next = names.reduce((acc, n) => mergeSection(acc, res, n), prev.data);
        // Fechou a lista de erros: virou uma resposta completa e passa a ser a atual.
        if (isLatestWriteTicket(myKey, myTicket)) writeOverviewCache(myKey, next, myGeneration, settleStamp(myStamp, live.current.stamp));
        return { ...prev, data: next, dataStamp: null };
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
  }, [key, refreshToken, active, load, day]);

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
    isPlaceholder: data != null && placeholder,
    retry,
    retrySection,
    /** Nome da seção em nova tentativa (ou `null`). */
    retryingSection: retrying && retrying.key === key ? retrying.name : null,
  };
}

/** O carimbo do pedido, com a moeda base de agora se ela ainda não se conhecia quando o pedido saiu. */
const settleStamp = (requestStamp, nowStamp) => ({ ...requestStamp, currency: requestStamp.currency ?? nowStamp?.currency ?? null });

/** O dado é de um dia da organização e a tela já está em outro (os dois conhecidos). */
const dayMoved = (dataDay, day) => dataDay != null && day != null && dataDay !== day;

/** Junta só a chave `name` de `partial` em `base`; a lista de erros troca só as entradas daquela seção. */
export function mergeSection(base, partial, name) {
  const kept = (base.section_errors ?? []).filter((e) => e.section !== name);
  const fresh = (partial.section_errors ?? []).filter((e) => e.section === name);
  const next = { ...base, section_errors: [...kept, ...fresh] };
  if (name in partial) next[name] = partial[name];
  return next;
}
