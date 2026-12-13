import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readDashboardCache, writeDashboardCache } from "./dashboardCache.js";
import { getBalanceSummary } from "../../../api/balances";
import { linearProjection } from "./periodYardstick.js";
import { convertToBase, expensesInBase } from "../../money/convertToBase.js";
import { filterConsolidation, mergeConsolidations } from "./periodMoney.js";
import { upToTodayRange } from "./spendToDate.js";
import {
  fetchAllTransactionsPages,
  formatDashboardApiError,
  getByCategory,
  getTransactionsSummary,
  listRecurringTransactions,
} from "../../data/dashboardAdapter";
import {
  categoryLabelPtForTag,
  resolveCategoryColorForTag,
} from "../../data/categoryLabels.js";
import {
  ymdFromAnyDateInput,
  expandExpenseTxToAttributedParts,
  pickCategoryTagFromApiTransaction,
  pickDisplayAmount,
  pickTransactionListDateRawForDisplay,
} from "../../data/transactionsAdapter.js";
import {
  addLocalDays,
  daysInclusive,
  parseLocalYmd,
  startOfLocalDay,
  toIsoLocalDate,
} from "./dashboardDateRange.js";

/** Acima disso, o gráfico de ritmo agrega por semana (legibilidade). */
const RHYTHM_MAX_DAILY_POINTS = 62;

const EMPTY_RHYTHM_META = {
  dim: 31,
  today: 1,
  showTodayMarker: true,
  refLabel: "Hoje",
  progressSuffix: "",
  rhythmMode: "daily",
};

/** Cada parte da tela tem o seu status: "loading" (ainda não chegou), "ready" ou "error". */
export const PART_KEYS = ["summary", "balance", "recurring", "transactions", "categories"];
const partsOf = (status) => Object.fromEntries(PART_KEYS.map((k) => [k, status]));

const EMPTY_STATE = {
  isLoading: false,
  /** Alguma resposta já chegou (ou falhou): só então "sem dados" pode ser dito. */
  hasLoaded: false,
  /** Versão (`refreshKey`) com que o dado na tela foi LIDO por inteiro (`null` = recarga incompleta): o cache grava com ela. */
  readToken: null,
  /** Dados vindos do cache da última visita, sendo atualizados em silêncio (não esmaece). */
  silent: false,
  parts: partsOf("loading"),
  /** Organização de onde vieram os dados em tela (nunca se mostra nem se guarda dado de outra). */
  orgId: null,
  /** Moeda base em que o snapshot do cache foi lido. */
  snapshotCurrency: null,
  /** Intervalo a que os dados EM TELA pertencem (durante um carregamento é o anterior). */
  dataRange: null,
  error: "",
  summary: null,
  /**
   * O resumo do recorte "início do período → hoje" (`{ upTo, summary }`), só quando hoje está dentro do período
   * e antes do fim: a base de todo número "até hoje" (`spendToDate.js`). `null` = o resumo do período já é "até hoje".
   */
  summaryUpTo: null,
  /** Recibo das cotações usadas nas somas por categoria (resumo + `by-category`, sem par repetido). */
  consolidation: null,
  categoriesConsolidation: null,
  balanceSummary: null,
  transactions: [],
  categories: [],
  rhythmChart: [],
  rhythmMeta: EMPTY_RHYTHM_META,
  /** Resumo das séries recorrentes ativas (`GET /recurring-series?is_active=true`). */
  recurringSummary: null,
  /** Projeção no intervalo do dashboard (`GET /transactions/summary` → `recurring_in_period`). */
  recurringInPeriod: null,
};

/** Centavos preservados (sem arredondar para o real). */
const cents = (v) => Math.round(v * 100) / 100;

/** Quantas linhas "Últimas transações" mostra (prancha: 4, em qualquer largura). */
const RECENT_ROWS = 4;
const SHORT_MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2 nov": dia sem zero e mês abreviado, como na prancha. Data pura (AAAA-MM-DD) não passa por fuso. */
function formatShortDate(value) {
  const ymd = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  if (ymd && value.length === 10) return `${Number(ymd[3])} ${SHORT_MONTHS[Number(ymd[2]) - 1]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]}`;
}

function transactionDayKey(isoDate) {
  if (!isoDate || typeof isoDate !== "string") return null;
  const dayPart = isoDate.slice(0, 10);
  const [y, m, d] = dayPart.split("-").map(Number);
  if (!y || !m || !d) return null;
  return { y, m, d };
}

function dayIndexInRange(isoDate, rangeStart, dayCount) {
  const key = transactionDayKey(isoDate);
  if (!key) return -1;
  const t = new Date(key.y, key.m - 1, key.d);
  const diff = Math.round(
    (startOfLocalDay(t) - startOfLocalDay(rangeStart)) / 86400000,
  );
  if (diff < 0 || diff >= dayCount) return -1;
  return diff;
}

/**
 * `transaction.tags` traz VÁRIOS grupos (categoria/detalhe/contexto...), não
 * só o de categoria — pegar o primeiro tag de `Object.values(tags).flat()[0]`
 * cegamente e aplicar o tradutor de CATEGORIA nele traduz o que não é
 * categoria (ex.: primeiro grupo é "detalhe", mostra o slug cru como
 * categoria no dashboard). Mesmo defeito já corrigido em `mapUpcomingDebits`
 * via `firstCategoryTagFromSeries` (achado 4, issue #100) — aqui reaproveita
 * `pickCategoryTagFromApiTransaction`, que já resolve a tag de categoria de
 * verdade (por grupo/`tag_type`, sem fallback pra tag arbitrária de outro
 * grupo — achado 1 da rodada 3 de review), com o mesmo fallback pra
 * `transaction.category` usado em `aggregateExpenseCategoriesFromTransactions`
 * neste arquivo.
 *
 * Repassa `is_default` (achado 2, rodada 3): sem ele, `categoryLabelPtForTag`
 * não distingue uma categoria do USUÁRIO que coincide de texto com um nome
 * canônico (ex. "Health") de uma linha do seed de verdade — sequestraria o
 * nome pela tradução — e a rede de segurança do `icon_key` (categoria sem
 * nome, só ícone, de uma linha do seed legada) nunca dispara. `||` em vez de
 * `??`: string vazia precisa cair no próximo fallback igual a `null`/
 * `undefined`, senão "Sem categoria" vira o nome literal "" e o tradutor
 * devolve o genérico "Categoria" em vez do "Sem categoria" esperado.
 */
