/**
 * Regras do detalhe da dívida (SPEC-telas B3 §3, R-D1 a R-D25), em funções puras. Nada aqui soma nem subtrai dinheiro:
 * todo valor vem do BE e só é formatado (R-G1, R-G3). Ausência é “—”, nunca zero.
 */
import {
  ABSENT,
  fmtAxisMonth,
  fmtDate,
  fmtDayMonth,
  fmtEstimate,
  fmtMonthYear,
  fmtMoney,
  fmtPercent,
  fmtRate,
  installmentsSummary,
  isCalculationUnavailable,
  ordinal,
  ordinalRange,
  productTypeLabel,
  amortizationLabel,
  localDateOf,
} from "../model/debtFormat.js";
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { isOverdraft } from "../model/revolvingModel.js";
import { centsOf, wireFromCents } from "../actions/actionsCommon.jsx";

/** Modo de exibição do detalhe: a tela decide pelo `status`/`calculation.status`, nunca pela presença de campo (A4). */
export function detailMode(debt) {
  if (!debt) return null;
  if (debt.status === "settled") return "settled";
  if (debt.status === "archived") return "archived";
  if (isCalculationUnavailable(debt)) return "unavailable";
  if (debt.calculation_mode === "declared" || debt.calculation?.status === "insufficient_data") return "declared";
  return "calculated";
}

const num = (v) => (v == null ? null : Number(typeof v === "object" ? v.amount : v));
const sameMoney = (a, b) => a != null && b != null && num(a) === num(b);
const yearOf = (d) => Number(String(localDateOf(d) ?? "").slice(0, 4)) || null;

/** R-D5: ano atual → “dd/mm”; outro ano → “dd/mm/aaaa”. */
export const fmtDueDate = (value, today) => (yearOf(value) === yearOf(today) ? fmtDayMonth(value) : fmtDate(value));

// ---------------------------------------------------------------- cabeçalho (D1–D4, D-M1)

/** D3: “Banco Exemplo · Veículo · Tabela Price” (credor ausente: sem ele); declarado: “… · Empréstimo · parcelas informadas”. */
export function metaLine(debt, { isMobile = false } = {}) {
  const type = productTypeLabel(debt.product_type);
  // Cheque especial não tem sistema de parcelas: “parcelas informadas” nunca aparece nele.
  const system = isOverdraft(debt) ? null : amortizationLabel(debt.amortization, { isMobile });
  if (isMobile) return [type, debt.counterparty_name, system].filter(Boolean).join(" · ");
  return [debt.counterparty_name, type, system].filter(Boolean).join(" · ");
}

/** Etiqueta de estado da meta (D3, D70): “Ativa” / “Quitada” / “Arquivada”. */
export const statusTag = (debt) => ({ active: "Ativa", settled: "Quitada", archived: "Arquivada" })[debt?.status] ?? null;

// ---------------------------------------------------------------- bloco de números (D6–D9, D60–D63)

/** Parcelas que ainda faltam no cronograma (linhas de parcela não pagas), em ordem. */
export const scheduleInstallments = (schedule) => (schedule?.rows ?? []).filter((r) => r.kind !== "paid_before_group");
const OPEN = new Set(["projected", "due", "overdue", "to_confirm", "partially_paid"]);
export const openInstallments = (schedule) => scheduleInstallments(schedule).filter((r) => OPEN.has(r.status));

/**
 * R-D2: “{n} parcelas de X · a última de Y”; todas iguais → “{n} parcelas de X”; SAC → “{n} parcelas, de R$ {primeira}
 * caindo até R$ {última}”. `last` = pagamento da última parcela do cronograma (null: o cronograma ainda não chegou).
 */
