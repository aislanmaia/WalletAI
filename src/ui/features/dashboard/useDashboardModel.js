import { useCallback, useEffect, useMemo } from "react";
import { fmtAbs as fmtAbsIn, fmtSgn as fmtSgnIn } from "../../formatters.js";
import { UNKNOWN_MONEY, baseMoneyFormatters, useBaseCurrencyMoney } from "../../money/useBaseCurrencyMoney.js";
import { formatDashboardApiError } from "../../data/dashboardAdapter";
import { readCachedBaseCurrency, writeCachedBaseCurrency } from "./dashboardCache.js";
import { formatDashboardKpiPeriodPhrase, formatDashboardRangeBadge } from "./dashboardDateRange.js";
import { readStoredActiveOrg, writeShape } from "./dashboardShape.js";
import { greetingFor } from "./overviewRules.js";
import { buildOverviewScreen } from "./overviewScreen.js";
import { invoiceKey, overlayPaidLayer } from "./overviewInvoices.js";
import { withoutPaidInvoiceAlerts } from "./overviewAlertsAdapter.js";
import { useInvoicePaidLayer } from "./useInvoicePaidLayer.js";
import { wholeText } from "./wholeMoney.js";

/**
 * Todo valor desta tela é um agregado que a API já devolve na moeda BASE da organização — então é nela que ele se
 * escreve, e não em real chapado (#310). Enquanto a moeda não chega, travessão. Ao voltar à tela, a moeda da última
 * visita vale até a leitura nova chegar (nada vira esqueleto à toa).
 */
export function useDashboardMoney(organizationId, apiDataEnabled) {
  const liveMoney = useBaseCurrencyMoney(organizationId, { live: apiDataEnabled });
  const cachedCurrency = apiDataEnabled && liveMoney.status === "loading" ? readCachedBaseCurrency(organizationId) : null;
  const money = useMemo(
    () => (cachedCurrency ? { ...baseMoneyFormatters(cachedCurrency), status: "ready" } : liveMoney),
    [cachedCurrency, liveMoney],
  );
  useEffect(() => {
    if (apiDataEnabled && liveMoney.status === "ready" && liveMoney.currency) writeCachedBaseCurrency(organizationId, liveMoney.currency);
  }, [apiDataEnabled, organizationId, liveMoney.status, liveMoney.currency]);
  return money;
}

/**
 * O que a Visão Geral desenha, a partir de UMA resposta de `GET /v1/overview` (`useOverview`, chamado uma vez pela página).
 * Este modelo só MAPEIA: o período e o dia da organização entram prontos (`useDashboardPeriod`), a resposta vira os textos,
 * as props e os estados de cada bloco (carregando, erro, pronto). As seções em `features/dashboard/*Section.jsx` só LEEM
 * este modelo e desenham.
 *
 * Estados (SPEC § 5): sem nada ainda = tudo em esqueleto; dado guardado = na hora, sem esqueleto; troca de período = o
 * dado anterior fica, esmaecido; uma seção que falhou (`section_errors`) mostra o erro só no bloco dela, com "Tentar de
 * novo" que pede só ela; a chamada inteira que falhou = a faixa de erro e todos os blocos em erro.
 */
