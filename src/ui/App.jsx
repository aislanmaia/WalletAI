import { SponsoredAccessPage } from "./pages/SponsoredAccessPage.jsx";
import { refundOfPurchase } from "./features/cardDetail/actions/refundOfPurchase.js";
import { buildTxModalPreConfig } from "./features/novaTransacao/buildTxModalPreConfig.js";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { SlidersHorizontal } from "lucide-react";
import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";

import "./injectFonts";
import { T } from "./tokens";
import { AnimStyles } from "./animations";
import { DashboardBootShell } from "./layouts/DashboardBootShell.jsx";
import { G, S } from "./typography";

import { Sidebar } from "./layouts/Sidebar.jsx";
import { Topbar } from "./layouts/Topbar.jsx";
import { MobileTopBar } from "./layouts/MobileTopBar.jsx";
import { BottomTabBar } from "./layouts/BottomTabBar.jsx";
import { useClearDebtNoticeOnOrganizationChange } from "./features/debts/shared/debtNotice.jsx";
import { MobileChromeContext, resolveMobileTop, useMobileChromeStore } from "./layouts/mobileChrome.js";
import { mobileTopConfig, mobileTopMode } from "./layouts/mobileRoutes.js";
import { useEdgeSwipeBack } from "./layouts/useEdgeSwipeBack.js";

import { calcMood } from "./features/moodV4";
import { MiniChecklist, StatePanelV4 } from "./features/shellExtras.jsx";
import { FirstStepsSlot } from "./features/onboarding/FirstStepsSlot.jsx";
import { shouldShowBootShell } from "./layouts/bootRoute.js";
import { BootAwarePageEnter } from "./layouts/BootAwarePageEnter.jsx";

import { useSession } from "./features/auth/useSession.js";
import { parseAuthEntryUrl, stripAuthEntryQueryAndHash } from "./features/auth/authEntryUrl.js";
import { AcceptInvitationPage } from "./features/auth/AcceptInvitationPage.jsx";
import { LoginPage } from "./features/auth/LoginPage.jsx";
import { CheckoutPage } from "./pages/CheckoutPage.jsx";
import { OAuthConsentPage } from "./pages/OAuthConsentPage.jsx";
import { ConsultantCheckoutPage } from "./pages/ConsultantCheckoutPage.jsx";
import { AccessPage } from "./pages/AccessPage.jsx";
import { AccessNotice } from "./features/subscription/AccessNotice.jsx";
import { SignupChoicePage } from "./pages/SignupChoicePage.jsx";
import { PasswordResetPage } from "./features/auth/PasswordResetPage.jsx";
import { validateResetToken, isAuthenticated as hasStoredToken } from "../api/auth";
import { ErrorBoundary } from "./features/auth/ErrorBoundary.jsx";

import { ConversationalOnboarding } from "./features/onboarding/conversational";
import { toLegacyOnboardingData } from "./features/onboarding/conversational/legacyOnboardingData.js";
import { submitConversationalOnboarding } from "./features/onboarding/submitConversationalOnboarding.js";
import { useFirstStepsLiveStatus } from "./features/onboarding/useFirstStepsLiveStatus.js";
import {
  buildImmediateRecurringPreview,
} from "./features/onboarding/onboardingValueUtils.js";

import { DashboardPage as DashboardPageView } from "./pages/DashboardPage.jsx";
import { RitmoPage as RitmoPageView } from "./pages/RitmoPage.jsx";
import { TransacoesPage as TransacoesPageView } from "./pages/TransacoesPage.jsx";
import { RecorrenciasPage as RecorrenciasPageView } from "./pages/RecorrenciasPage.jsx";
import { ConfiguracoesPage } from "./pages/ConfiguracoesPage.jsx";
import { OrcamentosPage } from "./pages/OrcamentosPage.jsx";
import { RelatoriosPage } from "./pages/RelatoriosPage.jsx";
import { SimulacaoPage as SimulacaoPageView } from "./pages/SimulacaoPage.jsx";
import { CardsEntryPage } from "./pages/CardsEntryPage.jsx";
import { StatementReconciliationPage } from "./pages/StatementReconciliationPage.jsx";
import { fillsAvailableHeight } from "./routing/statementImportRoute.js";
import { mainScrollStyle } from "./layouts/mainScroll.js";
import { StatementImportUndoPage } from "./pages/StatementImportUndoPage.jsx";
import { CardInvoiceReconciliationPage } from "./pages/CardInvoiceReconciliationPage.jsx";
import { CardInvoiceUndoPage } from "./pages/CardInvoiceUndoPage.jsx";
import { DebtsPage } from "./pages/DebtsPage.jsx";
import { DebtDetailPage } from "./pages/DebtDetailPage.jsx";
import { InvestmentsPage } from "./pages/InvestmentsPage.jsx";
import { InvestmentDetailPage } from "./pages/InvestmentDetailPage.jsx";
import { IdleDeclarationPage } from "./pages/IdleDeclarationPage.jsx";
import { PortfolioCheckPage } from "./pages/PortfolioCheckPage.jsx";
import { AccountDetailPage } from "./pages/AccountDetailPage.jsx";
import { CardHomePage } from "./features/cardHome/CardHomePage.jsx";
import { CardDetailPage } from "./features/cardDetail/CardDetailPage.jsx";
import { AccountsPage } from "./pages/AccountsPage.jsx";
import { PlanningHub } from "./features/planning/PlanningHub.jsx";

import { acceptOrganizationInvitation } from "./data/invitationAdapter.js";
import { buildEditRecurringPreConfig } from "./features/novaTransacao/buildEditRecurringPreConfig.js";
import {
  buildEditBaselineFromUi,
  buildRefundLinkedTxFromUi,
  isUuidString,
  mapApiTransactionToUi,
  modalPaymentKeyFromTransactionUi,
  transactionDateIsoFromBrDisplay,
  transactionUiValAbsForEdit,
} from "./data/transactionsAdapter.js";
import { SIM_CENARIOS_INIT } from "./data/simulationMockData.js";
import { getTransaction } from "../api/transactions";

import { NovaTransacaoModal } from "./features/novaTransacao/NovaTransacaoModal.jsx";
import { useTransactionModalController } from "./features/novaTransacao/useTransactionModalController.js";

