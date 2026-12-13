// F-Z5: dois ids IANA são equivalentes se têm o mesmo deslocamento UTC em 366 instantes diários
// (12:00Z) a partir de "hoje". Pura (o `from` entra por parâmetro), com cache por par.

const DAYS = 366;
const DAY_MS = 86_400_000;

const offsetFormatters = new Map();
const signatures = new Map();
const pairs = new Map();

function offsetFormatter(id) {
  let instance = offsetFormatters.get(id);
  if (!instance) {
    instance = new Intl.DateTimeFormat("en-US", {
      timeZone: id, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
    });
    offsetFormatters.set(id, instance);
  }
  return instance;
}

/** Deslocamento do fuso (minutos a leste de UTC) no instante, lido pelo relógio de parede que o Intl devolve. */
function offsetMinutes(id, ms) {
  const parts = Object.fromEntries(offsetFormatter(id).formatToParts(new Date(ms)).map((part) => [part.type, Number(part.value)]));
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((wall - Math.floor(ms / 1000) * 1000) / 60_000);
}

/** Meio-dia UTC do dia (UTC) do instante `from`: o início dos 366 instantes. */
function startOf(from) {
  const date = new Date(from);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12);
}

function signature(id, start) {
  const key = `${id}|${start}`;
  let value = signatures.get(key);
  if (value === undefined) {
    const offsets = [];
    for (let day = 0; day < DAYS; day += 1) offsets.push(offsetMinutes(id, start + day * DAY_MS));
    value = offsets.join(",");
    signatures.set(key, value);
  }
  return value;
}

export function areEquivalentZones(a, b, from) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  if (a === b) return true;
  const start = startOf(from);
  if (Number.isNaN(start)) return false;
  const [first, second] = a < b ? [a, b] : [b, a];
  const key = `${first}|${second}|${start}`;
  const cached = pairs.get(key);
  if (cached !== undefined) return cached;
  let result;
  try {
    result = signature(first, start) === signature(second, start);
  } catch {
    result = false; // id que o aparelho não conhece
  }
  pairs.set(key, result);
  return result;
}
