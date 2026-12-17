import { fmtAbs } from "../../formatters.js";
import { invoiceDashboardPath } from "../../routing/invoiceRoute.js";

/**
 * Regras puras do card "Faturas dos cartões" (#374) e do aviso "Fatura do X vence em N dias".
 * Datas são "YYYY-MM-DD" (sem `Date` local: nada de fuso). Ausência de valor é "—", nunca zero.
 */
export const ABSENT = "—";
/** Até quantos dias antes do vencimento a fatura vira aviso de Atenção. */
export const DUE_WARNING_DAYS = 7;

const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const FALLBACK_COLORS = ["#2563EB", "#7C3AED", "#D97706", "#0F766E", "#DC2626"];

const parseYmd = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
};
const dayNumber = (v) => {
  const p = parseYmd(v);
  return p ? Date.UTC(p.y, p.m - 1, p.d) / 86400000 : null;
};
/** Dias de `from` até `to` (negativo se `to` já passou); `null` sem uma das datas. */
export function daysBetween(from, to) {
  const a = dayNumber(from);
  const b = dayNumber(to);
  return a == null || b == null ? null : b - a;
}
/** "2026-12-02" → "2 dez". */
export function shortDate(v) {
  const p = parseYmd(v);
  return p ? `${p.d} ${MONTHS_SHORT[p.m - 1]}` : "";
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Nome curto (avisos e frase do topo): "Principal". Sem descrição, marca e final: "Visa ••4821". */
export const cardShortName = (card) =>
  card.description || [card.brand, card.last4 ? `••${card.last4}` : ""].filter(Boolean).join(" ") || "Cartão";

export const cardName = (card) => {
  const tail = card.last4 ? `•• ${card.last4}` : "";
  const base = card.description || card.brand || "Cartão";
  return [base, tail].filter(Boolean).join(" ");
};

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** Fatura "a pagar" (não paga) com o menor vencimento, entre as lidas do cartão. */
export function pickInvoice(invoices) {
  const open = (invoices ?? []).filter((i) => i && i.status !== "paid" && i.due_date);
  open.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
  return open[0] ?? null;
}

/** Uma linha (fatura de um cartão) no formato que o card, os avisos e o topo leem. */
function toEntry(card, inv, i, duplicated) {
  const [year, month] = String(inv.month).split("-").map(Number);
  const name = cardName(card);
  return {
    cardId: card.id,
    publicId: card.public_id ?? null,
    name,
    // Dois cartões com a mesma descrição: o nome curto ganha o final, senão o aviso não diz de qual é.
    shortName: duplicated ? name : cardShortName(card),
    color: card.color || FALLBACK_COLORS[i % FALLBACK_COLORS.length],
    currency: card.currency ?? inv.currency ?? null,
    year,
    month,
    status: inv.status,
    isOverdue: Boolean(inv.is_overdue),
    dueDate: inv.due_date,
    closingDate: inv.closing_date ?? null,
    paidDate: inv.paid_date ?? null,
    amount: num(inv.total_amount),
    hasLimit: card.credit_limit != null,
    usagePercent: num(card.limit_usage_percent),
    availableLimit: num(card.available_limit),
  };
}

/** O cartão que não pôde ser lido: o chip tracejado "não carregou" mostra nome e cor dele. */
export const toFailed = (card, i) => ({ cardId: card.id, name: cardName(card), color: card.color || FALLBACK_COLORS[i % FALLBACK_COLORS.length] });

const duplicatedShortNames = (reads) => {
  const counts = new Map();
  reads.forEach(({ card }) => counts.set(cardShortName(card), (counts.get(cardShortName(card)) ?? 0) + 1));
  return (card) => counts.get(cardShortName(card)) > 1;
};
const byDue = (a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name);

/**
 * Uma entrada do card por cartão que tem fatura a pagar, na ordem do vencimento mais próximo.
 * `reads` = [{ card, invoices: [...] }]; fatura vazia/ausente já vem filtrada (null).
 */
export function buildEntries(reads) {
  const dup = duplicatedShortNames(reads);
  const entries = [];
  reads.forEach(({ card, invoices }, i) => {
    const inv = pickInvoice(invoices);
    if (inv) entries.push(toEntry(card, inv, i, dup(card)));
  });
  return entries.sort(byDue);
}

/** TODAS as faturas lidas (não só a que cada cartão mostra): é nelas que se procura a que vence hoje. */
export function buildRows(reads) {
  const dup = duplicatedShortNames(reads);
  const rows = [];
  reads.forEach(({ card, invoices }, i) => (invoices ?? []).forEach((inv) => inv?.due_date && rows.push(toEntry(card, inv, i, dup(card)))));
  return rows.sort(byDue);
}

/**
 * O que o card "Faturas dos cartões" mostra (ele existe sempre que há organização):
 * "hidden" (sem organização), "loading", "error" (lista de cartões ou TODOS os cartões falharam: nunca vira vazio),
 * "no-card", "none-due", "invoices" e "partial" (alguns cartões não carregaram; mostra o que veio).
 * `cardCount` ausente (leitura guardada antiga) = ainda não se sabe: com faturas vale o que veio, sem faturas segue carregando.
 */
export function invoicesCardState({ status, entries, cardCount, failedCards = 0 }) {
  if (status === "idle") return "hidden";
  if (status === "loading") return "loading";
  if (status === "error") return "error";
  const hasEntries = (entries?.length ?? 0) > 0;
  const known = Number.isInteger(cardCount);
  if (!known) return hasEntries ? (failedCards > 0 ? "partial" : "invoices") : "loading";
  if (cardCount === 0) return "no-card";
  if (failedCards > 0 && failedCards >= cardCount) return "error";
  if (failedCards > 0) return "partial";
  return hasEntries ? "invoices" : "none-due";
}

export const canMarkPaid = (e) => e.status !== "paid" && (e.status === "closed" || e.isOverdue);

export const money = (value, currency) => (value == null || !currency ? ABSENT : fmtAbs(value, currency));

/** Total do que está a pagar: por moeda, nunca somando duas moedas; um valor desconhecido = "—". */
export function totalText(entries) {
  const unpaid = entries.filter((e) => e.status !== "paid");
  if (unpaid.length === 0) return money(0, entries[0]?.currency);
  if (unpaid.some((e) => e.amount == null || !e.currency)) return ABSENT;
  const byCurrency = new Map();
  unpaid.forEach((e) => byCurrency.set(e.currency, (byCurrency.get(e.currency) ?? 0) + e.amount));
  return [...byCurrency].map(([cur, v]) => fmtAbs(v, cur)).join(" + ");
}

const toCents = (v) => Math.round(v * 100);

/**
 * Projeção do saldo depois de pagar o cartão: Saldo total − faturas ainda NÃO pagas (abertas ou fechadas, a vencer ou vencidas),
 * de TODAS as faturas lidas (`rows`, de todos os cartões). Só existe com saldo conhecido numa moeda só (a base) e faturas numa moeda só (a base) com
 * valor conhecido e total maior que zero; senão `null` (nunca zero). Em centavos inteiros, para não acumular erro.
 * @returns {{ amount: number, payTotal: number, currency: string } | null}
 */
export function cardProjection(entries, balances, baseCode, failedCards = 0) {
  // Um cartão que não pôde ser lido deixa o total a pagar desconhecido: sem projeção (nunca um total parcial).
  if (failedCards > 0) return null;
  if (!baseCode || !Array.isArray(balances) || balances.length !== 1 || balances[0].currency !== baseCode) return null;
  const balance = balances[0].amount;
  if (!Number.isFinite(balance)) return null;
  const unpaid = (entries ?? []).filter((e) => e.status !== "paid");
  if (unpaid.length === 0) return null;
  if (unpaid.some((e) => !Number.isFinite(e.amount) || e.currency !== baseCode)) return null;
  const payCents = unpaid.reduce((sum, e) => sum + toCents(e.amount), 0);
  if (payCents <= 0) return null;
  return { amount: (toCents(balance) - payCents) / 100, payTotal: payCents / 100, currency: baseCode };
}

/** Texto, chip e tom da fatura escolhida. */
export function describeEntry(e, today) {
  const toDue = daysBetween(today, e.dueDate);
  const toClose = e.closingDate ? daysBetween(today, e.closingDate) : null;
  let chip = { text: "Aberta", tone: "neutral" };
  let status;
  let dueLabel = `vence ${shortDate(e.dueDate)}`;
  if (e.status === "paid") {
    chip = { text: "Paga", tone: "green" };
    status = e.paidDate ? `Paga em ${shortDate(e.paidDate)}` : "Paga";
  } else if (e.isOverdue || (toDue != null && toDue < 0)) {
    chip = { text: "Vencida", tone: "red" };
    status = e.status === "closed" && e.closingDate ? `Fechada em ${shortDate(e.closingDate)}` : "Vencida";
    dueLabel = `venceu ${shortDate(e.dueDate)}`;
  } else if (e.status === "closed") {
    const text = toDue === 0 ? "Vence hoje" : toDue == null ? "Fechada" : `Vence em ${plural(toDue, "dia", "dias")}`;
    chip = { text, tone: toDue != null && toDue <= DUE_WARNING_DAYS ? "amber" : "neutral" };
    status = e.closingDate ? `Fechada em ${shortDate(e.closingDate)}` : "Fechada";
  } else {
    status = toClose != null && toClose >= 0 && toClose <= DUE_WARNING_DAYS
      ? `Aberta · fecha ${toClose === 0 ? "hoje" : `em ${plural(toClose, "dia", "dias")}`}`
      : e.closingDate ? `Aberta · fecha ${shortDate(e.closingDate)}` : "Aberta";
  }
  return { chip, status, dueLabel };
}

/**
 * Avisos de hoje: uma linha por fatura FECHADA ou VENCIDA, não paga, que vence em até 7 dias ou já
 * venceu. Fatura aberta não gera aviso: ainda não fechou e não dá para pagar.
 */
export function invoiceAlerts(entries, today) {
  return entries
    .filter(canMarkPaid)
    .map((e) => ({ e, days: daysBetween(today, e.dueDate) }))
    .filter(({ days }) => days != null && days <= DUE_WARNING_DAYS)
    .map(({ e, days }) => ({
      id: `invoice-due-${e.cardId}`,
      type: "invoice_due",
      level: days <= 0 ? "urgent" : "attention",
      invoice: { card_id: e.cardId, card_name: e.shortName, due_date: e.dueDate, days_until_due: days, amount: e.amount, currency: e.currency },
    }));
}

/** Opções do `onNav("cards", …)` que abrem a fatura DAQUELE cartão; sem o id público, o hub. */
export const invoiceNavOpts = (e) => (e.publicId ? { path: invoiceDashboardPath(e.publicId, e.year, e.month) } : {});

/**
 * A fatura que vence HOJE e ainda não foi paga (a frase e a ação do topo da Visão Geral), entre TODAS as lidas
 * (`rows`), mesmo que o cartão mostre outra, mais antiga. Vem da mesma leitura do card e dos avisos: pagar ou desfazer em qualquer lugar muda os três ao mesmo tempo.
 */
export function dueTodayInvoice(entries, today) {
  const e = (entries ?? []).find((x) => x.status !== "paid" && x.dueDate === today);
  return e ? { cardId: e.cardId, cardName: e.shortName, amount: e.amount, currency: e.currency, status: e.status, year: e.year, month: e.month, entry: e } : null;
}