import { accountRouteParams, debtRouteParams, finclaMainOutletRemountKey, firstPathSegment, investmentRouteParams, isAuthRouteSegment } from "./routing/appSegments.js";
import { consultantAreaDecision, personalAreaDecision } from "./features/consultant/consultantAccess.js";
import { useFinclaDocumentTitle } from "./routing/useFinclaDocumentTitle.js";
import { FC, FC_MODAL } from "./routing/searchContract.js";
import { FinclaPageContext } from "./routing/finclaPageContext.jsx";
import { useNavTo } from "./routing/useNavTo.js";
import { ConnectionErrorScreen } from "./features/auth/ConnectionErrorScreen.jsx";
import { useAuthRedirects } from "./routing/useAuthRedirects.js";
import { statementReconciliationPath } from "./routing/statementImportRoute.js";
import { cardTabFromPathname } from "./routing/cardNav.js";
import { cardInvoiceReconciliationPath } from "./routing/cardInvoiceImportRoute.js";

import { resolveDataMode } from "./dataMode.js";
import { nextDuplicateLabel } from "./features/transactions/duplicateLabel.js";
import { ensureCurrencyRegistry } from "./money/useCurrencyRegistry.js";
import { ActiveOrganizationProvider } from "./time/ActiveOrganizationProvider.jsx";
import { onboardingWarningsText } from "./features/timezone/onboarding/onboardingWarningsText.js";
import { TimezoneQuestion } from "./features/timezone/question/TimezoneQuestion.jsx";
import { userTodayYmd } from "./time/useUserToday.js";
import { initialOnboardingZone } from "./features/timezone/onboarding/onboardingTimezone.js";
import { deviceTimezone } from "./time/timezoneCatalog.js";
import { ClientViewContext } from "./features/clientView/clientViewContext.js";
import { ClientViewBand, ClientViewPending, bandHeightVar, bandOverlap } from "./features/clientView/ClientViewBand.jsx";
import { useClientViewState } from "./features/clientView/useClientViewState.js";
import { useScopedState } from "./features/clientView/useScopedState.js";
import { canReconcile, isConsultantPath } from "./features/clientView/viewedAccount.js";

/* ─── APP ────────────────────────────────────────────────── */

/** Na visão do cliente não existe "semente" do onboarding (ela é da conta pessoal). */
const NO_SEEDS = [];

const NO_PAGES = Object.freeze({});

/** Para onde "/" levou da última vez (a casca da Visão Geral não aparece para quem cai na área do consultor). */
function readLastHome() {
  try { return window.localStorage.getItem("fincla_last_home"); } catch { return null; }
}

