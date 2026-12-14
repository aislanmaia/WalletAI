import { fmtAbs, fmtSgn } from "../../../formatters.js";

/**
 * Convenções de Cartões (SPEC §3): dinheiro em centavos inteiros, `null` = "não sei" (nunca 0),
 * datas locais "YYYY-MM-DD" sem conversão para UTC, fatura = mês do FECHAMENTO.
 */
export const ABSENT = "—";

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const monthName = (m) => MONTHS[m - 1] ?? ABSENT;
export const monthShort = (m) => MONTHS_SHORT[m - 1] ?? ABSENT;
/** "jul/27". */
export const shortMonthYear = ({ year, month }) => `${monthShort(month)}/${String(year).slice(-2)}`;

/** Centavos inteiros de um valor do fio (`{amount,currency}`, número ou texto); `null` se não for número. */
export function toCents(v) {
  if (v == null) return null;
  const raw = typeof v === "object" ? v.amount : v;
  if (raw == null || (typeof raw === "string" && raw.trim() === "")) return null;
  if (typeof raw !== "number" && typeof raw !== "string") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** A moeda do próprio valor; senão a do cartão; nunca BRL suposto. */
export function currencyOf(v, fallback = null) {
  const own = v && typeof v === "object" ? v.currency : null;
  return own || fallback || null;
}

export const fmtCents = (cents, currency) => (cents == null || !currency ? ABSENT : fmtAbs(cents / 100, currency));
export const fmtSignedCents = (cents, currency) => (cents == null || !currency ? ABSENT : fmtSgn(cents / 100, currency));

const pct1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** "40,7" (sem sinal nem %). */
export const fmtPercent1 = (n) => (n == null || !Number.isFinite(Number(n)) ? ABSENT : pct1.format(Math.abs(Number(n))));

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function parseYmd(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
}
const dayNumber = (v) => {
  const p = parseYmd(v);
  return p ? Date.UTC(p.y, p.m - 1, p.d) / 86400000 : null;
};
/** Dias de `from` até `to` (negativo se `to` já passou). */
export function daysBetween(from, to) {
  const a = dayNumber(from);
  const b = dayNumber(to);
  return a == null || b == null ? null : b - a;
}
const pad = (n) => String(n).padStart(2, "0");
export const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export function addDays(v, n) {
  const dn = dayNumber(v);
  if (dn == null) return null;
  const t = new Date((dn + n) * 86400000);
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** "2026-12-07" → "07/12". */
export function ddmm(v) {
  const p = parseYmd(v);
  return p ? `${pad(p.d)}/${pad(p.m)}` : ABSENT;
}
/** "DD/MM" de um instante (ISO com hora) na data local; texto só com data vale como está. */
export function localDdmm(value) {
  if (!value) return ABSENT;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return ddmm(value);
  const t = new Date(value);
  return Number.isNaN(t.getTime()) ? ABSENT : `${pad(t.getDate())}/${pad(t.getMonth() + 1)}`;
}

export function addMonths({ year, month }, n) {
  const idx = year * 12 + (month - 1) + n;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}
export const compareInvoice = (a, b) => a.year * 12 + a.month - (b.year * 12 + b.month);