export function installmentsLine(debt, schedule) {
  const count = debt.installments?.remaining;
  if (!Number.isInteger(count)) return null;
  const word = count === 1 ? "parcela" : "parcelas";
  const open = openInstallments(schedule);
  const last = open.length ? open[open.length - 1].payment : null;
  const first = open.length ? open[0].payment : debt.installment_amount;
  const cur = debt.currency;
  if (debt.amortization === "sac" && last && first && !sameMoney(first, last)) {
    return `${count} ${word}, de ${fmtMoney(first, cur)} caindo até ${fmtMoney(last, cur)}`;
  }
  const base = `${count} ${word} de ${fmtMoney(debt.installment_amount, cur)}`;
  return last && !sameMoney(last, debt.installment_amount) ? `${base} · a última de ${fmtMoney(last, cur)}` : base;
}

/** D6, 3ª linha: calculado “com os juros, pelas parcelas do contrato”; declarado D60. */
/** `thirdPerson`: texto para quem lê pela cliente (consultora); só muda o tratamento, nunca as ações. */
export const totalNote = (debt, { thirdPerson = false } = {}) => (detailMode(debt) === "declared" ? (thirdPerson ? "soma das parcelas que faltam, como foi informado" : "soma das parcelas que faltam, como você informou") : "com os juros, pelas parcelas do contrato");

/**
 * D7 (R-D3, R-A12): “Se quitar hoje”. `payoff_today.lender_quote` (anotação DO DIA) vira valor exato sem “≈”; senão estimativa.
 * Retorna `null` quando não há número (declarado, conta indisponível, quitada): a tela mostra “—” e a frase de D61/D77.
 */
export function payoffToday(debt) {
  if (isCalculationUnavailable(debt)) return null;
  const p = debt.position?.payoff_today;
  if (!p?.amount) return null;
  const cur = debt.currency;
  const quote = p.lender_quote;
  if (quote?.amount) {
    return {
      exact: true,
      value: fmtMoney(quote.amount, cur),
      discount: `desconto de ${fmtMoney(quote.discount, cur)} nos juros · valor do banco de ${fmtDayMonth(quote.quoted_on)}`,
      note: `o Fincla estimava ${fmtEstimate(p.amount, { currency: cur })}`,
      linkLabel: "anotar valor novo ›",
    };
  }
  return {
    exact: false,
    value: fmtEstimate(p.amount, { currency: cur }),
    discount: `desconto de ${fmtEstimate(p.discount, { currency: cur })} nos juros`,
    note: `pelo contrato, em ${fmtDayMonth(p.on)} · o valor oficial vem do banco`,
    linkLabel: "Anotar o valor que o banco passou ›",
  };
}

/** A dívida foi quitada: status `settled` ou, arquivada depois, `settled_on` preenchido. */
export const wasSettled = (debt) => debt?.status === "settled" || debt?.settled_on != null || debt?.settlement?.settled_on != null;

/** D8/D62/D68/D77: linhas de “Detalhes”. `label`/`value` + apoio opcional (R-D25, R-D21). */
export function detailRows(debt) {
  const cur = debt.currency;
  const mode = detailMode(debt);
  const observed = debt.position?.last_observed;
  const divergence = debt.position?.divergence;
  const rows = [];
  if (observed?.amount && (mode === "unavailable" || mode === "declared" || observed)) {
    const hasEngine = mode === "calculated" && debt.principal_outstanding;
    const label = hasEngine ? "Falta do valor emprestado · do banco" : "Falta do valor emprestado · do banco";
    rows.push({
      key: "principal",
      label: `${label}, ${fmtDayMonth(observed.date)}`,
      value: fmtMoney(observed.amount, cur),
      support: divergence ? `o Fincla estimava ${fmtMoney(divergence.estimated, cur)} · diferença ${fmtMoney(divergence.difference, cur)}` : null,
    });
  } else {
    rows.push({ key: "principal", label: "Falta do valor emprestado", value: mode === "calculated" ? fmtMoney(debt.principal_outstanding, cur) : ABSENT });
  }
  // Dívida que foi quitada (também a arquivada, com `settled_on`) nunca mostra juros a correr, mesmo que o BE mande valor diferente de zero.
  if (!wasSettled(debt)) rows.push({ key: "interest", label: "Juros que ainda vão correr", value: mode === "calculated" ? fmtMoney(debt.future_interest, cur) : fmtMoney(debt.future_interest, cur) });
  rows.push({ key: "installments", label: "Parcelas", value: installmentsSummary(debt.installments) });
  return rows;
}

