import axios, { AxiosError } from "axios";

import apiClient from "../../../../api/client";
import { addDays, addMonths, compareInvoice, daysBetween, daysInMonth, parseYmd, ymd } from "../model/format.js";
import { userTodayYmd } from "../../../time/useUserToday.js";

/**
 * Modo demonstração de Cartões (N44): UM módulo de respostas de exemplo, no formato da API (`api/creditCards.ts`,
 * `transactions.ts`, `recurringCharges.ts`, ...), trocado no lugar do cliente de API (o `adapter` do `apiClient`). As telas novas
 * rodam inteiras por cima, sem componente paralelo: a demonstração nunca diverge da tela real.
 *
 * - Só atende pedidos da organização de exemplo (`DEMO_ORGANIZATION_ID`); qualquer outro segue para o adaptador original.
 * - `scenario: "demo"` = dois cartões em reais com faturas, parcelas, assinaturas e lançamentos; `"empty"` = nenhum cartão (e nenhuma
 *   escrita: sem organização nada é gravado).
 * - O estado vive na memória do módulo (marcar paga, nota, exclusão, mover parcela...) e só some ao recarregar a página.
 * - Tudo é derivado de "hoje" (data local): a fatura aberta, as fechadas e as parcelas acompanham o calendário. Valores em centavos.
 */
export const DEMO_ORGANIZATION_ID = "demo-organization";

const BRL = "BRL";
const HISTORY_BACK = 11;
const money = (cents) => ({ amount: (cents / 100).toFixed(2), currency: BRL });
const sumOf = (list, pick) => list.reduce((total, row) => total + pick(row), 0);
const pad = (n) => String(n).padStart(2, "0");
const refKey = (ref) => `${ref.year}-${ref.month}`;

export const DEMO_CATEGORIES = {
  food: { id: "demo-cat-food", name: "Alimentação", color: "#059669", icon: "utensils" },
  health: { id: "demo-cat-health", name: "Saúde", color: "#DC2626", icon: "heart-pulse" },
  transport: { id: "demo-cat-transport", name: "Transporte", color: "#2563EB", icon: "car" },
  leisure: { id: "demo-cat-leisure", name: "Lazer", color: "#7C3AED", icon: "film" },
  shopping: { id: "demo-cat-shopping", name: "Compras pessoais", color: "#D97706", icon: "shopping-bag" },
  home: { id: "demo-cat-home", name: "Moradia", color: "#6B7280", icon: "home" },
  subs: { id: "demo-cat-subs", name: "Assinaturas", color: "#0D9488", icon: "repeat" },
  travel: { id: "demo-cat-travel", name: "Viagens", color: "#0EA5E9", icon: "plane" },
};

const CARDS = [
  {
    id: 1, public_id: "d1a50000-0000-4000-8000-000000000001", description: "Principal", last4: "4821", brand: "mastercard", color: "#7C3AED",
    closing_day: 20, due_day: 10, limit: 800000, account_id: "demo-account-1", notes: null,
    series: [
      { key: "notebook", description: "Notebook", cat: "shopping", total: 10, cents: 48990, start: -3, day: 5 },
      { key: "geladeira", description: "Geladeira", cat: "home", total: 12, cents: 27417, start: -5, day: 8 },
      { key: "hotel", description: "Hotel em Gramado", cat: "travel", total: 6, cents: 35000, start: -1, day: 12 },
    ],
    recurring: [
      { key: "netflix", name: "Netflix", cat: "subs", from: -8, cents: 5990, before: 4490, raisedAt: 0, day: 12 },
      { key: "spotify", name: "Spotify", cat: "subs", from: -8, cents: 2190, day: 14 },
      { key: "chatgpt", name: "ChatGPT", cat: "subs", from: -3, cents: 9950, day: 16 },
    ],
    oneOff: [
      ["Mercado", "food", 18730], ["Drogasil", "health", 8297], ["Posto", "transport", 23109], ["iFood", "food", 7182], ["Cinema", "leisure", 10000], ["Padaria", "food", 3736],
    ],
  },
  {
    id: 2, public_id: "d1a50000-0000-4000-8000-000000000002", description: "Viagens", last4: "9034", brand: "visa", color: "#0D9488",
    closing_day: 8, due_day: 18, limit: 500000, account_id: "demo-account-1", notes: null,
    series: [
      { key: "celular", description: "Celular", cat: "shopping", total: 12, cents: 19990, start: -2, day: 3 },
      { key: "curso", description: "Curso de inglês", cat: "leisure", total: 6, cents: 14990, start: 0, day: 6 },
    ],
    recurring: [
      { key: "academia", name: "Academia", cat: "health", from: -6, cents: 11990, day: 10, lowUsage: true },
      { key: "prime", name: "Amazon Prime", cat: "subs", from: -6, cents: 1490, day: 4 },
    ],
    oneOff: [["Uber", "transport", 4290], ["Restaurante", "food", 15880], ["Livraria", "shopping", 6890], ["Farmácia", "health", 5420]],
  },
];

const fresh = () => ({
  cards: CARDS.map((c) => ({ ...c, archived_at: null })),
  created: [],
  nextCardId: 10,
  paid: {}, // `${cardId}:${year}-${month}` -> { paid_date, account_id }
  unpaid: new Set(), // faturas antigas (pagas no exemplo) que a pessoa desmarcou
  notes: {}, // idem -> { text, updated_at }
  moves: {}, // `${cardId}:${seriesKey}` -> [{ from: nº da parcela, delta: meses, scope }]
  trashed: {}, // trash_id -> ids
  hidden: new Set(),
  edits: {}, // transaction_id -> { description?, categoryId? }
  recurringState: {}, // `${cardId}:${key}` -> { is_low_usage?, dismissed? }
  acked: new Set(),
});

let store = fresh();
let installed = 0;
let original = null;
let scenario = "demo";

/** Zera o estado em memória (testes e troca de organização). */
export function resetDemoCardsApi() {
  store = fresh();
}

// ---- ciclo e faturas ----------------------------------------------------------------------------------------------

