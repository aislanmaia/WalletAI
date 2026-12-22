import { AxiosError } from "axios";
import apiClient from "../../../../../../api/client";

/**
 * Dublê HTTP dos hooks de Cartões: troca o adaptador do `apiClient` real (interceptores rodam por cima), como o `fakeCardsApi`.
 * `routes` = [{ method?, match: RegExp (no caminho sem /v1), reply: (call) => { status, data } | Promise<…> }]. Sem rota → 404.
 * `hold()` devolve um pedido que só responde quando o teste manda: é como se prova que resposta atrasada não chega à tela.
 */
/**
 * O servidor monta `GET /credit-cards/home` com as respostas das rotas individuais (mesmos parâmetros que a tela usava): aqui o
 * dublê faz igual com as rotas do teste, então um teste que descreve as rotas individuais descreve também a home. A anterior é a
 * fatura antes da aberta: o mês da atual menos um; sem atual, a aberta vem do dia de fechamento e do "hoje" do relógio (Date).
 * O que a home leu por dentro fica em `served` (não é pedido da tela).
 */
const isOk = (out) => out.status >= 200 && out.status < 300;
const localToday = () => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() }; };
const shift = ({ year, month }, delta) => { const i = year * 12 + (month - 1) + delta; return { year: Math.floor(i / 12), month: (i % 12) + 1 }; };

function homeRoute(routes, served) {
  const answer = async (path, params) => {
    const call = { method: "GET", path, params, data: undefined };
    served.push(call);
    const route = routes.find((r) => (!r.method || r.method === "GET") && r.match.test(path));
    return route ? await route.reply(call) : { status: 404, data: {} };
  };
  return {
    method: "GET",
    match: /\/credit-cards\/home$/,
    reply: async ({ params }) => {
      const org = { organization_id: params.organization_id };
      const cards = await answer("/credit-cards", { ...org, include_archived: true });
      if (!isOk(cards)) return cards;
      const overdue = await answer("/credit-cards/overdue-invoices", { ...org, limit: 20 });
      const entries = [];
      for (const card of cards.data.filter((c) => c.archived_at == null)) {
        const failed = [];
        const part = (name, out) => { if (isOk(out)) return out.data; failed.push(name); return null; };
        const currentOut = await answer(`/credit-cards/${card.id}/invoices/current`, { ...org, empty_as_null: true });
        const current = part("current_invoice", currentOut);
        const today = localToday();
        const closing = Number(card.closing_day);
        const open = current?.month
          ? { year: Number(current.month.slice(0, 4)), month: Number(current.month.slice(5, 7)) }
          : Number.isFinite(closing) && closing > 0 && today.day >= closing ? shift(today, 1) : today;
        const prev = shift(open, -1);
        const previous = part("previous_invoice", await answer(`/credit-cards/${card.id}/invoices/${prev.year}/${prev.month}`, { ...org, empty_as_null: true }));
        const future = part("future_commitments", await answer(`/credit-cards/${card.id}/future-commitments`, { ...org, months: 24, include_inventory: true, include_remaining: true }));
        entries.push({ card_id: card.id, previous_invoice_month: prev, current_invoice: current, previous_invoice: previous, future_commitments: future, failed });
      }
      return { status: 200, data: { cards: cards.data, overdue: isOk(overdue) ? overdue.data : null, entries, failed: isOk(overdue) ? [] : ["overdue"] } };
    },
  };
}

/** As rotas do teste com a home montada delas (se o teste não descreve a home ele mesmo). `served` recebe o que a home leu. */
export function withCardsHome(routes, served = []) {
  return routes.some((r) => r.match.test("/credit-cards/home")) ? routes : [homeRoute(routes, served), ...routes];
}

export function installHttp(routes) {
  const calls = [];
  const served = [];
  routes = withCardsHome(routes, served);
  const original = apiClient.defaults.adapter;
  apiClient.defaults.adapter = async (config) => {
    const path = String(config.url).replace(/^https?:\/\/[^/]+/, "").replace(/^\/v1/, "");
    const call = { method: (config.method || "get").toUpperCase(), path, params: config.params ?? {}, data: config.data ? JSON.parse(config.data) : undefined };
    calls.push(call);
    const route = routes.find((r) => (!r.method || r.method === call.method) && r.match.test(path));
    const out = route ? await route.reply(call) : { status: 404, data: {} };
    const response = { status: out.status, statusText: "", data: out.data, headers: {}, config };
    if (out.status >= 200 && out.status < 300) return response;
    throw new AxiosError(`Request failed with status code ${out.status}`, undefined, config, undefined, response);
  };
  return {
    calls,
    served,
    count: (re) => calls.filter((c) => re.test(c.path)).length,
    uninstall: () => { apiClient.defaults.adapter = original; },
  };
}

export const ok = (data) => ({ status: 200, data });
export const fail = (status = 500) => ({ status, data: { detail: "boom" } });

export function hold() {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  return { reply: () => gate, release: (out) => release(out) };
}

export const money = (amount, currency = "BRL") => ({ amount: Number(amount).toFixed(2), currency });
export const card = (o = {}) => ({ id: 1, public_id: "pub-1", description: "Principal", last4: "4821", currency: "BRL", credit_limit: money(8000), used_limit: money(6386.69), account_id: "acc-1", ...o });
export const invoiceWire = (o = {}) => ({
  month: "2026-11", due_date: "2026-12-07", closing_date: "2026-11-30", status: "open", is_overdue: false, paid_date: null,
  total_amount: money(1638.25), items: [], items_count: 9, category_breakdown: [], ...o,
});
