import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { fmtAbs as fmtAbsIn, fmtSgn as fmtSgnIn } from "../../formatters.js";
import { UNKNOWN_MONEY, baseMoneyFormatters, useBaseCurrencyMoney } from "../../money/useBaseCurrencyMoney.js";
import { readCachedAccounts, readCachedBaseCurrency, readCachedReserved, writeCachedAccounts, writeCachedBaseCurrency, writeCachedReserved } from "./dashboardCache.js";
import { MOODS, calcMood } from "../moodV4";
import { useDashboardData } from "./useDashboardData.js";
import { linearProjection, periodYardstick } from "./periodYardstick.js";
import { toFiniteNumber } from "../../../api/money";
import { getRecurringProjection } from "../../../api/recurringSeries";
import { useReservedSummaryState } from "../goals/useReservedSummary.js";
import { useAccountsData } from "../accounts/useAccountsData.js";
import { useOverviewSignals } from "./useOverviewSignals.js";
import { useOpeningBalance } from "./useOpeningBalance.js";
import { useClosingBalances } from "./useClosingBalances.js";
import { closedPeriodChipLabel, closedPeriodName, closedPeriodStatement } from "./closedPeriod.js";
import { periodState } from "./dashboardPeriodNav.js";
import { netSpent } from "./spendToDate.js";
import { wholeText } from "./wholeMoney.js";
import { useInvoicesOverview } from "./useInvoicesOverview.js";
import { cardProjection, dueTodayInvoice } from "./invoicesView.js";
import {
  balanceTone,
  balancesByCurrency,
  greetingFor,
  hasNegativeBalance,
  monthName,
  overviewVerdict,
  periodRhythm,
  pickStatement,
} from "./overviewRules.js";
import { periodMoneyView } from "./periodMoney.js";
import { consolidationReceipt } from "../accounts/accountMeta.js";
import { rhythmToneFromPoints } from "./overviewThresholds.js";
import { reserveView } from "../goals/goalReserve.js";
import {
  formatDashboardKpiPeriodPhrase,
  formatDashboardRangeBadge,
  parseLocalYmd,
  rangeForDashboardPreset,
  toIsoLocalDate,
} from "./dashboardDateRange.js";
import { readStoredActiveOrg } from "./dashboardShape.js";
import { getDashboardPeriodBootstrap, writeDashboardPeriodToStorage } from "./dashboardPeriodStorage.js";
import { useOrganizationToday } from "../../time/useOrganizationToday.js";

/**
 * Todo o estado derivado da Visão Geral (período, humor, régua, composição, KPIs).
 * As seções em `features/dashboard/*Section.jsx` só LEEM este modelo e desenham.
 */
/** Junta o status de várias partes: erro vence, depois carregando. */
const combine = (...list) => (list.includes("error") ? "error" : list.includes("loading") ? "loading" : "ready");

