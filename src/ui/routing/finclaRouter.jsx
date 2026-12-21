import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  NotFoundRoute,
  redirect,
} from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import App from "../App.jsx";
import { cardTabFromPathname } from "./cardNav.js";
import { AuthenticatedPageOutlet } from "./AuthenticatedPageOutlet.jsx";
import { BillingReturnPage } from "../pages/BillingReturnPage.jsx";
import { FinclaNotFoundPage } from "./FinclaNotFoundPage.jsx";
import { FinclaAuthenticatedRouteError } from "./FinclaAuthenticatedRouteError.jsx";
import { ConsultantShell } from "../features/consultant/ConsultantShell.jsx";
import { ConsultantPainelPage } from "../pages/consultant/ConsultantPainelPage.jsx";
import { ConsultantClientsPage } from "../pages/consultant/ConsultantClientsPage.jsx";
import { ConsultantClientReportPage } from "../pages/consultant/ConsultantClientReportPage.jsx";
import { clientsSortFromSearch } from "../features/consultant/consultantClientsView.js";
import { isClientReportTab } from "../features/consultant/consultantReportTabs.js";
import { ConsultantInsightsPage } from "../pages/consultant/ConsultantInsightsPage.jsx";
import { ConsultantCopilotoPage } from "../pages/consultant/ConsultantCopilotoPage.jsx";
import { ConsultantProfilePage } from "../pages/consultant/ConsultantProfilePage.jsx";
import { ConsultantCategoryTemplatesPage } from "../pages/consultant/ConsultantCategoryTemplatesPage.jsx";
import { AUTH_ROUTE_SEGMENTS, DEBT_CREATE_MODES, INVESTMENT_CREATE_MODES, INVESTMENT_RESERVED_SEGMENTS } from "./appSegments.js";
import { isPlanningArea, DEFAULT_PLANNING_AREA } from "../features/planning/planningAreas.js";
import { finclaRootSearchSchema } from "./finclaRootSearchSchema.js";
import { requireSessionTokenBeforeLoad } from "./requireSessionTokenBeforeLoad.js";
import { isProfileSettingsTabSlug } from "./profileSettingsTabs.js";
import { isTransactionEditPathId } from "./transactionPathId.js";
import { CARD_COMMITMENTS_TAB_PATTERN, CARD_INVOICES_TAB_PATTERN, CARD_LEDGER_TAB_PATTERN, isValidInvoiceParams, isValidPublicCardId } from "./invoiceRoute.js";
import { STATEMENT_IMPORT_UNDO_ROUTE_PATTERN } from "./statementImportRoute.js";
import { CARD_INVOICE_RECONCILIATION_ROUTE_PATTERN, CARD_INVOICE_UNDO_ROUTE_PATTERN } from "./cardInvoiceImportRoute.js";

const rootRoute = createRootRoute({
  validateSearch: zodValidator(finclaRootSearchSchema),
  component: App,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: () => null,
});

const checkoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/checkout",
  validateSearch: (search) => Object.fromEntries(
    ["persona", "billing_cycle", "mode", "seats", "package_size", "installments"]
      .filter((key) => search[key] != null)
      .map((key) => [key, search[key]]),
  ),
  component: () => null,
});

const signupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/signup",
  component: () => null,
});

const accessRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/access",
  beforeLoad: requireSessionTokenBeforeLoad,
  component: () => null,
});

/** Consentimento do conector MCP: página de passagem (sem shell). O App a desenha; exige login e volta com `req`. */
const oauthConsentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/oauth/consent",
  beforeLoad: requireSessionTokenBeforeLoad,
  component: () => null,
});

const consultantCheckoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/consultant-checkout",
  component: () => null,
});

const segmentRoutes = AUTH_ROUTE_SEGMENTS.filter(
  (s) => s !== "profile" && s !== "transactions" && s !== "planning" && s !== "debts" && s !== "investments",
).map((segment) => {
  return createRoute({
    getParentRoute: () => rootRoute,
    path: segment,
    beforeLoad: requireSessionTokenBeforeLoad,
    errorComponent: FinclaAuthenticatedRouteError,
    component: function SegmentPage() {
      return <AuthenticatedPageOutlet segment={segment} />;
    },
  });
});

