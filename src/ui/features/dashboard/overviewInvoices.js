import { FALLBACK_COLORS, cardName } from "./invoicesView.js";
import { invoiceCardShortName } from "./overviewStatement.js";

/**
 * `invoices_due` (`GET /v1/overview`) no formato que o card de faturas, os avisos e a frase do topo leem (a "entrada":
 * `{ cardId, publicId, name, shortName, color, currency, year, month, status, isOverdue, dueDate, closingDate, paidDate,
 * amount, hasLimit, usagePercent, availableLimit }`). Só mapeamento: qual fatura cada cartão mostra é do servidor.
 */

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const moneyNumber = (money) => (money ? num(money.amount) : null);

/** Uma fatura do servidor → entrada. `i` = posição na lista (só escolhe a cor de reserva de um cartão sem cor). */
export function entryFromInvoiceItem(item, i = 0) {
  const [year, month] = String(item.invoice_month).split("-").map(Number);
  const card = { description: item.card_description, brand: item.brand, last4: item.last4 };
  return {
    cardId: item.card_id,
    publicId: item.public_id ?? null,
    name: cardName(card),
    shortName: invoiceCardShortName(item),
    color: item.color || FALLBACK_COLORS[i % FALLBACK_COLORS.length],
    currency: item.currency ?? item.amount?.currency ?? null,
    year,
    month,
    status: item.status,
    isOverdue: Boolean(item.is_overdue),
    dueDate: item.due_date,
    closingDate: item.closing_date ?? null,
    paidDate: item.paid_date ?? null,
    amount: moneyNumber(item.amount),
    hasLimit: Boolean(item.has_limit),
    usagePercent: num(item.limit_usage_percent),
    availableLimit: moneyNumber(item.available_limit),
  };
}

/** O cartão que não pôde ser lido: o chip tracejado "não carregou" mostra nome e cor dele. */
export function failedFromCard(card, i = 0) {
  return { cardId: card.card_id, name: cardName({ description: card.card_description, brand: card.brand, last4: card.last4 }), color: card.color || FALLBACK_COLORS[i % FALLBACK_COLORS.length] };
}

const byDue = (a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name);

/** A mesma chave de uma fatura para a camada local de "paga". */
export const invoiceKey = (e) => `${e.cardId}|${e.year}|${e.month}`;

/**
 * Põe a camada local (faturas pagas agora, com "Desfazer") por cima das entradas do servidor, que nunca devolve fatura
 * paga: a entrada local toma o lugar da do MESMO cartão (o card mostra uma fatura por cartão) ou entra na lista.
 */
export function overlayPaidLayer(entries, layer) {
  const locals = Object.values(layer);
  if (locals.length === 0) return entries;
  const byCard = new Map(locals.map((l) => [l.entry.cardId, l.entry]));
  const kept = entries.filter((e) => !byCard.has(e.cardId));
  return [...kept, ...byCard.values()].sort(byDue);
}
