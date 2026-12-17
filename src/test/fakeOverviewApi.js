import { http, HttpResponse, delay } from "msw";
import fixtures from "../api/__fixtures__/overview.example.json";

/**
 * API dublada da Visão Geral (MSW): a tela é montada com o hook REAL (`useOverview`) e a página REAL; só a rede é falsa.
 * Os corpos partem do EXEMPLO DO CONTRATO (`__fixtures__/overview.example.json`, a mesma cópia que o teste de contrato
 * prende ao backend) e cada teste muda só o que importa para ele (`overview: { totals: {...} }`, mesclado em profundidade;
 * array e `null` SUBSTITUEM).
 *
 * O relógio dos testes é o do exemplo: o dia da organização é 15/12/2026 (Dezembro, mês de 31 dias).
 * Mudanças no meio do teste: `api.state` é mutável (`api.state.overview`, `api.state.fail`, `api.state.sectionErrors`...).
 */

/** O relógio dos testes. Use com `deviceAheadOfOrg` quando a página roda com o `useOrganizationToday` simulado. */
export const FAKE_TODAY = new Date(2026, 11, 15, 10, 0, 0);
export const FAKE_TODAY_YMD = "2026-12-15";
export const FIXTURE_ORG_ID = fixtures.overview_current_month.organization_id;

const clone = (v) => JSON.parse(JSON.stringify(v));
const isPlain = (v) => v && typeof v === "object" && !Array.isArray(v);

/** Mescla em profundidade: objetos se juntam; array, `null` e escalares do `patch` substituem. */
export function mergeDeep(base, patch) {
  if (!isPlain(base) || !isPlain(patch)) return clone(patch);
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = isPlain(v) && isPlain(base[k]) ? mergeDeep(base[k], v) : clone(v);
  return out;
}

/** A resposta de um cenário do contrato ("overview_current_month", "overview_closed_month"...), com o que o teste muda. */
export function overviewResponse(over = {}, scenario = "overview_current_month") {
  return mergeDeep(fixtures[scenario], over);
}

/** Dinheiro do contrato. */
export const money = (amount, currency = "BRL") => ({ amount: Number(amount).toFixed(2), currency });

/** Uma seção que falhou: a chave vem `null` e entra em `section_errors` (como o servidor). */
export function withSectionFailed(response, section, code = "piece_failed") {
  return {
    ...response,
    [section]: null,
    section_errors: [...(response.section_errors ?? []), { section, code, field: null, inputs: [] }],
  };
}

/** Linhas prontas do contrato, para os testes não repetirem os corpos grandes. */
export function categoryRow({ tagId, name, amount, color = "#EF4444", share = null, budget = null, currency = "BRL" }) {
  return {
    kind: tagId ? "tag" : "uncategorized",
    tag_id: tagId ?? null,
    name: name ?? null,
    color,
    icon_key: null,
    system_key: null,
    amount: money(amount, currency),
    by_currency: null,
    converted: false,
    share_percent: share,
    budget: budget ? { budget_id: budget.id ?? "bud-1", limit: money(budget.limit, currency) } : null,
  };
}

export function invoiceItem(over = {}) {
  return mergeDeep(fixtures.overview_current_month.invoices_due.items[0], over);
}

export function alertItem(over = {}, base = null) {
  return mergeDeep(base ?? fixtures.overview_current_month.alerts.items[1], over);
}

/**
 * @param {{ overview?: object, scenario?: string, baseCurrency?: string, delayMs?: number }} [options]
 *   `overview` = o que muda da resposta (mescla); `respond(params)` = função que decide a resposta de cada pedido.
 */
export function overviewApi(options = {}) {
  const state = {
    scenario: "overview_current_month",
    overview: {},
    baseCurrency: "BRL",
    delayMs: 0,
    /** Responde o pedido inteiro com este status (a chamada inteira falhou). */
    fail: null,
    /** Seções que falham: `{ nome: código }`, em TODO pedido que as inclui (apague a chave para a nova tentativa dar certo). */
    sectionErrors: {},
    /** `(params) => resposta` decide tudo (período, seções...). */
    respond: null,
    ...options,
  };
  const calls = { overview: [], markPaid: [], unmarkPaid: [], paidDates: [] };

  /** Segura a resposta enquanto o teste não resolver `gate`. */
  const hold = async () => {
    if (state.gate) await state.gate;
  };

  const handlers = [
    http.get("*/v1/organizations/:id", async ({ params }) => HttpResponse.json({ id: params.id, name: "Org", base_currency: state.baseCurrency })),
    http.get("*/v1/overview", async ({ request }) => {
      const q = Object.fromEntries(new URL(request.url).searchParams);
      calls.overview.push(q);
      await hold();
      if (state.delayMs) await delay(state.delayMs);
      if (state.fail) return HttpResponse.json({ detail: "erro" }, { status: state.fail });
      let body = state.respond ? state.respond(q) : overviewResponse(state.overview, state.scenario);
      body = clone(body);
      if (q.date_start && !state.respond) {
        // O período pedido vale o do exemplo, salvo se o teste mandou outro.
        body.period = { ...body.period, start: q.date_start, end: q.date_end ?? body.period.end };
      }
      // `sections=a,b`: só as pedidas vêm (as outras chaves ficam fora, como no servidor).
      const asked = q.sections ? String(q.sections).split(",") : null;
      if (asked) {
        const keep = new Set([...asked, "organization_id", "period", "section_errors"]);
        for (const k of Object.keys(body)) if (!keep.has(k)) delete body[k];
      }
      for (const [name, code] of Object.entries(state.sectionErrors)) {
        if (asked && !asked.includes(name)) continue;
        body = withSectionFailed(body, name, code === true ? "piece_failed" : code);
      }
      return HttpResponse.json(body);
    }),
    http.patch("*/v1/credit-cards/:id/invoices/:year/:month/mark-paid", async ({ params, request }) => {
      calls.markPaid.push({ cardId: params.id, year: params.year, month: params.month });
      const body = await request.json().catch(() => ({}));
      calls.paidDates.push(body?.paid_date ?? null);
      return HttpResponse.json({ status: "paid", paid_date: body?.paid_date ?? null });
    }),
    http.patch("*/v1/credit-cards/:id/invoices/:year/:month/unmark-paid", ({ params }) => {
      calls.unmarkPaid.push({ cardId: params.id, year: params.year, month: params.month });
      return HttpResponse.json({ status: "closed", paid_date: null });
    }),
    http.get("*", () => HttpResponse.json({ detail: "fora do ar" }, { status: 503 })),
  ];

  return { state, calls, handlers };
}