/** Um único componente para lista + detalhe evita remount ao abrir edição pela URL. */
function transactionsOptionalBeforeLoad(ctx) {
  requireSessionTokenBeforeLoad(ctx);
  const raw = ctx.params?.transactionId;
  if (raw == null || String(raw).trim() === "") return;
  if (!isTransactionEditPathId(String(raw))) {
    throw notFound();
  }
}

const transactionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "transactions/{-$transactionId}",
  beforeLoad: transactionsOptionalBeforeLoad,
  errorComponent: FinclaAuthenticatedRouteError,
  component: function TransactionsPage() {
    return <AuthenticatedPageOutlet segment="transactions" />;
  },
});

/**
 * Dentro de um cartão: a moldura (`CardDetailPage`) é a rota-pai `cards/$cardId` e as três abas são rotas-filhas
 * (`invoices/$year/$month`, `transactions`, `commitments`). Trocar de aba só troca o filho: a moldura continua
 * montada. `cardId` é o `public_id` (D24). Os filhos não desenham nada; a aba aberta vem do caminho.
 */
const cardDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "cards/$cardId",
  beforeLoad: (ctx) => {
    requireSessionTokenBeforeLoad(ctx);
    if (!isValidPublicCardId(ctx.params?.cardId)) throw notFound();
    // A moldura só existe com uma aba válida: sem aba (`/cards/{id}`, ou um caminho a mais como
    // `.../invoices/2026/11/transactions`) e fatura com ano/mês impossível são "não encontrado".
    const pathname = ctx.location?.pathname ?? "";
    if (!cardTabFromPathname(pathname)) throw notFound();
    const invoice = /\/invoices\/(\d+)\/(\d+)\/?$/.exec(pathname);
    if (invoice && !isValidInvoiceParams({ cardId: ctx.params.cardId, year: invoice[1], month: invoice[2] })) throw notFound();
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: function CardDetailRoute() {
    return <AuthenticatedPageOutlet segment="cardDetail" />;
  },
});

const cardInvoicesTabRoute = createRoute({
  getParentRoute: () => cardDetailRoute,
  path: CARD_INVOICES_TAB_PATTERN,
  errorComponent: FinclaAuthenticatedRouteError,
  component: () => null,
});

const cardLedgerTabRoute = createRoute({
  getParentRoute: () => cardDetailRoute,
  path: CARD_LEDGER_TAB_PATTERN,
  errorComponent: FinclaAuthenticatedRouteError,
  component: () => null,
});

const cardCommitmentsTabRoute = createRoute({
  getParentRoute: () => cardDetailRoute,
  path: CARD_COMMITMENTS_TAB_PATTERN,
  errorComponent: FinclaAuthenticatedRouteError,
  component: () => null,
});

cardDetailRoute.addChildren([cardInvoicesTabRoute, cardLedgerTabRoute, cardCommitmentsTabRoute]);

/**
 * Dívidas: `/debts` e `/debts/new/$mode` (rápido ou completo) compartilham um pai sem caminho (`debtsListLayoutRoute`)
 * para que a lista atrás da janela no computador nunca desmonte/pisque ao abrir ou fechar o cadastro pela URL.
 * `debts/new/$mode` continua vencendo `debts/$debtId`; `new` nunca é id de dívida.
 */
const debtsListLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "_debtsList",
  // Guarda de sessão primeiro. Depois, o caminho: sem isso o casamento aproximado do roteador montaria a lista em
  // `/debts/new/quick/extra`. Sem diferenciar maiúsculas, como o resto do roteador; o modo exato vale na rota filha.
  beforeLoad: (ctx) => {
    requireSessionTokenBeforeLoad(ctx);
    const p = String(ctx.location?.pathname ?? "").replace(/\/$/, "");
    if (!/^\/debts(?:\/new\/(?:quick|complete))?$/i.test(p)) throw notFound();
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: function DebtsListLayout() {
    return <AuthenticatedPageOutlet segment="debts" />;
  },
});