export function pickCategoryName(transaction) {
  const tag = pickCategoryTagFromApiTransaction(transaction);
  // A tag com nome decide sozinha: o `label` dela é o nome que a API mostra (fincla-api#534).
  if (tag && (tag.label || tag.name)) return categoryLabelPtForTag(tag);
  if (transaction.category) {
    return categoryLabelPtForTag({ name: transaction.category, is_default: tag?.is_default ?? null });
  }
  // Linha do seed sem nome nenhum: só o ícone ainda a identifica.
  const byIcon = tag ? categoryLabelPtForTag(tag) : null;
  return byIcon && byIcon !== "Categoria" ? byIcon : "Sem categoria";
}

function pickCategoryColor(category) {
  return resolveCategoryColorForTag(category);
}

/** Cor da categoria da transação (a mesma da lista de categorias) e a inicial do nome dela. */
function pickTransactionCategoryBadge(transaction, categoryName) {
  const tag = pickCategoryTagFromApiTransaction(transaction);
  const color = resolveCategoryColorForTag(
    tag ? { ...tag, name: tag.name || transaction.category || categoryName } : { name: transaction.category || categoryName },
  );
  const initial = String(categoryName || "").trim().charAt(0).toLocaleUpperCase("pt-BR");
  return { color, initial };
}

export function mapTransaction(transaction) {
  const dateRaw = pickTransactionListDateRawForDisplay(transaction);
  const expenseAmt =
    transaction.type === "expense" ? pickDisplayAmount(transaction) : 0;
  const cat = pickCategoryName(transaction);
  const badge = pickTransactionCategoryBadge(transaction, cat);
  return {
    id: transaction.id,
    desc: transaction.description,
    cat,
    // A moeda DESTA linha (a da conta). A lista não é um total: um gasto de
    // US$ 50 é escrito "US$ 50,00", nunca na moeda base da organização.
    currency: transaction.value_currency ?? null,
    date: formatShortDate(dateRaw),
    val:
      transaction.type === "income"
        ? Number(transaction.value) || 0
        : -expenseAmt,
    catColor: badge.color,
    catInitial: badge.initial,
    rec: transaction.recurring,
    status: transaction.status === "pending" ? "pendente" : "confirmado",
    method: transaction.payment_method,
  };
}