const cardOf = (id) => store.cards.find((c) => c.id === Number(id)) ?? null;
const cardIndexOf = (card) => CARDS.findIndex((c) => c.id === card.id);
/** Fatura = mês do fechamento: até o dia de fechamento é a do mês, depois é a do seguinte. */
function openRef(card, today) {
  const { y, m, d } = parseYmd(today);
  return d >= card.closing_day ? addMonths({ year: y, month: m }, 1) : { year: y, month: m };
}
const at = (base, k) => addMonths(base, k);
const closingDate = (card, ref) => ymd(ref.year, ref.month, Math.min(card.closing_day, daysInMonth(ref.year, ref.month)));
const dueDate = (card, ref) => {
  const due = card.due_day > card.closing_day ? ref : addMonths(ref, 1);
  return ymd(due.year, due.month, Math.min(card.due_day, daysInMonth(due.year, due.month)));
};
const cycleStart = (card, ref) => closingDate(card, addMonths(ref, -1)); // a compra do dia do fechamento já é da fatura seguinte
const invoiceIdOf = (card, ref) => card.id * 100000 + ref.year * 12 + ref.month;
const refOfInvoiceId = (id) => {
  const n = Number(id) % 100000;
  return { year: Math.floor((n - 1) / 12), month: ((n - 1) % 12) + 1 };
};

/** Fatura paga: a que a pessoa marcou ou, no exemplo, a que já venceu (o histórico está quitado). */
function paidInfo(card, ref, today) {
  const key = `${card.id}:${refKey(ref)}`;
  if (store.paid[key]) return store.paid[key];
  if (!store.unpaid.has(key) && closingDate(card, ref) < today && dueDate(card, ref) < today) return { paid_date: dueDate(card, ref), account_id: card.account_id };
  return null;
}

function invoiceStatus(card, ref, today) {
  if (paidInfo(card, ref, today)) return "paid";
  return closingDate(card, ref) >= today ? "open" : "closed";
}

/** Todas as linhas do cartão, cada uma já com a fatura em que cai (`ref`). Parcelas seguem as séries e as mudanças de fatura. */
function itemsOf(card, today) {
  const base = openRef(card, today);
  const rows = [];
  const idx = cardIndexOf(card);
  const cat = (key) => DEMO_CATEGORIES[key];
  const planned = (card.series ?? []).flatMap((s, si) => {
    const moves = store.moves[`${card.id}:${s.key}`] ?? [];
    const purchase = addDays(cycleStart(card, at(base, s.start)), s.day);
    return Array.from({ length: s.total }, (_, j) => {
      const number = j + 1;
      const delta = moves.reduce((sum, mv) => sum + (mv.scope === "single" ? (mv.from === number ? mv.delta : 0) : (number >= mv.from ? mv.delta : 0)), 0);
      return {
        id: card.id * 10000 + (si + 1) * 100 + number, series_id: `demo-series-${card.id}-${s.key}`, description: s.description, cents: s.cents, cat: cat(s.cat),
        date: purchase, ref: at(base, s.start + j + delta), number, total: s.total, purchase, totalCents: s.cents * s.total, seriesKey: s.key,
      };
    });
  });
  rows.push(...planned);
  (card.recurring ?? []).forEach((r, ri) => {
    for (let k = r.from; k <= 0; k += 1) {
      const ref = at(base, k);
      const date = addDays(cycleStart(card, ref), r.day);
      if (date > today) continue;
      const cents = r.raisedAt != null && k < r.raisedAt ? r.before : r.cents;
      rows.push({ id: card.id * 10000 + 5000 + ri * 100 + (k + 50), series_id: null, description: r.name, cents, cat: cat(r.cat), date, ref, number: 1, total: 1, purchase: date, totalCents: cents, recurringKey: r.key });
    }
  });
  for (let k = -HISTORY_BACK; k <= 0; k += 1) {
    const ref = at(base, k);
    const start = cycleStart(card, ref);
    card.oneOff.forEach(([description, catKey, cents], n) => {
      if ((n + k + idx) % 5 === 4) return; // nem toda compra se repete todo mês
      const date = addDays(start, 2 + ((n * 5 + k * 3 + 30) % 25));
      if (date > today || date > closingDate(card, ref)) return;
      const varied = Math.round(cents * (1 + (((n + 2 * (k + 12)) % 7) - 3) / 20));
      rows.push({ id: card.id * 10000 + 7000 + (k + 50) * 10 + n, series_id: null, description, cents: varied, cat: cat(catKey), date, ref, number: 1, total: 1, purchase: date, totalCents: varied });
    });
  }
  return rows
    .filter((r) => !store.hidden.has(r.id))
    .map((r) => {
      const edit = store.edits[r.id];
      if (!edit) return r;
      return { ...r, ...(edit.description != null ? { description: edit.description } : {}), ...(edit.categoryId != null ? { cat: Object.values(DEMO_CATEGORIES).find((c) => c.id === edit.categoryId) ?? r.cat } : {}) };
    });
}

const tagOf = (cat) => ({ id: cat.id, name: cat.name, label: cat.name, color: cat.color, icon_key: cat.icon, is_default: true, is_active: true, system_key: null });
const invoiceRows = (card, ref, today) => itemsOf(card, today).filter((r) => compareInvoice(r.ref, ref) === 0).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
const invoiceTotal = (rows) => sumOf(rows, (r) => r.cents);

const itemWire = (r) => ({
  id: r.id, series_id: r.series_id, transaction_id: r.id, transaction_date: r.date, description: r.description, amount: money(r.cents),
  installment_number: r.number, total_installments: r.total, tags: { categoria: [tagOf(r.cat)] }, modality: r.total > 1 ? "installment" : "cash",
  purchase_info: { purchase_date: r.purchase, total_value: money(r.totalCents), last_installment_date: r.purchase, remaining_after_this: r.total - r.number }, refunds_summary: null,
});

function breakdownOf(rows) {
  const total = invoiceTotal(rows);
  const byCat = new Map();
  rows.forEach((r) => {
    const cur = byCat.get(r.cat.id) ?? { cat: r.cat, cents: 0, n: 0 };
    byCat.set(r.cat.id, { cat: r.cat, cents: cur.cents + r.cents, n: cur.n + 1 });
  });
  return [...byCat.values()].sort((a, b) => b.cents - a.cents).map((e) => ({
    category_id: e.cat.id, category_name: e.cat.name, category_color: e.cat.color, total: money(e.cents), percentage: total ? Math.round((e.cents / total) * 1000) / 10 : 0, transaction_count: e.n,
  }));
}

function reconciliationOf(card, ref) {
  return card.id === 1 && ref.month === 10 ? { import_id: "demo-import-1", concluded_at: `${dueDate(card, ref)}T12:00:00Z`, final_difference: money(0) } : null;
}