const debtsRoute = createRoute({
  getParentRoute: () => debtsListLayoutRoute,
  path: "debts",
  errorComponent: FinclaAuthenticatedRouteError,
  component: () => null,
});

const debtCreateRoute = createRoute({
  getParentRoute: () => debtsListLayoutRoute,
  path: "debts/new/$mode",
  beforeLoad: (ctx) => {
    if (!DEBT_CREATE_MODES.includes(ctx.params?.mode)) throw notFound();
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: () => null,
});

debtsListLayoutRoute.addChildren([debtsRoute, debtCreateRoute]);

const debtDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "debts/$debtId",
  beforeLoad: (ctx) => {
    requireSessionTokenBeforeLoad(ctx);
    const id = String(ctx.params?.debtId ?? "").trim();
    if (!id || id === "new") throw notFound();
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: function DebtDetailRoute() {
    return <AuthenticatedPageOutlet segment="debtDetail" />;
  },
});

/**
 * Carteira de Investimentos (SPEC-telas A7). `/investments` e `/investments/new/$mode` compartilham um pai sem caminho
 * (molde de Dívidas) para a lista não desmontar atrás da janela de cadastro no computador. `new`, `check` e `idle`
 * nunca são id de investimento: `investments/check` e `investments/idle/$accountId` são rotas fixas, e
 * `investments/$positionId` recusa os três.
 */
const investmentsListLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "_investmentsList",
  beforeLoad: (ctx) => {
    requireSessionTokenBeforeLoad(ctx);
    const p = String(ctx.location?.pathname ?? "").replace(/\/$/, "");
    if (!/^\/investments(?:\/new\/(?:quick|complete))?$/i.test(p)) throw notFound();
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: function InvestmentsListLayout() {
    return <AuthenticatedPageOutlet segment="investments" />;
  },
});

const investmentsRoute = createRoute({
  getParentRoute: () => investmentsListLayoutRoute,
  path: "investments",
  errorComponent: FinclaAuthenticatedRouteError,
  component: () => null,
});

const investmentCreateRoute = createRoute({
  getParentRoute: () => investmentsListLayoutRoute,
  path: "investments/new/$mode",
  beforeLoad: (ctx) => {
    if (!INVESTMENT_CREATE_MODES.includes(ctx.params?.mode)) throw notFound();
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: () => null,
});

investmentsListLayoutRoute.addChildren([investmentsRoute, investmentCreateRoute]);

const portfolioCheckRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "investments/check",
  beforeLoad: requireSessionTokenBeforeLoad,
  errorComponent: FinclaAuthenticatedRouteError,
  component: function PortfolioCheckRoute() {
    return <AuthenticatedPageOutlet segment="portfolioCheck" />;
  },
});

const idleDeclarationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "investments/idle/$accountId",
  beforeLoad: (ctx) => {
    requireSessionTokenBeforeLoad(ctx);
    if (!String(ctx.params?.accountId ?? "").trim()) throw notFound();
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: function IdleDeclarationRoute() {
    return <AuthenticatedPageOutlet segment="idleDeclaration" />;
  },
});

const investmentDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "investments/$positionId",
  beforeLoad: (ctx) => {
    requireSessionTokenBeforeLoad(ctx);
    const id = String(ctx.params?.positionId ?? "").trim();
    if (!id || INVESTMENT_RESERVED_SEGMENTS.includes(id.toLowerCase())) throw notFound();
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: function InvestmentDetailRoute() {
    return <AuthenticatedPageOutlet segment="investmentDetail" />;
  },
});

/** Detalhe da conta (B4): uma rota só para a conta corrente e a instituição. `/accounts/$accountId/reconcile…` segue nas rotas abaixo. */
const accountDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "accounts/$accountId",
  beforeLoad: (ctx) => {
    requireSessionTokenBeforeLoad(ctx);
    if (!String(ctx.params?.accountId ?? "").trim()) throw notFound();
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: function AccountDetailRoute() {
    return <AuthenticatedPageOutlet segment="accountDetail" />;
  },
});

