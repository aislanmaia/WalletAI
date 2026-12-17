import { AxiosError, CanceledError } from "axios";
import apiClient from "../../../../../api/client";

/**
 * Dublê HTTP dos hooks da Carteira (cópia do de Dívidas): troca o adaptador do `apiClient` real (como o `httpDouble` de Cartões) e guarda o
 * `signal` de cada pedido, para provar o cancelamento. Pedido cancelado rejeita como o axios faz (`CanceledError`).
 * `routes` = [{ method?, match: RegExp (caminho sem /v1), reply: (call) => { status, data } | Promise<…> }]. Sem rota → 404.
 * `honorAbort: false` simula um transporte que ignora o cancelamento (a resposta velha chega mesmo assim).
 */
export function installHttp(routes, { honorAbort = true } = {}) {
  const calls = [];
  const original = apiClient.defaults.adapter;
  apiClient.defaults.adapter = (config) => {
    const path = String(config.url).replace(/^https?:\/\/[^/]+/, "").replace(/^\/v1/, "");
    const call = { method: (config.method || "get").toUpperCase(), path, params: config.params ?? {}, data: config.data ? JSON.parse(config.data) : undefined, signal: config.signal ?? null };
    calls.push(call);
    const route = routes.find((r) => (!r.method || r.method === call.method) && r.match.test(path));
    const answer = Promise.resolve(route ? route.reply(call) : { status: 404, data: {} }).then((out) => {
      const response = { status: out.status, statusText: "", data: out.data, headers: {}, config };
      if (out.status >= 200 && out.status < 300) return response;
      throw new AxiosError(`Request failed with status code ${out.status}`, undefined, config, undefined, response);
    });
    if (!config.signal || !honorAbort) return answer;
    return new Promise((resolve, reject) => {
      if (config.signal.aborted) { reject(new CanceledError(undefined, undefined, config)); return; }
      config.signal.addEventListener("abort", () => reject(new CanceledError(undefined, undefined, config)), { once: true });
      answer.then(resolve, reject);
    });
  };
  return {
    calls,
    count: (re) => calls.filter((c) => re.test(c.path)).length,
    uninstall: () => { apiClient.defaults.adapter = original; },
  };
}

export const ok = (data) => ({ status: 200, data });
export const fail = (status = 500, detail = { error: "BOOM", params: {} }) => ({ status, data: { detail } });

export function hold() {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  return { reply: () => gate, release: (out) => release(out) };
}
