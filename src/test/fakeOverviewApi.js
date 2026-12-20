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

/**
 * O que o servidor real faz quando um insumo de uma seção falha e a resposta pede também as que dependem dela
 * (`get_overview.py`): as seções que a leem POR DENTRO e foram pedidas (`pace`, `spending_curve`) vêm `null` com a mesma
 * entrada (`input_unavailable` com os insumos, ou `piece_failed` com o nome da seção); `assessment` e `alerts` NUNCA vêm
 * `null` por isso: vêm calculados com o que sobrou (sem entrada própria quando a seção de que dependem foi pedida junto).
 * Só roda com `state.propagate`. `failed` = `{ seção: { code, inputs } }`.
 */
export const DEFAULT_INPUTS = { totals: ["period_summary"], balance: ["balance_summary_today"], invoices_due: ["cards"] };

function propagateFailures(body, asked, failed) {
  const wants = (name) => !asked || asked.includes(name);
  const entry = (section, code, inputs) => ({ section, code, field: null, inputs });
  const errors = [...(body.section_errors ?? [])];
  const has = (name) => name in failed;
  if (has("totals")) {
    for (const dep of ["pace", "spending_curve"]) {
      if (!wants(dep) || has(dep)) continue;
      body[dep] = null;
      errors.push(failed.totals.code === "piece_failed" ? entry(dep, "piece_failed", ["totals"]) : entry(dep, "input_unavailable", failed.totals.inputs));
    }
  }
  if (wants("assessment") && ["totals", "balance", "invoices_due"].some(has)) {
    body.assessment = { ...body.assessment, situation: null, verdict: "neutral", status: "unknown" };
  }
  if (wants("alerts") && body.alerts) {
    let items = body.alerts.items;
    if (has("invoices_due")) items = items.filter((a) => a.type !== "invoice_due");
    body.alerts = { ...body.alerts, items, ...(has("totals") ? { rhythm_row: null } : {}) };
  }
  return { ...body, section_errors: errors };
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
      // `{ nome: código }` ou `{ nome: { code, inputs } }` (os insumos que o servidor nomeia).
      // `failed`: o que falha de verdade (insumo quebrado), pedido ou não; só as pedidas viram `null` + entrada.
      const failed = {};
      for (const [name, spec] of Object.entries(state.sectionErrors)) {
        const code = spec === true ? "piece_failed" : typeof spec === "string" ? spec : spec.code;
        const inputs = typeof spec === "object" && spec ? spec.inputs : code === "input_unavailable" ? DEFAULT_INPUTS[name] ?? [] : [];
        failed[name] = { code, inputs };
        if (asked && !asked.includes(name)) continue;
        body = withSectionFailed(body, name, code);
        body.section_errors[body.section_errors.length - 1].inputs = inputs;
      }
      if (state.propagate) body = propagateFailures(body, asked, failed);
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
      if (state.failUnmark) return HttpResponse.json({ detail: "erro" }, { status: 500 });
      return HttpResponse.json({ status: "closed", paid_date: null });
    }),
    http.get("*", () => HttpResponse.json({ detail: "fora do ar" }, { status: 503 })),
  ];

  return { state, calls, handlers };
}

// ── Um período montado a partir de poucos números ──────────────────────────────────────────────────
const pad2 = (n) => String(n).padStart(2, "0");
const parseYmd = (s) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
const fmtYmd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const addDays = (s, n) => {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return fmtYmd(d);
};
const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
const round2 = (n) => Math.round(n * 100) / 100;
const whole = (n) => Math.round(n);

/** Pontos de atraso do ritmo: até 10 pontos acima do previsto é atenção; acima disso, urgente (regra do servidor). */
const paceLevel = (points) => (points <= 0 ? "on_track" : points <= 10 ? "attention" : "urgent");

/**
 * Resposta de um PERÍODO de um mês montada a partir dos números que importam ao ritmo (o resto vem do exemplo do contrato):
 * `declaredIncome` = renda mensal de referência (`null` = sem renda: sem previsto), `totalIncome` = receita do período,
 * `spent` = gasto bruto, `refunds` = estornos. Faz o mesmo que o servidor: previsto até hoje = renda × dias passados ÷ dias do
 * período; diferença em pontos da renda; nível pelo limite de 10 pontos; previsão (`pace.forecast`) e a curva diária.
 */