/** Conciliar extrato da conta: envio (`/accounts/:id/reconcile`) e rascunho (`…/reconcile/:importId`). */
const statementReconciliationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "accounts/$accountId/reconcile/{-$importId}",
  beforeLoad: requireSessionTokenBeforeLoad,
  errorComponent: FinclaAuthenticatedRouteError,
  component: function StatementReconciliationRoute() {
    return <AuthenticatedPageOutlet segment="statementReconciliation" />;
  },
});

/** Conciliar fatura do cartão (fincla-api#555): envio (`/cards/:id/reconcile`) e rascunho (`…/reconcile/:importId`). */
const cardInvoiceReconciliationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: CARD_INVOICE_RECONCILIATION_ROUTE_PATTERN,
  beforeLoad: (ctx) => {
    requireSessionTokenBeforeLoad(ctx);
    if (!isValidPublicCardId(ctx.params?.cardId)) throw notFound();
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: function CardInvoiceReconciliationRoute() {
    return <AuthenticatedPageOutlet segment="cardInvoiceReconciliation" />;
  },
});

/** Desfazer uma conciliação de fatura concluída (fincla-api#556): prévia e confirmação na página. */
const cardInvoiceUndoRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: CARD_INVOICE_UNDO_ROUTE_PATTERN,
  beforeLoad: (ctx) => {
    requireSessionTokenBeforeLoad(ctx);
    if (!isValidPublicCardId(ctx.params?.cardId)) throw notFound();
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: function CardInvoiceUndoRoute() {
    return <AuthenticatedPageOutlet segment="cardInvoiceUndo" />;
  },
});

/** Desfazer uma importação concluída (fincla-api#509): prévia e confirmação na própria página. */
const statementImportUndoRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: STATEMENT_IMPORT_UNDO_ROUTE_PATTERN,
  beforeLoad: requireSessionTokenBeforeLoad,
  errorComponent: FinclaAuthenticatedRouteError,
  component: function StatementImportUndoRoute() {
    return <AuthenticatedPageOutlet segment="statementImportUndo" />;
  },
});

const profileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "profile",
  beforeLoad: requireSessionTokenBeforeLoad,
  errorComponent: FinclaAuthenticatedRouteError,
  component: () => <Outlet />,
});

const profileIndexRoute = createRoute({
  getParentRoute: () => profileRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/profile/account", replace: true });
  },
});

const profileTabRoute = createRoute({
  getParentRoute: () => profileRoute,
  path: "$tab",
  beforeLoad: ({ params }) => {
    const tab = params.tab;
    if (!isProfileSettingsTabSlug(tab)) {
      throw notFound();
    }
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: function ProfileTabPage() {
    return <AuthenticatedPageOutlet segment="profile" />;
  },
});

const profileBillingReturnRoute = createRoute({
  getParentRoute: () => profileRoute,
  path: "billing/return",
  errorComponent: FinclaAuthenticatedRouteError,
  component: BillingReturnPage,
});

profileRoute.addChildren([profileIndexRoute, profileBillingReturnRoute, profileTabRoute]);

/* ─── Hub Planejamento: /planning/$area (deep-linkável, estilo /profile/$tab) ─── */
const planningRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "planning",
  beforeLoad: requireSessionTokenBeforeLoad,
  errorComponent: FinclaAuthenticatedRouteError,
  component: () => <Outlet />,
});

const planningIndexRoute = createRoute({
  getParentRoute: () => planningRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: `/planning/${DEFAULT_PLANNING_AREA}`, replace: true });
  },
});

const planningAreaRoute = createRoute({
  getParentRoute: () => planningRoute,
  path: "$area",
  beforeLoad: ({ params }) => {
    if (!isPlanningArea(params.area)) {
      throw notFound();
    }
  },
  errorComponent: FinclaAuthenticatedRouteError,
  component: function PlanningAreaPage() {
    return <AuthenticatedPageOutlet segment="planning" />;
  },
});

planningRoute.addChildren([planningIndexRoute, planningAreaRoute]);