/** D9/D63/D-M5: linha de progresso. Sem total do contrato (declarado, Q2) → “faltam N · a próxima vence em …”. */
export function progressLine(debt, today, { isMobile = false } = {}) {
  const { paid, total, remaining } = debt.installments ?? {};
  const next = debt.next_installment;
  const last = debt.last_due_date;
  if (isMobile) {
    return {
      head: Number.isInteger(total) ? `${paid} de ${total} pagas` : `faltam ${remaining}`,
      next: next ? `a ${ordinal(next.number)} vence em ${fmtDueDate(next.due_date, today)}` : null,
      last: last ? `a última em ${fmtDueDate(last, today)}` : null,
    };
  }
  const parts = [];
  parts.push(Number.isInteger(total) ? `${paid}/${total}` : null);
  parts.push(`faltam ${remaining}`);
  if (next) parts.push(Number.isInteger(total) ? `a ${ordinal(next.number)} vence em ${fmtDueDate(next.due_date, today)}` : `a próxima vence em ${fmtDueDate(next.due_date, today)}`);
  if (last) parts.push(`a última em ${fmtDueDate(last, today)}`);
  return { text: parts.filter(Boolean).join(" · ") };
}

// ---------------------------------------------------------------- Resumo (D11–D13)

/** D11: “zera em nov/2029” do último ponto da série (a data vem do BE). */
export function zeroesOn(schedule) {
  const series = schedule?.balance_series ?? [];
  return series.length ? fmtMonthYear(series[series.length - 1].date) : null;
}

/** D12: modo da baixa. */
export const settlementNote = (debt, { thirdPerson = false } = {}) => (debt.settlement_mode === "confirm" ? (thirdPerson ? "o pagamento é confirmado no vencimento" : "você confirma o pagamento no vencimento") : "baixa automática no vencimento, como uma recorrência");

/** D13 (R-D12): “{pagas/total}%” e “abateu {Σ abate pago / valor financiado}%”; sem valor financiado → só a 1ª frase. */
export function paidAndRemaining(debt, { thirdPerson = false } = {}) {
  const { paid, total, remaining } = debt.installments ?? {};
  const pct = Number.isInteger(total) && total > 0 ? Math.round((paid / total) * 100) : null;
  const share = debt.principal_paid_share;
  const principalPct = share == null || isCalculationUnavailable(debt) ? null : fmtPercent(share, 1);
  const sentence = pct == null ? null
    : principalPct == null ? `Já pagou ${pct}% das parcelas.`
    : `Já pagou ${pct}% das parcelas, mas abateu ${principalPct}% do valor emprestado: no começo, cada parcela é mais juro do que abatimento.`;
  // Só leitura: a frase do computador (neutra, sem falar com o dono da dívida) vale também no celular.
  const sentenceMobile = thirdPerson ? sentence : pct == null ? null
    : principalPct == null ? `Você pagou ${pct}% das parcelas.`
    : `Você pagou ${pct}% das parcelas e abateu ${principalPct}% do valor emprestado: no começo, a parcela é mais juros.`;
  return { paid, remaining, pct, sentence, sentenceMobile };
}

// ---------------------------------------------------------------- Parcelas (D20–D27, R-D7, R-D10)

/** “{n} parcela(s)”. */
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * R-D10: o que a tabela mostra. Mantém a linha “antes do Fincla”, as pagas, a próxima + 3 e as 2 últimas; o meio vira o botão
 * “Mostrar da {a}ª à {b}ª ({n} parcelas)”. ≤ 10 restantes → sem recolher. `expanded` mostra tudo (“Mostrar menos”).
 * Devolve `{ items: [{kind:'row'|'group'|'settled'|'collapsed', …}], collapsedCount }`.
 */