export function overviewForPeriod({ today = "2026-04-15", start, end, declaredIncome = 4800, totalIncome = 3000, spent = 2000, refunds = 0, over = {}, scenario = "overview_current_month" } = {}) {
  const days = daysBetween(start, end) + 1;
  const containsToday = start <= today && today <= end;
  const state = containsToday ? "current" : end < today ? "closed" : "future";
  const elapsed = state === "current" ? daysBetween(start, today) + 1 : state === "closed" ? days : 0;
  const upTo = state === "current" ? today : end;
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const lastOfMonth = fmtYmd(new Date(Number(end.slice(0, 4)), Number(end.slice(5, 7)), 0));
  const net = spent - refunds;
  const reference = declaredIncome != null && sameMonth ? { monthly_income: money(declaredIncome), period_income: money(declaredIncome), prorated: !(start.endsWith("-01") && end === lastOfMonth) } : null;
  const expectedToDate = reference && elapsed > 0 ? (declaredIncome * elapsed) / days : null;
  const diff = expectedToDate === null ? null : net - expectedToDate;
  const points = diff === null ? null : (diff / declaredIncome) * 100;
  const pace = expectedToDate === null
    ? null
    : (() => {
        const projected = (net / elapsed) * days;
        const left = declaredIncome - net;
        const remaining = days - elapsed;
        return {
          applies_to_today: containsToday,
          monthly_income: money(declaredIncome),
          period_income: money(declaredIncome),
          expected_to_date: money(round2(expectedToDate)),
          spent_to_date: money(net),
          diff: money(round2(diff)),
          points: round2(points),
          level: paceLevel(points),
          elapsed_days: elapsed,
          period_days: days,
          days_in_month: days,
          full_month: reference.prorated === false,
          forecast: {
            projected: money(round2(projected)),
            projected_whole: money(whole(projected)),
            income_whole: money(whole(declaredIncome)),
            diff_whole: money(whole(projected) - whole(declaredIncome)),
            surplus_whole: money(Math.max(0, whole(declaredIncome) - whole(projected))),
            spent_per_day: money(round2(net / elapsed)),
            spent_per_day_whole: money(whole(net / elapsed)),
            over_income: money(Math.max(0, net - declaredIncome)),
            over_income_whole: money(Math.max(0, whole(net - declaredIncome))),
            remaining_days: remaining,
            target_per_day: remaining > 0 && left > 0 ? money(round2(left / remaining)) : null,
            target_per_day_whole: remaining > 0 && left > 0 ? money(whole(left / remaining)) : null,
          },
          growth: [],
        };
      })();
  const curveSpent = elapsed > 0 ? Array.from({ length: elapsed }, (_, i) => ({ date: addDays(start, i), cumulative: (i === elapsed - 1 ? net : round2((net * (i + 1)) / elapsed)).toFixed(2) })) : [];
  const curveExpected = reference && sameMonth ? Array.from({ length: days }, (_, i) => ({ date: addDays(start, i), value: round2((declaredIncome * (i + 1)) / days).toFixed(2) })) : [];
  return overviewResponse(
    {
      period: { start, end, today, state, contains_today: containsToday, up_to: upTo, is_whole_month: start.endsWith("-01") && end === lastOfMonth, within_one_month: sameMonth, days, elapsed_days: elapsed },
      assessment: { statement_month: start.slice(0, 7) },
      totals: {
        from: start,
        up_to: upTo,
        has_activity: totalIncome > 0 || spent > 0,
        income: money(totalIncome),
        gross_expenses: money(spent),
        refunds: money(refunds),
        expenses: money(net),
        result: money(totalIncome - net),
        income_reference: reference,
      },
      pace,
      spending_curve: { from: start, up_to: upTo, last_point_date: elapsed > 0 ? addDays(start, elapsed - 1) : null, spent: curveSpent, expected: curveExpected },
      ...over,
    },
    scenario,
  );
}

/**
 * Organização sem nada ainda: nenhuma conta, cartão, lançamento ou aviso. `totals.has_activity` é falso e a frase é
 * `no_activity`. Com `declaredIncome` o servidor devolve a renda de referência (a barra "da sua renda").
 */
export function overviewEmpty({ today = "2026-12-15", start: startIn, end, organizationId, declaredIncome = null, spent = 0, totalIncome = 0 } = {}) {
  const start = startIn ?? `${today.slice(0, 7)}-01`;
  const lastOfMonth = fmtYmd(new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0));
  const r = overviewForPeriod({
    today,
    start,
    end: end ?? lastOfMonth,
    declaredIncome,
    totalIncome,
    spent,
    over: {
      ...(organizationId ? { organization_id: organizationId } : {}),
      assessment: { situation: { code: "no_activity", level: "good", figures: {} }, verdict: "neutral", status: "unknown" },
      balance: { by_currency: [], converted_total: null, accounts: [], account_count: 0, after_unpaid_invoices: null, opening: null, total_available: null, reserved: null, available: null, reserve_state: null, reserved_goals: null },
      alerts: { items: [], counts: { urgent: 0, attention: 0, on_track: 0 }, all_clear: true, highest_budget_usage_percent: null, budgets_comfortable: false, month_result: null, rhythm_row: null, on_track_summary: null },
      invoices_due: { state: "no_card", card_count: 0, failed_card_count: 0, items: [], total_due_by_currency: [], failed_cards: [] },
      upcoming_recurring: { items: [], total_by_currency: [] },
      spending_by_category: { rows: [], total: money(0), total_by_currency: null, budgets_apply: false },
      recent_transactions: { items: [] },
      budgets: { items: [], budgeted_tag_ids: [] },
      section_errors: [],
    },
  });
  return r;
}