/**
 * Área do Consultor — shell próprio (independente do app do cliente). O acesso
 * (capacidade `multi_org_dashboard`) é decidido no `App` via `consultantAreaDecision`;
 * aqui garantimos apenas a sessão. O shell (Sidebar + Topbar, A0.3) envolve as
 * sub-rotas. `clients`/`insights`/`profile` são placeholders navegáveis criados
 * na A0.3 — o conteúdo real chega em S2/S4/S6.
 */
const consultantRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "consultant",
  beforeLoad: requireSessionTokenBeforeLoad,
  errorComponent: FinclaAuthenticatedRouteError,
  component: ConsultantShell,
});
const consultantIndexRoute = createRoute({
  getParentRoute: () => consultantRoute,
  path: "/",
  component: ConsultantPainelPage,
});
const consultantClientsRoute = createRoute({
  getParentRoute: () => consultantRoute,
  path: "clients",
  // `?sort=investments` abre a lista já ordenada ("Ver todos ›" do Painel); id desconhecido é ignorado.
  validateSearch: clientsSortFromSearch,
  component: ConsultantClientsPage,
});
/** Relatório do cliente (S3): `$id` = org do cliente. O "Abrir" da carteira leva aqui. */
const consultantClientReportRoute = createRoute({
  getParentRoute: () => consultantRoute,
  path: "clients/$id",
  // `?tab=debts` abre direto numa aba (ex.: cliente com parcela atrasada); id desconhecido é ignorado.
  validateSearch: (search) => (isClientReportTab(search?.tab) ? { tab: search.tab } : {}),
  component: ConsultantClientReportPage,
});
const consultantInsightsRoute = createRoute({
  getParentRoute: () => consultantRoute,
  path: "insights",
  component: ConsultantInsightsPage,
});
const consultantCopilotoRoute = createRoute({
  getParentRoute: () => consultantRoute,
  path: "copiloto",
  component: ConsultantCopilotoPage,
});
const consultantProfileRoute = createRoute({
  getParentRoute: () => consultantRoute,
  path: "profile",
  component: ConsultantProfilePage,
});
const consultantCategoryTemplatesRoute = createRoute({
  getParentRoute: () => consultantRoute,
  path: "category-templates",
  component: ConsultantCategoryTemplatesPage,
});
consultantRoute.addChildren([
  consultantIndexRoute,
  consultantClientsRoute,
  consultantClientReportRoute,
  consultantInsightsRoute,
  consultantCopilotoRoute,
  consultantProfileRoute,
  consultantCategoryTemplatesRoute,
]);

/** Rotas antigas → hub (back-compat de bookmarks/links). */
function planningRedirectRoute(path, area) {
  return createRoute({
    getParentRoute: () => rootRoute,
    path,
    beforeLoad: () => {
      throw redirect({ to: `/planning/${area}`, replace: true });
    },
  });
}
const goalsRedirectRoute = planningRedirectRoute("goals", "goals");
const budgetsRedirectRoute = planningRedirectRoute("budgets", "budgets");
const simulationRedirectRoute = planningRedirectRoute("simulation", "simulator");

const notFoundRoute = new NotFoundRoute({
  getParentRoute: () => rootRoute,
  component: FinclaNotFoundPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  accessRoute,
  oauthConsentRoute,
  checkoutRoute,
  signupRoute,
  consultantCheckoutRoute,
  ...segmentRoutes,
  transactionsRoute,
  cardDetailRoute,
  debtsListLayoutRoute,
  debtDetailRoute,
  investmentsListLayoutRoute,
  portfolioCheckRoute,
  idleDeclarationRoute,
  investmentDetailRoute,
  accountDetailRoute,
  statementReconciliationRoute,
  statementImportUndoRoute,
  cardInvoiceReconciliationRoute,
  cardInvoiceUndoRoute,
  profileRoute,
  planningRoute,
  consultantRoute,
  goalsRedirectRoute,
  budgetsRedirectRoute,
  simulationRedirectRoute,
  notFoundRoute,
]);

export const finclaRouter = createRouter({
  routeTree,
  defaultPreload: false,
});