function normalizeTagNameKey(name) {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Agrega despesas retornadas pela API no período (já filtradas no servidor).
 */
function aggregateExpenseCategoriesFromTransactions(rawTx, baseCurrency = null) {
  const map = new Map();

  for (const tx of rawTx) {
    if (tx.type !== "expense") continue;

    const tag = pickCategoryTagFromApiTransaction(tx);
    // `||` (não `??`) e `is_default` repassado: mesma correção de
    // `pickCategoryName` acima, aplicada aqui (achado 1, rodada 4 de review
    // #100) — sem isso, a MESMA transação com categoria do usuário "Health"
    // (`is_default:false`) lia "Health" em Últimas transações e "Saúde" no
    // card Gastos por Categoria, na mesma tela.
    const rawName = tag?.name || tx.category || "Sem categoria";
    const isDefault = tag?.is_default ?? null;
    /* O nome EXIBIDO segue a tag inteira (nome da org > `label` da API >
       nome), como Últimas transações (G3-P-02). `rawName` continua a
       identidade canônica: é a chave de junção com `/analytics/by-category`. */
    const displayName = tag && (tag.custom_name || tag.label || tag.name)
      ? categoryLabelPtForTag(tag)
      : categoryLabelPtForTag({ name: rawName, icon_key: tag?.icon_key ?? null, is_default: isDefault });
    const mapKey =
      tag?.id != null && tag.id !== ""
        ? `id:${tag.id}`
        : `name:${normalizeTagNameKey(displayName)}`;

    const add = pickDisplayAmount(tx);
    // Sem moeda declarada = a base (é o que toda org de moeda única sempre viu).
    const txCurrency = tx.value_currency ?? baseCurrency ?? null;
    const cur = map.get(mapKey);
    if (cur) {
      cur.total += add;
      cur.parts.set(txCurrency, (cur.parts.get(txCurrency) ?? 0) + add);
      if (!cur.color && tag?.color) cur.color = tag.color;
      if (!cur.tagId && tag?.id) cur.tagId = tag.id;
      if (!cur.icon_key && tag?.icon_key) cur.icon_key = tag.icon_key;
      if (!cur.systemKey && tag?.system_key) cur.systemKey = tag.system_key;
    } else {
      map.set(mapKey, {
        tagId: tag?.id ?? null,
        tagName: rawName,
        displayName,
        icon_key: tag?.icon_key ?? null,
        systemKey: tag?.system_key ?? null,
        color: tag?.color ?? null,
        isDefault,
        total: add,
        // Soma POR MOEDA: `total` acima é nominal e só vale com uma moeda só.
        parts: new Map([[txCurrency, add]]),
      });
    }
  }

  return Array.from(map.values());
}

/**
 * O valor de uma linha somada por moeda (`parts`: moeda → soma).
 *
 * Uma moeda só: o próprio valor, nela. Mais de uma: convertido para a moeda base
 * (`target`) pelas cotações que a API usou no mesmo período (`rates`), cada parte
 * pela taxa do seu par. Faltando a base ou alguma taxa, não há número honesto:
 * `value: null`, e a linha mostra as somas por moeda lado a lado, sem somar.
 */
export function resolveRowMoney(parts, target, rates) {
  const list = [...parts.entries()].map(([currency, amount]) => ({ currency, amount }));
  if (list.length === 1 && (target == null || list[0].currency === target)) {
    return { value: list[0].amount, currency: list[0].currency, byCurrency: null };
  }
  if (target != null) {
    let sum = 0;
    let ok = true;
    for (const { currency, amount } of list) {
      if (currency === target) {
        sum += amount;
        continue;
      }
      const converted = currency ? convertToBase(amount, currency, target, rates) : null;
      if (converted == null) {
        ok = false;
        break;
      }
      sum += converted;
    }
    // `converted`: alguma parte vinha de outra moeda — o número só vale com o recibo.
    if (ok) return { value: Math.round(sum * 100) / 100, currency: target, byCurrency: null, converted: list.some((p) => p.currency !== target) };
  }
  if (list.length === 1) return { value: list[0].amount, currency: list[0].currency, byCurrency: null };
  const byCurrency = list.sort((a, b) =>
    a.currency === target ? -1 : b.currency === target ? 1 : String(a.currency).localeCompare(String(b.currency)),
  );
  return { value: null, currency: null, byCurrency };
}

/**
 * Linhas do card "Gastos por Categoria".
 *
 * As linhas continuam vindo das transações do período (mesma semântica de sempre:
 * "Sem categoria" incluso, estorno não abatido), mas somadas POR MOEDA: com
 * R$ 190,40 e US$ 225,60 na mesma categoria, a soma nominal escrevia "R$ 416,00".
 * Ver `resolveRowMoney`. `baseCurrency` e `rates` vêm de `consolidation` da
 * resposta de `/analytics/by-category`; com ela fora do ar, ambos `null`.
 */
export function buildDashboardCategoryRows(
  rawTx,
  rangeStartYmd,
  rangeEndYmd,
  apiCategories,
  baseCurrency = null,
  rates = null,
  /** Cotações do recibo de `/analytics/by-category` (marca como convertido o total que a própria API converteu). */
  consolidationRates = null,
) {
  const fromTx = aggregateExpenseCategoriesFromTransactions(rawTx, baseCurrency);
  const apiList = apiCategories ?? [];

  const apiColorByTagId = new Map(
    apiList
      .filter((c) => c.tag_id != null && c.tag_id !== "")
      .map((c) => [String(c.tag_id), c.tag_color]),
  );
  // Achado 4, rodada 5 de review #100: `apiList` vem de `/analytics/by-category`
  // (o endpoint de agregação do consultor), que NUNCA manda `is_default`
  // (ver doc de `categoryLabelPtForTag`) — essa chave de junção com `row`
  // (abaixo) só pode levar em conta o que os DOIS lados têm em comum. Uma
  // função ÚNICA (`apiJoinKey`) evita que os dois lados divirjam nas
  // próximas edições — antes desta correção, `rowNameKey` passou a levar
  // `is_default` enquanto este mapa não, e pra uma categoria do usuário
  // "Health" (`is_default:false`, que bloqueia a tradução) a chave da linha
  // virava "health" mas a chave da API (sem `is_default`, que NÃO bloqueia)
  // virava "saude" — nunca casavam, e a cor caía no fallback hasheado em
  // vez da cor de verdade da API.
  const apiJoinKey = (name, iconKey) =>
    normalizeTagNameKey(categoryLabelPtForTag({ name, icon_key: iconKey ?? null }));

  const apiColorByName = new Map(
    apiList.map((c) => [apiJoinKey(c.tag_name, c.tag_icon_key), c.tag_color]),
  );
  const apiMetaByName = new Map(
    apiList.map((c) => [apiJoinKey(c.tag_name, c.tag_icon_key), c]),
  );

  const sourceRows =
    fromTx.length > 0
      ? fromTx
      : apiList.map((c) => ({
          tagId: c.tag_id,
          tagName: c.tag_name,
          // O nome que o resto do app mostra (nome da organização > tradução), já resolvido pela API (BUG-01).
          displayName: c.tag_label || null,
          icon_key: c.tag_icon_key ?? null,
          systemKey: c.tag_system_key ?? null,
          color: c.tag_color,
          // Endpoint de agregação do consultor NUNCA manda `is_default`
          // (ver doc de `categoryLabelPtForTag` em categoryLabels.js) — fica
          // `null`, mesmo shape que os outros call sites desse endpoint.
          isDefault: null,
          total: c.total,
          // Total da API: já na base (ou `null`, sem cotação).
          parts: new Map([[baseCurrency, c.total]]),
          // Com cotação usada (`rates` não vazio) o total da API É uma conversão: só vale com o recibo.
          convertedByApi: (consolidationRates ?? []).length > 0,
        }));

  return sourceRows
    .filter((r) => r.total === null || r.total > 0)
    .map((r) =>
      r.total === null
        ? { ...r, money: { value: null, currency: baseCurrency, byCurrency: null } }
        : { ...r, money: r.convertedByApi ? { value: r.total, currency: baseCurrency, byCurrency: null, converted: true } : resolveRowMoney(r.parts, baseCurrency, rates) },
    )
    // Valores conhecidos primeiro, do maior; os sem número honesto depois.
    .sort((a, b) => (b.money.value ?? -1) - (a.money.value ?? -1))
    .map((row) => {
      // Mesma chamada de `apiJoinKey` acima — de propósito SEM `is_default`
      // (só serve pra casar com `apiColorByName`/`apiMetaByName`, que nunca
      // têm esse campo). O nome FINAL exibido no card (correto,
      // `is_default`-aware) é computado separadamente por `mapCategory`
      // logo abaixo — este `rowNameKey` é só a chave de junção interna.
      const rowNameKey = apiJoinKey(row.tagName, row.icon_key);
      const apiMeta = apiMetaByName.get(rowNameKey);
      const tagId = row.tagId || apiMeta?.tag_id || undefined;
      const iconKey = row.icon_key || apiMeta?.tag_icon_key || null;
      const systemKey = row.systemKey || apiMeta?.tag_system_key || null;
      const color =
        row.color ||
        (tagId ? apiColorByTagId.get(String(tagId)) : null) ||
        apiColorByName.get(rowNameKey) ||
        resolveCategoryColorForTag(row);

      return mapCategory(
        {
          tag_id: tagId,
          tag_name: row.tagName,
          display_name: row.displayName ?? null,
          tag_icon_key: iconKey,
          // A cor sai da chave estável antes da cor crua (`pickCategoryColor`), como nas Transações (BUG-02).
          tag_system_key: systemKey,
          tag_color: color,
          is_default: row.isDefault ?? null,
          total: row.money.value,
        },
        row.money.currency,
        row.money.byCurrency,
        { converted: Boolean(row.money.converted), parts: [...row.parts.entries()].map(([currency, amount]) => ({ currency, amount })) },
      );
    });
}

export function mapCategory(category, currency = null, byCurrency = null, extra = {}) {
  return {
    tagId: category.tag_id,
    // Repassa `is_default` (achado 1, rodada 4 de review #100) — sem ele, a
    // linha final do card sequestrava categorias do usuário que coincidem
    // de texto com um nome canônico do seed (ex. "Health" → "Saúde"), o
    // mesmo defeito que `pickCategoryName` já corrige pra Últimas transações.
    // `display_name`: o nome já resolvido da tag da transação (G3-P-02).
    name: category.display_name || categoryLabelPtForTag({
      name: category.tag_name,
      icon_key: category.tag_icon_key ?? null,
      is_default: category.is_default ?? null,
    }),
    value: category.total,
    /** Moeda de `value`; `null` = a base da organização. */
    currency,
    /** Com `value: null`: as somas por moeda, para mostrar lado a lado. */
    byCurrency,
    /** `value` soma moedas diferentes pela cotação do recibo (sem o recibo ele não pode aparecer). */
    converted: Boolean(extra.converted),
    /** A soma por moeda, sem conversão (de onde sai o total lado a lado quando falta cotação). */
    parts: extra.parts ?? null,
    color: pickCategoryColor(category),
  };
}

const RITMO_VAZIO = {
  series: [],
  dim: 1,
  today: 1,
  showTodayMarker: false,
  refLabel: "Hoje",
  progressSuffix: "",
  rhythmMode: "daily",
};

/**
 * A curva de ritmo soma as despesas dia a dia e depois é escalada para o total do
 * período. Somar US$ e R$ no mesmo dia distorce a forma (#331), então as
 * estrangeiras entram convertidas pelas taxas do mesmo total (`expensesInBase`).
 * Sem taxa → a curva não é desenhada.
 */
export function buildRhythmChart(transactions, summary, rangeStartYmd, rangeEndYmd, baseCurrency = null, rates = null, upToSummary = null, todayYmd = null) {
  const startD = parseLocalYmd(rangeStartYmd);
  const endD = parseLocalYmd(rangeEndYmd);
  if (!startD || !endD) return { ...RITMO_VAZIO };

  /* O ritmo é DESENHADO SOBRE o total do período: `targetExpenses` escala a
     curva real e `envelope` dá o teto da projeção. Quando a organização tem
     contas em mais de uma moeda e faltou cotação, o backend manda esses totais
     como `null` de propósito (#170) — e `?? 0` os transformava em zero, o que
     achatava a projeção rente ao eixo e fazia a curva "real" cair no ramo de
     fallback: a soma NOMINAL das transações do período, com euro empilhado em
     real. Duas linhas erradas com aparência de gráfico.

     Sem os totais não há sobre o que desenhar o ritmo, então ele não é
     desenhado. Os outros cards do painel seguem normalmente. */
  if (summary && (summary.total_expenses == null || summary.total_income == null)) {
    return { ...RITMO_VAZIO };
  }
  // A curva é o gasto ATÉ HOJE (líquido de estorno), a regra única da tela (`spendToDate.js`): a escala é o
  // resumo do recorte "início → hoje" quando o período ainda não acabou; senão, o do período.
  const scaleSummary = upToSummary ?? summary;
  if (scaleSummary && scaleSummary.total_expenses == null) return { ...RITMO_VAZIO };
  const expenses = expensesInBase(transactions, baseCurrency, rates, pickDisplayAmount);
  if (expenses === null) return { ...RITMO_VAZIO };
  const refunds = refundsInBase(transactions, baseCurrency, rates);
  if (refunds === null) return { ...RITMO_VAZIO };

  const D = daysInclusive(startD, endD);
  // O "até hoje" da curva é o dia da organização; sem ele a curva não se desenha (nunca o relógio do aparelho).
  const todayD = parseLocalYmd(todayYmd);
  if (!todayD) return { ...RITMO_VAZIO };
  const todayStartMs = todayD.getTime();

  if (D <= RHYTHM_MAX_DAILY_POINTS) {
    return buildRhythmDaily(expenses, summary, startD, D, todayStartMs, scaleSummary, refunds);
  }
  return buildRhythmWeekly(
    expenses,
    summary,
    startD,
    endD,
    D,
    todayStartMs,
    scaleSummary,
    refunds,
  );
}

/**
 * Os estornos do período na moeda base, `{ date, amount }` cada um no SEU dia. Estorno em outra moeda sem
 * cotação: `null` (como as despesas, a curva não se desenha com um número que não se sabe).
 */
function refundsInBase(transactions, target, rates) {
  const out = [];
  for (const tx of transactions ?? []) {
    if (tx?.type !== "refund") continue;
    const amount = tx.value_currency && target && tx.value_currency !== target
      ? convertToBase(pickDisplayAmount(tx), tx.value_currency, target, rates)
      : pickDisplayAmount(tx);
    if (amount == null || !Number.isFinite(amount)) return null;
    const date = ymdFromAnyDateInput(tx.date) || String(tx.date ?? "").slice(0, 10);
    if (date) out.push({ date, amount });
  }
  return out;
}

/**
 * A curva "gasto líquido": o bruto acumulado (escalado ao total até hoje) menos o estorno acumulado (escalado
 * ao total de estornos até hoje), nunca abaixo de zero. `rawCum`/`refundCum` são acumulados por posição.
 */
function netCurve({ rawCum, refundCum, upTo, scaleSummary }) {
  if (upTo < 0) return () => null;
  const targetGross = scaleSummary?.total_expenses ?? 0;
  const targetRefunds = Number(scaleSummary?.total_refunds) > 0 ? Number(scaleSummary.total_refunds) : 0;
  const grossAtToday = rawCum[upTo] ?? 0;
  const refundAtToday = refundCum[upTo] ?? 0;
  const gross = (i) => {
    const raw = rawCum[i] ?? 0;
    if (grossAtToday > 0) return raw * (targetGross / grossAtToday);
    if (targetGross > 0) return targetGross * ((i + 1) / (upTo + 1));
    return raw;
  };
  const refund = (i) => {
    if (targetRefunds <= 0) return 0;
    if (refundAtToday > 0) return (refundCum[i] ?? 0) * (targetRefunds / refundAtToday);
    // O servidor diz que há estorno e nenhum chegou na lista: ele só pode aparecer no ponto de hoje.
    return i === upTo ? targetRefunds : 0;
  };
  return (i) => (i > upTo ? null : cents(Math.max(0, gross(i) - refund(i))));
}

function buildRhythmDaily(transactions, summary, startD, D, todayStartMs, scaleSummary, refunds) {
  const daily = Array(D).fill(0);
  const dailyRefund = Array(D).fill(0);
  for (const { date, amount } of refunds) {
    const idx = dayIndexInRange(date, startD, D);
    if (idx >= 0) dailyRefund[idx] += amount;
  }
  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    for (const { date, amount } of expandExpenseTxToAttributedParts(tx)) {
      const idx = dayIndexInRange(date, startD, D);
      if (idx >= 0) daily[idx] += amount;
    }
  }

  const rawCum = [];
  const refundCum = [];
  let acc = 0;
  let accRefund = 0;
  for (let i = 0; i < D; i++) {
    acc += daily[i];
    accRefund += dailyRefund[i];
    rawCum.push(acc);
    refundCum.push(accRefund);
  }

  let todayIdx = -1;
  for (let i = 0; i < D; i++) {
    const dayDate = addLocalDays(startD, i);
    if (startOfLocalDay(dayDate) <= todayStartMs) todayIdx = i;
    else break;
  }

  const envelope = Math.max(
    summary?.total_income ?? 0,
    summary?.total_expenses ?? 0,
    1,
  );

  // Centavos preservados: o ponto de hoje tem de ser o mesmo número do card ("Saiu"), e o
  // arredondamento para o real fica só na hora de escrever o rótulo.
  const scaledReal = netCurve({ rawCum, refundCum, upTo: todayIdx, scaleSummary });

  const series = [];
  for (let i = 0; i < D; i++) {
    const dayDate = addLocalDays(startD, i);
    const proj = linearProjection(envelope, D, i);
    const dayLabel = dayDate
      .toLocaleDateString("pt-BR", { day: "numeric", month: "short" })
      .replace(/\./g, "");
    series.push({
      dia: i + 1,
      proj,
      real: scaledReal(i),
      dayLabel,
    });
  }

  const startMs = startOfLocalDay(startD);
  const endMs = startOfLocalDay(addLocalDays(startD, D - 1));
  let todayDisplay = 1;
  let showTodayMarker = true;
  let refLabel = "Hoje";

  if (todayStartMs < startMs) {
    todayDisplay = 1;
    showTodayMarker = false;
  } else if (todayStartMs > endMs) {
    todayDisplay = D;
    refLabel = "Fim";
  } else {
    todayDisplay = todayIdx + 1;
  }

  const pct = D > 0 ? Math.round((todayDisplay / D) * 100) : 0;
  const progressSuffix = `${todayDisplay}/${D} · ${pct}% do período`;

  return {
    series,
    dim: D,
    today: todayDisplay,
    showTodayMarker,
    refLabel,
    progressSuffix,
    rhythmMode: "daily",
  };
}