function invoiceWire(card, ref, today, { metrics = false, changes = false } = {}) {
  const rows = invoiceRows(card, ref, today);
  const status = invoiceStatus(card, ref, today);
  const due = dueDate(card, ref);
  const prevRef = addMonths(ref, -1);
  const prevRows = invoiceRows(card, prevRef, today);
  const prevTotal = prevRows.length ? invoiceTotal(prevRows) : null;
  const total = invoiceTotal(rows);
  const six = Array.from({ length: 6 }, (_, i) => invoiceTotal(invoiceRows(card, addMonths(ref, -(i + 1)), today))).filter((t) => t > 0);
  const avg = six.length ? Math.round(sumOf(six, (t) => t) / six.length) : null;
  const paid = paidInfo(card, ref, today);
  const wire = {
    invoice_id: invoiceIdOf(card, ref), month: `${ref.year}-${pad(ref.month)}`, due_date: due, total_amount: money(total), status, items: rows.map(itemWire), closing_date: closingDate(card, ref),
    days_until_due: daysBetween(today, due), is_overdue: status !== "paid" && due < today, paid_date: paid?.paid_date ?? null,
    previous_month_total: prevTotal == null ? null : money(prevTotal), month_over_month_change: prevTotal ? Math.round(((total - prevTotal) / prevTotal) * 1000) / 10 : null,
    limit_usage_percent: Math.round((total / card.limit) * 1000) / 10, items_count: rows.length, category_breakdown: breakdownOf(rows),
    six_month_average: avg == null ? null : money(avg), six_month_average_change: avg ? Math.round(((total - avg) / avg) * 1000) / 10 : null, six_month_average_invoices_count: six.length,
    last_reconciliation: reconciliationOf(card, ref), reconciled: Boolean(reconciliationOf(card, ref)), paid_account_id: paid?.account_id ?? null,
  };
  if (metrics) {
    const start = cycleStart(card, ref);
    const points = (list, from) => {
      let run = 0;
      return list.map((r, i) => { run += r.cents; return { day: daysBetween(from, r.date) + 1, date: r.date, cumulative: money(run), _i: i }; }).map(({ _i, ...p }) => p);
    };
    const chrono = [...rows].sort((a, b) => (a.date < b.date ? -1 : 1));
    const prevChrono = [...prevRows].sort((a, b) => (a.date < b.date ? -1 : 1));
    wire.spending_pace = {
      cycle_start: start, cycle_end: addDays(closingDate(card, ref), -1), current: points(chrono, start),
      previous: prevRows.length ? { cycle_start: cycleStart(card, prevRef), cycle_end: addDays(closingDate(card, prevRef), -1), points: points(prevChrono, cycleStart(card, prevRef)) } : null,
    };
    const installments = rows.filter((r) => r.total > 1);
    const recurring = rows.filter((r) => r.recurringKey);
    wire.commitments_summary = {
      recurring_count: recurring.length, recurring_total: money(sumOf(recurring, (r) => r.cents)), installments_count: installments.length, installments_total: money(sumOf(installments, (r) => r.cents)),
      ending_count: installments.filter((r) => r.number === r.total).length, ending_released: money(sumOf(installments.filter((r) => r.number === r.total), (r) => r.cents)), refunds_count: 0, refunds_total: money(0),
    };
  }
  if (changes) {
    const names = (list) => new Map(list.map((r) => [r.description, r]));
    const cur = names(rows);
    const prev = names(prevRows);
    const catTotals = (list) => new Map(breakdownOf(list).map((b) => [b.category_id, b]));
    const curCats = catTotals(rows);
    const prevCats = catTotals(prevRows);
    const catIds = [...new Set([...curCats.keys(), ...prevCats.keys()])];
    const oneOff = (list) => list.filter((r) => r.total === 1 && !r.recurringKey);
    wire.changes = {
      previous_available: prevRows.length > 0, previous_month: prevRows.length ? `${prevRef.year}-${pad(prevRef.month)}` : null,
      categories: catIds.map((id) => {
        const c = curCats.get(id);
        const p = prevCats.get(id);
        const ref0 = c ?? p;
        const cc = c ? Number(c.total.amount) : 0;
        const pc = p ? Number(p.total.amount) : 0;
        return { category_id: id, category_name: ref0.category_name, category_color: ref0.category_color, current_total: money(Math.round(cc * 100)), previous_total: money(Math.round(pc * 100)), change: money(Math.round((cc - pc) * 100)) };
      }),
      items: [...cur.values()].filter((r) => (r.total > 1 || r.recurringKey) && prev.has(r.description) && prev.get(r.description).cents !== r.cents).map((r) => ({
        change_type: "changed_value", commitment_type: r.recurringKey ? "recurring" : "installment", series_id: r.series_id ?? `demo-recurring-${r.recurringKey}`, description: r.description, category_id: r.cat.id, category_name: r.cat.name,
        current_amount: money(r.cents), previous_amount: money(prev.get(r.description).cents), change_amount: money(r.cents - prev.get(r.description).cents), installment_number: r.number, total_installments: r.total,
      })),
      one_off: { current_count: oneOff(rows).length, current_total: money(sumOf(oneOff(rows), (r) => r.cents)), previous_count: oneOff(prevRows).length, previous_total: money(sumOf(oneOff(prevRows), (r) => r.cents)) },
    };
  }
  return wire;
}

function historyWire(card, months, today, { series = false, commitments = false } = {}) {
  const base = openRef(card, today);
  const refs = Array.from({ length: months }, (_, i) => at(base, -(months - 1 - i))).filter((ref) => invoiceRows(card, ref, today).length > 0);
  const monthly = refs.map((ref) => {
    const rows = invoiceRows(card, ref, today);
    const status = invoiceStatus(card, ref, today);
    const due = dueDate(card, ref);
    const breakdown = breakdownOf(rows);
    const installments = rows.filter((r) => r.total > 1);
    const recurring = rows.filter((r) => r.recurringKey);
    const paid = paidInfo(card, ref, today);
    const row = {
      year: ref.year, month: ref.month, month_name: `${ref.month}/${ref.year}`, total_amount: money(invoiceTotal(rows)), status, due_date: due, is_overdue: status !== "paid" && due < today,
      items_count: rows.length, top_category: breakdown[0]?.category_name ?? null, invoice_id: invoiceIdOf(card, ref), reconciled: Boolean(reconciliationOf(card, ref)),
      last_reconciliation: reconciliationOf(card, ref), paid_account_id: paid?.account_id ?? null, paid_date: paid?.paid_date ?? null,
      category_breakdown: series ? Object.fromEntries(breakdown.map((b) => [b.category_name, b.total])) : null,
    };
    if (commitments) {
      Object.assign(row, {
        installments_amount: money(sumOf(installments, (r) => r.cents)), recurrences_amount: money(0), recurring_charges_amount: money(sumOf(recurring, (r) => r.cents)),
        commitments_category_breakdown: breakdown.map((b) => ({
          category_id: b.category_id, category_name: b.category_name, installments_amount: money(sumOf(installments.filter((r) => r.cat.id === b.category_id), (r) => r.cents)), recurrences_amount: money(0),
          recurring_charges_amount: money(sumOf(recurring.filter((r) => r.cat.id === b.category_id), (r) => r.cents)),
        })),
      });
    }
    return row;
  });
  const totals = monthly.map((m) => Math.round(Number(m.total_amount.amount) * 100));
  return {
    card_id: card.id, card_name: card.description, period_start: refs.length ? `${refs[0].year}-${pad(refs[0].month)}-01` : "", period_end: refs.length ? `${refs.at(-1).year}-${pad(refs.at(-1).month)}-28` : "",
    summary: { total_spent: money(sumOf(totals, (t) => t)), average_monthly: money(totals.length ? Math.round(sumOf(totals, (t) => t) / totals.length) : 0), highest_month: null, lowest_month: null },
    monthly_data: monthly,
  };
}

