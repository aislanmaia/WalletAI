/**
 * Detalhe da conta (B4 §3: R-DC1–R-DC11), regras puras sobre E2 (instituição), E22/E22b (conta de dinheiro) e as listas de
 * lançamentos. O servidor entrega os números (rendeu, acumulado, entradas e saídas, saldo de fim de mês): aqui só se escolhe,
 * se ordena e se monta o texto. Ausência nunca vira zero (R-G1); `flow_answer` nulo é "sem resposta", nunca "não mexeu".
 */
import { ABSENT, amountOf, fmtDate, fmtMoney, fmtPercent, monthName, signOf } from "../../portfolio/model/portfolioFormat.js";

const CASH_TYPES = new Set(["checking", "savings", "wallet"]);
const INSTITUTION_TYPES = new Set(["investment", "crypto"]);
const capitalize = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);
const num = (money) => Number(amountOf(money) ?? 0);

/** R-DC1: conta de dinheiro ou instituição, pelo tipo; outro tipo (cartão…) não tem esta tela. */
export function detailVariant(type) {
  if (CASH_TYPES.has(type)) return "cash";
  if (INSTITUTION_TYPES.has(type)) return "institution";
  return null;
}

/** R-DC11: o "‹ voltar" — Meus Investimentos só quando a pessoa veio de lá; sem origem, Minhas Contas. */
export function backTarget(from) {
  return from === "investments" ? { label: "Meus Investimentos", to: "/investments" } : { label: "Minhas Contas", to: "/accounts" };
}

// ---------------------------------------------------------------- gráficos

const MONTH_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const shortMonth = (ym) => MONTH_SHORT[Number(String(ym).slice(5, 7)) - 1] ?? null;

/**
 * R-DC2/DC8: os pontos do "Saldo no fim de cada mês" (E22). Mês sem saldo (antes da abertura da conta) é omitido: nunca um
 * passado inventado. O ponto `partial` (o mês corrente, até hoje) é o claro. Nota sob o gráfico (`short` = celular).
 */
export function cashChartView(points, today = null, { short = false } = {}) {
  const drawn = (points ?? [])
    .filter((p) => p.balance && signOf(p.balance) != null)
    .map((p) => ({ date: p.on, value: p.balance, label: shortMonth(p.month), estimated: Boolean(p.partial) }));
  const last = (points ?? []).filter((p) => p.balance).at(-1);
  let note = null;
  if (last?.partial) {
    const month = monthName(last.month);
    note = short ? `Ponto claro = ${month} até hoje.` : `Ponto mais claro = ${month} até hoje (${fmtDate(last.on, today)}), o mês ainda não acabou.`;
  }
  return { points: drawn, note, single: drawn.length === 1 };
}

/**
 * R-DC3: os pontos do "Valor em cada conferência" (E2 `chart[]`): um por conferência, mais o de hoje claro quando o valor
 * é estimado. Nota: a primeira conferência e de onde vem o estimado. Um ponto só: sem linha (`single`).
 */
export function institutionChartView(institution, today = null, { short = false } = {}) {
  const drawn = (institution?.chart ?? [])
    .filter((p) => p.value && signOf(p.value) != null)
    .map((p) => ({ date: p.on, value: p.value, estimated: Boolean(p.estimated) }));
  const checks = (institution?.checks ?? []).filter((c) => c.check_id && !c.superseded).map((c) => c.checked_on).sort();
  const firstOn = checks[0] ?? institution?.cumulative?.since ?? null;
  const estimated = institution?.value_status === "estimated";
  const parts = [];
  if (!short && firstOn) parts.push(`Primeira conferência em ${fmtDate(firstOn, today)}.`);
  if (estimated) {
    const last = institution?.last_check?.checked_on;
    const pending = institution?.pending_new_money;
    const origin = !short && last && pending && signOf(pending.amount) != null
      ? ` (conferido em ${fmtDate(last, today)} + ${fmtMoney(pending.amount)} que entrou em ${fmtDate(pending.since, today)})`
      : "";
    parts.push(`Ponto claro = hoje, estimado${origin}.`);
  }
  return { points: drawn, note: parts.length ? parts.join(" ") : null, single: drawn.length === 1 };
}

// ---------------------------------------------------------------- lançamentos do mês

/** "2026-12" → "Dezembro · 8 lançamentos". */
export function monthTitle(month, count) {
  const name = capitalize(monthName(month)) ?? "";
  return `${name} · ${count} ${count === 1 ? "lançamento" : "lançamentos"}`;
}

/** R-DC10: as entradas e as saídas do mês como o servidor somou (E22b `inflow`/`outflow`); sem resumo, `null` (nunca R$ 0,00). */
export function monthFlowText(summary) {
  if (!summary || signOf(summary.inflow) == null || signOf(summary.outflow) == null) return null;
  return { inflow: fmtMoney(summary.inflow), outflow: fmtMoney(summary.outflow) };
}