function buildRhythmWeekly(
  transactions,
  summary,
  startD,
  endD,
  D,
  todayStartMs,
  scaleSummary,
  refunds,
) {
  const nB = Math.ceil(D / 7);
  const bucketSum = Array(nB).fill(0);
  const bucketRefund = Array(nB).fill(0);

  let todayIdx = -1;
  for (let i = 0; i < D; i++) {
    const dayMs = startOfLocalDay(addLocalDays(startD, i));
    if (dayMs <= todayStartMs) todayIdx = i;
    else break;
  }
  const todayBucket = todayIdx >= 0 ? Math.floor(todayIdx / 7) : -1;

  // Só entra o que tem data até hoje: a semana de hoje não leva os dias que ainda não chegaram.
  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    for (const { date, amount } of expandExpenseTxToAttributedParts(tx)) {
      const idx = dayIndexInRange(date, startD, D);
      if (idx < 0 || idx > todayIdx) continue;
      bucketSum[Math.floor(idx / 7)] += amount;
    }
  }
  for (const { date, amount } of refunds) {
    const idx = dayIndexInRange(date, startD, D);
    if (idx < 0 || idx > todayIdx) continue;
    bucketRefund[Math.floor(idx / 7)] += amount;
  }

  const rawCum = [];
  const refundCum = [];
  let acc = 0;
  let accRefund = 0;
  for (let b = 0; b < nB; b++) {
    acc += bucketSum[b];
    accRefund += bucketRefund[b];
    rawCum.push(acc);
    refundCum.push(accRefund);
  }

  const envelope = Math.max(
    summary?.total_income ?? 0,
    summary?.total_expenses ?? 0,
    1,
  );

  const scaledRealBucket = netCurve({ rawCum, refundCum, upTo: todayBucket, scaleSummary });

  const series = [];
  for (let b = 0; b < nB; b++) {
    const fromDay = b * 7;
    const toDay = Math.min(fromDay + 6, D - 1);
    const d0 = addLocalDays(startD, fromDay);
    const d1 = addLocalDays(startD, toDay);
    const dayLabel = `${d0.getDate()}/${d0.getMonth() + 1}–${d1.getDate()}/${d1.getMonth() + 1}`;
    const proj = linearProjection(envelope, nB, b);
    series.push({
      dia: b + 1,
      proj,
      real: scaledRealBucket(b),
      dayLabel,
    });
  }

  const startMs = startOfLocalDay(startD);
  const endMs = startOfLocalDay(addLocalDays(startD, D - 1));
  let todayDisplay = 1;
  let showTodayMarker = true;
  let refLabel = "Hoje";

  if (todayStartMs < startMs) {
    todayDisplay = 1;
    showTodayMarker = false;
  } else if (todayStartMs > endMs) {
    todayDisplay = nB;
    refLabel = "Fim";
  } else {
    todayDisplay = todayBucket + 1;
  }

  const pct = nB > 0 ? Math.round((todayDisplay / nB) * 100) : 0;
  const progressSuffix = `sem. ${todayDisplay}/${nB} · ${pct}% do período`;

  return {
    series,
    dim: nB,
    today: todayDisplay,
    showTodayMarker,
    refLabel,
    progressSuffix,
    rhythmMode: "weekly",
  };
}