// ---- compromissos futuros e assinaturas ---------------------------------------------------------------------------

const MONTH_NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function recurringOf(card, today) {
  const base = openRef(card, today);
  return (card.recurring ?? []).map((r) => {
    const state = store.recurringState[`${card.id}:${r.key}`] ?? {};
    const rows = itemsOf(card, today).filter((x) => x.recurringKey === r.key).sort((a, b) => (a.date < b.date ? 1 : -1));
    const raised = r.raisedAt != null;
    const last = rows[0];
    const nextRef = at(base, last && last.ref.month === base.month && last.ref.year === base.year ? 1 : 0);
    const nextDate = addDays(cycleStart(card, nextRef), r.day);
    return {
      r, state, rows, item: {
        key: r.key, series_id: null, name: r.name, category: { id: DEMO_CATEGORIES[r.cat].id, name: DEMO_CATEGORIES[r.cat].name, color: DEMO_CATEGORIES[r.cat].color }, cadence: "monthly",
        current_amount: money(r.cents), previous_amount: raised ? money(r.before) : null, changed_in_invoice: raised ? { year: at(base, r.raisedAt).year, month: at(base, r.raisedAt).month } : null,
        yearly_amount: money(r.cents * 12), next_charge: { date: nextDate, invoice: nextRef }, is_low_usage: state.is_low_usage ?? Boolean(r.lowUsage),
        first_charge_date: rows.at(-1)?.date ?? nextDate,
        history: rows.map((x) => ({ invoice: { year: x.ref.year, month: x.ref.month }, date: x.date, amount: money(x.cents), transaction_id: x.id })),
      },
    };
  });
}

function recurringWire(card, today) {
  const list = recurringOf(card, today).filter((e) => !e.state.dismissed);
  const items = list.map((e) => e.item);
  const alerts = list.filter((e) => e.r.raisedAt != null).map((e) => {
    const base = openRef(card, today);
    const ref = at(base, e.r.raisedAt);
    return {
      id: `price_increase:${e.r.key}:${ref.year}-${pad(ref.month)}`, type: "price_increase", item_key: e.r.key, name: e.r.name, amount: money(e.r.cents), previous_amount: money(e.r.before),
      yearly_impact: money((e.r.cents - e.r.before) * 12), due_in_days: null, invoices: [], item: e.item,
    };
  }).filter((a) => !store.acked.has(`${card.id}:${a.id}`));
  return {
    card_id: card.id, monthly_total: money(sumOf(items, (i) => Math.round(Number(i.current_amount.amount) * 100))), yearly_total: money(sumOf(items, (i) => Math.round(Number(i.yearly_amount.amount) * 100))),
    low_usage_yearly: money(sumOf(items.filter((i) => i.is_low_usage), (i) => Math.round(Number(i.yearly_amount.amount) * 100))), items, alerts, other_accounts_count: 0,
  };
}

