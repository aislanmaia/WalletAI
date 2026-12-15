import {
  listRecurringSeries,
  toggleRecurringSeries,
  createRecurringSeries,
  updateRecurringSeries,
  deleteRecurringSeries,
  changeRecurringSeriesValue,
} from "../../api/recurringSeries";
import { handleApiError } from "../../api/client";
import {
  categoryLabelPtForTag,
  resolveCategoryIconKey,
} from "./categoryLabels.js";
import { mapUiPaymentMethodToApi } from "./transactionsAdapter.js";
import { computeEndDateFromOccurrences } from "./recurrenceDateMath.js";

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("pt-BR");
}

function formatMonthYear(value) {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "—";
  const month = date.toLocaleDateString("pt-BR", { month: "short" });
  return `${month.charAt(0).toUpperCase()}${month.slice(1, 3)} ${date.getFullYear()}`;
}

function formatFrequencyLabel(series) {
  const labels = {
    monthly: "Mensal",
    weekly: "Semanal",
    biweekly: "Quinzenal",
    yearly: "Anual",
  };
  if (series.frequency === "custom") {
    const n = Math.max(1, Number(series.interval) || 1);
    const unitMap = {
      day: n === 1 ? "dia" : "dias",
      week: n === 1 ? "semana" : "semanas",
      month: n === 1 ? "mês" : "meses",
    };
    const unit = unitMap[series.interval_unit] || "ocorrências";
    return `Personalizado · a cada ${n} ${unit}`;
  }
  const base = labels[series.frequency] || "Mensal";
  if (series.frequency === "monthly" && series.day_of_month) {
    return `${base} · dia ${series.day_of_month}`;
  }
  return base;
}

function formatPaymentMethod(method) {
  const labels = {
    pix: "Pix",
    boleto: "Boleto",
    debit: "Débito",
    credit: "Cartão crédito",
    bank_transfer: "Transferência",
    transfer: "Transferência",
  };
  return labels[method] || method?.replace(/_/g, " ") || "Pix";
}

function mapFrequencyId(frequency) {
  const ids = {
    monthly: "mensal",
    weekly: "semanal",
    biweekly: "quinzenal",
    yearly: "anual",
    custom: "personalizado",
  };
  return ids[frequency] || "mensal";
}

function mapMethodId(method) {
  const ids = {
    pix: "pix",
    boleto: "boleto",
    debit: "debito",
    credit: "credito",
    bank_transfer: "transferencia",
    transfer: "transferencia",
  };
  return ids[method] || "pix";
}

function isCategoryTag(tag) {
  const typeName = (tag.tag_type?.name || "").toLowerCase();
  return typeName === "category" || typeName === "categoria";
}

function firstCategoryTag(tags) {
  if (!tags?.length) return null;
  return tags.find(isCategoryTag) || tags[0] || null;
}

/**
 * Tags da série que NÃO são a escolhida como categoria, cruas.
 *
 * O modal de edição precisa delas para abrir com as tags já marcadas. Sem isso o
 * salvamento manda `tag_ids` só com a categoria e o backend, que SUBSTITUI a lista
 * inteira, apaga as tags da série. O critério é "tudo menos a categoria escolhida"
 * (e não "tudo que não tem tipo categoria") de propósito: qualquer tag que a série
 * tenha precisa sobreviver ao ciclo editar → salvar, mesmo uma segunda tag de tipo
 * categoria ou uma tag sem `tag_type`.
 */
function pickDetailTagsSeries(series) {
  const categoryTag = firstCategoryTag(series.tags);
  return (series.tags ?? []).filter(
    (tag) => tag?.id != null && tag.id !== categoryTag?.id,
  );
}

function mergeSeriesTagIds(categoryTagId, detailTagIds) {
  const cat = categoryTagId != null ? String(categoryTagId) : "";
  const extras = Array.isArray(detailTagIds)
    ? detailTagIds.map((id) => String(id)).filter(Boolean)
    : [];
  const merged = cat ? [cat, ...extras.filter((id) => id !== cat)] : [...extras];
  return [...new Set(merged)];
}

