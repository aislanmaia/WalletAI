// Formatação de instantes e dias civis em um fuso IANA (SPEC-telas §3.1, F-F1 … F-F8).
// Tudo aqui é puro: o relógio e o fuso entram por parâmetro. Nada lê o relógio do aparelho.
import { TIMEZONE_CATALOG } from "./timezoneCatalog.js";
import { isValidTimeZone } from "./zoneId.js";

export { isValidTimeZone };

const CIVIL_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const formatters = new Map();
function formatter(key, timeZone, options) {
  const cacheKey = `${key}|${timeZone}`;
  let instance = formatters.get(cacheKey);
  if (!instance) {
    instance = new Intl.DateTimeFormat(key === "today" ? "en-CA" : "pt-BR", { timeZone, ...options });
    formatters.set(cacheKey, instance);
  }
  return instance;
}

function toDate(instant) {
  const date = instant instanceof Date ? instant : new Date(instant);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Dia civil `YYYY-MM-DD` válido (existente no calendário) -> Date em UTC; senão null. */
function civilDayToUtcDate(ymd) {
  const match = typeof ymd === "string" ? CIVIL_DAY.exec(ymd) : null;
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}

/** Instante (ou dia civil, lido como UTC) + fuso -> [Date, fuso a usar]. `null` se algo é inválido. */
function resolveInput(instant, timeZone) {
  if (typeof instant === "string" && CIVIL_DAY.test(instant)) {
    const civil = civilDayToUtcDate(instant);
    return civil ? [civil, "UTC"] : null;
  }
  const date = toDate(instant);
  if (!date || !isValidTimeZone(timeZone)) return null;
  return [date, timeZone];
}

/** F-F1: `HH:mm` no fuso. Meia-noite é `00:00`, nunca `24:00`. */
export function formatHour(instant, timeZone) {
  const date = toDate(instant);
  if (!date || !isValidTimeZone(timeZone)) return null;
  return formatter("hour", timeZone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

/** F-F2: dia da semana curto, sem o ponto final (`sáb`). Aceita um dia civil `YYYY-MM-DD` (lido sem fuso). */
export function formatWeekday(instant, timeZone) {
  const resolved = resolveInput(instant, timeZone);
  if (!resolved) return null;
  const [date, zone] = resolved;
  return formatter("weekday", zone, { weekday: "short" }).format(date).replace(/\.$/, "");
}

/** F-F3: `dd/mm` no fuso. Aceita um dia civil `YYYY-MM-DD` (lido sem fuso). */
export function formatDayMonth(instant, timeZone) {
  const resolved = resolveInput(instant, timeZone);
  if (!resolved) return null;
  const [date, zone] = resolved;
  return formatter("daymonth", zone, { day: "2-digit", month: "2-digit" }).format(date);
}

/** F-F4: dia civil `YYYY-MM-DD` -> `sáb, 12/12`, lido como data UTC (nunca `new Date("YYYY-MM-DD")` local). */
export function formatCivilDay(ymd) {
  const date = civilDayToUtcDate(ymd);
  if (!date) return null;
  return `${formatWeekday(ymd)}, ${formatDayMonth(ymd)}`;
}

/** F-F5: o dia civil (`YYYY-MM-DD`) em que o instante cai no fuso. */
export function todayInZone(instant, timeZone) {
  const date = toDate(instant);
  if (!date || !isValidTimeZone(timeZone)) return null;
  return formatter("today", timeZone, { year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** F-F8: nome curto do catálogo; fora dele, o último segmento do id com `_` trocado por espaço. */
export function shortZoneName(id) {
  if (typeof id !== "string" || !id) return "";
  const known = TIMEZONE_CATALOG.find((zone) => zone.id === id);
  if (known) return known.short;
  return id.split("/").pop().replace(/_/g, " ");
}
