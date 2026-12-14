import { addLocalDays, parseLocalYmd, toIsoLocalDate } from "./dashboardDateRange.js";

/** Janela do card "Próximos 14 dias": de AMANHÃ até hoje + 14 dias, ambos inclusivos (data local); hoje já virou lançamento. */
export const UPCOMING_WINDOW_DAYS = 14;

/**
 * `{ today, from, end }` em YYYY-MM-DD a partir do hoje da ORGANIZAÇÃO (`todayYmd`, F-H1) — nunca o relógio do aparelho
 * nem `toISOString()`. `null` se `todayYmd` não for um dia.
 * `from` = amanhã: o card não depende de a API cortar o dia de hoje (a ocorrência de hoje
 * já virou lançamento). `end` = hoje + 14, inclusivo. Pede-se à API desde `today` porque ela
 * descarta tudo que é <= max(date_start, hoje) e pedir desde amanhã perderia o dia de amanhã.
 */
export function upcomingWindow(todayYmd) {
  const now = parseLocalYmd(todayYmd);
  if (!now) return null;
  return {
    today: toIsoLocalDate(now),
    from: toIsoLocalDate(addLocalDays(now, 1)),
    end: toIsoLocalDate(addLocalDays(now, UPCOMING_WINDOW_DAYS)),
  };
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * Ocorrências de despesa da projeção que caem na janela [amanhã, hoje + 14], por data (empate: ordem recebida).
 * A projeção já traz TODAS as ocorrências do intervalo (uma série semanal aparece em cada
 * semana); o corte aqui é a segunda trava da borda. Fatura de cartão não é recorrência e
 * não vem desta projeção.
 */
export function buildUpcomingRows(items, window) {
  const list = Array.isArray(items) ? items : [];
  return list
    .filter((i) => i?.type === "expense" && typeof i.date === "string")
    .map((i) => ({ ...i, ymd: i.date.slice(0, 10) }))
    .filter((i) => /^\d{4}-\d{2}-\d{2}$/.test(i.ymd) && i.ymd >= window.from && i.ymd <= window.end)
    .map((i, order) => ({ i, order }))
    .sort((a, b) => (a.i.ymd < b.i.ymd ? -1 : a.i.ymd > b.i.ymd ? 1 : a.order - b.order))
    .map(({ i }) => ({
      key: `${i.series_id}|${i.ymd}`,
      name: i.description,
      value: i.value ?? null,
      currency: i.value_currency ?? null,
      day: Number(i.ymd.slice(8, 10)),
      monthShort: MONTHS[Number(i.ymd.slice(5, 7)) - 1],
    }));
}