function futureWire(card, months, today, { inventory = false, remaining = false } = {}) {
  const base = openRef(card, today);
  const all = itemsOf(card, today);
  const recurring = recurringOf(card, today).filter((e) => !e.state.dismissed);
  const refs = Array.from({ length: months }, (_, i) => at(base, i));
  const entryOf = (ref, i) => {
    const insts = all.filter((r) => r.total > 1 && compareInvoice(r.ref, ref) === 0);
    const instCents = sumOf(insts, (r) => r.cents);
    const postedRecurring = i === 0 ? sumOf(all.filter((r) => r.recurringKey && compareInvoice(r.ref, ref) === 0), (r) => r.cents) : 0;
    const expected = i === 0 ? 0 : sumOf(recurring, (e) => e.r.cents);
    return {
      ref, insts, instCents, entry: {
        invoice: { year: ref.year, month: ref.month }, status: i === 0 ? "open" : "forecast", installments_amount: money(instCents), recurring_posted_amount: money(postedRecurring), posted_amount: money(instCents + postedRecurring),
        expected_monthly_amount: money(expected), expected_annual_amount: money(0), expected_recurring_amount: money(expected), projected_total: money(instCents + postedRecurring + expected),
      },
    };
  };
  const built = refs.map(entryOf);
  const instWire = (r) => ({
    transaction_id: r.id, series_id: r.series_id, description: r.description, amount: money(r.cents), installment_number: r.number, total_installments: r.total, due_date: dueDate(card, r.ref), purchase_date: r.purchase,
    category_id: r.cat.id, category_name: r.cat.name, category_color: r.cat.color, original_total: money(r.totalCents), paid_installment_numbers: Array.from({ length: r.number - 1 }, (_, n) => n + 1),
    linked_refunds_count: 0, linked_refunds_total: money(0),
  });
  const monthly = built.map(({ ref, insts, instCents, entry }) => ({
    year: ref.year, month: ref.month, month_name: MONTH_NAMES[ref.month - 1], total_amount: money(instCents), limit_usage_percent: Math.round((instCents / card.limit) * 1000) / 10, installments_count: insts.length,
    top_installments: insts.slice(0, 3).map((r) => ({
      description: r.description, amount: money(r.cents), installment_number: r.number, total_installments: r.total, category_name: r.cat.name, category_color: r.cat.color, has_refunds_linked: false, refunds_count: 0, refunds_total_value: money(0),
    })),
    installments: inventory ? insts.map(instWire) : [],
    recurrences: inventory ? recurring.map((e) => ({ description: e.r.name, amount: money(e.r.cents), category_name: DEMO_CATEGORIES[e.r.cat].name, category_color: DEMO_CATEGORIES[e.r.cat].color })) : [],
    installments_truncated: false, recurrences_truncated: false, _entry: entry,
  }));
  const ordered = monthly.filter((m) => m.installments_count > 0 || m.year * 12 + m.month === base.year * 12 + base.month);
  const amounts = ordered.map((m) => Math.round(Number(m.total_amount.amount) * 100));
  const lowest = ordered.reduce((a, m) => (a == null || Number(m.total_amount.amount) < Number(a.total_amount.amount) ? m : a), null);
  const highest = ordered.reduce((a, m) => (a == null || Number(m.total_amount.amount) > Number(a.total_amount.amount) ? m : a), null);
  const pick = (m) => (m ? { year: m.year, month: m.month, month_name: m.month_name, amount: m.total_amount } : null);
  const future = all.filter((r) => r.total > 1 && compareInvoice(r.ref, base) >= 0);
  const series = [...new Set(future.map((r) => r.series_id))].map((sid) => {
    const mine = future.filter((r) => r.series_id === sid).sort((a, b) => a.number - b.number);
    const leftCents = sumOf(mine, (r) => r.cents);
    return { series_id: sid, description: mine[0].description, category_name: mine[0].cat.name, remaining_installments: mine.length, remaining_amount: money(leftCents), linked_refunds_amount: money(0), last_due_date: dueDate(card, mine.at(-1).ref), next_amount: money(mine[0].cents) };
  });
  const grossCents = sumOf(future, (r) => r.cents);
  const used = usedCents(card, today);
  const endingSoon = series.filter((s) => s.remaining_installments <= 3).map((s) => {
    const mine = future.filter((r) => r.series_id === s.series_id).sort((a, b) => a.number - b.number);
    return {
      description: s.description, purchase_date: mine[0].purchase, total_value: Number(mine[0].totalCents) / 100, monthly_amount: Number(mine[0].cents) / 100, total_installments: mine[0].total, remaining_installments: s.remaining_installments,
      last_installment_date: dueDate(card, mine.at(-1).ref), last_installment_month: `${mine.at(-1).ref.year}-${pad(mine.at(-1).ref.month)}`, category_name: s.category_name,
    };
  });
  const wire = {
    card_id: card.id, card_name: `${card.brand} *${card.last4}`, card_last4: card.last4, credit_limit: money(card.limit), current_available_limit: money(card.limit - used),
    summary: { total_committed: money(sumOf(amounts, (a) => a)), average_monthly: money(amounts.length ? Math.round(sumOf(amounts, (a) => a) / amounts.length) : 0), lowest_month: pick(lowest), highest_month: pick(highest) },
    monthly_breakdown: monthly.map(({ _entry, ...row }) => row), ending_soon: endingSoon, insights: [],
    by_invoice: built.map(({ insts, entry }) => (inventory ? { ...entry, installments: insts.map(instWire) } : entry)),
  };
  if (remaining) wire.remaining_balance = { complete: true, gross_amount: money(grossCents), linked_refunds_amount: money(0), net_amount: money(grossCents), series };
  return wire;
}

function usedCents(card, today) {
  const base = openRef(card, today);
  const open = Array.from({ length: HISTORY_BACK + 1 }, (_, i) => at(base, -i)).filter((ref) => invoiceStatus(card, ref, today) !== "paid");
  const inFuture = itemsOf(card, today).filter((r) => r.total > 1 && compareInvoice(r.ref, base) > 0);
  return sumOf(open, (ref) => invoiceTotal(invoiceRows(card, ref, today))) + sumOf(inFuture, (r) => r.cents);
}

function cardWire(card, today) {
  const base = openRef(card, today);
  const future = itemsOf(card, today).filter((r) => r.total > 1 && compareInvoice(r.ref, base) > 0);
  const last = future.reduce((a, r) => (a == null || compareInvoice(r.ref, a) > 0 ? r.ref : a), null);
  const used = usedCents(card, today);
  return {
    id: card.id, public_id: card.public_id, organization_id: DEMO_ORGANIZATION_ID, last4: card.last4, brand: card.brand, due_day: card.due_day, description: card.description, credit_limit: money(card.limit),
    closing_day: card.closing_day, color: card.color, notes: card.notes ?? null, account_id: card.account_id, currency: BRL, available_limit: money(card.limit - used), used_limit: money(used),
    limit_usage_percent: Math.round((used / card.limit) * 1000) / 10, archived_at: card.archived_at ?? null,
    cycle_rules: [{ effective_year: 1900, effective_month: 1, due_day: card.due_day, closing_day: card.closing_day }],
    future_installments: { amount: money(sumOf(future, (r) => r.cents)), last_invoice: last },
  };
}

function overdueWire(today) {
  const items = store.cards.filter((c) => !c.archived_at).flatMap((card) => {
    const base = openRef(card, today);
    return Array.from({ length: HISTORY_BACK + 1 }, (_, i) => at(base, -i))
      .filter((ref) => invoiceStatus(card, ref, today) === "closed" && dueDate(card, ref) < today)
      .map((ref) => ({ credit_card_id: card.id, card_name: card.description, invoice_id: invoiceIdOf(card, ref), month: `${ref.year}-${pad(ref.month)}`, due_date: dueDate(card, ref), amount: money(invoiceTotal(invoiceRows(card, ref, today))), days_overdue: -daysBetween(today, dueDate(card, ref)) }));
  });
  const total = sumOf(items, (i) => Math.round(Number(i.amount.amount) * 100));
  return { count: items.length, total_amount: items.length ? money(total) : null, by_currency: items.length ? [money(total)] : [], oldest_due_date: items.map((i) => i.due_date).sort()[0] ?? null, items };
}

// ---- lançamentos (lista e resumo) ---------------------------------------------------------------------------------

function transactionWire(card, r, today) {
  const ref = r.ref;
  return {
    id: r.id, organization_id: DEMO_ORGANIZATION_ID, type: "expense", description: r.description, tags: { categoria: [tagOf(r.cat)] }, value: money(r.cents), payment_method: "credit_card", date: `${r.date}T00:00:00`,
    recurring: Boolean(r.recurringKey), created_at: `${r.date}T09:00:00`, updated_at: `${r.date}T09:00:00`, credit_card_id: card.id, series_id: r.series_id, account_id: null, status: "confirmed", paid_on: null,
    installment_info: r.total > 1 ? [{ installment_number: r.number, total_installments: r.total, due_date: dueDate(card, ref), amount: money(r.cents), purchase_date: r.purchase }] : null,
    category: r.cat.name, refund_of_transaction_id: null, refunds_summary: null, refunds: null, invoice: { id: invoiceIdOf(card, ref), year: ref.year, month: ref.month },
  };
}

