import { AxiosError } from "axios";
import apiClient from "../../../../../../api/client";

/**
 * Dublê HTTP dos hooks de Cartões: troca o adaptador do `apiClient` real (interceptores rodam por cima), como o `fakeCardsApi`.
 * `routes` = [{ method?, match: RegExp (no caminho sem /v1), reply: (call) => { status, data } | Promise<…> }]. Sem rota → 404.
 * `hold()` devolve um pedido que só responde quando o teste manda: é como se prova que resposta atrasada não chega à tela.
 */
/**
 * O servidor monta `GET /credit-cards/home` com os MESMOS valores das rotas individuais: a lista e as vencidas inteiras e, por
 * cartão ativo, o cabeçalho da fatura aberta e da anterior (os campos de mesmo nome da fatura completa) e o `ending_soon` dos
 * compromissos futuros sem a categoria. Aqui o dublê faz igual com as rotas do teste, então um teste que descreve as rotas
 * individuais descreve também a home. A anterior é a fatura antes da aberta: o mês da atual menos um; sem atual, a aberta vem do
 * dia de fechamento e do "hoje" do relógio (Date). Como no servidor, só as vencidas falham sozinhas; fatura que falha derruba a
 * resposta (o resumo lê as mesmas linhas). O `ending_soon` do resumo NÃO é a rota de compromissos futuros (o servidor o calcula
 * à parte): a rota que falha num teste é o pedido do cartão da frente, e o resumo segue sem compras terminando.
 * O que a home leu por dentro fica em `served` (não é pedido da tela).
 */
const isOk = (out) => out.status >= 200 && out.status < 300;
const localToday = () => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() }; };
const shift = ({ year, month }, delta) => { const i = year * 12 + (month - 1) + delta; return { year: Math.floor(i / 12), month: (i % 12) + 1 }; };
const HEAD_FIELDS = ["invoice_id", "month", "status", "due_date", "closing_date", "days_until_due", "is_overdue", "paid_date", "total_amount", "items_count"];
const headOf = (invoice) => (invoice == null ? null : Object.fromEntries(HEAD_FIELDS.filter((f) => f in invoice).map((f) => [f, invoice[f]])));
const endingOf = (item) => { const { category_name: _category, ...rest } = item; return rest; };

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
      // Os resumos são lidos juntos no servidor: uma fatura que falha derruba todos (`summaries: null`, "summaries" em `failed`),
      // nunca a lista. As compras que terminam em breve são calculadas à parte da rota de compromissos: a falha dela não conta.
      const readSummaries = async () => {
        const summaries = [];
        for (const card of cards.data.filter((c) => c.archived_at == null)) {
          const currentOut = await answer(`/credit-cards/${card.id}/invoices/current`, { ...org, empty_as_null: true });
          if (!isOk(currentOut)) return null;
          const current = currentOut.data;
          const today = localToday();
          const closing = Number(card.closing_day);
          const open = current?.month
            ? { year: Number(current.month.slice(0, 4)), month: Number(current.month.slice(5, 7)) }
            : Number.isFinite(closing) && closing > 0 && today.day >= closing ? shift(today, 1) : today;
          const prev = shift(open, -1);
          const previousOut = await answer(`/credit-cards/${card.id}/invoices/${prev.year}/${prev.month}`, { ...org, empty_as_null: true });
          const futureOut = await answer(`/credit-cards/${card.id}/future-commitments`, { ...org, months: 24, include_remaining: true });
          if (!isOk(previousOut)) return null;
          summaries.push({
            card_id: card.id,
            open_invoice: open,
            previous_invoice_month: prev,
            current_invoice: headOf(current),
            previous_invoice: headOf(previousOut.data),
            ending_soon: isOk(futureOut) ? (futureOut.data?.ending_soon ?? []).map(endingOf) : [],
          });
        }
        return summaries;
      };
      const summaries = await readSummaries();
      const failed = [...(isOk(overdue) ? [] : ["overdue"]), ...(summaries === null ? ["summaries"] : [])];
      return { status: 200, data: { cards: cards.data, overdue: isOk(overdue) ? overdue.data : null, summaries, failed } };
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