export function useDashboardModel({
  organizationId = null,
  transactionsRefreshToken = 0,
  /** A sessão já terminou de carregar? Antes disso, sem organização NÃO é "sem organização". */
  sessionSettled = true,
  isMobile = false,
  /** `{ firstName }` quando a conta em tela é a de um cliente do consultor; `null` = conta pessoal. */
  clientView = null,
  /** `useDashboardPeriod(...)`. */
  period,
  /** `useDashboardMoney(...)`: a moeda base e os formatadores (a página os lê antes, para carimbar o cache). */
  money,
  /** `useOverview(...)` (o resultado, não a chamada: a página chama uma vez só). */
  overview,
}) {
  const { todayReady, todayYmd, now, periodPreset, setPeriodPreset, customStart, customEnd, onCustomDatesChange, appliedRange } = period;
  const { data, error, isLoading, isPlaceholder, isRefreshing: isFetching, retry: retryAll, retrySection, retryingSection } = overview;
  const apiDataEnabled = Boolean(organizationId) && todayReady;

  const { fmtAbs, fmtSgn, fmtK } = money;
  const baseCode = money.currency ?? null;
  /**
   * Uma LINHA (lançamento, débito, categoria) se escreve na moeda dela; só sem moeda declarada cai na base.
   * `null` no valor = não sabemos (ex.: sem cotação) → travessão, nunca zero.
   */
  const fmtRowAbs = (v, currency) => (v == null ? UNKNOWN_MONEY : currency ? fmtAbsIn(v, currency) : fmtAbs(v));
  const fmtRowSgn = (v, currency) => (currency ? fmtSgnIn(v, currency) : fmtSgn(v));
  const wholeMoney = (v) => wholeText(fmtAbs, Math.abs(v));

  // ── Seções que falharam ───────────────────────────────────────────────────────────────────────
  const sectionErrors = data?.section_errors ?? [];
  // Seção pedida que falhou: a chave vem `null` + entrada em `section_errors`. (`field_unavailable` é um CAMPO que falhou: a seção veio.)
  const sectionFailed = (name) => Boolean(data) && data[name] == null && sectionErrors.some((e) => e.section === name && e.code !== "field_unavailable");
  const wholeError = Boolean(error) && !data;
  const retryNames = useCallback((names) => {
    if (!data) return retryAll();
    return retrySection(names);
  }, [data, retryAll, retrySection]);

  const screen = useMemo(
    () => buildOverviewScreen(data, {
      organizationId,
      todayYmd,
      baseCode,
      appliedRange,
      fmtAbs,
      fmtSgn,
      fmtRowAbs,
      wholeMoney,
      budgetsFailed: sectionFailed("budgets"),
      retryBudgets: () => retrySection("budgets"),
    }),
    // As funções de formato mudam só com a moeda base; `sectionErrors` com a resposta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, organizationId, todayYmd, baseCode, appliedRange.start, appliedRange.end, retrySection],
  );

  // ── Faturas: as do servidor + a camada local da recém-paga (com "Desfazer") ─────────────────────
  const paid = useInvoicePaidLayer({ organizationId, today: todayYmd, dataKey: data });
  const waiting = (!organizationId && !sessionSettled) || (apiDataEnabled && money.status === "loading");
  const pending = waiting || !apiDataEnabled || isLoading;
  const retrying = (name) => retryingSection === name;
  const invoicesBase = screen.invoicesBase;
  const invoicesStatus = !apiDataEnabled
    ? "idle"
    : waiting || isLoading || retrying("invoices_due")
      ? "loading"
      : wholeError || sectionFailed("invoices_due") || !invoicesBase
        ? "error"
        : "ready";
  const entries = useMemo(() => overlayPaidLayer(invoicesBase?.entries ?? [], paid.layer), [invoicesBase, paid.layer]);
  const refetch = retryAll;
  const invoices = {
    status: invoicesStatus,
    entries,
    rows: entries,
    failedCards: invoicesStatus === "ready" ? invoicesBase.failedCards : 0,
    failed: invoicesStatus === "ready" ? invoicesBase.failed : [],
    cardCount: invoicesStatus === "ready" ? invoicesBase.cardCount : null,
    hasContent: invoicesStatus === "ready" && entries.length > 0,
    busyId: paid.busyId,
    actionError: paid.actionError,
    markPaid: paid.markPaid,
    undoPaid: paid.undoPaid,
    notice: paid.notice,
    dismissNotice: paid.dismissNotice,
    reload: refetch,
    // A projeção "depois de pagar" vive em `balance` e depende das faturas: relê as duas num pedido só.
    retry: () => retryNames(["invoices_due", "balance"]),
  };
  const paidEntries = Object.values(paid.layer).map((l) => l.entry).filter((e) => e.status === "paid");

  // A fatura que a frase do topo trata (acha a entrada do card; a ação "Marcar como paga" age sobre ela).
  const ref = screen.dueInvoiceRef;
  // Se o card mostra outra fatura do cartão (a vencida, mais antiga), vale a entrada montada das cifras da frase.
  // A paga agora (camada local) vale mesmo que o card mostre outra fatura do cartão.
  const dueEntry = ref
    ? paid.layer[invoiceKey(ref.entry)]?.entry
      ?? entries.find((e) => invoiceKey(e) === invoiceKey(ref.entry))
      ?? ref.entry
    : null;
  const dueInvoice = dueEntry && dueEntry.status !== "paid"
    ? { cardId: dueEntry.cardId, cardName: dueEntry.shortName, amount: dueEntry.amount, currency: dueEntry.currency, status: dueEntry.status, year: dueEntry.year, month: dueEntry.month, entry: dueEntry }
    : null;
  // Paga agora: a frase "vence hoje" some na hora (o servidor devolve a próxima na leitura que vem).
  const statement = ref && dueEntry?.status === "paid" ? null : screen.statement;
  const alertsResponse = useMemo(
    () => withoutPaidInvoiceAlerts(screen.alertsResponse, paidEntries.map(invoiceKey)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [screen.alertsResponse, paid.layer],
  );

  // ── Estado de cada bloco: "loading" | "ready" | "error" ─────────────────────────────────────────
  const sectionStatus = (names, { errorOnWholeFailure = true } = {}) => {
    if (pending || names.some(retrying)) return "loading";
    if (wholeError) return errorOnWholeFailure ? "error" : "ready";
    return names.some(sectionFailed) ? "error" : "ready";
  };
  const sections = {
    stats: sectionStatus(["totals"]),
    balance: sectionStatus(["balance"]),
    alerts: sectionStatus(["alerts"], { errorOnWholeFailure: false }),
    overview: sectionStatus(["assessment"], { errorOnWholeFailure: false }),
    // O ritmo se desenha sobre o total do período: sem os totais (ou sem a curva) o bloco erra.
    rhythm: sectionStatus(["totals", "spending_curve"]),
    // O ritmo da renda (a marca e o tom da barra): sozinho pode falhar sem derrubar os totais.
    pace: sectionStatus(["pace"], { errorOnWholeFailure: false }),
    where: sectionStatus(["spending_by_category"]),
    recent: sectionStatus(["recent_transactions"]),
  };
  /** "Tentar de novo" de cada bloco: pede só a seção dele (a chamada inteira falhando = pede tudo). */
  const retry = {
    stats: () => retryNames(["totals"]),
    balance: () => retryNames(["balance"]),
    rhythm: () => retryNames(["totals", "spending_curve"].filter((n) => sectionFailed(n))),
    pace: () => retryNames(["pace"]),
    where: () => retryNames(["spending_by_category"]),
    recent: () => retryNames(["recent_transactions"]),
    upcoming: () => retryNames(["upcoming_recurring"]),
  };

  // ── Próximos 14 dias ─────────────────────────────────────────────────────────────────────────
  const upcomingStatus = !apiDataEnabled || waiting || isLoading || retrying("upcoming_recurring")
    ? "loading"
    : wholeError || sectionFailed("upcoming_recurring")
      ? "error"
      : "ready";
  const upcoming = {
    status: upcomingStatus,
    rows: upcomingStatus === "ready" ? screen.upcomingRows : [],
    retry: retry.upcoming,
    hasContent: upcomingStatus === "error" || (upcomingStatus === "ready" && screen.upcomingRows.length > 0),
  };
  // O formato da próxima visita (só com a leitura feita: erro não grava "0 linhas").
  useEffect(() => {
    if (organizationId && upcomingStatus === "ready") writeShape(organizationId, { upcomingRows: screen.upcomingRows.length });
  }, [organizationId, upcomingStatus, screen.upcomingRows.length]);

  // O dado em tela é de outro período (o novo ainda não chegou): esmaece em vez de esvaziar.
  const isRefreshing = Boolean(data) && isPlaceholder;
  const dimStyle = {
    opacity: isRefreshing ? 0.55 : 1,
    transition: "opacity var(--mo-fast, 120ms) var(--mo-fast-ease, ease-out)",
  };

  // Os rótulos do dado seguem o intervalo dos números em tela, não o do seletor.
  const labelRange = screen.labelRange;
  // Saldo de abertura: com o dado de OUTRO período em tela (troca de período) a linha some até o saldo novo chegar;
  // numa recarga do mesmo período (depois de salvar) mantém o último valor, esmaecido (`stale`).
  const otherPeriod = labelRange.start !== appliedRange.start || labelRange.end !== appliedRange.end;
  const openingBalance = isPlaceholder && otherPeriod
    ? { status: "loading", amount: null }
    : { ...screen.openingBalance, stale: isFetching };
  const kpiPeriodPhrase = useMemo(() => formatDashboardKpiPeriodPhrase(labelRange.start, labelRange.end, "pt-BR"), [labelRange.start, labelRange.end]);
  const periodBadge = useMemo(() => formatDashboardRangeBadge(labelRange.start, labelRange.end), [labelRange.start, labelRange.end]);
  const totalsFailed = !wholeError && sectionFailed("totals");
  // A saudação é a hora de quem olha a tela, não o dia da organização.
  const greeting = greetingFor(new Date());

  return {
    clientView,
    organizationId, transactionsRefreshToken,
    apiDataEnabled, money, fmtAbs, fmtSgn, fmtK, fmtRowAbs, fmtRowSgn,
    periodPreset, setPeriodPreset, customStart, customEnd, onCustomDatesChange, appliedRange,
    recentTransactions: screen.recentTransactions,
    categoryData: screen.categories.rows,
    categoryTotals: screen.categories,
    categoriesReceipt: screen.categories.receipt,
    baseCode,
    dim: screen.rhythmMeta.dim, calendarDay: screen.rhythmMeta.today, day: screen.rhythmMeta.today,
    showTodayMarker: screen.rhythmMeta.showTodayMarker, refLabel: screen.rhythmMeta.refLabel, progressSuffix: screen.rhythmMeta.progressSuffix,
    rhythmSafe: screen.rhythmSafe.length > 0
      ? screen.rhythmSafe
      : Array.from({ length: Math.max(screen.rhythmMeta.dim, 1) }, (_, i) => ({ dia: i + 1, real: null, dayLabel: `${i + 1}` })),
    rhythmExpected: screen.rhythmExpected,
    periodMoney: screen.periodMoney, inc: screen.inc, exp: screen.exp, bal: screen.bal,
    // O banner e "Dados do mês indisponíveis": a chamada inteira falhou, ou a seção dos totais (só ela).
    apiError: error ? formatDashboardApiError(error) : "",
    apiFailedNoSummary: wholeError || totalsFailed,
    isPeriodWithoutActivity: screen.isPeriodWithoutActivity,
    refetch, balance: screen.bal,
    shapeOrgId: organizationId ?? readStoredActiveOrg(),
    sections,
    sessionPending: (!organizationId && !sessionSettled) || (Boolean(organizationId) && !todayReady),
    retry, isRefreshing, dimStyle, labelRange, kpiPeriodPhrase, periodBadge,
    now, todayYmd, greeting,
    signals: { alertsResponse },
    invoices, dueInvoice, upcoming,
    accountBalances: screen.accountBalances,
    cardProjection: screen.cardProjection,
    reserve: screen.reserve,
    // O recibo da conta pagar a fatura mexe no saldo: o overview inteiro é relido (`refetch`).
    reloadAccounts: undefined,
    balanceNegative: screen.balanceNegative,
    monthlyIncome: screen.monthlyIncome,
    totalsKnown: screen.totalsKnown,
    periodHasToday: screen.periodHasToday, periodInOneMonth: screen.periodInOneMonth,
    pace: screen.pace, paceTone: screen.paceTone, paceDetail: screen.paceDetail,
    statement, verdict: screen.verdict, tone: screen.tone, statementMonth: screen.statementMonth,
    openingBalance,
    // O saldo de abertura vem na mesma resposta: nunca "ainda por vir".
    openingPending: false,
    periodClosed: screen.periodClosed, labelClosed: screen.periodClosed, closedBalanceDate: screen.closedBalanceDate,
    closedChipLabel: screen.closedChipLabel, closedName: screen.closedName,
    budgetsView: screen.budgetsView,
  };
}