/** O primeiro e o último dia do mês, para "Ver em Transações". */
export function monthRange(month) {
  const [y, m] = String(month).split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, "0")}` };
}

const two = (n) => Number(n).toFixed(2);
const dayOf = (iso) => String(iso ?? "").slice(0, 10);

/**
 * DC13/DC14: os lançamentos do mês desta conta, mais novo primeiro (Q-B4-4). `transactions` = linhas de `mapApiTransactionToUi`
 * (já com o sinal em `val`); `transfers` = `GET /v1/transfers` da conta (a lista vem inteira: recorta-se o mês aqui). A transferência
 * é um lançamento à parte: não é Receita nem Despesa ("transferência entre suas contas").
 */
export function monthEntries({ transactions = [], transfers = [], accountId, accountNames = {}, month, currency = null }) {
  const rows = [];
  for (const t of transactions) {
    const on = dayOf(t.dateIsoForEdit ?? t.date);
    if (!on.startsWith(month)) continue;
    const income = t.type === "income" || t.type === "refund" || Number(t.val) > 0;
    rows.push({ kind: "transaction", id: t.id, on, name: t.desc, meta: t.cat, value: t.currency ?? currency ? { amount: two(t.val), currency: t.currency ?? currency } : null, tone: t.type === "income" ? "income" : "default", income });
  }
  for (const tr of transfers) {
    const on = dayOf(tr.day ?? tr.date);
    if (!on.startsWith(month)) continue;
    const outgoing = String(tr.from_account_id) === String(accountId);
    const incoming = String(tr.to_account_id) === String(accountId);
    if (!outgoing && !incoming) continue;
    const other = outgoing ? accountNames[tr.to_account_id] : accountNames[tr.from_account_id];
    const name = outgoing ? `Transferência para ${other ?? "outra conta"}` : `Transferência de ${other ?? "outra conta"}`;
    const value = outgoing
      ? { amount: `-${two(tr.amount)}`, currency: tr.from_currency }
      : { amount: two(tr.to_amount), currency: tr.to_currency };
    rows.push({ kind: "transfer", id: tr.id, on, name, meta: "transferência entre suas contas", value, tone: "default", income: false });
  }
  return rows.sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0));
}

// ---------------------------------------------------------------- investimentos da instituição

/** R-DC9: "vence em N dias" quando N ≤ 30; "vence hoje"; depois disso ou vencido, nada (o vencido é do aviso, B10). */
export function maturityTag(daysToMaturity) {
  if (daysToMaturity == null || daysToMaturity < 0 || daysToMaturity > 30) return null;
  if (daysToMaturity === 0) return "vence hoje";
  return `vence em ${daysToMaturity} ${daysToMaturity === 1 ? "dia" : "dias"}`;
}

/** A4: rótulo do tipo do produto (a tela fala do tipo, nunca da classe, L11). */
export const PRODUCT_TYPE_LABEL = Object.freeze({
  cdb: "CDB", lci: "LCI", lca: "LCA", treasury: "Tesouro Direto", debenture: "Debênture", other_fixed_income: "Outro de renda fixa",
  stock: "Ações", reit: "Fundo imobiliário", etf: "ETF", fund: "Fundo de investimento", pension_fund: "Previdência (PGBL/VGBL)", crypto: "Cripto", other: "Outro",
});
const CLASS_LABEL = Object.freeze({ fixed_income: "Renda fixa", equity: "Renda variável", fund: "Fundos", crypto: "Cripto", other: "Outros", unspecified: "sem detalhe" });

function positionMeta(p, today) {
  const label = PRODUCT_TYPE_LABEL[p.product_type] ?? CLASS_LABEL[p.asset_class] ?? null;
  const parts = [label];
  if (p.product_type === "stock" && p.average_price && signOf(p.average_price) != null) parts.push(`preço médio ${fmtMoney(p.average_price)}`);
  if (p.maturity_on) parts.push(`vence em ${fmtDate(p.maturity_on, today)}`);
  return parts.filter(Boolean).join(" · ");
}

/**
 * R-DC8/DC23–DC26: a lista "Investimentos": maior valor primeiro, dinheiro parado por último (linha que some com 0,00).
 * `title` conta só os investimentos ("Investimentos · 4 + dinheiro parado"); `total` é o valor da instituição.
 */
export function holdingsView(institution, today = null) {
  const positions = institution?.positions ?? [];
  const real = positions.filter((p) => !p.is_bucket).sort((a, b) => num(b.value) - num(a.value));
  const buckets = positions.filter((p) => p.is_bucket && signOf(p.value) !== 0 && signOf(p.value) != null);
  const rows = [
    ...real.map((p) => ({ kind: "position", id: p.position_id, name: p.name, meta: positionMeta(p, today), value: p.value, tag: maturityTag(p.days_to_maturity), assetClass: p.asset_class, author: p.author_label ?? null })),
    ...buckets.map((p) => {
      const detail = p.bucket_detail ?? {};
      const acknowledged = p.asset_class === "idle_cash" && detail.acknowledged;
      const pending = detail.pending && signOf(detail.pending) ? detail.pending : null;
      const meta = pending
        ? `${fmtMoney(detail.declared)} informado + ${fmtMoney(pending)} que entrou em ${fmtDate(detail.pending_since, today)}`
        : detail.declared_on ? `informado em ${fmtDate(detail.declared_on, today)}` : null;
      return { kind: "bucket", id: p.position_id, name: acknowledged ? "Dinheiro parado" : "Sem detalhe", meta, value: p.value, tag: null, askWhatsHere: true };
    }),
  ];
  const suffix = buckets.length ? " + dinheiro parado" : "";
  return { rows, title: `Investimentos · ${real.length}${suffix}`, total: institution?.value ?? null, count: real.length };
}

// ---------------------------------------------------------------- conferências

/** DC31: o texto do "colocou ou tirou"; `null` é "sem resposta" (nunca "não mexeu", R-G10). */
export function flowText(check) {
  switch (check?.flow_answer) {
    case "added": return `colocou ${check.flow_amount ? fmtMoney(check.flow_amount) : ABSENT}`;
    case "withdrew": return `tirou ${check.flow_amount ? fmtMoney(check.flow_amount) : ABSENT}`;
    case "untouched": return "não mexeu";
    default: return "sem resposta";
  }
}

const FIRST_CHECK_TIP = "Primeira conferência: ainda não há mês anterior para comparar";

/**
 * DC28–DC32: as linhas da tabela "Conferências". Primeiro o mês corrente ainda sem conferência (`pending`), depois as
 * conferências, mais nova primeiro; a substituída no mês (`superseded`) não aparece (R-G11). O rendeu é o do servidor.
 */
export function checksView(institution, today = null) {
  const all = institution?.checks ?? [];
  const rows = [];
  const pending = all.find((c) => c.status === "not_checked");
  if (pending) {
    const money = pending.pending_new_money;
    const flow = money && signOf(money.amount) != null ? `entrou ${fmtMoney(money.amount)} em ${fmtDate(money.since, today)}` : ABSENT;
    rows.push({ kind: "pending", key: `pending:${pending.month}`, month: pending.month, dateLabel: monthName(pending.month), status: "ainda não conferido", flow });
  }
  const done = all.filter((c) => c.check_id && !c.superseded).sort((a, b) => (a.checked_on < b.checked_on ? 1 : -1));
  for (const c of done) {
    const first = c.reason?.code === "FIRST_CHECK";
    const known = signOf(c.gain) != null;
    rows.push({
      kind: "check",
      key: c.check_id,
      checkId: c.check_id,
      month: c.month,
      dateLabel: fmtDate(c.checked_on, today),
      value: c.value,
      flow: first ? "primeira conferência" : flowText(c),
      gain: known ? c.gain : null,
      percent: known ? c.percent ?? null : null,
      reason: c.reason ?? null,
      noDataTip: first ? FIRST_CHECK_TIP : null,
      canAnswer: c.reason?.code === "FLOW_ANSWER_MISSING" || (!first && c.flow_answer == null),
      period: { period_start: c.period_start, period_end: c.period_end },
      author: c.author_label ?? null,
    });
  }
  return { rows };
}

/** R-DC6/DC20: "Rendeu desde {1ª}, quando você começou a conferir: {pct} · ganho {R$}"; corrente quebrada: `known = false`. */
export function cumulativeView(cumulative, today = null) {
  const known = Boolean(cumulative) && signOf(cumulative.gain) != null;
  return {
    known,
    since: cumulative?.since ? fmtDate(cumulative.since, today) : null,
    percentText: known && signOf(cumulative.percent) != null ? fmtPercent(cumulative.percent, { signed: true }) : null,
    gain: known ? cumulative.gain : null,
    reason: cumulative?.reason ?? null,
  };
}

/** F36-2: “Dizer onde apliquei” abre `/investments/idle/{id}?amount={number}` (o T3 lê `amount`); sem valor, sem parâmetro.
 * QA D1: TanStack Router JSON-quotes number-looking strings (`?amount=%22500.00%22`), so the search carries a number; the T3 schema turns it back into a decimal string. */
export function idlePositionTarget(accountId, amount) {
  const decimal = amount?.amount ?? null;
  return { to: `/investments/idle/${encodeURIComponent(accountId)}`, search: decimal ? { amount: Number(decimal) } : undefined };
}