export default function App() {
  const session = useSession();
  const mockDataEnabled = import.meta.env.VITE_ENABLE_UI_MOCKS === "true";
  const navigate = useNavigate();
  const { pathname, searchStr, calDay } = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname,
      searchStr: s.location.searchStr ?? "",
      calDay: s.location.search?.[FC.CAL_DAY] ?? null,
    }),
  });
  useFinclaDocumentTitle(pathname);
  // A conta EM EXIBIÇÃO (a do cliente escolhido nesta aba, senão a pessoal): a única fonte de organização, papel e
  // renda para as telas, o drawer de lançamento e os primeiros passos.
  const account = useClientViewState({ session, pathname, navigate });
  useClearDebtNoticeOnOrganizationChange(account.organizationId);
  const { isClientView, scopeKey } = account;
  /** Cliente escolhido e ainda não aberto (ou com erro, ou sem acesso): nada grava. */
  const writeBlocked = isClientView && account.status !== "ready";
  const viewedClientRef = useRef(null);
  viewedClientRef.current = session.viewedClient ?? null;
  useEffect(() => {
    // Na visão do cliente a "casa" pessoal não muda (voltar ao painel do consultor já é ter saído dela).
    if (viewedClientRef.current && !isConsultantPath(pathname)) return;
    // Só vale a tela que o app de fato mostrou: durante o carregamento ou o onboarding a rota ainda não é a "casa" de ninguém.
    if (session.isBootstrapping || !session.isAuthenticated || session.onboardingRequired) return;
    try {
      if (pathname.startsWith("/dashboard")) window.localStorage.setItem("fincla_last_home", "dashboard");
      else if (pathname.startsWith("/consultant")) window.localStorage.setItem("fincla_last_home", "consultant");
    } catch { /* sem storage */ }
  }, [pathname, session.isBootstrapping, session.isAuthenticated, session.onboardingRequired]);
  // Só volta ao topo quando a tela muda: caminhos com a mesma chave de remontagem (ex.: /debts ↔ /debts/new/quick)
  // mantêm a tela montada e, com ela, a posição de rolagem.
  const previousPathRef = useRef(null);
  useLayoutEffect(() => {
    const previous = previousPathRef.current;
    previousPathRef.current = pathname;
    if (previous !== null && finclaMainOutletRemountKey(previous) === finclaMainOutletRemountKey(pathname)) return;
    document.querySelector("[data-fincla-main-scroll]")?.scrollTo?.(0, 0);
  }, [pathname]);
  const activeSegment = useMemo(() => {
    const seg = firstPathSegment(pathname);
    return isAuthRouteSegment(seg) ? seg : "";
  }, [pathname]);

  // shared simulation state — empty by default (API-driven); mock only when VITE_ENABLE_UI_MOCKS
  // Presos à conta em exibição: cenários montados para um cliente não aparecem em outra conta.
  const [cenarios,   setCenarios]  = useScopedState(scopeKey, mockDataEnabled ? SIM_CENARIOS_INIT : []);
  const [cenarioId,  setCenarioId] = useScopedState(scopeKey, mockDataEnabled ? SIM_CENARIOS_INIT[0].id : null);
  const [panelOpen,          setPanelOpen]          = useState(false);
  /** Legado: botão fixo (Sliders, canto superior direito) que alterna `StatePanelV4`. `true` para reexibir na UI. */
  const showLegacyStatePanelFloatButton = false;
  const [requestedDataMode,  setRequestedDataMode]  = useState("live"); // "live" | "mock" | "empty"
  const [showOnboarding,     setShowOnboarding]     = useState(false);
  const [onboardingData,     setOnboardingData]      = useState(null);
  const [onboardingSubmitting, setOnboardingSubmitting] = useState(false);
  const [onboardingError, setOnboardingError] = useState("");
  const [extraRecs,         setExtraRecs]          = useState([]); // recorrências semeadas pelo onboarding
  const shownExtraRecs = isClientView ? NO_SEEDS : extraRecs;
  // Synthetic transactions derived from seeded recorrências (shown in Transações when empty)
  const extraTx = shownExtraRecs.map((r, i) => ({
    id: `onb-tx-${i+1}`,
    desc: r.desc,
    cat: r.cat,
    val: r.tipo === "receita" ? +r.val : -r.val,
    date: `${String(r.dia).padStart(2,"0")}/04`,
    icon: r.icone || "💼",
    method: r.metodo || "Pix",
    rec: true,
    status: "agendado",
    valorTipo: r.valorTipo,
  }));
  const [checklistDismissed, setChecklistDismissed]  = useState(false);
  // Etapas opcionais do onboarding que não gravaram (cartão, categorias,
  // convites). O onboarding não trava mais por causa delas — mas o usuário
  // precisa saber o que ficou de fora para refazer dentro do app.
  const [onboardingWarnings, setOnboardingWarnings]  = useState([]);
  const [checklistProbeVersion, setChecklistProbeVersion] = useState(0);
  const [mounted, setMounted]     = useState(false);
  const [day, setDay]             = useState(11);
  const [budgetPct, setBudgetPct] = useState(38);
  const [freePct, setFreePct]     = useState(45);
  const [isMobile, setIsMobile]   = useState(() => window.innerWidth < 768);

  /* A tela é dona do próprio scroll? Só Transações no mobile, por enquanto.
     O `padding-bottom` de 40 também sai: ele existe para dar respiro ao fim de
     uma página que rola, e numa tela autocontida vira uma faixa morta. */
  const selfScrollingScreen = isMobile && activeSegment === "transactions";
  // A tela inicial do Conciliar extrato no computador ocupa a altura que sobra (área de soltar grande).
  const fillsHeight = !selfScrollingScreen && fillsAvailableHeight(pathname, isMobile);

  // Celular (final-topo-celular): topo nativo + barra de baixo. As telas pedem seleção e "⋯" pelo contexto.
  const chrome = useMobileChromeStore();
  const [mainEl, setMainEl] = useState(null);
  const topConfig = useMemo(() => mobileTopConfig(pathname), [pathname]);
  const mobileTop = isMobile ? mobileTopMode(topConfig) : null;
  const goTo = useCallback((target) => navigate(target.search ? { to: target.to, search: target.search } : { to: target.to }), [navigate]);
  const topResolved = useMemo(() => resolveMobileTop(topConfig, chrome.top, goTo), [topConfig, chrome.top, goTo]);
  // O deslizar da borda e o "‹" do topo levam ao MESMO destino: o do voltar que a tela registrou (ou o da rota).
  useEdgeSwipeBack(() => topResolved.back?.run?.(), isMobile && topConfig.kind === "inner");

  const [transactionsListVersion, setTransactionsListVersion] = useState(0);
  const bumpTransactionsList = useCallback(() => {
    setTransactionsListVersion((n) => n + 1);
  }, []);

  useEffect(() => {
    setChecklistProbeVersion((v) => v + 1);
  }, [transactionsListVersion]);

  // Revalida o checklist «primeiros passos» quando o utilizador volta ao separador.
  // Não usar `window` `focus`: ao clicar na app após o DevTools (ou outro painel do browser)
  // o evento dispara e refaz GETs de transactions/budgets/goals sem necessidade.
  useEffect(() => {
    let wasHidden = document.visibilityState === "hidden";
    const onVisibility = () => {
      const hidden = document.visibilityState === "hidden";
      if (wasHidden && !hidden) {
        setChecklistProbeVersion((v) => v + 1);
      }
      wasHidden = hidden;
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // O registro de moedas, assim que existe sessão.
  //
  // Carregado no arranque e não sob demanda porque quem formata dinheiro não é só
  // componente: adapters e seletores de dado chamam `formatMoney` em função pura,
  // sem lugar para um hook. Enquanto ele não chega, `currencyInfo` responde pelo
  // `Intl` — a tela nunca fica sem desenhar um valor por causa de uma requisição.
  useEffect(() => {
    if (!session.user) return;
    ensureCurrencyRegistry();
  }, [session.user]);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 80);
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", onResize);
    return () => { clearTimeout(t); window.removeEventListener("resize", onResize); };
  }, []);

  const moodKey  = useMemo(() => calcMood(day, budgetPct, freePct), [day, budgetPct, freePct]);
  const stateCtrl= { day, budgetPct, freePct, mounted, isMobile };
  /** A organização PESSOAL (semeia os dados do onboarding); `null` na visão do cliente. */
  const personalOrganization = isClientView ? null : account.organization;
  const shownOnboardingData = isClientView ? null : onboardingData;
  // Trocar a moeda base muda tudo que é lido nela: a organização da sessão (renda
  // declarada, moeda) e todo saldo/resumo/painel que refaz a busca pelo token.
  const refreshSessionAccess = session.refreshAccess;
  const onBaseCurrencyChanged = useCallback(() => {
    void refreshSessionAccess();
    bumpTransactionsList();
  }, [refreshSessionAccess, bumpTransactionsList]);
  const dataMode = resolveDataMode(requestedDataMode, mockDataEnabled);

  const firstStepsLive = useFirstStepsLiveStatus({
    organizationId: account.organizationId,
    enabled: session.isAuthenticated && dataMode === "live" && !isClientView,
    refreshToken: checklistProbeVersion,
  });
  const completedTx = firstStepsLive.completedTx;
  const completedBudget = firstStepsLive.completedBudget;

  useEffect(() => {
    if (!session.isAuthenticated) {
      setShowOnboarding(false);
    }
  }, [session.isAuthenticated]);

  useAuthRedirects({ session, pathname, searchStr, showOnboarding });

  useEffect(() => {
    const subscription = session.user?.subscription;
    const locked = session.isAuthenticated && subscription?.gateway_provider !== "sponsored" &&
      (subscription?.is_entitled === false || (subscription?.status === "pending_payment" && subscription?.is_entitled !== true));
    if (locked && !["/access", "/checkout", "/consultant-checkout"].includes(pathname)) {
      navigate({ to: "/access", replace: true });
    }
    if (locked && subscription?.status === "past_due" && ["/checkout", "/consultant-checkout"].includes(pathname)) {
      navigate({ to: "/access", replace: true });
    }
  }, [session.isAuthenticated, session.user?.subscription, pathname, navigate]);

  // Área do Consultor: usuário autenticado sem perfil de consultor é mandado de volta ao app.
  useEffect(() => {
    if (session.isAuthenticated && consultantAreaDecision(pathname, session.user) === "redirect") {
      navigate({ to: "/", replace: true });
    }
  }, [session.isAuthenticated, session.user, pathname, navigate]);

  // "Minha conta" existe? A sessão já descartou os vínculos de consultor (orgs de
  // cliente), então qualquer org que sobrou é do próprio usuário.
  const hasPersonalArea = session.organizations.length > 0;

  // Consultor sem conta pessoal que abre uma tela do app pessoal (link antigo,
  // favorito) volta para o painel dele — nunca para a org de um cliente.
  useEffect(() => {
    if (!session.isAuthenticated || session.isBootstrapping) return;
    if (personalAreaDecision(pathname, session.user, hasPersonalArea, isClientView) === "leave") {
      navigate({ to: "/consultant", replace: true });
    }
  }, [session.isAuthenticated, session.isBootstrapping, session.user, hasPersonalArea, isClientView, pathname, navigate]);

  useEffect(() => {
    if (!personalOrganization) return;

    setOnboardingData((current) => ({
      ...(current ?? {}),
      orgNome: current?.orgNome ?? personalOrganization.name,
      orgTipo: current?.orgTipo ?? personalOrganization.org_type ?? "personal",
      membros: current?.membros ?? [],
    }));
  }, [personalOrganization]);

  const {
    txModalOpen,
    novaRecorrenciaModal,
    modalPreConfig,
    setModalPreConfig,
    openTxModal,
    closeTxModal,
  } = useTransactionModalController({
    session,
    organizationId: account.organizationId,
    scopeKey,
    accountPending: writeBlocked,
    pathname,
    showOnboarding,
    dataMode,
    mockDataEnabled,
  });

  const navTo = useNavTo({
    session,
    setCenarioId,
    onSignOutReset: useCallback(() => {
      setShowOnboarding(false);
      setOnboardingData(null);
      setExtraRecs([]);
      setRequestedDataMode("live");
    }, []),
  });

  // Calendário v2: estado vive na URL. "Nova transação" herda o dia selecionado
  // (lido de `fc_cal_d`); a edição é navegada pelo próprio calendário (overlay).
  const onNewTransaction = useCallback(
    (dateIso) => {
      if (dateIso) setModalPreConfig({ dateIso });
      openTxModal();
    },
    [openTxModal, setModalPreConfig],
  );
  /** Visão Geral: "Registrar receita" pede `{ tipo: "receita" }`; sem argumento, abre como sempre. */
  const openNewTxFromDashboard = useCallback(
    (pre) => {
      if (pre?.tipo === "receita") setModalPreConfig({ tipo: "receita" });
      openTxModal();
    },
    [openTxModal, setModalPreConfig],
  );
  /* Transações filtradas em UMA conta (#268): "+ Transação" nasce nessa conta. A
     página avisa o recorte; o resto do app segue abrindo o lançamento na padrão. */
  const [txAccountScope, setTxAccountScope] = useScopedState(scopeKey, null);
  const openNewTxFromTransactions = useCallback(() => {
    if (txAccountScope) setModalPreConfig({ accountId: txAccountScope });
    openTxModal();
  }, [txAccountScope, openTxModal, setModalPreConfig]);

  /* Minhas Contas e detalhe da conta (T2): "+ Nova transação" nasce na conta escolhida (o modal já lê `preConfig.accountId`). */
  const openNewTxInAccount = useCallback((accountId) => {
    setModalPreConfig(accountId ? { accountId } : null);
    openTxModal();
  }, [openTxModal, setModalPreConfig]);

  /* O aviso "Estorno lançado" é da tela do cartão que está montada (ela tem o aviso com Desfazer): ela se registra aqui. Sem tela de cartão, ninguém escuta. */
  const refundListener = useRef(null);
  const registerRefundListener = useCallback((fn) => { refundListener.current = fn; return () => { if (refundListener.current === fn) refundListener.current = null; }; }, []);
  // Só vale o estorno pedido PELAS TELAS DE CARTÃO e ainda não fechado: o "+ Nova transação" do topo e o estorno de conta não avisam.
  const cardRefundRequested = useRef(false);
  const onRefundCreated = useCallback((created) => {
    if (!cardRefundRequested.current || created?.credit_card_id == null) return undefined;
    cardRefundRequested.current = false;
    return refundListener.current?.(created);
  }, []);
  // O pedido morre com o modal, por QUALQUER caminho de fechar (botão, Esc, voltar do navegador pela URL).
  useEffect(() => { if (!txModalOpen) cardRefundRequested.current = false; }, [txModalOpen]);

  const onNewCardItem = (cartaoId, opts = {}) => {
    const id = String(cartaoId);
    setModalPreConfig((p) => ({
      ...(p || {}),
      tipo: "despesa",
      method: "credito",
      cartaoId: id,
      // "Lançar compra parcelada" (Compromissos > Parcelas · 0): o lançamento já abre em modo parcelado.
      ...(opts?.parcelado ? { modalidade: "parcelado" } : {}),
    }));
    openTxModal(isUuidString(id) ? { [FC.CARD]: id } : {});
  };

  /** "Lançar estorno" do menu do cartão (MN.01): o painel oficial de Nova transação já como estorno neste cartão, sem compra ligada (D103). */
  const onNewCardRefund = (cartaoId) => {
    cardRefundRequested.current = true;
    const id = String(cartaoId);
    // Do zero: a pré-configuração anterior (ex.: o estorno de uma compra deixado aberto) não pode vazar para cá.
    setModalPreConfig({
      tipo: "despesa",
      isEstorno: true,
      method: "credito",
      cartaoId: id,
    });
    openTxModal({ [FC.MODAL]: FC_MODAL.NEW_REFUND, ...(isUuidString(id) ? { [FC.CARD]: id } : {}) });
  };

  /** "Lançar estorno" das telas do cartão: o painel oficial de Nova transação, já como estorno ligado à compra. Recebe o que o `CardActionsHost` entrega: `{ card, transaction }`. */
  const onRefundCardItem = (args) => {
    const refund = refundOfPurchase(args);
    if (!refund) return;
    cardRefundRequested.current = true;
    setModalPreConfig(refund.preConfig);
    openTxModal({ [FC.MODAL]: FC_MODAL.NEW_REFUND, [FC.TX]: String(refund.id) });
  };

  /** O que toda tela de cartão recebe do `App`: a conta, o aviso de lista velha e os atalhos que abrem a Nova transação. */
  const cardScreenProps = {
    isMobile, dataMode, organizationId: account.organizationId, transactionsRefreshToken: transactionsListVersion,
    onNewItem: onNewCardItem, onNewCardRefund, onRefund: onRefundCardItem, registerRefundListener, onTransactionsInvalidate: bumpTransactionsList,
    // Conciliar fatura reescreve os livros da organização: só o dono e o consultor dela operam (a API recusa os demais).
    onReconcileInvoice: canReconcile(account.role) ? (cardPublicId) => navigate({ to: cardInvoiceReconciliationPath(cardPublicId) }) : null,
  };

  const pages = {
    dashboard:    <DashboardPageView onNav={navTo} stateCtrl={stateCtrl} dataMode={dataMode} onboardingData={shownOnboardingData} extraRecs={shownExtraRecs} onNewTx={openNewTxFromDashboard} organizationId={account.organizationId} sessionSettled={!session.isBootstrapping && !writeBlocked} clientView={isClientView ? { firstName: account.clientFirstName } : null} transactionsRefreshToken={transactionsListVersion} />,
    rhythm: <RitmoPageView
      onNav={navTo}
      isMobile={isMobile}
      dataMode={dataMode}
      organizationId={account.organizationId}
      onNewTx={() => openTxModal()}
      transactionsRefreshToken={transactionsListVersion}
    />,
    transactions: <TransacoesPageView
      onNav={navTo}
      isMobile={isMobile}
      dataMode={dataMode}
      organizationId={account.organizationId}
      transactionsRefreshToken={transactionsListVersion}
      onTransactionsInvalidate={bumpTransactionsList}
      extraTx={extraTx}
      onNewTx={openNewTxFromTransactions}
      onAccountScopeChange={setTxAccountScope}
      onReconcileStatement={canReconcile(account.role) ? (accountId, importId) => navigate({ to: statementReconciliationPath(accountId, importId) }) : null}
      onEditTx={(tx) => {
        flushSync(() => setModalPreConfig(buildTxModalPreConfig(tx)));
        openTxModal({ [FC.TX]: String(tx.id) });
        // A lista só traz o estorno; sem buscar a compra original, o card
        // "Estornando a compra" nasce vazio.
        if (tx.type === "refund" && tx.refundOfTransactionId != null && dataMode === "live" && account.organizationId) {
          getTransaction(tx.refundOfTransactionId, account.organizationId)
            .then((originalRaw) => {
              const originalUi = mapApiTransactionToUi(originalRaw);
              setModalPreConfig((p) => ({
                ...(p || {}),
                refundLinkedTx: buildRefundLinkedTxFromUi(originalUi),
              }));
            })
            .catch(() => {});
        }
      }}
      /**
       * Duplicar: o MESMO pré-preenchimento da edição, menos a identidade.
       *
       * Sem tirar `editingTransactionId` e `editBaseline` o modal salvaria por
       * cima da transação original em vez de criar uma nova — o oposto do que
       * o botão promete. A data vai para hoje porque duplicar quase sempre é
       * "de novo, agora", não "de novo, na data antiga"; quem quiser a data
       * original ainda pode trocá-la antes de salvar.
       */
      onDuplicateTx={(tx) => {
        // `categoryTagIsActive` também sai: a cópia é um lançamento NOVO e precisa de uma categoria ativa (nada de herdar a apagada).
        const { editingTransactionId, editBaseline, dateIso, categoryTagIsActive, purchaseDateEdit, dueDateLabel, ...base } =
          buildTxModalPreConfig(tx);
        flushSync(() =>
          setModalPreConfig({
            ...base,
            // `Uber` → `Uber (1)` → `Uber (2)`: sem isso a lista fica com duas
            // linhas de nome idêntico e mesma data, e nada distingue a cópia
            // do original. O nome vem pré-preenchido e editável — quem quiser
            // outro nome troca antes de salvar.
            desc: nextDuplicateLabel(base.desc),
            dateIso: userTodayYmd({ now: new Date(), userTimezone: session.user?.timezone ?? null, organizationTimezone: activeOrganizationSeed?.timezone ?? null }),
          }),
        );
        openTxModal();
      }}
    />,
    recurring: <RecorrenciasPageView onNav={navTo} cenarios={cenarios} isMobile={isMobile} dataMode={dataMode} extraRecs={shownExtraRecs} organizationId={account.organizationId} recurringRefreshToken={transactionsListVersion} onNovaRec={(tipo) => {
      if (tipo) setModalPreConfig({ novaRecorrencia: true, tipo });
      openTxModal({ [FC.MODAL]: FC_MODAL.NEW_RECURRING });
    }} onEditar={(rec) => {
              setModalPreConfig(buildEditRecurringPreConfig(rec));
              openTxModal();
            }} />,
    // Dentro do cartão: UMA moldura para as três abas (rota-pai `cards/$cardId`); a aba aberta vem do caminho,
    // então trocar de aba não remonta a moldura.
    cardDetail: <CardsEntryPage dataMode={dataMode} organizationId={account.organizationId}>{(scope) => <CardDetailPage tab={cardTabFromPathname(pathname)} {...cardScreenProps} {...scope} />}</CardsEntryPage>,
    // Sem organização o `CardsEntryPage` troca o cliente de API: `mock` = cartões de exemplo, `empty`/`live` = vazio (N44).
    cards:      <CardsEntryPage dataMode={dataMode} organizationId={account.organizationId}>{(scope) => <CardHomePage {...cardScreenProps} {...scope} />}</CardsEntryPage>,
    budgets:   <OrcamentosPage onNav={navTo} isMobile={isMobile} dataMode={dataMode} organizationId={account.organizationId} transactionsRefreshToken={transactionsListVersion} />,
    accounts:     <AccountsPage isMobile={isMobile} dataMode={dataMode} organizationId={account.organizationId} transactionsRefreshToken={transactionsListVersion} onNewTransaction={openNewTxInAccount} onOpenAccountTransactions={(accountId) => navTo("transactions", { accountId })}
      // Conciliar extrato reescreve os livros da organização: só o dono e o consultor dela operam (a API recusa os demais).
      onImportStatement={canReconcile(account.role) ? (accountId) => navigate({ to: statementReconciliationPath(accountId) }) : null}
      onContinueReconciliation={canReconcile(account.role) ? (accountId, importId) => navigate({ to: statementReconciliationPath(accountId, importId) }) : null} />,
    statementReconciliation: <StatementReconciliationPage isMobile={isMobile} organizationId={account.organizationId}
      onOpenAccountTransactions={(accountId, period) => { bumpTransactionsList(); navTo("transactions", { accountId, txFrom: period?.from, txTo: period?.to }); }} />,
    cardInvoiceReconciliation: <CardInvoiceReconciliationPage isMobile={isMobile} organizationId={account.organizationId} onConcluded={bumpTransactionsList} />,
    cardInvoiceUndo: <CardInvoiceUndoPage isMobile={isMobile} organizationId={account.organizationId} onUndone={bumpTransactionsList} />,
    statementImportUndo: <StatementImportUndoPage isMobile={isMobile} organizationId={account.organizationId}
      onUndone={bumpTransactionsList}
      onOpenAccountTransactions={(accountId) => { bumpTransactionsList(); navTo("transactions", { accountId }); }} />,
    planning:     <PlanningHub organizationId={account.organizationId} dataMode={dataMode} isMobile={isMobile} navTo={navTo} user={session.user} initialMetas={dataMode==="empty" ? [] : undefined} simulation={{ cenarios, setCenarios, cenarioId, setCenarioId }} onNewTransaction={onNewTransaction} transactionsRefreshToken={transactionsListVersion} />,
    profile:        <ConfiguracoesPage onNav={navTo} isMobile={isMobile} onboardingData={shownOnboardingData} dataMode={dataMode} organizationId={account.organizationId} currentUser={session.user}
      membershipRole={account.role} onBaseCurrencyChanged={onBaseCurrencyChanged} />,
    reports:   <RelatoriosPage onNav={(dest)=>{ if(dest==="_nova_transacao") openTxModal(); else navTo(dest); }} isMobile={isMobile} dataMode={dataMode} extraRecs={shownExtraRecs} organizationId={account.organizationId} transactionsRefreshToken={transactionsListVersion} />,
    // Dívidas (U3): id e modo vêm do caminho; `DebtsPage` mantém a lista montada em `/debts` ↔ `/debts/new/$mode`.
    debts:      <DebtsPage isMobile={isMobile} organizationId={account.organizationId} createMode={debtRouteParams(pathname).mode} />,
    debtDetail: <DebtDetailPage isMobile={isMobile} organizationId={account.organizationId} debtId={debtRouteParams(pathname).debtId} />,
    // Carteira (SPEC-telas A7): esqueletos; id, modo e conta vêm do caminho. `InvestmentsPage` mantém a lista montada em `/investments` ↔ `/investments/new/$mode`.
    investments:      <InvestmentsPage isMobile={isMobile} organizationId={account.organizationId} createMode={investmentRouteParams(pathname).mode} />,
    portfolioCheck:   <PortfolioCheckPage isMobile={isMobile} organizationId={account.organizationId} />,
    idleDeclaration:  <IdleDeclarationPage isMobile={isMobile} organizationId={account.organizationId} accountId={investmentRouteParams(pathname).accountId} />,
    investmentDetail: <InvestmentDetailPage isMobile={isMobile} organizationId={account.organizationId} positionId={investmentRouteParams(pathname).positionId} />,
    accountDetail:    <AccountDetailPage isMobile={isMobile} organizationId={account.organizationId} accountId={accountRouteParams(pathname).accountId} onNewTransaction={openNewTxInAccount} />,
    simulation:    <SimulacaoPageView cenarios={cenarios} setCenarios={setCenarios} cenarioId={cenarioId} setCenarioId={setCenarioId} isMobile={isMobile} organizationId={account.organizationId} dataMode={dataMode} />,
  };

  // A organização ativa completa (F-H0): a da conta em exibição, como a sessão (`my-organizations`) ou a visão do cliente a tem.
  const activeOrganizationSeed = account.organizationId
    ? (session.organizations?.find((item) => item.organization?.id === account.organizationId)?.organization ?? account.organization ?? null)
    : null;

  /** A API interna da visão do cliente (`useClientView()`), na casca de carga, no app pessoal e no painel do consultor. */
  const provideClientView = (screen) => (
    <ClientViewContext.Provider value={account}>
      <ActiveOrganizationProvider organizationId={account.organizationId ?? null} initialOrganization={activeOrganizationSeed} user={session.user} onUserChange={session.updateUser}>
        {screen}
      </ActiveOrganizationProvider>
    </ClientViewContext.Provider>
  );

  if (session.connectionError) return <ConnectionErrorScreen onRetry={session.bootstrap} />;

  if (session.isAuthenticated && session.user?.subscription?.gateway_provider === "sponsored" && (session.user.subscription.is_entitled === false || pathname === "/checkout")) return <SponsoredAccessPage session={session} />;

  if (pathname === "/signup") return <SignupChoicePage />;
  if (session.isAuthenticated && pathname === "/access") return <AccessPage session={session} />;
  if (session.isAuthenticated && session.user?.subscription?.status === "past_due" && ["/checkout", "/consultant-checkout"].includes(pathname)) return <AccessPage session={session} />;
  if (pathname === "/consultant-checkout") return <ConsultantCheckoutPage session={session} />;
  if (pathname === "/checkout") return <CheckoutPage search={searchStr} session={session} />;

  // Visão Geral: a casca do app com o esqueleto da página no lugar da tela de sessão (só esta rota).
  if (session.isBootstrapping && shouldShowBootShell({ pathname, hasToken: hasStoredToken(), lastHome: readLastHome() })) return provideClientView(<DashboardBootShell isMobile={isMobile} />);

  if (session.isBootstrapping) return (
    <>
      <AnimStyles/>
      {/* `safe center`: centraliza quando cabe e cai para o topo quando não
          cabe. Com `center` puro, o que passa da borda superior fica em
          coordenada negativa e nunca é alcançável — `scrollTop` não vai abaixo
          de zero, e agora não há mais scroll de documento para salvar. */}
      <div className="fincla-scroll" style={{ ...G, height:"100%", overflowY:"auto", display:"flex", alignItems:"safe center", justifyContent:"center", background:T.bg, padding:24 }}>
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:16, padding:"28px 24px", minWidth:320, textAlign:"center", boxShadow:T.sm }}>
          <img src="/logo.png" alt="Fincla" width={32} height={32} style={{ objectFit:"contain", display:"block", margin:"0 auto 14px" }} />
          <div style={{ ...S, fontSize:28, color:T.ink, marginBottom:10 }}>
            Carregando sua sessão
          </div>
          <div style={{ ...G, fontSize:13, color:T.inkMid, lineHeight:1.65 }}>
            Buscando usuario, organizacao ativa e estado inicial do app.
          </div>
        </div>
      </div>
    </>
  );

  if (session.isAuthenticated && ((session.user?.subscription?.status === "pending_payment" && session.user?.subscription?.is_entitled !== true) || session.user?.subscription?.is_entitled === false)) return <AccessPage session={session} />;

  if (session.isAuthenticated && (session.onboardingRequired || showOnboarding)) return (
    <ConversationalOnboarding
      isMobile={isMobile}
      ownerName={[session.user?.first_name, session.user?.last_name].filter(Boolean).join(" ")}
      isSubmitting={onboardingSubmitting}
      errorMessage={onboardingError}
      onComplete={async (data) => {
        setOnboardingError("");
        setOnboardingSubmitting(true);
        try {
          const onboardingResult = await submitConversationalOnboarding(data);
          const legacyData = toLegacyOnboardingData(data, onboardingResult.organization?.name);
          setOnboardingData(legacyData);
          session.completeOnboarding(onboardingResult);
          setOnboardingWarnings(onboardingResult.warnings ?? []);
          setShowOnboarding(false);
          setChecklistDismissed(false);
          setRequestedDataMode("live");
          setCenarios([]);
          setCenarioId(null);
          const recurringPreview = buildImmediateRecurringPreview(
            legacyData,
            userTodayYmd({ now: new Date(), userTimezone: initialOnboardingZone(data?.timezone ?? deviceTimezone()) }),
          );

          setExtraRecs(recurringPreview ? [recurringPreview] : []);

          navigate({ to: "/dashboard", replace: true });

          // Convite enviado em segundo plano, só depois da configuração salva; falha vira aviso, nunca trava o onboarding.
          onboardingResult.invites?.then((result) => {
            if (!result.ok) {
              setOnboardingWarnings((current) => [...current, `Não foi possível enviar o convite para ${result.emails.join(", ")}. Tente de novo em Perfil › Membros.`]);
            }
          });
        } catch (error) {
          setOnboardingError(
            error instanceof Error ? error.message : "Não foi possível concluir o onboarding.",
          );
        } finally {
          setOnboardingSubmitting(false);
        }
      }}
    />
  );

  // Consentimento do conector MCP: página de passagem, sem shell. Deslogado cai no login abaixo e volta com `req`.
  if (session.isAuthenticated && pathname === "/oauth/consent") {
    return <OAuthConsentPage req={new URLSearchParams(searchStr).get("req") || ""} session={session} />;
  }

  if (!session.isAuthenticated) {
    const entry = parseAuthEntryUrl();
    if (entry.kind === "invite" && entry.token) {
      return (
        <AcceptInvitationPage
          token={entry.token}
          onAccept={acceptOrganizationInvitation}
          onComplete={() => {
            stripAuthEntryQueryAndHash();
            window.location.reload();
          }}
        />
      );
    }
    if (entry.kind === "reset" && entry.token) {
      return (
        <PasswordResetPage
          token={entry.token}
          onValidateToken={validateResetToken}
          onResetPassword={session.resetPasswordWithToken}
          onRequestNewLink={session.requestPasswordReset}
          onComplete={() => {
            stripAuthEntryQueryAndHash();
            window.location.reload();
          }}
        />
      );
    }
    return (
      <LoginPage
        onLogin={session.signIn}
        initialError={session.error}
        onRequestPasswordReset={session.requestPasswordReset}
        showDemoAccessHint={mockDataEnabled}
      />
    );
  }

  // Área do Consultor: shell próprio (sem a sidebar/topbar do app do cliente).
  const consultantDecision = consultantAreaDecision(pathname, session.user);
  if (consultantDecision === "redirect") return null; // o efeito acima redireciona p/ "/"
  if (consultantDecision === "allow") {
    // Sem `pages`: o roteador mantém a tela ANTERIOR montada por alguns quadros depois de a rota mudar. Saindo da visão do
    // cliente, ela seria desenhada aqui com a conta que sobrou (a pessoal) — e as telas do consultor não usam `pages`.
    return provideClientView(
      <>
        <AnimStyles/>
        <FinclaPageContext.Provider value={{ pages: NO_PAGES, user: session.user, hasPersonalArea }}>
          <Outlet />
        </FinclaPageContext.Provider>
      </>
    );
  }

  // Consultor sem conta pessoal numa tela do app pessoal: o efeito acima o manda
  // para /consultant; não desenhar o shell pessoal (sem org) nesse meio-tempo.
  if (personalAreaDecision(pathname, session.user, hasPersonalArea, isClientView) === "leave") return null;
  // O Perfil nunca é desenhado com a conta do cliente (a visão está saindo para o perfil do consultor).
  if (isClientView && activeSegment === "profile") return null;

  // Sem o cliente aberto não há página: só a Visão Geral tem esqueleto enquanto ele carrega.
  const showPage = !writeBlocked || (account.status === "loading" && activeSegment === "dashboard");
  // Outra conta em exibição = telas e drawer novos: nada do estado (nem resposta atrasada) da anterior sobrevive.
  const outletKey = isClientView ? `${scopeKey}|${finclaMainOutletRemountKey(pathname)}` : finclaMainOutletRemountKey(pathname);

  return provideClientView(
    <>
    <AnimStyles/>
    <FinclaPageContext.Provider value={{ pages, user: session.user, hasPersonalArea }}>
    <MobileChromeContext.Provider value={chrome.api}>
    {/* Shell: ocupa exatamente a viewport e não rola — quem rola é a região
        de conteúdo abaixo. Reset, scrollbars e inputs vivem em `app-shell.css`. */}
    <div style={{ ...G, display:"flex", flexDirection:"column", height:"100dvh", background:T.bg, overflow:"hidden", ...bandHeightVar(isClientView && !isMobile) }}>
    <ClientViewBand isMobile={isMobile} />
    <div style={{ display:"flex", flex:1, minHeight:0, overflow:"hidden" }}>
      {isMobile ? null : <Sidebar page={activeSegment} onNav={navTo} user={session.user} hasPersonalArea={hasPersonalArea} />}
      <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden", position:"relative", ...bandOverlap(isClientView && isMobile) }}>
        {isMobile ? (
          <MobileTopBar config={topResolved} scrollEl={chrome.scroller ?? mainEl} menuActions={chrome.menu} selection={chrome.selection} />
        ) : (
          <Topbar
            onNew={() => (activeSegment === "transactions" && txAccountScope ? openNewTxFromTransactions() : onNewTransaction(calDay))}
            newDisabled={writeBlocked}
            onNav={navTo}
            page={activeSegment}
            user={session.user}
          />
        )}


        {/* Legado: toggle flutuante do painel de estado — desligado na UI; ver `showLegacyStatePanelFloatButton` */}
        {showLegacyStatePanelFloatButton && activeSegment === "dashboard" && !isMobile && (
          <button onClick={() => setPanelOpen(p => !p)} style={{ position:"fixed", top:68, right:16, zIndex:201, width:32, height:32, borderRadius:8, border:`1px solid ${T.border}`, background:panelOpen?T.ink:T.surface, display:"flex", alignItems:"center", justifyContent:"center", cursor:"pointer", transition:"all 0.2s", boxShadow:T.sm }}>
            <SlidersHorizontal size={13} color={panelOpen?"#fff":T.inkMid} />
          </button>
        )}

        {!isMobile && <StatePanelV4 open={panelOpen} day={day} setDay={setDay} budgetPct={budgetPct} setBudgetPct={setBudgetPct} freePct={freePct} setFreePct={setFreePct} moodKey={moodKey} onStartOnboarding={() => { setPanelOpen(false); setShowOnboarding(true); }} dataMode={dataMode} allowDataModeToggle={mockDataEnabled} onSetDataMode={(mode) => { setRequestedDataMode(mode); if (mode === 'empty') { setCenarios([]); setCenarioId(null); } else { setCenarios(SIM_CENARIOS_INIT); setCenarioId(SIM_CENARIOS_INIT[0].id); } }} />}

        {/* Transações no mobile é a única tela AUTOCONTIDA: a lista é longa por
            natureza, e deixar a página inteira rolar tirava da vista a barra de
            comando e o botão de filtros justamente enquanto se procura algo.
            Aqui o shell para de rolar e a própria lista assume o scroll — o
            que também dá ao `position:sticky` do cabeçalho um scrollport que
            de fato rola. As demais telas seguem com o scroll do shell. */}
        <div
          data-fincla-main-scroll
          ref={setMainEl}
          className={selfScrollingScreen ? undefined : "fincla-scroll"}
          style={mainScrollStyle({ selfScrolling: selfScrollingScreen, fillsHeight, isMobile, mobileTop })}>
          {/* O aviso é da assinatura do consultor: dentro do painel do cliente só confunde. */}
          {isClientView ? null : <AccessNotice user={session.user} />}
          {!isClientView && activeSegment === "dashboard" && onboardingWarnings.length > 0 && (
            <div style={{ display:"flex", alignItems:"flex-start", gap:10, background:T.amberLight, border:`1px solid ${T.amberBorder}`, borderRadius:11, padding:"12px 14px", marginBottom:14 }}>
              <span style={{ color:T.amber, flexShrink:0, lineHeight:1.5 }}>⚠</span>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ ...G, fontSize:13, fontWeight:700, color:T.ink, marginBottom:3 }}>
                  Sua conta está pronta, mas nem tudo foi salvo
                </div>
                <div style={{ ...G, fontSize:12, color:T.inkMid, lineHeight:1.6 }}>
                  {onboardingWarningsText(onboardingWarnings)}
                </div>
              </div>
              <button onClick={() => setOnboardingWarnings([])}
                style={{ ...G, background:"none", border:"none", cursor:"pointer", color:T.inkLight, fontSize:16, lineHeight:1, padding:2, flexShrink:0 }}
                aria-label="Dispensar aviso">✕</button>
            </div>
          )}
          {isClientView ? null : (
            <FirstStepsSlot organizationId={account.organizationId} activeSegment={activeSegment} onboardingData={onboardingData} dismissed={checklistDismissed} probe={firstStepsLive}>
              <MiniChecklist
                onboardingData={onboardingData}
                completedTx={completedTx}
                completedBudget={completedBudget}
                onDismiss={() => setChecklistDismissed(true)}
                onNav={(dest) => { if (dest === "_nova_transacao") { openTxModal(); } else { navTo(dest); } }}
              />
            </FirstStepsSlot>
          )}
          {showPage ? (
            <ErrorBoundary key={outletKey}><BootAwarePageEnter key={outletKey} fill={selfScrollingScreen} fillMin={fillsHeight}><Outlet /></BootAwarePageEnter></ErrorBoundary>
          ) : (
            <ClientViewPending />
          )}
        </div>
        {isMobile ? (
          <BottomTabBar
            page={activeSegment}
            onNav={navTo}
            onNew={() => (activeSegment === "transactions" && txAccountScope ? openNewTxFromTransactions() : onNewTransaction(calDay))}
            newDisabled={writeBlocked}
            user={session.user}
            hasPersonalArea={hasPersonalArea}
            selectionActions={chrome.selection?.actions}
          />
        ) : null}
      </div>
      <NovaTransacaoModal key={scopeKey} open={txModalOpen} onClose={closeTxModal} onTransactionSaved={bumpTransactionsList} onRefundCreated={onRefundCreated} novaRecorrencia={novaRecorrenciaModal} preConfig={modalPreConfig} isMobile={isMobile} organizationId={account.organizationId} dataMode={dataMode} />
    </div>
    </div>
    <TimezoneQuestion userId={session.user?.id ?? null} organizationId={account.organizationId ?? null} role={account.role} isClientView={isClientView}
      sessionReady={session.isAuthenticated && !session.isBootstrapping} onboardingRequired={Boolean(session.onboardingRequired)} pathname={pathname} isMobile={isMobile} />
    </MobileChromeContext.Provider>
    </FinclaPageContext.Provider>
    </>
  );
}