export function collapseRows(schedule, { expanded = false, settledOn = null, mobile = false, lastDiverges = false } = {}) {
  const rows = schedule?.rows ?? [];
  const items = [];
  const open = [];
  let settledCount = 0;
  for (const r of rows) {
    if (r.kind === "paid_before_group") items.push({ kind: "group", row: r });
    else if (r.status === "settled") settledCount += 1;
    else if (OPEN.has(r.status)) open.push(r);
    else items.push({ kind: "row", row: r });
  }
  if (settledCount) items.push({ kind: "settled", count: settledCount, settledOn });
  const hide = !expanded && open.length > 10;
  // Celular (DetalheCelular 3 e 7): a próxima + 2 e “Mostrar as outras N”; com a última diferente (P11) 2 no começo e 3 no fim
  // e “Mostrar da 3ª à 97ª (95 parcelas)”. Computador (D25): a próxima + 3 e as 2 últimas.
  const head = !hide ? open.length : mobile ? (lastDiverges ? 2 : 3) : 4;
  const tail = !hide ? 0 : mobile ? (lastDiverges ? 3 : 0) : 2;
  open.slice(0, head).forEach((row, i) => items.push({ kind: "row", row, isNext: i === 0 }));
  let collapsedCount = 0;
  if (hide) {
    const mid = open.slice(head, open.length - tail);
    collapsedCount = mid.length;
    items.push({ kind: "collapsed", count: mid.length, from: mid[0].number, to: mid[mid.length - 1].number, label: mobile && !lastDiverges ? `Mostrar as outras ${mid.length}` : `Mostrar da ${ordinal(mid[0].number)} à ${ordinal(mid[mid.length - 1].number)} (${plural(mid.length, "parcela", "parcelas")})` });
    open.slice(open.length - tail).forEach((row) => items.push({ kind: "row", row }));
  }
  return { items, collapsedCount };
}

/** D22: “1ª a 8ª” + “dez/25 a jul/26”. */
export function groupRowText(group) {
  const a = fmtAxisMonth(group.from_due);
  const b = fmtAxisMonth(group.to_due);
  return { numbers: ordinalRange(group.from_number, group.to_number), period: a === b ? a : `${a} a ${b}` };
}

/** D26: linha “Faltam” (`summary_row`); `null` → sem linha de soma. */
export function summaryRowText(summary, currency) {
  if (!summary) return null;
  return {
    numbers: ordinalRange(summary.from_number, summary.to_number),
    interest: fmtMoney(summary.interest, currency),
    principal: fmtMoney(summary.principal, currency),
    fees: fmtMoney(summary.fees, currency),
    payment: fmtMoney(summary.payment, currency),
  };
}

/** D27: aviso P11, só com `LAST_INSTALLMENT_DIVERGES` (o texto vem de `debtMessages`). */
export const lastInstallmentWarning = (warnings = []) => warnings.find((w) => w?.code === "LAST_INSTALLMENT_DIVERGES") ?? null;

/** D16: contagem e total de “a confirmar” (parcelas que voltaram), do BE. */
export function pendingInstallments(debt) {
  const items = debt.pending_confirmations?.installments ?? [];
  // Soma em centavos inteiros; valor ausente nunca vira 0 (o total fica “não sei”, R-G1).
  const cents = items.map((i) => centsOf(i.amount));
  const sum = cents.reduce((acc, c) => acc + c, 0);
  return { items, count: items.length, total: items.length && cents.every((c) => c != null) ? { amount: wireFromCents(sum), currency: debt.currency } : null };
}

/** Linha de uma parcela da tabela em texto (D23/D24): datas, valores e situação. */
export function rowCells(row, currency) {
  return {
    number: ordinal(row.number),
    due: fmtDate(row.due_date),
    interest: fmtMoney(row.interest, currency),
    principal: fmtMoney(row.principal, currency),
    fees: fmtMoney(row.fees, currency),
    payment: fmtMoney(row.payment, currency),
    paid: row.paid_amount ? fmtMoney(row.paid_amount, currency) : ABSENT,
  };
}