export function useDashboardModel({
  organizationId = null,
  declaredMonthlyIncome = null,
  transactionsRefreshToken = 0,
  /** A sessão já terminou de carregar? Antes disso, sem organização NÃO é "sem organização". */
  sessionSettled = true,
  isMobile = false,
  /** `{ firstName }` quando a conta em tela é a de um cliente do consultor; `null` = conta pessoal. */
  clientView = null,
}) {

  // "Hoje" é o da ORGANIZAÇÃO (`OrganizationResponse.today`, F-H1): o período "Este mês" e todo número "até hoje" acompanham a virada
  // do dia dela, não a do aparelho. Sem o dia a tela fica como "sessão por chegar" e nada é pedido.
  const { today: orgToday } = useOrganizationToday();
  const todayReady = Boolean(orgToday);
  const todayYmd = orgToday ?? "";
  const now = useMemo(() => parseLocalYmd(todayYmd) ?? new Date(0), [todayYmd]);

  const apiDataEnabled = Boolean(organizationId) && todayReady;
  /**
   * Todo valor desta tela é um agregado que a API já devolve na moeda BASE da
   * organização — então é nela que ele se escreve, e não em real chapado (#310).
   * Enquanto a moeda não chega, travessão: "R$" num valor em dólar é o número certo
   * com a unidade errada.
   */
  const liveMoney = useBaseCurrencyMoney(organizationId, { live: apiDataEnabled });
  // Ao voltar à tela a moeda da última visita vale até a leitura nova chegar (nada vira esqueleto à toa).
  const cachedCurrency = apiDataEnabled && liveMoney.status === "loading" ? readCachedBaseCurrency(organizationId) : null;
  const money = useMemo(
    () => (cachedCurrency ? { ...baseMoneyFormatters(cachedCurrency), status: "ready" } : liveMoney),
    [cachedCurrency, liveMoney],
  );
  useEffect(() => {
    if (apiDataEnabled && liveMoney.status === "ready" && liveMoney.currency) writeCachedBaseCurrency(organizationId, liveMoney.currency);
  }, [apiDataEnabled, organizationId, liveMoney.status, liveMoney.currency]);
  const { fmtAbs, fmtSgn, fmtK } = money;
  /**
   * Uma LINHA (lançamento, débito, categoria) se escreve na moeda dela; só sem
   * moeda declarada cai na base. Um gasto de US$ 50 na lista não é "R$ 50,00".
   * `null` no valor = não sabemos (ex.: sem cotação) → travessão, nunca zero.
   */
  const fmtRowAbs = (v, currency) =>
    v == null ? UNKNOWN_MONEY : currency ? fmtAbsIn(v, currency) : fmtAbs(v);
  const fmtRowSgn = (v, currency) => (currency ? fmtSgnIn(v, currency) : fmtSgn(v));

  /** Primeira pintura já alinhada ao localStorage (evita useEffect gravar "este mês" antes da hidratação). */
  const periodBootstrapRef = useRef(null);
  if (periodBootstrapRef.current === null) {
    periodBootstrapRef.current = getDashboardPeriodBootstrap(organizationId, orgToday);
  }
  const b0 = periodBootstrapRef.current;
  const [periodPreset, setPeriodPreset] = useState(b0.periodPreset);
  const [customStart, setCustomStart] = useState(b0.customStart);
  const [customEnd, setCustomEnd] = useState(b0.customEnd);

  /** Evita gravar no mesmo ciclo em que hidratamos do localStorage (e evita write redundante). */
  const periodPersistFingerprintRef = useRef("");

  useLayoutEffect(() => {
    if (!organizationId) {
      periodPersistFingerprintRef.current = "";
      return;
    }
    const row = getDashboardPeriodBootstrap(organizationId, orgToday);
    periodPersistFingerprintRef.current = JSON.stringify({
      org: organizationId,
      p: row.periodPreset,
      s: row.customStart,
      e: row.customEnd,
    });
    setPeriodPreset(row.periodPreset);
    setCustomStart(row.customStart);
    setCustomEnd(row.customEnd);
  }, [organizationId]);

  // O dia da organização chegou depois do primeiro quadro: o período "Período…" parte do mês dele (nada gravado ainda).
  useEffect(() => {
    if (!todayReady || (customStart && customEnd)) return;
    const r = rangeForDashboardPreset("este_mes", now);
    setCustomStart(r.start);
    setCustomEnd(r.end);
  }, [todayReady, now, customStart, customEnd]);

  useEffect(() => {
    if (!organizationId) return;
    const fp = JSON.stringify({
      org: organizationId,
      p: periodPreset,
      s: customStart,
      e: customEnd,
    });
    if (fp === periodPersistFingerprintRef.current) return;
    periodPersistFingerprintRef.current = fp;
    writeDashboardPeriodToStorage(organizationId, {
      presetId: periodPreset,
      customStart,
      customEnd,
    });
  }, [organizationId, periodPreset, customStart, customEnd]);

  const appliedRange = useMemo(() => {
    if (periodPreset === "personalizado") {
      let s = customStart;
      let e = customEnd;
      if (s > e) {
        const t = s;
        s = e;
        e = t;
      }
      return { start: s, end: e };
    }
    return rangeForDashboardPreset(periodPreset, now);
  }, [periodPreset, customStart, customEnd, now]);

  const onCustomDatesChange = useCallback(({ start, end }) => {
    setCustomStart(start);
    setCustomEnd(end);
  }, []);

  const dashboardData = useDashboardData({
    organizationId,
    enabled: apiDataEnabled,
    dateStart: appliedRange.start,
    dateEnd: appliedRange.end,
    refreshKey: transactionsRefreshToken,
    baseCurrency: liveMoney.status === "ready" ? liveMoney.currency : null,
    today: todayYmd,
  });
  // O que está reservado nas metas sai do que dá para gastar (Owner, 2026-11-05).
  const liveReserved = useReservedSummaryState({ organizationId, enabled: apiDataEnabled, refreshKey: transactionsRefreshToken });
  // Ao voltar à tela vale a reserva da última leitura (ou a certeza de que não havia) até a nova chegar.
  const cachedReserved = apiDataEnabled && !liveReserved.loaded ? readCachedReserved(organizationId, transactionsRefreshToken) : undefined;
  // A leitura ao vivo só vale se for desta organização (no quadro da troca o estado ainda é o da anterior).
  const liveReservedData = liveReserved.orgId === organizationId ? liveReserved.data : null;
  const reservedSummary = cachedReserved !== undefined ? cachedReserved : liveReservedData;
  const reservedLoaded = (liveReserved.loaded && liveReserved.orgId === organizationId) || cachedReserved !== undefined;
  useEffect(() => {
    // Com a versão em que a reserva foi LIDA, não a da tela.
    if (apiDataEnabled && liveReserved.loaded && liveReserved.token !== null) writeCachedReserved(organizationId, liveReserved.data, liveReserved.token, liveReserved.orgId);
  }, [apiDataEnabled, organizationId, liveReserved.loaded, liveReserved.data, liveReserved.orgId, liveReserved.token]);
  const reserve = useMemo(
    () => reserveView(dashboardData.balanceSummary, reservedSummary?.summary, reservedSummary?.includedAccountIds),
    [dashboardData.balanceSummary, reservedSummary],
  );
  /**
   * O intervalo a que os números EM TELA pertencem. Durante a troca de período o seletor já
   * mostra a escolha nova (`appliedRange`), mas os números ainda são do período anterior:
   * todo rótulo do dado (título, "hoje", mês da frase) usa este, para nunca dizer "Outubro"
   * sobre números de novembro.
   */
  const labelRange = dashboardData.dataRange ?? appliedRange;
  const recentTransactions = dashboardData.transactions;
  const categoryData = dashboardData.categories;
  const rhythmData = dashboardData.rhythmChart;
  const baseCode = money.currency ?? null;
  const {
    dim,
    today: calendarDay,
    showTodayMarker,
    refLabel,
    progressSuffix,
  } = dashboardData.rhythmMeta;

  const summary = dashboardData.summary;
  // Entrou / Saiu / Resultado e tudo o que diz "até hoje" saem do MESMO resumo: o do recorte início → hoje
  // quando o período ainda não acabou (lançamentos de data futura ficam de fora), senão o do período.
  const spendSummary = dashboardData.spendSummary;
  const inc = spendSummary?.total_income ?? 0;
  // total_expenses do backend é bruto; net = bruto - refunds.
  const exp = netSpent(spendSummary) ?? 0; // exibimos despesa líquida no KPI principal
  const bal = spendSummary?.balance ?? 0;
  // O período inteiro (régua e envelope do gráfico, "tem lançamento?"): inclui o que ainda vai cair.
  const incPeriod = summary?.total_income ?? 0;
  const expPeriod = netSpent(summary) ?? 0;
  const txCount = summary?.total_transactions;
  const apiFailedNoSummary = Boolean(
    dashboardData.error && !dashboardData.summary && !dashboardData.isLoading,
  );
  const isPeriodWithoutActivity = Boolean(
    summary &&
      incPeriod === 0 &&
      expPeriod === 0 &&
      (txCount === undefined || txCount === 0),
  );
  const showNeutralLiveHero = apiFailedNoSummary || isPeriodWithoutActivity;
  const refetch = dashboardData.refetch;
  // Duas moedas (ADR-0001): total convertido leva o recibo; sem cotação, as moedas lado a lado.
  const periodMoney = useMemo(() => periodMoneyView(spendSummary, baseCode), [spendSummary, baseCode]);
  const categoriesReceipt = useMemo(() => consolidationReceipt(dashboardData.categoriesConsolidation), [dashboardData.categoriesConsolidation]);
  // Régua do período — a MESMA que desenha a projeção do gráfico. Ver
  // periodYardstick: no período corrente, antes de o salário cair, a base é a
  // renda declarada e não uma receita que ainda não chegou.
  // "Contém hoje" pelo relógio do gráfico: antes do período não há marcador,
  // depois dele o rótulo vira "Fim".
  const periodContainsToday = showTodayMarker && refLabel === "Hoje";
  const yardstickInput = {
    income: summary?.total_income,
    // Durante um carregamento o resumo e o `rhythmMeta` ainda são do período (ou da
    // organização) anterior, enquanto o intervalo e a renda declarada já são os
    // novos — misturá-los aplicaria a renda de uma org/período aos totais de outro.
    declaredMonthlyIncome: dashboardData.parts.summary === "loading" ? null : declaredMonthlyIncome,
    rangeStartYmd: labelRange.start,
    rangeEndYmd: labelRange.end,
    periodContainsToday,
  };
  // `null` segue `null`: sem os totais (multi-moeda sem cotação) a renda
  // declarada não entra — ausência não pode virar "Sereno".
  const yardstick = periodYardstick({
    ...yardstickInput,
    expenses: summary?.total_expenses == null ? null : expPeriod,
  });
  const envelope = yardstick.envelope;
  const measuresAgainstDeclared = yardstick.basis === "declared";

  /**
   * Projeção de recorrências futuras (após hoje) no período do dashboard.
   * Carregada em paralelo aos dados do dashboard; representa "compromissos
   * fechados" que ainda não viraram transação real (materialização lazy).
   */
  /**
   * Três estados, não dois:
   *   `undefined` = carregando (primeiro paint e toda troca de período)
   *   `null`      = indisponível (endpoint fora do ar, sem org, mocks ligados)
   *   `[]`/itens  = sabemos, e pode não haver nenhuma
   *
   * Dois KPIs exibem esses valores. Mostrar R$ 0,00 durante a falha afirmaria "você
   * não tem nada comprometido" — a informação oposta. E colapsar carregando em `null`
   * afirma "Projeção indisponível" sobre um endpoint que está respondendo: o usuário
   * lê uma falha que não aconteceu, a cada troca de período.
   */
  const [recurringProjection, setRecurringProjection] = useState(undefined);
  const projectionKeyRef = useRef(null);
  useEffect(() => {
    if (!apiDataEnabled || !organizationId || !appliedRange.start || !appliedRange.end) {
      projectionKeyRef.current = null;
      setRecurringProjection(null);
      return undefined;
    }
    let cancelled = false;
    const key = `${organizationId}|${appliedRange.start}|${appliedRange.end}`;
    // Mesma org e mesmo período = recarga depois de uma transação salva (#264): os
    // itens atuais continuam na tela até os novos chegarem, e uma falha nessa
    // recarga não troca números conhecidos por "indisponível".
    const isRefresh = projectionKeyRef.current === key;
    // Período (ou org) novo: sem isto, os itens do período ANTERIOR ficariam na
    // tela até a nova resposta chegar — dois KPIs exibiriam números de outro intervalo.
    if (!isRefresh) setRecurringProjection(undefined);
    getRecurringProjection(organizationId, appliedRange.start, appliedRange.end)
      .then((res) => {
        if (cancelled) return;
        projectionKeyRef.current = key;
        setRecurringProjection(res.items || []);
      })
      .catch(() => { if (!cancelled && !isRefresh) setRecurringProjection(null); });
    return () => { cancelled = true; };
  // `transactionsRefreshToken`: uma recorrência criada/editada muda o que ainda vai cair (#264).
  }, [apiDataEnabled, organizationId, appliedRange.start, appliedRange.end, transactionsRefreshToken]);

  /** Mapa dia-do-período (1..dim) → soma de projeções de despesa naquele dia. */
  const projectedExpenseByDay = useMemo(() => {
    const map = new Map();
    if (!appliedRange.start || !recurringProjection?.length) return map;
    const baseMs = new Date(`${appliedRange.start}T00:00:00`).getTime();
    if (!Number.isFinite(baseMs)) return map;
    const ONE_DAY = 86400000;
    for (const item of recurringProjection) {
      if (item.type !== "expense") continue;
      const occMs = new Date(`${item.date}T00:00:00`).getTime();
      if (!Number.isFinite(occMs)) continue;
      const dia = Math.floor((occMs - baseMs) / ONE_DAY) + 1;
      if (dia < 1 || dia > dim) continue;
      map.set(dia, (map.get(dia) || 0) + Number(item.value));
    }
    return map;
  }, [recurringProjection, appliedRange.start, dim]);

  /**
   * Quando a régua é a renda declarada, o hook (que não a conhece) desenhou a
   * projeção até `max(receita, despesa)` — a linha contradiria o selo. Só nesse
   * caso ela é refeita aqui, com a fórmula do hook e com a despesa BRUTA, que é a
   * mesma escala da linha "real" que o hook desenhou. Fora disso, o gráfico é o
   * do hook, intocado.
   */
  const chartEnvelope = measuresAgainstDeclared
    ? periodYardstick({ ...yardstickInput, expenses: summary?.total_expenses }).envelope
    : null;
  const rhythmSafe = useMemo(() => {
    const base = rhythmData.length > 0
      ? chartEnvelope === null
        ? rhythmData
        : rhythmData.map((point, i) => ({
            ...point,
            proj: linearProjection(chartEnvelope, rhythmData.length, i),
          }))
      : (() => {
          const d = Math.max(dim, 1);
          const env = Math.max(envelope, 1);
          return Array.from({ length: d }, (_, i) => ({
            dia: i + 1,
            proj: Math.round((env / d) * (i + 1)),
            real: null,
            dayLabel: `${i + 1}`,
          }));
        })();
    if (projectedExpenseByDay.size === 0) return base;
    const todayReal = base.find((p) => p.dia === calendarDay)?.real ?? 0;
    let acc = todayReal;
    return base.map((point) => {
      if (point.dia < calendarDay) return { ...point, committed: null };
      if (point.dia === calendarDay) return { ...point, committed: todayReal };
      acc += projectedExpenseByDay.get(point.dia) || 0;
      // realAtToday: contexto p/ tooltip de dias futuros (a linha "Real" para em hoje;
      // esse campo deixa o usuário ver quanto já foi gasto até agora, sem poluir o gráfico).
      return { ...point, committed: acc, realAtToday: todayReal };
    });
  }, [rhythmData, chartEnvelope, dim, envelope, projectedExpenseByDay, calendarDay]);
  const day = calendarDay;
  const timePct = Math.round((day / Math.max(dim, 1)) * 100);
  const spendPct =
    envelope > 0 ? Math.min(250, (exp / envelope) * 100) : 0;
  const freePctMood =
    measuresAgainstDeclared
      ? Math.min(100, Math.max(0, ((yardstick.base - exp) / yardstick.base) * 100))
      : inc > 0
      ? Math.min(100, Math.max(0, (bal / inc) * 100))
      : bal >= 0
        ? 55
        : 5;

  const moodKey = useMemo(
    () => calcMood(day, spendPct, freePctMood, dim),
    [day, spendPct, freePctMood, dim],
  );
  const mood = MOODS[moodKey];
  const kpiPeriodPhrase = useMemo(
    () =>
      formatDashboardKpiPeriodPhrase(
        labelRange.start,
        labelRange.end,
        "pt-BR",
      ),
    [labelRange.start, labelRange.end],
  );
  const periodBadge = useMemo(
    () => formatDashboardRangeBadge(labelRange.start, labelRange.end),
    [labelRange.start, labelRange.end],
  );

  const balance = bal;

  // ── Card principal e frase do topo (#369) ─────────────────────────────────────────────
  // "Hoje" é a data LOCAL. Tudo abaixo é regra pura (`overviewRules.js`); aqui só se liga
  // cada entrada ao dado que a tela já carrega.
  // Faturas a pagar (#374): o card e o aviso "fatura vence" leem a mesma leitura.
  const invoices = useInvoicesOverview({ organizationId, enabled: apiDataEnabled, today: todayYmd, refreshKey: transactionsRefreshToken });
  const signals = useOverviewSignals({
    organizationId,
    enabled: apiDataEnabled,
    today: todayYmd,
    refreshKey: transactionsRefreshToken,
    invoiceEntries: invoices.entries,
  });
  // A fatura que vence hoje (frase e ação do topo) sai das MESMAS entradas do card e dos avisos.
  const dueInvoice = useMemo(() => dueTodayInvoice(invoices.rows, todayYmd), [invoices.rows, todayYmd]);
  const rawAccounts = useAccountsData({
    organizationId,
    enabled: apiDataEnabled,
    refreshKey: transactionsRefreshToken,
  });
  // No quadro logo depois da troca de organização o hook ainda guarda as contas da anterior: não valem aqui.
  const liveAccounts = useMemo(
    () => (rawAccounts.hasLoaded && !rawAccounts.error && rawAccounts.loadedOrgId !== organizationId
      ? { ...rawAccounts, hasLoaded: false, accounts: [] }
      : rawAccounts),
    [rawAccounts, organizationId],
  );
  // Ao voltar à tela as contas da última leitura valem até a nova chegar (o saldo não vira esqueleto).
  const cachedAccounts = apiDataEnabled && !liveAccounts.hasLoaded ? readCachedAccounts(organizationId, transactionsRefreshToken) : null;
  const accountsData = useMemo(
    () => (cachedAccounts ? { ...liveAccounts, hasLoaded: true, accounts: cachedAccounts } : liveAccounts),
    [cachedAccounts, liveAccounts],
  );
  useEffect(() => {
    // Grava com a versão em que o dado foi LIDO (não a da tela): saldo de antes de um salvamento nunca vira "atual".
    if (apiDataEnabled && liveAccounts.hasLoaded && !liveAccounts.error && liveAccounts.loadedToken !== null) writeCachedAccounts(organizationId, liveAccounts.accounts, liveAccounts.loadedToken, liveAccounts.loadedOrgId);
  }, [apiDataEnabled, organizationId, liveAccounts.hasLoaded, liveAccounts.error, liveAccounts.accounts, liveAccounts.loadedOrgId, liveAccounts.loadedToken]);

  /**
   * Saldo total = soma das contas que entram no total (sem cartões), POR MOEDA — duas moedas
   * nunca viram uma soma. A lista por conta é a fonte; se ela não chegar, o total do resumo
   * (`getBalanceSummary`, na moeda base) segura o número principal.
   */
  const todayAccountBalances = useMemo(() => {
    const loaded = accountsData.hasLoaded && (accountsData.accounts || []).length > 0;
    if (loaded) {
      const included = accountsData.accounts.filter((a) => a.include_in_total);
      const byCurrency = balancesByCurrency(included);
      return {
        // Nenhuma conta entra no total: não há saldo conhecido (null), nunca uma lista vazia.
        list: byCurrency?.length ? byCurrency : null,
        count: included.length,
        rows: included.map((a) => ({
          id: a.account_id ?? a.id,
          name: a.name,
          institution: a.institution || null,
          currency: a.currency,
          balance: a.balance,
        })),
      };
    }
    const total = dashboardData.balanceSummary?.total_available;
    if (typeof total === "number" && baseCode) {
      return {
        list: [{ currency: baseCode, amount: total }],
        count: dashboardData.balanceSummary?.account_count ?? 0,
        rows: [],
      };
    }
    return { list: null, count: dashboardData.balanceSummary?.account_count ?? 0, rows: [] };
  }, [accountsData.hasLoaded, accountsData.accounts, dashboardData.balanceSummary, baseCode]);
  // Período encerrado (#381): o Saldo total e a lista de contas são os do ÚLTIMO DIA do período, nunca
  // os de hoje. Enquanto o saldo do dia não chega (ou se falha) não há saldo conhecido: travessão.
  const periodClosed = periodState(appliedRange, todayYmd) === "encerrado";
  const closing = useClosingBalances({ organizationId, enabled: apiDataEnabled && periodClosed, atDate: appliedRange.end, refreshKey: transactionsRefreshToken });
  const closedAccountBalances = useMemo(() => {
    const none = { list: null, count: 0, rows: [] };
    if (closing.status !== "ready" || !closing.accounts) return none;
    const included = closing.accounts.filter((a) => a.include_in_total);
    const byCurrency = balancesByCurrency(included);
    const institutionOf = Object.fromEntries((accountsData.accounts || []).map((a) => [a.account_id ?? a.id, a.institution || null]));
    return {
      list: byCurrency?.length ? byCurrency : null,
      count: included.length,
      rows: included.map((a) => ({ id: a.account_id, name: a.name, institution: institutionOf[a.account_id] ?? null, currency: a.currency, balance: a.balance })),
    };
  }, [closing.status, closing.accounts, accountsData.accounts]);
  const accountBalances = periodClosed ? closedAccountBalances : todayAccountBalances;
  const balanceNegative = hasNegativeBalance(accountBalances.list);

  const monthlyIncome = toFiniteNumber(declaredMonthlyIncome);
  const totalsKnown =
    Boolean(summary) && summary.total_income != null && summary.total_expenses != null
    && Boolean(spendSummary) && spendSummary.total_income != null && spendSummary.total_expenses != null;
  const periodStartDate = parseLocalYmd(labelRange.start);
  const periodEndDate = parseLocalYmd(labelRange.end);
  const periodHasToday = labelRange.start <= todayYmd && todayYmd <= labelRange.end;
  // Saldo real no dia anterior ao início: só onde a linha aparece (computador, período que contém
  // hoje ou encerrado, uma moeda só e ela é a base). Fora disso nem se busca.
  const openingList = accountBalances.list;
  const openingWanted = apiDataEnabled && accountsData.hasLoaded && !isMobile && (periodHasToday || periodClosed) && openingList?.length === 1 && Boolean(baseCode) && openingList[0].currency === baseCode;
  const openingBalance = useOpeningBalance({ organizationId, enabled: openingWanted, periodStart: labelRange.start, refreshKey: transactionsRefreshToken });
  // O saldo de abertura ainda não tem resposta DEFINITIVA: a leitura nem pôde ser ligada (contas ou moeda por chegar) ou ainda não voltou.
  const openingPending = apiDataEnabled && !isMobile && (periodHasToday || periodClosed) && (!accountsData.hasLoaded || money.status === "loading" || openingBalance.status === "loading");
  const periodInOneMonth = Boolean(
    periodStartDate &&
      periodEndDate &&
      periodStartDate.getFullYear() === periodEndDate.getFullYear() &&
      periodStartDate.getMonth() === periodEndDate.getMonth(),
  );
  // O resumo e o intervalo (`labelRange`) andam juntos: na troca de período o ritmo anterior
  // fica inteiro (a barra não esvazia) até o resumo novo chegar; antes da 1ª resposta não há ritmo.
  const spentKnown = totalsKnown ? exp : null;
  // Sem nenhum lançamento não há gasto para comparar com o previsto (#383): sem ritmo, sem tom.
  const pace = dashboardData.parts.summary === "loading" || isPeriodWithoutActivity
    ? null
    : periodRhythm({
        spent: spentKnown,
        monthlyIncome,
        rangeStart: labelRange.start,
        rangeEnd: labelRange.end,
        today: now,
      });
  // Tom do ritmo: os mesmos pontos da renda mensal que a frase usa (`pace.points`); uma conta só.
  const paceTone = pace ? rhythmToneFromPoints(pace.points) : null;
  const statementMonth = monthName((periodHasToday ? now : periodStartDate ?? now).getMonth());
  const wholeMoney = (v) => wholeText(fmtAbs, Math.abs(v));
  // Período encerrado: a frase é o resumo de como ele fechou (sem ação); o veredito do card é só o saldo do último dia.
  // Sem o resumo do período já chegado (troca de período/organização) ou sem a moeda base, não há frase: nada de número velho ou sem unidade.
  // Os números em tela têm de ser DESTE período: no quadro da troca o seletor já mostra o novo e o resumo ainda é o anterior.
  const dataIsOfThisPeriod = labelRange.start === appliedRange.start && labelRange.end === appliedRange.end;
  const closedFresh = periodClosed && !dashboardData.isLoading && baseCode && dataIsOfThisPeriod
    ? closedPeriodStatement({
        range: appliedRange,
        today: todayYmd,
        pace,
        paceTone,
        result: totalsKnown ? bal : null,
        noActivity: isPeriodWithoutActivity,
        fmt: { whole: wholeMoney, signed: (v) => (v < 0 ? fmtSgn(v) : fmtAbs(v)) },
      })
    : null;
  // A frase some só na troca de período ou de organização. Na recarga do MESMO período (uma transação salva) fica a
  // anterior até o resumo novo chegar: nada de a frase piscar a cada salvamento.
  const closedKey = periodClosed ? `${organizationId}|${appliedRange.start}|${appliedRange.end}|${baseCode}` : null;
  const lastClosedRef = useRef({ key: null, statement: null });
  if (closedFresh) lastClosedRef.current = { key: closedKey, statement: closedFresh };
  else if (lastClosedRef.current.key !== closedKey) lastClosedRef.current = { key: null, statement: null };
  const closedStatement = closedFresh ?? (dashboardData.isLoading && dashboardData.hasLoaded ? lastClosedRef.current.statement : null);
  const statement = periodClosed ? closedStatement : pickStatement({
    fmt: { money: (v, currency) => fmtRowAbs(v, currency), whole: wholeMoney },
    monthName: statementMonth,
    noActivity: isPeriodWithoutActivity,
    baseCurrency: baseCode,
    balances: accountBalances.list,
    // Uma fonte só para "não entrou receita": o aviso do servidor (receita do dia 1 até hoje), o mesmo do card de avisos.
    noIncomeSoFar: (signals.alertsResponse?.alerts ?? []).some((a) => a.type === "no_income"),
    // Os sinais de hoje (receita, fatura, orçamento) valem em qualquer período; o "até hoje"
    // do ritmo só tem sentido quando o período contém hoje (o resumo do mês encerrado é da #381).
    incomeToday: signals.incomeToday,
    pace: periodHasToday ? pace : null,
    dueInvoice,
    budgetAlert: signals.budgetAlert,
  });
  const verdict = periodClosed
    ? overviewVerdict({ statement: null, balanceNegative, totalsKnown: accountBalances.list?.length > 0 })
    : overviewVerdict({ statement, balanceNegative, totalsKnown: totalsKnown && accountBalances.list?.length > 0 });
  const tone = balanceTone({ balanceNegative, verdict, balanceKnown: accountBalances.list?.length > 0 });
  const greeting = greetingFor(new Date()); // a saudação é a hora de quem olha a tela, não o dia da organização

  // Troca de período para um encerrado: o saldo do último dia ainda não chegou. Na MESMA organização, o que já estava
  // na tela (Saldo total, contas, etiqueta, frase do topo) fica, esmaecido, até o novo chegar: nunca esqueleto (pacote 1).
  const closingLoading = periodClosed && closing.status === "loading";
  const liveOverview = {
    accountBalances, statement, verdict, tone,
    closedBalanceDate: periodClosed ? appliedRange.end : null,
    closedChipLabel: periodClosed ? closedPeriodChipLabel(appliedRange) : null,
    closedName: periodClosed ? closedPeriodName(appliedRange, todayYmd) : null,
    periodClosed,
    labelClosed: periodState(labelRange, todayYmd) === "encerrado",
  };
  const heldOverview = useRef({ orgId: null, value: null });
  const holdingOverview = closingLoading && heldOverview.current.orgId === organizationId && heldOverview.current.value !== null;
  if (!closingLoading) heldOverview.current = { orgId: organizationId, value: liveOverview };
  const shown = holdingOverview ? heldOverview.current.value : liveOverview;
  // Projeção do saldo depois de pagar o cartão: da MESMA leitura das faturas (pagar ou desfazer a muda na hora); não existe em período encerrado.
  const cardProjectionValue = shown.periodClosed ? null : cardProjection(invoices.rows, shown.accountBalances?.list, baseCode, invoices.failedCards);

  // ── Carregamento por seção: "loading" | "ready" | "error" ───────────────────────────
  const { parts } = dashboardData;
  const waiting = (!organizationId && !sessionSettled) || (apiDataEnabled && money.status === "loading");
  const part = (p) => (waiting ? "loading" : p);
  const accountsPending = waiting || !apiDataEnabled || (apiDataEnabled && (!accountsData.hasLoaded || parts.balance === "loading" || !reservedLoaded || (closingLoading && !holdingOverview)));
  const invoicesPending = apiDataEnabled && invoices.status === "loading";
  const signalsPending = waiting || !signals.loaded.alerts || !signals.loaded.incomeToday || invoicesPending;
  const stats = part(parts.summary);
  const sections = {
    stats,
    // Sem a lista de contas e sem o resumo do saldo não há saldo conhecido: erro com "Tentar de novo", nunca "R$ 0,00".
    balance: accountsPending ? "loading" : parts.balance === "error" && !(accountsData.accounts || []).length ? "error" : "ready",
    // A linha do ritmo do card usa o resumo do período: sem ele a linha entraria depois e empurraria o resto.
    alerts: waiting || !signals.loaded.alerts || stats === "loading" || invoicesPending ? "loading" : "ready",
    // Veredito e frase do topo juntam resumo, contas e todos os sinais de hoje.
    overview: stats === "loading" || accountsPending || signalsPending ? "loading" : "ready",
    rhythm: combine(stats, part(parts.transactions)),
    where: combine(stats, part(parts.categories)),
    recent: part(parts.transactions),
  };
  // "Tentar de novo" de cada seção: refaz só a parte que falhou (o resumo, o saldo e as outras seções não voltam ao esqueleto).
  const { refetchPart } = dashboardData;
  const retry = {
    rhythm: () => refetchPart("transactions"),
    recent: () => refetchPart("transactions"),
    balance: () => refetchPart("balance"),
    where: () => {
      if (parts.transactions === "error") refetchPart("transactions");
      refetchPart("categories");
    },
  };
  // Atualização com dado já na tela (troca de período): esmaece em vez de esvaziar.
  const isRefreshing = (dashboardData.isLoading && dashboardData.hasLoaded && !dashboardData.silent) || holdingOverview;
  const dimStyle = {
    opacity: isRefreshing ? 0.55 : 1,
    transition: "opacity var(--mo-fast, 120ms) var(--mo-fast-ease, ease-out)",
  };

  return {
    clientView,
    organizationId, transactionsRefreshToken,
    apiDataEnabled, money, fmtAbs, fmtSgn, fmtK, fmtRowAbs, fmtRowSgn,
    periodPreset, setPeriodPreset, customStart, customEnd, onCustomDatesChange, appliedRange,
    dashboardData, reserve, recentTransactions, categoryData,
    baseCode,
    dim, calendarDay, showTodayMarker, refLabel, progressSuffix,
    summary, periodMoney, categoriesReceipt, inc, exp, bal, txCount, apiFailedNoSummary, isPeriodWithoutActivity,
    showNeutralLiveHero, refetch, envelope, measuresAgainstDeclared,
    projectedExpenseByDay, rhythmSafe, day, timePct, spendPct,
    mood, periodBadge, kpiPeriodPhrase,
    balance, shapeOrgId: organizationId ?? readStoredActiveOrg(), sections, sessionPending: (!organizationId && !sessionSettled) || (Boolean(organizationId) && !todayReady), retry, isRefreshing, dimStyle, labelRange,
    // #369
    now, todayYmd, greeting, signals, invoices, dueInvoice, accountBalances: shown.accountBalances, cardProjection: cardProjectionValue, reloadAccounts: accountsData.reload, balanceNegative, monthlyIncome, totalsKnown,
    periodHasToday, periodInOneMonth, pace, paceTone, statement: shown.statement, verdict: shown.verdict, tone: shown.tone, statementMonth, openingBalance,
    // #381
    openingPending, periodClosed: shown.periodClosed, labelClosed: shown.labelClosed, closedBalanceDate: shown.closedBalanceDate,
    closedChipLabel: shown.closedChipLabel,
    closedName: shown.closedName,
  };
}