const DATA_KEYS = [
  "summary", "summaryUpTo", "balanceSummary", "transactions", "categories", "rhythmChart", "rhythmMeta",
  "recurringSummary", "recurringInPeriod", "dataRange", "consolidation", "categoriesConsolidation",
];

function initialState(organizationId, enabled, dateStart, dateEnd, refreshKey, baseCurrency, today) {
  if (!enabled || !organizationId || !dateStart || !dateEnd) return EMPTY_STATE;
  const cached = readDashboardCache(organizationId, dateStart, dateEnd);
  // O "até hoje" guardado é de OUTRO dia (a tela ficou fechada de ontem para hoje): o dado todo é velho.
  const upTo = upToTodayRange({ start: dateStart, end: dateEnd }, today);
  const cacheUsable = cached && (cached.fields?.summaryUpTo?.upTo ?? null) === (upTo?.end ?? null);
  if (cacheUsable) {
    // Dado de antes de uma transação salva (token diferente) ou de outra moeda base NÃO é "atual": aparece
    // esmaecido e com aria-busy, como qualquer recarga, e não em silêncio.
    const sameToken = cached.token === refreshKey;
    const sameCurrency = !(baseCurrency && cached.currency && baseCurrency !== cached.currency);
    return {
      ...EMPTY_STATE,
      ...cached.fields,
      orgId: organizationId,
      parts: partsOf("ready"),
      isLoading: true,
      hasLoaded: true,
      silent: sameToken && sameCurrency,
      snapshotCurrency: cached.currency ?? null,
      readToken: cached.token ?? null,
    };
  }
  // O primeiro quadro já é "carregando": o efeito só roda depois dele.
  return { ...EMPTY_STATE, orgId: organizationId, isLoading: true };
}