// ---------------------------------------------------------------- Termos (D50–D51)

/** D50: “Tabela Price · 1,79% ao mês (23,73% ao ano) · CET informado de 31,2% ao ano · 48 parcelas mensais · vence todo dia 10”. */
export function contractSentence(debt) {
  const t = debt.terms ?? {};
  const parts = [];
  const system = amortizationLabel(debt.amortization);
  if (system && debt.amortization !== "declared") parts.push(system);
  if (t.rate) {
    const annual = debt.rate_annual ? ` (${fmtRate(debt.rate_annual, { style: "long" })})` : "";
    parts.push(`${fmtRate(t.rate, { style: "long" })}${annual}`);
  }
  if (t.cet_annual) parts.push(`CET informado de ${fmtPercent(t.cet_annual.value ?? t.cet_annual, 1)}% ao ano`);
  if (t.number_of_payments) parts.push(`${t.number_of_payments} parcelas mensais`);
  const day = localDateOf(t.first_due_date)?.slice(8, 10);
  if (day) parts.push(`vence todo dia ${Number(day)}`);
  return parts.join(" · ");
}

/** D51: campos do cartão “Termos”. `badge` = selo “bate com a conta” só com `payment_check.matches` (R-D18). */
export function termsFields(debt) {
  const t = debt.terms ?? {};
  const cur = debt.currency;
  if (isOverdraft(debt)) {
    return [
      { key: "principal", label: "Saldo informado", value: fmtMoney(t.principal, cur) },
      { key: "since", label: "Data do saldo", value: t.start_date ? fmtDate(t.start_date) : ABSENT },
      { key: "rate", label: "Juros", value: t.rate ? fmtRate(t.rate, { style: "long" }) : ABSENT },
      { key: "currency", label: "Moeda e país", value: `${currencyName(debt.currency)} · ${t.jurisdiction === "BR" || !t.jurisdiction ? "Brasil" : t.jurisdiction}` },
      { key: "version", label: "Versão dos termos", value: `${t.version ?? ABSENT} · ${t.version > 1 ? `desde ${fmtDate(t.since)}` : "desde o cadastro"}` },
    ];
  }
  return [
    { key: "principal", label: "Valor financiado", value: fmtMoney(t.principal, cur) },
    { key: "first_due", label: "1ª parcela", value: t.first_due_date ? fmtDate(t.first_due_date) : ABSENT },
    { key: "payment", label: "Parcela do contrato", value: fmtMoney(t.payment_amount, cur), badge: t.payment_check?.matches === true ? "bate com a conta" : null },
    { key: "fees", label: "Tarifas e seguros", value: fmtMoney(t.fees_per_installment, cur) },
    { key: "currency", label: "Moeda e país", value: `${currencyName(debt.currency)} · ${t.jurisdiction === "BR" || !t.jurisdiction ? "Brasil" : t.jurisdiction}` },
    { key: "settlement", label: "Pagamento das parcelas", value: debt.settlement_mode === "confirm" ? "confirmo cada pagamento" : "baixa sozinha no vencimento" },
    { key: "version", label: "Versão dos termos", value: `${t.version ?? ABSENT} · ${t.version > 1 ? `desde ${fmtDate(t.since)}` : "desde o cadastro"}` },
  ];
}

function currencyName(code) {
  // O nome vem do registro de moedas (`GET /v1/currencies`), nunca de uma lista fixa.
  return code ? currencyInfo(code).name : ABSENT;
}

// ---------------------------------------------------------------- quitada (D70–D75, R-D22)