const asList = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

function scopedRows(params, today) {
  const cardIds = asList(params.credit_card_id).map(Number);
  const invoiceIds = asList(params.invoice_id).map(Number);
  const query = String(params.description ?? "").trim().toLocaleLowerCase("pt-BR");
  return store.cards.filter((c) => cardIds.length === 0 || cardIds.includes(c.id)).flatMap((card) => itemsOf(card, today).map((r) => ({ card, r }))).filter(({ card, r }) => (
    (invoiceIds.length === 0 || invoiceIds.includes(invoiceIdOf(card, r.ref))) && (!query || r.description.toLocaleLowerCase("pt-BR").includes(query))
  ));
}

function listWire(params, today) {
  // `purchases_only` (contrato do BE): uma linha por COMPRA (a parcelada só como a 1ª parcela), pela data da compra; `total` conta compras.
  const purchasesOnly = params.purchases_only === true || params.purchases_only === "true";
  const rows = scopedRows(params, today).filter(({ r }) => !purchasesOnly || r.total <= 1 || r.number === 1)
    .sort((a, b) => { const x = purchasesOnly ? a.r.purchase : a.r.date; const y = purchasesOnly ? b.r.purchase : b.r.date; return x < y ? 1 : x > y ? -1 : b.r.id - a.r.id; });
  const limit = Number(params.limit) || 20;
  const page = Number(params.page) || 1;
  const pages = Math.max(1, Math.ceil(rows.length / limit));
  return { data: rows.slice((page - 1) * limit, page * limit).map(({ card, r }) => transactionWire(card, r, today)), pagination: { page, limit, total: rows.length, pages, has_next: page < pages, has_prev: page > 1 } };
}

const mondayOf = (date) => {
  const p = parseYmd(date);
  const dow = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  return addDays(date, -((dow + 6) % 7));
};

function summaryWire(params, today) {
  const rows = scopedRows(params, today);
  const total = sumOf(rows, ({ r }) => r.cents);
  const groups = (keyOf) => {
    const map = new Map();
    rows.forEach(({ card, r }) => { const k = keyOf(card, r); map.set(k.id, { ...k, cents: (map.get(k.id)?.cents ?? 0) + r.cents }); });
    return [...map.values()];
  };
  const out = {
    total_transactions: rows.length, total_value: money(total), total_income: money(0), total_expenses: money(total), total_refunds: money(0), balance: money(-total),
    average_transaction: money(rows.length ? Math.round(total / rows.length) : 0), period: { start_date: rows.map(({ r }) => r.date).sort()[0] ?? today, end_date: today },
    filters_applied: { organization_id: DEMO_ORGANIZATION_ID, type: null, category: null, payment_methods: null, date_start: null, date_end: null, recurring: null, tag_id: null, credit_card_id: null, invoice_id: null, account_id: null },
    income_count: 0, expense_count: rows.length, refund_count: 0, largest_income: null, largest_expense: null, unsettled_count: 0, unsettled_expenses: money(0), unsettled_income: money(0), unsettled_refunds: money(0), settled_balance: money(0),
    by_currency: [money(total)],
  };
  if (String(params.include_breakdown) === "true") {
    out.breakdown = {
      by_category: groups((_, r) => ({ id: r.cat.id, category: r.cat.name })).map((g) => ({ category: g.category, amount: money(g.cents) })),
      by_month: groups((_, r) => ({ id: refKey(r.ref), year: r.ref.year, month: r.ref.month })).map((g) => ({ year: g.year, month: g.month, amount: money(g.cents) })),
      by_invoice: groups((card, r) => ({ id: invoiceIdOf(card, r.ref), invoice_id: invoiceIdOf(card, r.ref), credit_card_id: card.id, year: r.ref.year, month: r.ref.month })).map((g) => ({ invoice_id: g.invoice_id, credit_card_id: g.credit_card_id, year: g.year, month: g.month, amount: money(g.cents) })),
      by_week: groups((_, r) => ({ id: mondayOf(r.date), week_start: mondayOf(r.date) })).sort((a, b) => (a.week_start < b.week_start ? -1 : 1)).map((g) => ({ week_start: g.week_start, amount: money(g.cents) })),
      projected_by_invoice: null,
    };
  }
  return out;
}

// ---- roteador -----------------------------------------------------------------------------------------------------

const REFUSED = { detail: { error: "FORBIDDEN", message: "Sem organização, nada é gravado.", type: "forbidden" } };