function pickCategoryLabelPtSeries(series) {
  const tag = firstCategoryTag(series.tags);
  if (tag) return categoryLabelPtForTag(tag);
  // `series.category` é o nome canônico do seed em inglês ("Services Provided");
  // passa pelo mesmo tradutor da tag em vez de exibir o texto cru.
  if (series.category?.trim()) return categoryLabelPtForTag({ name: series.category.trim() });
  return series.type === "income" ? "Receita" : "Outros";
}

function pickCategoryIconKeySeries(series) {
  const tag = firstCategoryTag(series.tags);
  const labelPt = pickCategoryLabelPtSeries(series);
  return resolveCategoryIconKey(tag?.icon_key ?? null, labelPt);
}

/**
 * Mapeia `RecurringSeries` (API) → modelo da UI (Recorrências).
 * Mantém o nome `mapRecurringTransactionToUi` para compatibilidade com imports existentes.
 */
export function mapRecurringSeriesToUi(series) {
  const nextDate = series.next_occurrence?.slice(0, 10) || series.next_occurrence;
  const startDate = series.start_date?.slice(0, 10) || series.start_date;
  const endDate = series.end_date?.slice(0, 10) || series.end_date;

  return {
    id: series.id,
    desc: series.description,
    cat: pickCategoryLabelPtSeries(series),
    categoryIconKey: pickCategoryIconKeySeries(series),
    val: Number.parseFloat(series.value) || 0,
    // A moeda da própria linha (#170). Sem ela toda série é desenhada em real, e
    // um aluguel de € 1.200 aparece como "R$ 1.200,00".
    moeda: series.value_currency ?? null,
    dia: series.day_of_month ?? (nextDate ? Number.parseInt(nextDate.slice(8, 10), 10) || null : null),
    ativa: series.is_active,
    proximo: formatDate(nextDate),
    proximoFull: formatDate(nextDate),
    tipo: series.type === "income" ? "receita" : "despesa",
    metodo: formatPaymentMethod(series.payment_method),
    freq: formatFrequencyLabel(series),
    inicio: formatMonthYear(startDate),
    enc: endDate ? formatDate(endDate) : "Sem data fim",
    urgente: false,
    diasUrg: null,
    pago: false,
    valorTipo: series.value_kind === "approximate" ? "estimado" : "fixo",
    progPct: 0,
    status: series.is_active ? "ativa" : "pausada",
    nextOccurrenceIso: nextDate || null,
    startDateRaw: startDate || null,
    freqId: mapFrequencyId(series.frequency),
    methodId: mapMethodId(series.payment_method),
    encId: endDate ? "data" : "sem-fim",
    endDateRaw: endDate || null,
    creditCardId: series.credit_card_id ?? null,
    categoryTagId: firstCategoryTag(series.tags)?.id ?? null,
    detailTags: pickDetailTagsSeries(series),
    dayOfMonth: series.day_of_month ?? null,
    dayOfWeek: series.day_of_week ?? null,
    interval: Number(series.interval) > 0 ? Number(series.interval) : 1,
    intervalUnit: series.interval_unit ?? null,
  };
}

/** @deprecated use mapRecurringSeriesToUi — alias histórico */
export const mapRecurringTransactionToUi = mapRecurringSeriesToUi;

/**
 * O resumo mensal como a tela lê, **preservando a ausência**.
 *
 * O `|| 0` que estava aqui era o defeito: numa organização com duas moedas o
 * backend manda `total_monthly_expense: null` — "não existe um total, olhe a
 * quebra" — e o `|| 0` transformava isso em "você não gasta nada por mês". Um
 * zero inventado em dinheiro afirma; `null` pergunta.
 *
 * `porMoeda` é a resposta nesse caso, e `moeda` é a unidade do cabeçalho quando
 * ele existe — sem ela, uma organização inteira em euro era desenhada em real.
 */