/**
 * D71–D73 do BE (`settlement`): nada é subtraído aqui. “quitadas juntas” = linhas do cronograma em `settled` (null enquanto o
 * cronograma não chegou). A linha “dos R$ X que faltavam pagar, com os juros” (D72) não tem campo no contrato: o restante da dívida
 * já é 0,00 depois de quitar e `settlement` não traz o valor de antes. Fica de fora até o BE expor esse número.
 */
export function settledBlocks(debt, schedule = null, { thirdPerson = false } = {}) {
  const s = debt.settlement;
  if (!s) return null;
  const cur = debt.currency;
  if (isOverdraft(debt)) {
    // Cheque especial: sem parcelas, sem “juros que deixou de pagar” (não há juros futuros): a data, o valor pago e o fato.
    return { overdraft: true, onDate: `Quitada em ${fmtDate(s.settled_on)}`, paid: fmtMoney(s.paid, cur), paidNote: `${thirdPerson ? "pago" : "você pagou"} para quitar${s.account?.name ? ` · saiu da ${s.account.name}` : ""}`, estimateNote: null, forgone: null, forgoneNote: null, rows: [], sentence: "Dívida quitada." };
  }
  const estimate = s.estimate_at_the_time ? fmtEstimate(s.estimate_at_the_time, { currency: cur }) : null;
  const settledTogether = schedule ? (schedule.rows ?? []).filter((r) => r.status === "settled").length : null;
  return {
    onDate: `Quitada em ${fmtDate(s.settled_on)}`,
    paid: fmtMoney(s.paid, cur),
    paidNote: `${thirdPerson ? "pago" : "você pagou"} para quitar${s.account?.name ? ` · saiu da ${s.account.name}` : ""}`,
    estimateNote: estimate ? `o Fincla estimava ${estimate}; o banco pediu ${fmtMoney(s.paid, cur)}` : null,
    forgone: fmtMoney(s.interest_forgone, cur),
    forgoneNote: null,
    rows: [
      { key: "principal", label: "Abateu a dívida", value: fmtMoney(s.principal, cur) },
      { key: "cost", label: "Juros do período", value: fmtMoney(s.cost, cur) },
      { key: "installments", label: "Parcelas", value: `${debt.installments?.paid ?? ABSENT} pagas · ${settledTogether ?? ABSENT} quitadas juntas` },
    ],
    sentence: `Nada a pagar. As parcelas deixaram de ser lançadas em ${fmtDate(s.settled_on)}.`,
  };
}

// ---------------------------------------------------------------- declarado (D64, D67–D68)

const DECLARED_ITEMS = {
  payment: (debt) => ({ label: "Parcela", value: fmtMoney(debt.installment_amount, debt.currency) }),
  installments: (debt) => ({ label: "Parcelas · pagas", value: `${debt.installments?.paid ?? ABSENT} · ${debt.installments?.remaining ?? ABSENT}` }),
  due_day: (debt) => ({ label: "Vencimento", value: `todo dia ${Number(localDateOf(debt.terms?.first_due_date)?.slice(8, 10))}` }),
  rate: () => ({ label: "Taxa de juros", value: null }),
  amortization: () => ({ label: "Sistema (Price ou SAC)", value: null }),
  principal: () => ({ label: "Valor emprestado", value: null }),
};

/** D64/R-D20: lista “informado/falta” de `terms_completeness` (conta os não nulos, do BE). */
export function completenessItems(debt) {
  const c = debt.terms_completeness;
  if (!c) return null;
  const items = c.items.map((i) => ({ key: i.key, informed: i.informed, ...(DECLARED_ITEMS[i.key]?.(debt) ?? { label: i.key, value: null }) }));
  return { informed: c.informed, total: c.total, items };
}

/** D68: quadro azul “Pelos números, a taxa é ≈ 2,75% ao mês (38,41% ao ano).” (`implied_rate_offer`). */
export function impliedOfferText(offer) {
  if (!offer?.rate) return null;
  return `Pelos números, a taxa é ≈ ${fmtPercent(offer.rate.value, 2)}% ao mês (${fmtPercent(offer.rate_annual?.value, 2)}% ao ano).`;
}