function route({ method, path, params, body, today }) {
  if (method === "GET" && path === "/credit-cards/home") return homeOf(params, today);
  const empty = scenario === "empty";
  if (method !== "GET" && empty) return [403, REFUSED];
  if (method === "GET" && path === "/credit-cards") return [200, empty ? [] : store.cards.filter((c) => !c.archived_at || String(params.include_archived) === "true").map((c) => cardWire(c, today))];
  if (method === "POST" && path === "/credit-cards") {
    const id = store.nextCardId;
    store.nextCardId += 1;
    const card = { id, public_id: `d1a50000-0000-4000-8000-0000000000${id}`, description: body.description ?? null, last4: body.last4, brand: body.brand, color: body.color ?? "#7C3AED", closing_day: body.closing_day ?? 1, due_day: body.due_day, limit: Math.round(Number(body.credit_limit ?? 0) * 100), account_id: null, notes: null, series: [], recurring: [], oneOff: [], archived_at: null };
    store.cards.push(card);
    return [201, cardWire(card, today)];
  }
  if (path === "/credit-cards/overdue-invoices") return [200, empty ? { count: 0, total_amount: null, by_currency: [], oldest_due_date: null, items: [] } : overdueWire(today)];
  if (path === "/credit-cards/consolidated-commitments") return [200, { summary: {}, monthly_breakdown: [], cards: [] }];
  const cm = /^\/credit-cards\/(\d+)(\/.*)?$/.exec(path);
  if (cm) {
    const card = cardOf(cm[1]);
    const rest = cm[2] ?? "";
    if (!card || empty) return [404, { detail: "Credit card not found" }];
    if (rest === "" && method === "PATCH") {
      if ("archived" in body) card.archived_at = body.archived ? `${today}T00:00:00` : null;
      ["description", "last4", "brand", "color", "closing_day", "due_day", "notes"].forEach((k) => { if (k in body) card[k] = body[k]; });
      if ("credit_limit" in body) card.limit = Math.round(Number(body.credit_limit) * 100);
      return [200, cardWire(card, today)];
    }
    if (rest === "" && method === "GET") return [200, cardWire(card, today)];
    if (rest === "" && method === "DELETE") { store.cards = store.cards.filter((c) => c.id !== card.id); return [204, null]; }
    if (rest === "/counts") return [200, { invoices_count: Array.from({ length: HISTORY_BACK + 1 }, (_, i) => at(openRef(card, today), -i)).filter((ref) => invoiceRows(card, ref, today).length > 0).length, purchases_count: itemsOf(card, today).length }];
    if (rest === "/scheduled-cycle" && method === "DELETE") return [409, { detail: { error: "NO_SCHEDULED_CYCLE_CHANGE", message: "nothing scheduled", type: "conflict" } }];
    if (rest === "/invoices/current") {
      const rows = invoiceRows(card, openRef(card, today), today);
      return [200, rows.length === 0 && String(params.empty_as_null) === "true" ? null : invoiceWire(card, openRef(card, today), today, { metrics: true })];
    }
    if (rest === "/invoices/history") return [200, historyWire(card, Number(params.months) || 6, today, { series: String(params.include_category_series) === "true", commitments: String(params.include_commitments) === "true" })];
    if (rest === "/future-commitments") return [200, futureWire(card, Number(params.months) || 6, today, { inventory: String(params.include_inventory) === "true", remaining: String(params.include_remaining) === "true" })];
    if (rest === "/recurring-charges") return [200, recurringWire(card, today)];
    const rc = /^\/recurring-charges\/([^/]+)$/.exec(rest);
    if (rc && method === "PATCH") {
      const key = decodeURIComponent(rc[1]);
      const entry = recurringOf(card, today).find((e) => e.r.key === key);
      if (!entry) return [404, { detail: "Recurring charge not found" }];
      store.recurringState[`${card.id}:${key}`] = { ...entry.state, ...body };
      return [200, recurringOf(card, today).find((e) => e.r.key === key).item];
    }
    const ack = /^\/recurring-charges\/alerts\/([^/]+)\/ack$/.exec(rest);
    if (ack) {
      const id = decodeURIComponent(ack[1]);
      const alert = recurringWire(card, today).alerts.find((a) => a.id === id) ?? { id };
      store.acked[method === "POST" ? "add" : "delete"](`${card.id}:${id}`);
      return [200, alert];
    }
    const nm = /^\/invoices\/(\d{4})\/(\d{1,2})\/note$/.exec(rest);
    if (nm) {
      const key = `${card.id}:${Number(nm[1])}-${Number(nm[2])}`;
      if (method === "PUT") store.notes[key] = { text: body.text, updated_at: `${today}T12:00:00` };
      return [200, { note: store.notes[key] ?? null }];
    }
    const pm = /^\/invoices\/(\d{4})\/(\d{1,2})\/(mark-paid|unmark-paid)$/.exec(rest);
    if (pm) {
      const ref = { year: Number(pm[1]), month: Number(pm[2]) };
      const key = `${card.id}:${refKey(ref)}`;
      if (pm[3] === "mark-paid") { store.unpaid.delete(key); store.paid[key] = { paid_date: body.paid_date ?? today, account_id: body.account_id ?? card.account_id }; }
      else { delete store.paid[key]; store.unpaid.add(key); }
      const paid = paidInfo(card, ref, today);
      return [200, { card_id: card.id, year: ref.year, month: ref.month, status: paid ? "paid" : "closed", paid_date: paid?.paid_date ?? null, paid_account_id: paid?.account_id ?? null }];
    }
    const iv = /^\/invoices\/(\d{4})\/(\d{1,2})$/.exec(rest);
    if (iv) {
      const ref = { year: Number(iv[1]), month: Number(iv[2]) };
      const rows = invoiceRows(card, ref, today);
      if (rows.length === 0) return String(params.empty_as_null) === "true" ? [200, null] : [404, { detail: "Invoice not found" }];
      return [200, invoiceWire(card, ref, today, { metrics: String(params.include_metrics) === "true", changes: String(params.include_changes) === "true" })];
    }
    const mv = /^\/installments\/(\d+)\/move-invoice$/.exec(rest);
    if (mv && method === "PATCH") {
      const row = itemsOf(card, today).find((r) => r.id === Number(mv[1]));
      if (!row?.seriesKey) return [404, { detail: "Installment not found" }];
      const delta = (Number(body.target_year) * 12 + Number(body.target_month)) - (row.ref.year * 12 + row.ref.month);
      const key = `${card.id}:${row.seriesKey}`;
      store.moves[key] = [...(store.moves[key] ?? []), { from: row.number, delta, scope: body.scope === "following" ? "following" : "single" }];
      return [200, { success: true, message: `Installment ${row.id} moved to invoice ${body.target_year}-${pad(body.target_month)}` }];
    }
  }
  if (method === "GET" && path === "/transactions") return [200, empty ? { data: [], pagination: { page: 1, limit: 20, total: 0, pages: 1, has_next: false, has_prev: false } } : listWire(params, today)];
  if (method === "GET" && path === "/transactions/summary") return [200, summaryWire(params, today)];
  const tx = /^\/transactions\/(\d+)$/.exec(path);
  if (tx && method === "DELETE") {
    const id = Number(tx[1]);
    const found = store.cards.flatMap((c) => itemsOf(c, today)).find((r) => r.id === id);
    if (!found) return [404, { detail: "Transaction not found" }];
    const ids = found.series_id ? store.cards.flatMap((c) => itemsOf(c, today)).filter((r) => r.series_id === found.series_id).map((r) => r.id) : [id];
    const trashId = `demo-trash-${Object.keys(store.trashed).length + 1}`;
    store.trashed[trashId] = ids;
    ids.forEach((i) => store.hidden.add(i));
    return [200, { trash_id: trashId, transaction_ids: ids }];
  }
  const rs = /^\/transactions\/trash\/([^/]+)\/restore$/.exec(path);
  if (rs && method === "POST") {
    const ids = store.trashed[rs[1]];
    if (!ids) return [404, { detail: "Trash item not found" }];
    ids.forEach((i) => store.hidden.delete(i));
    delete store.trashed[rs[1]];
    return [200, { trash_id: rs[1], transaction_ids: ids }];
  }
  if (tx && method === "PUT") {
    const id = Number(tx[1]);
    const tagIds = asList(body.tag_ids);
    store.edits[id] = { ...store.edits[id], ...(body.description != null ? { description: body.description } : {}), ...(tagIds[0] ? { categoryId: tagIds[0] } : {}) };
    const found = store.cards.flatMap((c) => itemsOf(c, today).map((r) => ({ c, r }))).find(({ r }) => r.id === id);
    return found ? [200, transactionWire(found.c, found.r, today)] : [404, { detail: "Transaction not found" }];
  }
  if (method === "GET" && path === "/tags/catalog") {
    return [200, { categories: Object.values(DEMO_CATEGORIES).map((c) => ({ id: c.id, system_key: null, label: c.name, icon_key: c.icon, color: c.color, allowed_transaction_types: ["expense"], is_fallback: false, details: [] })) }];
  }
  if (method === "GET" && path === "/accounts") {
    return [200, [{ id: "demo-account-1", organization_id: DEMO_ORGANIZATION_ID, name: "Conta corrente", type: "checking", currency: BRL, initial_balance: money(0), initial_date: "2020-01-01", is_active: true, include_in_total: true, created_at: "2020-01-01T00:00:00" }]];
  }
  if (method === "GET" && path === "/budgets") {
    const card = store.cards[0];
    const spent = Object.fromEntries(breakdownOf(invoiceRows(card, openRef(card, today), today)).map((b) => [b.category_id, Math.round(Number(b.total.amount) * 100)]));
    const budget = (cat, cents) => ({
      id: `demo-budget-${cat.id}`, organization_id: DEMO_ORGANIZATION_ID, tag_id: cat.id, tag_name: cat.name, tag_color: cat.color, amount: money(cents), base_amount: money(cents), month_limit: null, period_type: "monthly", is_active: true,
      spent_amount: money(spent[cat.id] ?? 0), remaining_amount: money(Math.max(0, cents - (spent[cat.id] ?? 0))), usage_percent: Math.round(((spent[cat.id] ?? 0) / cents) * 1000) / 10, status: (spent[cat.id] ?? 0) > cents ? "exceeded" : "ok", created_at: `${today}T00:00:00`, updated_at: `${today}T00:00:00`,
    });
    const budgets = [budget(DEMO_CATEGORIES.food, 60000), budget(DEMO_CATEGORIES.leisure, 30000)];
    return [200, { budgets, summary: { total_budgeted: money(90000), total_spent: money(0), total_remaining: money(0), budgets_exceeded: 0, budgets_warning: 0, budgets_ok: budgets.length } }];
  }
  return null;
}