export function useDashboardData({
  organizationId,
  enabled = true,
  dateStart,
  dateEnd,
  /** Bumped by the app after any transaction is saved, so the cards never show the state from before it. */
  refreshKey = 0,
  /** Moeda base lida agora (`null` = ainda não chegou). Diferente da do cache = o cache é de outra moeda. */
  baseCurrency = null,
  /** Hoje da organização (AAAA-MM-DD): o corte do "até hoje". A virada do dia refaz a leitura. */
  today = null,
}) {
  const [state, setState] = useState(() => initialState(organizationId, enabled, dateStart, dateEnd, refreshKey, baseCurrency, today));
  const [fetchTick, setFetchTick] = useState(0);
  const autoRetryTimeoutRef = useRef(null);
  const orgRef = useRef(organizationId);
  const loadersRef = useRef({});

  const refetch = useCallback(() => {
    if (autoRetryTimeoutRef.current) {
      clearTimeout(autoRetryTimeoutRef.current);
      autoRetryTimeoutRef.current = null;
    }
    setFetchTick((n) => n + 1);
  }, []);

  /** "Tentar de novo" de UMA parte (transactions, categories, recurring, balance): as outras não são tocadas. */
  const refetchPart = useCallback((part) => loadersRef.current?.[part]?.(), []);

  useEffect(() => {
    if (!enabled || !organizationId || !dateStart || !dateEnd) {
      orgRef.current = organizationId;
      setState(EMPTY_STATE);
      return;
    }

    let cancelled = false;
    const start = dateStart;
    const end = dateEnd;
    const token = refreshKey;
    const upTo = upToTodayRange({ start, end }, today);
    // Outra organização: nada da anterior fica na tela.
    const orgChanged = orgRef.current !== organizationId;
    orgRef.current = organizationId;

    setState((current) => {
      // Outra organização: vale o cache da nova (se houver), senão esqueleto; nada da anterior.
      const base = orgChanged || current.orgId !== organizationId ? initialState(organizationId, true, start, end, refreshKey, baseCurrency, today) : current;
      const sameRange = base.dataRange?.start === start && base.dataRange?.end === end;
      return {
        ...base,
        isLoading: true,
        error: "",
        silent: base.silent && sameRange,
        // O que já chegou continua na tela (esmaecido) até o novo chegar; o que não, é esqueleto.
        parts: Object.fromEntries(PART_KEYS.map((k) => [k, base.parts[k] === "ready" ? "ready" : "loading"])),
      };
    });

    // Buscas paralelas com retry leve por entrada — a `summary` é a única
    // bloqueante (sem ela o dashboard cai pro placeholder "—"). Cada resposta entra na tela
    // quando chega, sem esperar a mais lenta.
    const fetchWithRetry = (fn, { attempts = 3, baseDelayMs = 350 } = {}) => {
      const run = (n) =>
        fn().catch((err) => {
          if (cancelled) throw err;
          if (n >= attempts) throw err;
          return new Promise((resolve) => {
            setTimeout(resolve, baseDelayMs * 2 ** (n - 1));
          }).then(() => run(n + 1));
        });
      return run(1);
    };

    const acc = { summary: undefined, summaryUpTo: undefined, rawTx: undefined, catsResp: undefined, summaryFailed: false, catsFailed: false };
    let pending = PART_KEYS.length;
    const settle = () => {
      pending -= 1;
      if (pending > 0 || cancelled || acc.summaryFailed) return;
      // Só uma recarga em que TODAS as partes voltaram marca o dado com a versão lida; senão o cache continua velho.
      setState((s) => ({ ...s, isLoading: false, hasLoaded: true, silent: false, readToken: PART_KEYS.every((k) => s.parts[k] === "ready") ? token : null }));
    };

    /** Peças que dependem de mais de uma resposta: só saem quando todas as suas entradas chegaram. */
    const derive = () => {
      const patch = {};
      const partPatch = {};
      const { summary, summaryUpTo, rawTx, catsResp } = acc;
      const consolidation = summary
        ? {
            target_currency: summary?.consolidation?.target_currency ?? catsResp?.consolidation?.target_currency ?? null,
            rates: [...(summary?.consolidation?.rates ?? []), ...(catsResp?.consolidation?.rates ?? [])],
          }
        : null;
      if (summary && rawTx) {
        const rhythm = buildRhythmChart(rawTx, summary, start, end, consolidation?.target_currency ?? null, consolidation?.rates ?? null, summaryUpTo ?? null, today);
        patch.rhythmChart = rhythm.series;
        patch.rhythmMeta = {
          dim: rhythm.dim,
          today: rhythm.today,
          showTodayMarker: rhythm.showTodayMarker,
          refLabel: rhythm.refLabel,
          progressSuffix: rhythm.progressSuffix,
          rhythmMode: rhythm.rhythmMode,
        };
      }
      if (summary) patch.consolidation = mergeConsolidations(summary.consolidation, catsResp?.consolidation);
      // O novo resumo chegou e as categorias do período novo ainda não: o recibo velho não fica ao lado de valor novo.
      if (summary && !catsResp) patch.categoriesConsolidation = null;
      if (summary && rawTx && catsResp) {
        patch.categories = buildDashboardCategoryRows(
          rawTx, start, end, catsResp.categories,
          consolidation?.target_currency ?? null, consolidation?.rates ?? null,
          catsResp.consolidation?.rates ?? null,
        );
        // O recibo de "Para onde foi" é o da conversão que produziu AQUELES números: com linhas somadas das
        // transações, as cotações do resumo só para as moedas presentes; com linhas que a própria API converteu
        // (`by-category`), o recibo dessa resposta.
        const txRowCurrencies = new Set(
          patch.categories.filter((c) => c.converted).flatMap((c) => (c.parts ?? []).map((p) => p.currency)).filter((cur) => cur && cur !== consolidation.target_currency),
        );
        patch.categoriesConsolidation = !patch.categories.some((c) => c.converted)
          ? null
          : txRowCurrencies.size > 0
            ? filterConsolidation(mergeConsolidations(summary.consolidation, catsResp.consolidation), txRowCurrencies)
            : catsResp.consolidation ?? null;
        partPatch.categories = "ready";
      }
      return { patch, partPatch };
    };

    const apply = (patch, partPatch) => {
      if (cancelled || acc.summaryFailed) return;
      setState((s) => ({ ...s, ...patch, parts: { ...s.parts, ...partPatch } }));
    };

    // O resumo do período e o do recorte "até hoje" chegam juntos: nunca um número de cada regra na tela.
    fetchWithRetry(() =>
      Promise.all([
        getTransactionsSummary({ organization_id: organizationId, date_start: start, date_end: end }),
        upTo ? getTransactionsSummary({ organization_id: organizationId, date_start: upTo.start, date_end: upTo.end }) : null,
      ]),
    )
      .then(([summary, summaryUpTo]) => {
        acc.summary = summary;
        acc.summaryUpTo = summaryUpTo;
        const { patch, partPatch } = derive();
        apply(
          { summary, summaryUpTo: summaryUpTo ? { upTo: upTo.end, summary: summaryUpTo } : null, recurringInPeriod: summary?.recurring_in_period ?? null, dataRange: { start, end }, error: "", ...patch },
          { summary: "ready", ...partPatch },
        );
      })
      .catch((reason) => {
        if (cancelled) return;
        // Se a `summary` falhou MESMO COM retry, é erro real — UI mostra "Dados indisponíveis"
        // e botão "Tentar novamente". Antes de capitular agendamos UM auto-retry após 1500ms
        // (dropouts do tunnel sob carga costumam reabilitar em poucos segundos).
        acc.summaryFailed = true;
        setState({
          ...EMPTY_STATE,
          orgId: organizationId,
          hasLoaded: true,
          error: formatDashboardApiError(reason),
          parts: partsOf("error"),
        });
        autoRetryTimeoutRef.current = window.setTimeout(() => {
          if (!cancelled) setFetchTick((n) => n + 1);
        }, 1500);
      })
      .finally(settle);

    // Cada parte tem o seu carregador: o mesmo código serve à carga inicial e ao "Tentar de novo" daquela
    // parte (`retry`), que não toca nas outras.
    const mark = (keys, status) =>
      setState((s) => ({ ...s, parts: { ...s.parts, ...Object.fromEntries(keys.map((k) => [k, status])) } }));

    const loadTransactions = (retry = false) => {
      // Categorias que falharam por conta própria continuam em erro (não voltam a "carregando" sem ninguém buscá-las).
      if (retry) mark(acc.catsFailed ? ["transactions"] : ["transactions", "categories"], "loading");
      return fetchWithRetry(() =>
        fetchAllTransactionsPages({
          organization_id: organizationId,
          date_start: start,
          date_end: end,
          sort_by: "date",
          sort_order: "desc",
        }),
      )
        .then((res) => {
          const rawTx = res.data ?? [];
          acc.rawTx = rawTx;
          const { patch, partPatch } = derive();
          // Se as categorias já falharam por conta própria, o erro delas continua: nunca "pronto" sem elas.
          if (acc.catsFailed) partPatch.categories = "error";
          apply({ transactions: rawTx.slice(0, RECENT_ROWS).map(mapTransaction), ...patch }, { transactions: "ready", ...partPatch });
        })
        .catch(() => apply({}, { transactions: "error", categories: "error" }))
        .finally(retry ? undefined : settle);
    };

    const loadCategories = (retry = false) => {
      if (retry) {
        acc.catsFailed = false;
        mark(["categories"], "loading");
      }
      return fetchWithRetry(() =>
        getByCategory(organizationId, { dateStart: start, dateEnd: end, transactionType: "expense" }),
      )
        .then((catsResp) => {
          acc.catsResp = catsResp;
          const { patch, partPatch } = derive();
          apply(patch, partPatch);
        })
        .catch(() => {
          acc.catsFailed = true;
          apply({}, { categories: "error" });
        })
        .finally(retry ? undefined : settle);
    };

    const loadRecurring = (retry = false) => {
      if (retry) mark(["recurring"], "loading");
      return fetchWithRetry(() =>
        listRecurringTransactions(organizationId, { isActive: true, dateStart: start, dateEnd: end }),
      )
        .then((recurring) =>
          apply(
            {
              recurringSummary: recurring?.summary ?? null,
            },
            { recurring: "ready" },
          ),
        )
        .catch(() => apply({ recurringSummary: null }, { recurring: "error" }))
        .finally(retry ? undefined : settle);
    };

    // Saldo REAL em conta — não depende do período escolhido, é o caixa de hoje. Falha sozinho:
    // `null` (não zero) — zero é um saldo legítimo, e "R$ 0,00" para quem tem dinheiro seria pior que "—".
    const loadBalance = (retry = false) => {
      if (retry) mark(["balance"], "loading");
      return fetchWithRetry(() => getBalanceSummary(organizationId))
        .then((balanceSummary) => apply({ balanceSummary }, { balance: "ready" }))
        .catch(() => apply({ balanceSummary: null }, { balance: "error" }))
        .finally(retry ? undefined : settle);
    };

    loadTransactions();
    loadCategories();
    loadRecurring();
    loadBalance();
    loadersRef.current = {
      transactions: () => loadTransactions(true),
      categories: () => loadCategories(true),
      recurring: () => loadRecurring(true),
      balance: () => loadBalance(true),
    };

    return () => {
      cancelled = true;
      if (autoRetryTimeoutRef.current) {
        clearTimeout(autoRetryTimeoutRef.current);
        autoRetryTimeoutRef.current = null;
      }
    };
  }, [enabled, organizationId, fetchTick, refreshKey, dateStart, dateEnd, today]);

  // Última leitura completa e sem falha vira o "ao voltar" desta organização e período — gravada com a
  // organização de onde ela veio, com a versão (token) e a moeda base em que foi lida.
  useEffect(() => {
    if (state.isLoading || state.error || !state.dataRange || !organizationId) return;
    if (state.orgId !== organizationId) return;
    if (!PART_KEYS.every((k) => state.parts[k] === "ready")) return;
    if (state.readToken === null) return; // recarga incompleta: o que já estava guardado continua marcado como velho
    const fields = {};
    for (const k of DATA_KEYS) fields[k] = state[k];
    writeDashboardCache(
      organizationId,
      state.dataRange.start,
      state.dataRange.end,
      { fields, token: state.readToken, currency: baseCurrency ?? state.snapshotCurrency },
      state.orgId,
    );
  }, [state, organizationId, baseCurrency]);

  // A moeda base chegou e é outra que a do cache: o que está na tela é de outra moeda — vira "recarregando".
  useEffect(() => {
    if (state.silent && baseCurrency && state.snapshotCurrency && baseCurrency !== state.snapshotCurrency) {
      setState((s) => ({ ...s, silent: false }));
    }
  }, [state.silent, state.snapshotCurrency, baseCurrency]);

  // Troca de organização sem desmontar: no quadro da troca o estado ainda é o da anterior. Nada dela passa adiante.
  const foreign = Boolean(enabled && organizationId && state.orgId !== organizationId);
  const view = foreign ? initialState(organizationId, enabled, dateStart, dateEnd, refreshKey, baseCurrency, today) : state;

  const hasRealData = useMemo(() => {
    return Boolean(view.summary);
  }, [view.summary]);

  return {
    ...view,
    hasRealData,
    /** O resumo de TODO número "até hoje": o do recorte início → hoje quando há, senão o do período (`spendToDate.js`). */
    spendSummary: view.summaryUpTo?.summary ?? view.summary,
    refetch,
    refetchPart,
    rangeStart: dateStart ?? null,
    rangeEnd: dateEnd ?? null,
  };
}
