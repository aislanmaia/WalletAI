import { invoiceCardShortName } from "./overviewStatement.js";
import { invoiceKeyOfMonth } from "./overviewInvoices.js";

/**
 * `alerts` de `GET /v1/overview` na forma que o card e a gaveta de avisos leem (a da resposta de
 * `GET /v1/overview/alerts`, que eles sempre leram): a lista chama-se `alerts` e não `items`, e o aviso de fatura traz
 * `invoice.card_name` (nome curto) e `amount` como número, com a moeda à parte. O resto (ordem, contagens, recibos,
 * `all_clear`, `on_track_summary`, `rhythm_row`) vai como o servidor mandou.
 */

const amountOf = (money) => (money && Number.isFinite(Number(money.amount)) ? Number(money.amount) : null);

function adaptInvoice(invoice) {
  return {
    card_id: invoice.card_id,
    public_id: invoice.public_id ?? null,
    card_name: invoiceCardShortName(invoice),
    invoice_month: invoice.invoice_month,
    status: invoice.status,
    due_date: invoice.due_date,
    days_until_due: invoice.days_until_due,
    amount: amountOf(invoice.amount),
    currency: invoice.amount?.currency ?? null,
  };
}

/** @param {import("../../../api/overview").OverviewAlerts | null | undefined} alerts */
export function alertsResponseFromOverview(alerts, organizationId) {
  if (!alerts) return null;
  const { items, ...rest } = alerts;
  return {
    organization_id: organizationId,
    ...rest,
    alerts: (items ?? []).map((a) => (a.type === "invoice_due" && a.invoice ? { ...a, invoice: adaptInvoice(a.invoice) } : a)),
  };
}

/**
 * Tira os avisos de fatura que a camada local já marcou como paga (o servidor só deixa de mandá-los na próxima
 * leitura): o aviso some da lista na hora, como sempre, e as contagens acompanham.
 * Pela FATURA (cartão + mês), não pelo cartão: a vencida mais antiga do mesmo cartão continua avisando.
 * @param {string[]} paidInvoiceKeys  `invoiceKey(entrada)` de cada fatura paga agora
 */
export function withoutPaidInvoiceAlerts(response, paidInvoiceKeys) {
  if (!response || paidInvoiceKeys.length === 0) return response;
  const paid = new Set(paidInvoiceKeys);
  const dropped = (response.alerts ?? []).filter((a) => a.type === "invoice_due" && a.invoice && paid.has(invoiceKeyOfMonth(a.invoice.card_id, a.invoice.invoice_month)));
  if (dropped.length === 0) return response;
  const counts = response.counts ? { ...response.counts } : null;
  for (const a of dropped) if (counts) counts[a.level] = Math.max(0, (counts[a.level] ?? 0) - 1);
  const alerts = response.alerts.filter((a) => !dropped.includes(a));
  const urgentOrAttention = counts ? counts.urgent + counts.attention : null;
  return {
    ...response,
    alerts,
    ...(counts ? { counts, all_clear: urgentOrAttention === 0 } : {}),
  };
}