/**
 * `GET /credit-cards/home` da demonstração: montada com as respostas das rotas individuais daqui, como o servidor (a lista e as
 * vencidas inteiras; por cartão ativo o cabeçalho da fatura aberta e da anterior e o `ending_soon` sem a categoria).
 */
const HOME_HEAD_FIELDS = ["invoice_id", "month", "status", "due_date", "closing_date", "days_until_due", "is_overdue", "paid_date", "total_amount", "items_count"];
const homeHead = (invoice) => (invoice == null ? null : Object.fromEntries(HOME_HEAD_FIELDS.filter((f) => f in invoice).map((f) => [f, invoice[f]])));

function homeOf(params, today) {
  const sub = (path, extra = {}) => route({ method: "GET", path, params: { organization_id: params.organization_id, ...extra }, body: {}, today }) ?? [404, {}];
  const isOk = ([status]) => status >= 200 && status < 300;
  const cards = sub("/credit-cards", { include_archived: true });
  if (!isOk(cards)) return cards;
  const overdue = sub("/credit-cards/overdue-invoices", { limit: 20 });
  // Como no servidor: os resumos são lidos juntos (uma fatura que falha derruba todos, nunca a lista); a falha dos compromissos
  // futuros não conta (as compras que terminam em breve são calculadas à parte da rota).
  const readSummaries = () => {
    const summaries = [];
    for (const card of cards[1].filter((c) => c.archived_at == null)) {
      const current = sub(`/credit-cards/${card.id}/invoices/current`, { empty_as_null: true });
      if (!isOk(current)) return null;
      const stored = store.cards.find((c) => String(c.id) === String(card.id));
      const currentBody = current[1];
      const open = currentBody?.month ? { year: Number(currentBody.month.slice(0, 4)), month: Number(currentBody.month.slice(5, 7)) } : openRef(stored ?? card, today);
      const prev = addMonths(open, -1);
      const previous = sub(`/credit-cards/${card.id}/invoices/${prev.year}/${prev.month}`, { empty_as_null: true });
      if (!isOk(previous)) return null;
      const future = sub(`/credit-cards/${card.id}/future-commitments`, { months: 24, include_remaining: true });
      summaries.push({
        card_id: card.id,
        open_invoice: open,
        previous_invoice_month: prev,
        current_invoice: homeHead(currentBody),
        previous_invoice: homeHead(previous[1]),
        ending_soon: isOk(future) ? (future[1]?.ending_soon ?? []).map(({ category_name: _category, ...rest }) => rest) : [],
      });
    }
    return summaries;
  };
  const summaries = readSummaries();
  const failed = [...(isOk(overdue) ? [] : ["overdue"]), ...(summaries === null ? ["summaries"] : [])];
  return [200, { cards: cards[1], overdue: isOk(overdue) ? overdue[1] : null, summaries, failed }];
}

const orgOf = (config, body) => config.params?.organization_id ?? body?.organization_id ?? null;

function adapter(config) {
  let body;
  try { body = typeof config.data === "string" ? JSON.parse(config.data) : config.data; } catch { body = undefined; }
  if (orgOf(config, body) !== DEMO_ORGANIZATION_ID) return axios.getAdapter(original)(config);
  const path = String(config.url).replace(/^https?:\/\/[^/]+/, "").replace(/^\/v1/, "");
  const method = (config.method || "get").toUpperCase();
  const out = route({ method, path, params: config.params ?? {}, body: body ?? {}, today: userTodayYmd({ now: new Date() }) }); // demonstração: sem organização real, o dia é o de Brasília (F-H3, sem fuso conhecido)
  const [status, data] = out ?? [404, { detail: "Not available in the demonstration" }];
  const response = { status, statusText: "", data, headers: {}, config };
  if (status >= 200 && status < 300) return Promise.resolve(response);
  return Promise.reject(new AxiosError(`Request failed with status code ${status}`, undefined, config, undefined, response));
}

/**
 * Troca o adaptador do `apiClient` (uma vez, com contagem de quem pediu) e devolve `{ uninstall }`. O último `scenario` pedido vale
 * enquanto estiver instalado.
 */
export function installDemoCardsApi({ scenario: next = "demo" } = {}) {
  if (installed === 0) {
    original = apiClient.defaults.adapter;
    apiClient.defaults.adapter = adapter;
  }
  installed += 1;
  scenario = next;
  let done = false;
  return {
    uninstall() {
      if (done) return;
      done = true;
      installed -= 1;
      if (installed === 0) apiClient.defaults.adapter = original;
    },
  };
}
