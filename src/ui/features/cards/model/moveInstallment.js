import { fmtCents, fmtSignedCents, ddmm, monthName, shortMonthYear, addMonths, compareInvoice } from "./format.js";

export const invoiceKey = ({ year, month }) => `${year}-${String(month).padStart(2, "0")}`;
const fromKey = (key) => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) });
const monthIndex = ({ year, month }) => year * 12 + month;

/**
 * N36a: efeitos em cada fatura PAGA afetada. `deltas` = { "YYYY-MM": variação do total em centavos (− quando a parcela sai) };
 * `before` = { "YYYY-MM": { cents, status, paidDate, reconciled } }. O saldo da conta muda ao contrário da fatura.
 */
export function paidInvoiceEffects({ deltas, before, accountName = null, accountNames = {}, cardAccountId = null, currency }) {
  const out = [];
  for (const key of Object.keys(deltas ?? {}).sort()) {
    const delta = deltas[key];
    const info = before?.[key];
    if (!delta || info?.status !== "paid") continue;
    const { month } = fromKey(key);
    const total = info.cents == null ? null : info.cents + delta;
    const lines = [`A fatura de ${monthName(month)} (paga) passa a somar ${fmtCents(total, currency)}.`];
    // Cada fatura paga tem a sua conta (`paid_account_id`); null → conta do cartão. A linha do saldo nunca some.
    const name = accountNames?.[info.paidAccountId ?? cardAccountId] ?? accountName;
    lines.push(`O saldo da conta ${name ? `${name} ` : ""}muda ${fmtSignedCents(-delta, currency)}${info.paidDate ? ` desde ${ddmm(info.paidDate)}` : ""}.`);
    if (info.reconciled) lines.push(`A fatura de ${monthName(month)} foi conciliada com a do banco e deixa de bater.`);
    out.push({ key, lines });
  }
  return out;
}

/**
 * N36: prévia de mover parcela. "Só esta": origem − v, destino + v. "Esta e as próximas": a parcela n e as seguintes
 * andam `destino − origem` faturas; cada fatura mostra o líquido do que sai e do que entra, e só as que mudam (líquido ≠ 0).
 * `seriesInstallments` = [{ n, cents, invoice }] (a série na fatura em que cada parcela está); `before` = { "YYYY-MM": { cents, status, … } }
 * (total da fatura que existe; `projected_total` da prevista).
 */
export function movePreview({ n, scope, origin, target, seriesInstallments, before, accountName = null, accountNames = {}, cardAccountId = null, currency = null }) {
  const shift = monthIndex(target) - monthIndex(origin);
  if (shift === 0) return { disabled: true, rows: [], effects: [] };
  const moving = (seriesInstallments ?? []).filter((i) => (scope === "following" ? i.n >= n : i.n === n));
  const deltas = {};
  const add = (inv, cents) => {
    const key = invoiceKey(inv);
    deltas[key] = (deltas[key] ?? 0) + cents;
  };
  for (const i of moving) {
    add(i.invoice, -i.cents);
    add(addMonths(i.invoice, shift), i.cents);
  }
  // Fatura que perde e ganha parcela do mesmo valor (as do meio de "Esta e as próximas") não muda: não entra na prévia.
  const rows = Object.keys(deltas).sort().filter((key) => deltas[key] !== 0).map((key) => {
    const info = before?.[key] ?? null;
    const beforeCents = info?.cents ?? null;
    return {
      invoice: fromKey(key), key, status: info?.status ?? null,
      beforeCents, deltaCents: deltas[key], afterCents: beforeCents == null ? null : beforeCents + deltas[key],
    };
  });
  return { disabled: false, rows, effects: paidInvoiceEffects({ deltas, before, accountName, accountNames, cardAccountId, currency }) };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Janeiro/25": o mês com o ano de dois dígitos, no formato de mês com ano da épica ("ago/27"), com o mês por extenso. */
const monthWithYear = ({ year, month }) => `${cap(monthName(month))}/${String(year).slice(-2)}`;
const optionLabel = (c, withYear) => {
  const m = withYear ? monthWithYear(c) : cap(monthName(c.month));
  if (c.status === "paid") return c.paidDate ? `${m} · paga em ${ddmm(c.paidDate)}` : `${m} · paga`;
  if (c.status === "overdue" || (c.status === "closed" && c.isOverdue)) return `${m} · vencida`;
  if (c.status === "closed") return `${m} · fechada`;
  return `${m} · vence ${ddmm(c.dueDate)}`;
};

/**
 * D-7: destinos. 1º grupo: todas as não pagas da mais antiga (fechada/vencida inclusive) até a aberta + as 3 seguintes;
 * 2º grupo "Faturas anteriores (pagas)": a mais recente primeiro, até 24.
 * O rótulo leva o ano ("Janeiro/25") quando a fatura não é do ano corrente (`today`, "YYYY-MM-DD" local) ou quando outro destino
 * tem o mesmo mês (senão "Janeiro · paga em 14/01" apareceria duas vezes, e mover para uma paga mexe no saldo desde a data do pagamento).
 */
export function moveDestinations({ candidates, today = null }) {
  const list = candidates ?? [];
  const currentYear = Number(String(today ?? "").slice(0, 4)) || null; // sem o hoje da organização, toda fatura leva o ano no rótulo
  const monthCount = new Map();
  for (const c of list) monthCount.set(c.month, (monthCount.get(c.month) ?? 0) + 1);
  const withYear = (c) => c.year !== currentYear || monthCount.get(c.month) > 1;
  const unpaid = list.filter((c) => c.status !== "paid").sort(compareInvoice);
  const openIdx = unpaid.findIndex((c) => c.status === "open");
  const first = (openIdx >= 0 ? unpaid.slice(0, openIdx + 4) : unpaid.slice(0, 4));
  const paid = list.filter((c) => c.status === "paid").sort((a, b) => compareInvoice(b, a)).slice(0, 24);
  const groups = [];
  const toOption = (c) => ({ year: c.year, month: c.month, key: invoiceKey(c), label: optionLabel(c, withYear(c)) });
  if (first.length) groups.push({ title: null, options: first.map(toOption) });
  if (paid.length) groups.push({ title: "Faturas anteriores (pagas)", options: paid.map(toOption) });
  return { groups };
}

/** JN.19: texto do escopo "Esta e as próximas". */
export function followingDescription({ lastInvoice, origin, target }) {
  const shift = monthIndex(target) - monthIndex(origin);
  return `Esta e as seguintes andam juntas; a última passa para a de ${shortMonthYear(addMonths(lastInvoice, shift))}.`;
}