export function mapRecurringSummaryToUi(summary) {
  const totalRec = numeroOuNulo(summary?.total_monthly_income);
  const totalDesp = numeroOuNulo(summary?.total_monthly_expense);
  return {
    totalRec,
    totalDesp,
    saldoFixo: totalRec === null || totalDesp === null ? null : totalRec - totalDesp,
    moeda: summary?.currency ?? null,
    porMoeda: Array.isArray(summary?.by_currency) ? summary.by_currency : [],
    activeCount: summary?.active_count || 0,
    pausedCount: summary?.paused_count || 0,
  };
}

/** Número finito, ou `null`. Nunca zero — ausência de dinheiro não é zero. */
function numeroOuNulo(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

/** `todayIso` = o hoje da ORGANIZAÇÃO. Sem ele (ainda não chegou) nada vence "nos próximos 7 dias": nunca o relógio do aparelho. */
export function buildUpcomingRecurringSummary(list, todayIso = null) {
  const today = todayIso ? new Date(`${todayIso}T00:00:00`) : null;
  const items = list.filter((item) => {
    if (!today || !item.ativa || item.tipo !== "despesa" || !item.nextOccurrenceIso) return false;
    const target = new Date(`${item.nextOccurrenceIso}T00:00:00`);
    if (Number.isNaN(target.getTime())) return false;
    const diff = Math.ceil((target.getTime() - today.getTime()) / 86400000);
    return diff >= 0 && diff <= 7;
  });

  const porMoeda = new Map();
  for (const item of items) {
    const moeda = item.moeda || null;
    porMoeda.set(moeda, (porMoeda.get(moeda) ?? 0) + item.val);
  }
  const fatias = [...porMoeda.entries()]
    .map(([currency, total]) => ({ currency, total }))
    .sort((a, b) => String(a.currency).localeCompare(String(b.currency)));

  return {
    items,
    // `total` só existe quando há UMA moeda (ou nenhum vencimento, que vale zero
    // de verdade). Com duas, somar os valores nominais devolveria um número de
    // moeda nenhuma — a mesma mentira do resumo mensal, um card ao lado.
    total: fatias.length <= 1 ? (fatias[0]?.total ?? 0) : null,
    moeda: fatias.length === 1 ? fatias[0].currency : null,
    porMoeda: fatias,
  };
}

/** `freqRec` do modal (apenas valores válidos pós-redesign): semanal|mensal|quinzenal|anual|personalizado. */
export function mapUiFreqRecToApi(freqRec) {
  const m = {
    semanal: "weekly",
    mensal: "monthly",
    quinzenal: "biweekly",
    anual: "yearly",
    personalizado: "custom",
  };
  return m[freqRec] || "monthly";
}

function derivedDayOfMonthFromYmd(ymd) {
  const n = Number.parseInt(String(ymd || "").slice(8, 10), 10);
  return Number.isFinite(n) ? n : null;
}

function derivedDayOfWeekFromYmd(ymd) {
  const d = new Date(`${ymd}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.getDay();
}

function applyFrequencyFields(payload, {
  frequency,
  startDateYmd,
  dayOfMonth,
  dayOfWeek,
  interval,
  intervalUnit,
}) {
  if (frequency === "monthly" || frequency === "yearly") {
    const dom = dayOfMonth ?? derivedDayOfMonthFromYmd(startDateYmd);
    if (Number.isFinite(Number(dom))) payload.day_of_month = Number(dom);
  }
  if (frequency === "weekly" || frequency === "biweekly") {
    const dow = dayOfWeek ?? derivedDayOfWeekFromYmd(startDateYmd);
    if (Number.isFinite(Number(dow))) payload.day_of_week = Number(dow);
  }
  if (frequency === "custom") {
    const n = Math.max(1, Number(interval) || 1);
    payload.interval = n;
    payload.interval_unit = intervalUnit || "month";
  }
}

function resolveEndDate({ frequency, encRec, endDateYmd, repetitions, startDateYmd, dayOfMonth, dayOfWeek, interval, intervalUnit }) {
  if (encRec === "data" && endDateYmd && /^\d{4}-\d{2}-\d{2}$/.test(endDateYmd)) {
    return endDateYmd;
  }
  if (encRec === "repeticoes" && Number.isFinite(Number(repetitions)) && Number(repetitions) >= 1) {
    return computeEndDateFromOccurrences({
      startDateYmd,
      frequency,
      n: Number(repetitions),
      dayOfMonth: dayOfMonth ?? derivedDayOfMonthFromYmd(startDateYmd),
      dayOfWeek: dayOfWeek ?? derivedDayOfWeekFromYmd(startDateYmd),
      interval,
      intervalUnit,
    });
  }
  return null;
}

/**
 * Corpo para POST /recurring-series a partir do modal Nova transação / Nova recorrência.
 *
 * Campos novos (opcionais; preservam compat com chamadas antigas):
 *   dayOfWeek, dayOfMonth   — escolhidos no painel; default = derivado de startDateYmd
 *   interval, intervalUnit  — usados quando freqRec="personalizado"
 *   repetitions             — N quando encRec="repeticoes" (UI converte em end_date)
 */
export function buildCreateRecurringSeriesPayload({
  tipo,
  description,
  value,
  paymentMethodKey,
  categoryTagId,
  detailTagIds = null,
  startDateYmd,
  freqRec,
  encRec,
  endDateYmd,
  valorTipoRec,
  categoryLabel,
  cardId = null,
  dayOfWeek = null,
  dayOfMonth = null,
  interval = 1,
  intervalUnit = null,
  repetitions = null,
}) {
  const frequency = mapUiFreqRecToApi(freqRec);
  const payload = {
    type: tipo === "receita" ? "income" : "expense",
    description: String(description || "").trim() || "—",
    value: Number(value),
    payment_method: mapUiPaymentMethodToApi(paymentMethodKey),
    frequency,
    start_date: startDateYmd,
    tag_ids: categoryTagId
      ? mergeSeriesTagIds(categoryTagId, detailTagIds)
      : undefined,
    value_kind: valorTipoRec === "estimado" ? "approximate" : "exact",
  };
  applyFrequencyFields(payload, { frequency, startDateYmd, dayOfMonth, dayOfWeek, interval, intervalUnit });
  const endDate = resolveEndDate({
    frequency, encRec, endDateYmd, repetitions, startDateYmd,
    dayOfMonth, dayOfWeek, interval, intervalUnit,
  });
  if (endDate) payload.end_date = endDate;
  if (categoryLabel?.trim()) payload.category = categoryLabel.trim();
  if (cardId != null && Number.isFinite(Number(cardId))) {
    payload.credit_card_id = Number(cardId);
  }
  return payload;
}

/**
 * Corpo para PATCH /recurring-series/:id (edição pelo modal).
 */
export function buildUpdateRecurringSeriesPayload({
  description,
  value,
  paymentMethodKey,
  categoryTagId,
  detailTagIds = null,
  startDateYmd,
  freqRec,
  encRec,
  endDateYmd,
  valorTipoRec,
  categoryLabel,
  cardId = null,
  dayOfWeek = null,
  dayOfMonth = null,
  interval = 1,
  intervalUnit = null,
  repetitions = null,
}) {
  const frequency = mapUiFreqRecToApi(freqRec);
  const payload = {
    description: String(description || "").trim() || undefined,
    value: Number(value),
    payment_method: mapUiPaymentMethodToApi(paymentMethodKey),
    frequency,
    start_date: startDateYmd,
    value_kind: valorTipoRec === "estimado" ? "approximate" : "exact",
    tag_ids: categoryTagId
      ? mergeSeriesTagIds(categoryTagId, detailTagIds)
      : undefined,
  };
  applyFrequencyFields(payload, { frequency, startDateYmd, dayOfMonth, dayOfWeek, interval, intervalUnit });
  const endDate = resolveEndDate({
    frequency, encRec, endDateYmd, repetitions, startDateYmd,
    dayOfMonth, dayOfWeek, interval, intervalUnit,
  });
  if (endDate) {
    payload.end_date = endDate;
  } else if (encRec === "sem-fim") {
    payload.end_date = null;
  }
  if (categoryLabel?.trim()) payload.category = categoryLabel.trim();
  if (cardId != null && Number.isFinite(Number(cardId))) {
    payload.credit_card_id = Number(cardId);
  }
  return payload;
}

export async function listRecurringSeriesForUi(organizationId, isActive, period) {
  const params = {};
  if (isActive !== undefined) params.isActive = isActive;
  if (period?.dateStart && period?.dateEnd) {
    params.dateStart = period.dateStart;
    params.dateEnd = period.dateEnd;
  }
  return listRecurringSeries(organizationId, Object.keys(params).length ? params : undefined);
}

export async function toggleRecurringSeriesForUi(seriesId, organizationId, isActive) {
  return toggleRecurringSeries(seriesId, organizationId, { is_active: isActive });
}

export async function createRecurringSeriesForUi(organizationId, payload) {
  return createRecurringSeries(organizationId, payload);
}

export async function updateRecurringSeriesForUi(seriesId, organizationId, payload) {
  return updateRecurringSeries(seriesId, organizationId, payload);
}

export async function deleteRecurringSeriesForUi(seriesId, organizationId) {
  return deleteRecurringSeries(seriesId, organizationId);
}

/** Troca de valor com versionamento (fecha série atual + cria nova). */
export async function changeRecurringSeriesValueForUi(seriesId, organizationId, body) {
  return changeRecurringSeriesValue(seriesId, organizationId, body);
}

export function formatRecurringApiError(error) {
  return handleApiError(error);
}

/** @deprecated */
export const formatRecurringTransactionsApiError = formatRecurringApiError;

/**
 * O resumo recalculado NA TELA, depois de pausar ou apagar uma série.
 *
 * Ele existe para a lista não piscar esperando um novo GET, e por isso precisa
 * obedecer à mesma regra do backend: somar só dentro de cada moeda, e publicar
 * cabeçalho apenas quando existe UMA. O `reduce((s, r) => s + r.val, 0)` que
 * estava aqui empilhava euro com real e devolvia um número de moeda nenhuma —
 * o mesmo defeito que a API acabou de parar de cometer, refeito no cliente logo
 * depois do primeiro clique.
 */
export function resumirRecorrenciasLocalmente(rows) {
  const ativas = rows.filter((row) => row.ativa);
  const porMoedaMap = new Map();
  for (const row of ativas) {
    const moeda = row.moeda || null;
    const atual = porMoedaMap.get(moeda) ?? {
      currency: moeda,
      total_monthly_income: 0,
      total_monthly_expense: 0,
      active_count: 0,
    };
    if (row.tipo === "receita") atual.total_monthly_income += row.val;
    else atual.total_monthly_expense += row.val;
    atual.active_count += 1;
    porMoedaMap.set(moeda, atual);
  }
  const porMoeda = [...porMoedaMap.values()].sort((a, b) =>
    String(a.currency).localeCompare(String(b.currency)),
  );
  const unica = porMoeda.length === 1 ? porMoeda[0] : null;
  return {
    totalRec: unica ? unica.total_monthly_income : porMoeda.length === 0 ? 0 : null,
    totalDesp: unica ? unica.total_monthly_expense : porMoeda.length === 0 ? 0 : null,
    saldoFixo: unica
      ? unica.total_monthly_income - unica.total_monthly_expense
      : porMoeda.length === 0
        ? 0
        : null,
    moeda: unica ? unica.currency : null,
    porMoeda,
    activeCount: ativas.length,
    pausedCount: rows.length - ativas.length,
  };
}
