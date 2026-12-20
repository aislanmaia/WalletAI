// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CheckValueDialog } from "../../portfolio/shared/CheckValueDialog.jsx";
import { PastFlowAnswerDialog } from "../../portfolio/shared/PastFlowAnswerDialog.jsx";
import { ACCOUNT_ID, BRUNO, CAMILA, CARD_ID, CATEGORY_ID, PERSONAL, createFakeServer, openApp, setWidth, viewing } from "./appClientViewHarness.jsx";
import { render } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeReach } from "./writeReach.js";
import { ClientViewContext } from "../clientViewContext.js";
import { ConfirmActionInline, ConfirmActionModal } from "../../transactions/ConfirmAction.jsx";
import { BulkMoveDialog } from "../../transactions/bulkMove/BulkMoveDialog.jsx";
import { CategorizeDialog } from "../../cardTransactions/LedgerDialogs.jsx";
import { MoveInstallmentDialog } from "../../cardDetail/actions/MoveInstallmentDialog.jsx";
import { AssistantDrawer } from "../../cardTransactions/LedgerPanels.jsx";
import { ContributionModal } from "../../goals/ContributionModal.jsx";
import { AdjustBudgetDialog } from "../../dashboard/AdjustBudgetDialog.jsx";
import { NotesDialog } from "../../cardHub/NotesDialog.jsx";
import { EditCardDialog } from "../../cardHub/EditCardDialog.jsx";
import { CreateCardDialog } from "../../cardHub/CreateCardDialog.jsx";
import { PayControls } from "../../invoiceDashboard/PayControls.jsx";
import { ActionShell } from "../../debts/actions/actionsCommon.jsx";
import { CreateShell } from "../../debts/create/CreateShell.jsx";
import { DialogFrame } from "../../portfolio/shared/CheckValueDialog.jsx";
import { viewedClientStore } from "../viewedClientStore.js";
import { WRITERS as CARD_ACTIONS_WRITERS } from "./writeSurfaces/cardActions.js";
import { WRITERS as CARD_ARCHIVE_WRITERS } from "./writeSurfaces/cardArchive.js";
import { WRITERS as CARD_COMMITMENTS_WRITERS } from "./writeSurfaces/cardCommitments.js";
import { WRITERS as CARD_DETAIL_WRITERS } from "./writeSurfaces/cardDetail.js";
import { WRITERS as CARD_HOME_WRITERS } from "./writeSurfaces/cardHome.js";
import { WRITERS as CARD_TRANSACTIONS_WRITERS } from "./writeSurfaces/cardTransactions.js";
import { WRITERS as DEBTS_WRITERS } from "./writeSurfaces/debts.js";
import { WRITERS as PERSONAL_SETTINGS_WRITERS } from "./writeSurfaces/personalSettings.js";
import { WRITERS as PORTFOLIO_WRITERS } from "./writeSurfaces/portfolio.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * R11 acceptance: every place where a consultant SAVES inside a client's panel shows whose account it changes
 * (`ClientAccountStrip`), and what that surface saves leaves with the client's organization.
 * The app is the real one (router, session, pages, API client); only the network is faked.
 */
const NAME = "Camila Duarte";
const ENTRY = `Lançando na conta de ${NAME}`;
const CHANGE = `Alterando a conta de ${NAME}`;

let server;
beforeEach(() => {
  answers.length = 0;
  // jsdom has no ResizeObserver (a screen that measures itself needs one to exist).
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  window.localStorage.clear();
  window.sessionStorage.clear();
  viewedClientStore.clear();
  setWidth(1280);
  server = createFakeServer();
});
afterEach(cleanup);

const idle = (ms = 200) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
const writes = () => server.requests.filter((r) => r.method !== "GET" && !["/financial-impact/simulate", "/budgets/preview-transaction"].includes(r.url));
const strip = () => screen.getByTestId("client-account-strip");

const money = (amount) => ({ amount: String(amount), currency: "BRL" });
const account = (id, name) => ({ id, name, account_type: "checking", initial_balance: money(0), is_active: true, include_in_total: true, currency: "BRL", institution: null, color: null, icon_key: null });
const IMPORT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ACCOUNT = "77777777-7777-4777-8777-777777777777";
/** Stacks answers over the harness's defaults: the first handler that answers wins. */
const answers = [];
const answer = (handler) => {
  answers.push(handler);
  server.override = (r) => { for (const fn of answers) { const out = fn(r); if (out) return out; } return undefined; };
};
const CAT_TYPE = "tt-categoria";
function withCatalog() {
  answer((r) => {
    if (r.method === "GET" && r.url === "/tag-types") return { data: { tag_types: [{ id: CAT_TYPE, name: "categoria" }, { id: "tt-detalhe", name: "detalhe" }] } };
    if (r.method === "GET" && r.url === "/tags") {
      const detail = r.params?.tag_type === "detalhe";
      return { data: { tags: detail ? [] : [{ id: CATEGORY_ID, name: "Alimentação", label: "Alimentação", tag_type: { id: CAT_TYPE, name: "categoria" }, parent_category_tag_id: null, allowed_transaction_types: ["expense"] }] } };
    }
    if (r.method === "POST" && r.url === "/tags") return { status: 201, data: { id: "99999999-9999-4999-8999-999999999999", name: "Pets" } };
    return undefined;
  });
}
/** The preview both undo screens read before anything is undone. */
function withUndoPreview() {
  answer((r) => (r.method === "GET" && r.url.endsWith("/undo-preview")
    ? { data: { import_id: IMPORT_ID, can_undo: true, refusal: null, summary: { to_delete: 0, edited_after: 0, already_deleted: 0, to_restore: 0, restored_transactions: 0, recreated_transactions: 0, restored_invoices: 0 }, transactions_to_delete: [], to_restore: [] } }
    : undefined));
}
function withAccounts() {
  const rows = [account(ACCOUNT_ID, "Itaú"), account(OTHER_ACCOUNT, "Nubank")];
  answer((r) => {
    if (r.url === "/balances") return { data: { total: money(100), accounts: rows.map((a) => ({ account_id: a.id, name: a.name, account_type: a.account_type, balance: money(100), initial_balance: money(0), include_in_total: true, is_active: true })) } };
    if (r.url === "/accounts/overview") return { data: { today: "2026-12-15", timezone: "America/Sao_Paulo", available: { account_count: rows.length, change: null, total: { by_currency: [{ currency: "BRL", amount: "200.00" }], consolidation: { target_currency: "BRL", rates: [], unavailable: null }, total: money(200) } }, cash_accounts: rows.map((a) => ({ account_id: a.id, name: a.name, type: a.account_type, balance: money(100), outside_available: false, last_movement_on: null, stable: true, change: null })), changes: { cash: { month: "2026-12", items: [] }, investments: { month: "2026-11", items: [] }, new_money_not_yield: [], no_data: [], stable: [], changed_count: 0 }, invested: { account_count: 0, by_currency: [], last_month: null, total: null, without_institution: null }, investment_accounts: [] } };
    if (r.url === "/accounts" && r.method === "GET") return { data: rows };
    if (r.method === "POST" && r.url === "/accounts") return { status: 201, data: account("88888888-8888-4888-8888-888888888888", "Nova") };
    if (r.method === "DELETE" && r.url.startsWith("/accounts/")) return { data: account(ACCOUNT_ID, "Itaú") };
    return undefined;
  });
}

/**
 * Every write surface of R11, listed by hand. `open(user)` brings it to the screen (the harness has the client
 * chosen); `save(user)` does what saves it. `text` is the strip's text. The scan test below compares this list
 * with the files that call the write API, so a new write surface cannot ship without a row here.
 */
const SURFACES = [
  {
    id: "transaction-desktop", text: ENTRY, files: ["features/novaTransacao/NovaTransacaoModal.jsx"], width: 1280,
    path: "/dashboard",
    prepare: () => answer((r) => (r.method === "POST" && r.url === "/transactions" ? { status: 201, data: { id: 9, tags: [] } } : undefined)),
    open: async (user) => {
      await waitFor(() => expect(screen.getAllByRole("button", { name: /Nova transação/ })[0]).toBeEnabled());
      await user.click(screen.getAllByRole("button", { name: /Nova transação/ })[0]);
      await waitFor(() => expect(document.querySelector("textarea")).toBeTruthy());
      await idle();
    },
    save: async (user) => {
      await user.type(document.querySelector("textarea"), "Uber");
      await user.type(screen.getByPlaceholderText("0,00"), "4200");
      await user.click(screen.getByRole("button", { name: /Revisar despesa/i }));
      await user.click(await screen.findByRole("button", { name: /Confirmar despesa/i }));
    },
    expectWrite: { method: "POST", url: "/transactions" },
  },
  {
    id: "transaction-mobile", text: ENTRY, files: ["features/novaTransacao/NovaTransacaoModal.jsx"], width: 390,
    path: "/dashboard",
    prepare: () => answer((r) => (r.method === "POST" && r.url === "/transactions" ? { status: 201, data: { id: 9, tags: [] } } : undefined)),
    open: async (user) => {
      const bar = await screen.findByTestId("bottom-tab-bar");
      await waitFor(() => expect(within(bar).getByRole("button", { name: "Nova transação" })).toBeEnabled());
      await user.click(within(bar).getByRole("button", { name: "Nova transação" }));
      await waitFor(() => expect(document.querySelector("textarea") || screen.queryByPlaceholderText("0,00")).toBeTruthy());
      await idle();
    },
  },
  {
    id: "account-form", text: CHANGE, files: ["features/accounts/AccountFormModal.jsx", "features/accounts/ModalShell.jsx"], width: 1280,
    path: "/accounts", prepare: withAccounts,
    open: async (user) => { await user.click(await screen.findByRole("button", { name: /Nova conta/ })); await idle(); },
    save: async (user) => {
      await user.type(screen.getByPlaceholderText("Ex.: Conta corrente"), "Poupança");
      await user.click(screen.getByRole("button", { name: "Salvar conta" }));
    },
    expectWrite: { method: "POST", url: "/accounts" },
  },
  {
    id: "account-deactivate-confirm", text: CHANGE, files: ["features/accounts/ConfirmDialog.jsx", "features/accounts/ModalShell.jsx"], width: 1280,
    path: `/accounts/${ACCOUNT_ID}`, prepare: withAccounts,
    open: async (user) => {
      await user.click(await screen.findByRole("button", { name: "Mais ações" }));
      await user.click(await screen.findByRole("menuitem", { name: "Desativar" }));
      await idle();
    },
    save: async (user) => { await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Desativar" })); },
    expectWrite: { method: "DELETE", url: `/accounts/${ACCOUNT_ID}` },
  },
  {
    id: "account-transfer", text: CHANGE, files: ["features/accounts/TransferModal.jsx", "features/accounts/ModalShell.jsx"], width: 1280,
    path: "/accounts", prepare: withAccounts,
    open: async (user) => { await user.click(await screen.findByRole("button", { name: /Transferir/ })); await idle(); },
    save: async (user) => {
      await user.type(screen.getByLabelText("Valor"), "10,00");
      await user.click(screen.getByRole("button", { name: "Transferir" }));
    },
    expectWrite: { method: "POST", url: "/transfers" },
  },
  {
    id: "account-adjust-balance", text: CHANGE, files: ["features/accounts/AdjustBalanceModal.jsx", "features/accounts/ModalShell.jsx"], width: 1280,
    path: `/accounts/${ACCOUNT_ID}`, prepare: withAccounts,
    open: async (user) => {
      await user.click(await screen.findByRole("button", { name: "Mais ações" }));
      await user.click(await screen.findByRole("menuitem", { name: "Ajustar saldo" }));
      await idle();
    },
    save: async (user) => {
      await user.type(screen.getByLabelText("Saldo desejado"), "150,00");
      await user.type(screen.getByPlaceholderText(/conciliação com o extrato/), "Conferência");
      await user.click(within(screen.getByRole("radiogroup", { name: "Cobertura do acerto" })).getAllByRole("radio")[0]);
      await user.click(screen.getByRole("button", { name: "Aplicar ajuste" }));
    },
    expectWrite: { method: "POST", url: `/accounts/${ACCOUNT_ID}/balance-adjustments` },
  },
  {
    id: "budget-new", text: CHANGE, files: ["pages/OrcamentosPage.jsx"], width: 1280,
    path: "/planning/budgets", prepare: () => { withCatalog(); answer((r) => (r.method === "POST" && r.url === "/budgets" ? { status: 201, data: { id: "b1" } } : undefined)); },
    open: async (user) => { await user.click(await screen.findByRole("button", { name: /Novo Orçamento/ })); await idle(); },
    save: async (user) => {
      await user.click(await screen.findByRole("button", { name: "Alimentação" }));
      await user.clear(screen.getByLabelText("Limite mensal"));
      await user.type(screen.getByLabelText("Limite mensal"), "800");
      await user.click(screen.getByRole("button", { name: "Criar orçamento" }));
    },
    expectWrite: { method: "POST", url: "/budgets" },
  },
  {
    id: "budget-edit", text: CHANGE, files: ["pages/OrcamentosPage.jsx"], width: 1280,
    path: "/planning/budgets",
    prepare: () => {
      withCatalog();
      answer((r) => {
        if (r.method === "GET" && r.url === "/budgets") {
          return { data: { budgets: [{ id: "bud-1", tag_id: CATEGORY_ID, tag_name: "Alimentação", amount: "500", base_amount: "500", spent_amount: "100", currency: "BRL", period_type: "monthly", is_active: true, percentage_used: 20, remaining_amount: "400", status: "ok" }], summary: { total_budgeted: "500", total_spent: "100", total_remaining: "400", currency: "BRL", budgets_exceeded: 0, budgets_warning: 0 } } };
        }
        if (r.method === "PATCH" && r.url === "/budgets/bud-1") return { data: { id: "bud-1" } };
        return undefined;
      });
    },
    open: async (user) => { await user.click(await screen.findByRole("button", { name: "Editar limite de Alimentação" })); await idle(); },
    save: async (user) => {
      await user.clear(screen.getByLabelText("Limite mensal"));
      await user.type(screen.getByLabelText("Limite mensal"), "900");
      await user.click(screen.getByRole("button", { name: "Salvar" }));
    },
    expectWrite: { method: "PATCH", url: "/budgets/bud-1" },
  },
  {
    id: "goal-new", text: CHANGE, files: ["pages/LifeProjectsPage.jsx"], width: 1280,
    path: "/planning/goals", prepare: () => answer((r) => (r.method === "POST" && r.url === "/goals" ? { status: 201, data: { id: "g1" } } : undefined)),
    open: async (user) => { await user.click(await screen.findByRole("button", { name: /Novo projeto/ })); await idle(); },
    save: async (user) => {
      await user.type(screen.getByPlaceholderText("ex: Reserva de emergência"), "Viagem");
      await user.type(screen.getByPlaceholderText("30.000,00"), "5000");
      await user.type(screen.getByPlaceholderText("1.000,00"), "500");
      fireEvent.change(document.querySelector("input[type=month]"), { target: { value: "2027-12" } });
      await user.click(screen.getByRole("button", { name: "Criar projeto" }));
    },
    expectWrite: { method: "POST", url: "/goals" },
  },
  {
    id: "recurrence-new", text: ENTRY, files: ["features/novaTransacao/NovaTransacaoModal.jsx"], width: 1280,
    path: "/recurring",
    open: async (user) => { await user.click(await screen.findByRole("button", { name: "Nova recorrência" })); await idle(); },
  },
  {
    id: "category-new", text: CHANGE, files: ["features/settings/CategoriesTagsSettingsPanel.jsx"], width: 1280,
    path: "/planning/categories", prepare: withCatalog,
    open: async (user) => { await user.click(await screen.findByRole("button", { name: /Nova categoria/ })); await idle(); },
    save: async (user) => {
      await user.type(screen.getByLabelText("Nome da categoria"), "Pets");
      await user.click(screen.getByRole("button", { name: "Criar categoria" }));
    },
    expectWrite: { method: "POST", url: "/tags" },
  },
  {
    id: "recurrence-delete-confirm", text: CHANGE, files: ["pages/RecorrenciasPage.jsx", "features/accounts/ConfirmDialog.jsx", "features/accounts/ModalShell.jsx"], width: 1280,
    path: "/recurring",
    prepare: () => answer((r) => {
      if (r.method === "GET" && r.url === "/recurring-series") {
        return { data: { series: [{ id: "series-1", description: "Aluguel", value: "1000", value_currency: "BRL", type: "expense", is_active: true, frequency: "monthly", interval: 1, day_of_month: 5, next_occurrence: "2026-12-05", start_date: "2026-01-05", payment_method: "pix", tags: [] }], summary: { total_monthly_income: "0", total_monthly_expense: "1000", currency: "BRL", active_count: 1, paused_count: 0 } } };
      }
      if (r.method === "DELETE" && r.url === "/recurring-series/series-1") return { status: 204, data: null };
      return undefined;
    }),
    open: async (user) => {
      await user.click((await screen.findAllByText("Aluguel"))[0]);
      await user.click(await screen.findByRole("button", { name: /Excluir/ }));
      await idle();
    },
    save: async (user) => { await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Excluir" })); },
    expectWrite: { method: "DELETE", url: "/recurring-series/series-1" },
  },
  {
    id: "monthly-plan-edit", text: CHANGE, files: ["pages/PlannedVsActualPage.jsx"], width: 1280,
    path: "/planning/planned",
    prepare: () => answer((r) => {
      if (r.url.startsWith("/monthly-plans/")) {
        return { data: { year: 2026, month: 12, has_plan: true, status: "active", notes: "", planned_income: 7000, planned_expense: 4500, actual_income: 7500, actual_expense: 5230, items: [{ tag_id: CATEGORY_ID, tag_name: "Alimentação", kind: "expense", planned: 1200, actual: 1560, variance: 360, in_plan: true }] } };
      }
      return undefined;
    }),
    open: async (user) => { await user.click(await screen.findByRole("button", { name: "Editar plano" })); await idle(); },
    save: async (user) => { await user.click(screen.getByRole("button", { name: "Salvar" })); },
    expectWrite: { method: "PUT", url: "/monthly-plans/2026/12" },
  },
  {
    id: "statement-undo-page", text: CHANGE, files: ["pages/StatementImportUndoPage.jsx", "features/statementImport/ReconciliationFrame.jsx"], width: 1280,
    path: `/accounts/${ACCOUNT_ID}/reconcile/${IMPORT_ID}/undo`, prepare: () => { withAccounts(); withUndoPreview(); },
    open: async () => { await idle(400); },
  },
  {
    id: "card-invoice-undo-page", text: CHANGE, files: ["pages/CardInvoiceUndoPage.jsx", "features/statementImport/ReconciliationFrame.jsx"], width: 1280,
    path: `/cards/${CARD_ID}/reconcile/${IMPORT_ID}/undo`, prepare: withUndoPreview,
    open: async () => { await idle(400); },
  },
  {
    id: "statement-reconciliation-page", text: CHANGE, files: ["pages/StatementReconciliationPage.jsx", "features/statementImport/ReconciliationFrame.jsx"], width: 1280,
    path: `/accounts/${ACCOUNT_ID}/reconcile`, prepare: withAccounts,
    open: async () => { await idle(400); },
  },
  {
    id: "card-invoice-reconciliation-page", text: CHANGE, files: ["pages/CardInvoiceReconciliationPage.jsx", "features/statementImport/ReconciliationFrame.jsx"], width: 1280,
    path: `/cards/${CARD_ID}/reconcile`,
    open: async () => { await idle(400); },
  },
];

/** The client view as the app hands it to a screen (what `useClientView()` returns for a chosen client). */
const CLIENT_VIEW = {
  isClientView: true, status: "ready", scopeKey: CAMILA, organizationId: CAMILA, organization: null, role: "consultant",
  clientOrganizationId: CAMILA, clientName: NAME, clientFirstName: "Camila", origin: "portfolio", notice: null,
  dismissNotice() {}, enterClient() {}, leaveClient() {}, retry() {},
};
const noop = () => {};
const TX = { id: "t1", icon: "🛒", desc: "Mercado", date: "01/12", cat: "Alimentação", method: "Cartão", type: "expense", valorFormatado: "R$ 10,00", parcela: null };
const ALERT = { category: { name: "Lazer" }, budget: { limit: { amount: "500", currency: "BRL" }, spent: { amount: "100", currency: "BRL" } } };
const BUDGET = { id: "bud-1", baseAmount: 500, monthLimit: null };
const GOAL = { id: "goal-1", nome: "Viagem", atual: 100, meta: 1000, moeda: "BRL" };
const CARD = { id: "card-1", public_id: CARD_ID, brand: "Visa", description: "Cartão", last4: "1234", credit_limit: null, due_day: 10, closing_day: 3, currency: "BRL" };
const MUTATION = { pending: false, error: null };

/**
 * Surfaces that need a screen full of fixtures to reach through the app are drawn directly, inside the client
 * view context the app provides, with the client's organization in their props. `write` runs what saves them
 * when that goes through the API client (so the fake network sees the request).
 */
const COMPONENTS = [
  // The Carteira windows opened from the account detail (B4): "Conferir valor" and "Responder"; both draw the strip through `DialogFrame`.
  { id: "portfolio-check-value", text: CHANGE, files: ["features/portfolio/shared/CheckValueDialog.jsx"], node: () => <CheckValueDialog organizationId={CAMILA} accountId="acc-xp" onClose={noop} /> },
  { id: "portfolio-past-flow", text: CHANGE, files: ["features/portfolio/shared/CheckValueDialog.jsx"], node: () => <PastFlowAnswerDialog organizationId={CAMILA} mode="declaration" institutions={[]} today="2026-12-15" onClose={noop} /> },
  { id: "confirm-action-modal", text: CHANGE, files: ["features/transactions/ConfirmAction.jsx"], node: () => <ConfirmActionModal kind="delete" desc="Mercado" tx={TX} onConfirm={noop} onCancel={noop} /> },
  { id: "confirm-action-inline", text: CHANGE, files: ["features/transactions/ConfirmAction.jsx"], node: () => <ConfirmActionInline kind="settle" desc="Mercado" tx={TX} onConfirm={noop} onCancel={noop} /> },
  { id: "bulk-move-desktop", text: CHANGE, files: ["features/transactions/bulkMove/BulkMoveDialog.jsx", "features/accounts/ModalShell.jsx"], node: () => <BulkMoveDialog isMobile={false} organizationId={CAMILA} accounts={[]} transactions={[]} onClose={noop} onMoved={noop} /> },
  { id: "bulk-move-mobile", text: CHANGE, files: ["features/transactions/bulkMove/BulkMoveDialog.jsx", "components/BottomSheet.jsx"], node: () => <BulkMoveDialog isMobile organizationId={CAMILA} accounts={[]} transactions={[]} onClose={noop} onMoved={noop} /> },
  { id: "ledger-categorize", text: CHANGE, files: ["features/cardTransactions/LedgerDialogs.jsx"], node: () => <CategorizeDialog rows={[{ id: 1, type: "expense" }]} categories={[]} onSubmit={noop} onClose={noop} /> },
  { id: "ledger-move-installment", text: CHANGE, files: ["features/cardDetail/actions/MoveInstallmentDialog.jsx", "features/cardTransactions/LedgerDialogs.jsx"], node: () => <MoveInstallmentDialog rows={[]} invoiceOptions={[]} onSubmit={noop} onClose={noop} /> },
  { id: "ledger-assistant", text: CHANGE, files: ["features/cardTransactions/LedgerPanels.jsx", "features/cardTransactions/LedgerDialogs.jsx"], node: () => <AssistantDrawer insights={{ items: [], scanned: 0 }} onClose={noop} onSelect={noop} onCategorize={noop} onApply={noop} /> },
  { id: "goal-contribution", text: CHANGE, files: ["features/goals/ContributionModal.jsx"], node: () => <ContributionModal goal={GOAL} organizationId={CAMILA} live={false} onClose={noop} onSubmit={noop} /> },
  {
    id: "adjust-budget-desktop", text: CHANGE, files: ["features/dashboard/AdjustBudgetDialog.jsx"],
    node: () => <AdjustBudgetDialog alert={ALERT} budget={BUDGET} organizationId={CAMILA} asOfDate="2026-12-01" isMobile={false} onClose={noop} />,
    save: async (user) => { await user.click(screen.getByRole("button", { name: "Salvar" })); },
    expectWrite: { method: "PUT", url: "/budgets/bud-1/month-limits/2026-12" },
  },
  { id: "adjust-budget-mobile", text: CHANGE, files: ["features/dashboard/AdjustBudgetDialog.jsx", "components/BottomSheet.jsx"], mobile: true, node: () => <AdjustBudgetDialog alert={ALERT} budget={BUDGET} organizationId={CAMILA} asOfDate="2026-12-01" isMobile onClose={noop} /> },
  { id: "card-notes", text: CHANGE, files: ["features/cardHub/NotesDialog.jsx", "features/cardHub/HubDialog.jsx"], node: () => <NotesDialog initialNotes="" isMobile={false} onSave={noop} onClose={noop} /> },
  // Drawn directly: the screens that open it (the card home) are empty shells until their tickets land.
  { id: "card-add", text: CHANGE, files: ["features/creditCards/CardFormSheet.jsx"], node: () => <CreateCardDialog organizationId={CAMILA} isMobile={false} onCreate={noop} onClose={noop} /> },
  { id: "card-edit", text: CHANGE, files: ["features/cardHub/EditCardDialog.jsx", "features/cardHub/HubDialog.jsx"], node: () => <EditCardDialog card={CARD} organizationId={CAMILA} isMobile={false} onSave={noop} onCancelScheduled={noop} onClose={noop} /> },
  { id: "invoice-pay-controls", text: CHANGE, files: ["features/invoiceDashboard/PayControls.jsx"], node: () => <PayControls status="open" paidDate={null} mutation={MUTATION} onMarkPaid={noop} onUnmarkPaid={noop} now={new Date("2026-12-01T12:00:00")} /> },
  { id: "invoice-unmark-paid", text: CHANGE, files: ["features/invoiceDashboard/PayControls.jsx"], node: () => <PayControls status="paid" paidDate="2026-12-01" mutation={MUTATION} onMarkPaid={noop} onUnmarkPaid={noop} now={new Date("2026-12-01T12:00:00")} /> },
  // Every debt action window (pay, settle, prepay, archive, delete, link...) is an `ActionShell` -> `ActionDialogShell`.
  { id: "debt-action-desktop", text: CHANGE, files: ["features/debts/actions/actionsCommon.jsx", "features/cardDetail/actions/PaidEffectDialog.jsx"], node: () => <ActionShell title="Pagamento extra" isMobile={false} onClose={noop}><div /></ActionShell> },
  { id: "debt-action-mobile", text: CHANGE, files: ["features/debts/actions/actionsCommon.jsx", "components/BottomSheet.jsx"], mobile: true, node: () => <ActionShell title="Pagamento extra" isMobile onClose={noop}><div /></ActionShell> },
  // The create flows are a window on the desktop (strip). On the phone they are a page under the client band, so there is no strip to draw.
  { id: "debt-create-desktop", text: CHANGE, files: ["features/debts/create/CreateShell.jsx"], node: () => <CreateShell isMobile={false} flowLabel="Cadastro" step={1} total={3} question="Qual o nome?" onBack={noop} onClose={noop} primary={{ label: "Continuar", onClick: noop }}><div /></CreateShell> },
  // Every portfolio write window (check the value, answer a month) is a `DialogFrame`, in its three shapes.
  { id: "portfolio-dialog-desktop", text: CHANGE, files: ["features/portfolio/shared/CheckValueDialog.jsx"], node: () => <DialogFrame title="Conferir valor" isMobile={false} onClose={noop}><div /></DialogFrame> },
  { id: "portfolio-dialog-mobile-screen", text: CHANGE, files: ["features/portfolio/shared/CheckValueDialog.jsx"], mobile: true, node: () => <DialogFrame title="Conferir valor" isMobile onClose={noop}><div /></DialogFrame> },
  { id: "portfolio-dialog-mobile-sheet", text: CHANGE, files: ["features/portfolio/shared/CheckValueDialog.jsx", "components/BottomSheet.jsx"], mobile: true, node: () => <DialogFrame title="Responder outubro" isMobile mobile="sheet" onClose={noop}><div /></DialogFrame> },
];

describe("R11 — each write surface shows whose account it changes, and saves into it", () => {
  it.each(SURFACES)("$id", async (surface) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    setWidth(surface.width);
    viewing(CAMILA);
    surface.prepare?.();
    const user = userEvent.setup();
    await openApp(surface.path);
    await surface.open(user);

    const found = screen.getByTestId("client-account-strip");
    // The entry strip carries the client's avatar (initials), the others do not.
    expect(found.textContent).toBe(surface.text === ENTRY ? `CD${ENTRY}` : CHANGE);
    expect(found.dataset.kind).toBe(surface.text === ENTRY ? "entry" : "change");

    if (surface.save) {
      await surface.save(user);
      await waitFor(() => expect(writes().some((r) => r.method === surface.expectWrite.method && r.url === surface.expectWrite.url)).toBe(true));
      for (const write of writes()) {
        expect(write.text, `${write.method} ${write.url}`).toContain(CAMILA);
        expect(write.text).not.toContain(PERSONAL);
        expect(write.text).not.toContain(BRUNO);
      }
    }
  }, 60_000);

  it.each(COMPONENTS)("$id", async (surface) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    setWidth(surface.mobile ? 390 : 1280);
    const user = userEvent.setup();
    render(<ClientViewContext.Provider value={CLIENT_VIEW}>{surface.node()}</ClientViewContext.Provider>);
    await idle(50);
    expect(screen.getAllByTestId("client-account-strip")).toHaveLength(1);
    expect(strip().textContent).toBe(surface.text);
    if (surface.save) {
      await surface.save(user);
      await waitFor(() => expect(writes().some((r) => r.method === surface.expectWrite.method && r.url === surface.expectWrite.url)).toBe(true));
      for (const write of writes()) expect(write.text).toContain(CAMILA);
    }
  });

  it("outside a client's panel none of these surfaces draws the strip", async () => {
    for (const surface of COMPONENTS) {
      setWidth(surface.mobile ? 390 : 1280);
      const view = render(surface.node());
      await idle(20);
      expect(screen.queryByTestId("client-account-strip"), surface.id).toBeNull();
      view.unmount();
    }
  });
});

/* ------------------------------------------------------------------------------------------------
 * The scan. `writeReach` reads the code and lists every `.jsx` file under `src/ui` that uses a symbol that
 * can reach a write of the API, through any chain of adapters and hooks. Each one MUST appear in WRITERS
 * below, saying how it shows the strip (`strip`, proven above by opening it), why it does not need one
 * (`exempt`) or that it only reads (`readonly`). A new screen that saves through any hook and is not in
 * the table fails here.
 * ---------------------------------------------------------------------------------------------- */
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const UI = path.join(SRC, "ui");

const HIDDEN = "Perfil: the client view hides it (SPEC section 3), nobody reaches it with a client chosen";
/** The timezone question is never shown with a client chosen (F-Q4, timezoneQuestionRule.js). */
const NEVER_IN_CLIENT_VIEW = "never shown in the client view: the timezone question is off while a client is chosen (F-Q4, timezoneQuestionRule.js)";
const ONE_CLICK = "one click, covered by the top band";
/** Surfaces proven by another test file (it must contain the id). */
const PROVEN_ELSEWHERE = {};

/** Writes in ONE click, with no window or question: nowhere to put a strip (decision of R11, SPEC). */
const ONE_CLICK_ACTIONS = [
  { file: "pages/RecorrenciasPage.jsx", action: "pause / reactivate a recurrence" },
  { file: "pages/TransacoesPage.jsx", action: "undo of the settle notice" },
  { file: "features/dashboard/useOverviewAction.js", action: "Marcar como paga from the overview alert" },
  { file: "features/dashboard/InvoicesCard.jsx", action: "Marcar como paga in the invoices card" },
  { file: "features/settings/CategoriesTagsSettingsPanel.jsx", action: "delete category / delete tag / add tag in the list" },
];

const WRITERS = {
  "features/portfolio/shared/CheckValueDialog.jsx": { strip: ["portfolio-check-value"] },
  "features/portfolio/shared/PastFlowAnswerDialog.jsx": { strip: ["portfolio-past-flow"] },
  "features/dashboard/AdjustBudgetDialog.jsx": { strip: ["adjust-budget-desktop", "adjust-budget-mobile"] },
  "features/novaTransacao/NovaTransacaoModal.jsx": { strip: ["transaction-desktop", "transaction-mobile", "recurrence-new"] },
  "features/organization/baseCurrencyChange/BaseCurrencyChangeDialog.jsx": { exempt: HIDDEN },
  "features/settings/CategoriesTagsSettingsPanel.jsx": { strip: ["category-new"] },
  "features/timezone/profile/OrganizationTimezoneSetting.jsx": { exempt: HIDDEN }, // Perfil redirects the consultant to their own profile (useClientViewState.js:128-130)
  "features/timezone/question/TimezoneQuestion.jsx": { exempt: NEVER_IN_CLIENT_VIEW },
  "features/statementImport/ImportedStatements.jsx": { strip: ["statement-reconciliation-page"] },
  "features/transactions/bulkMove/BulkMoveDialog.jsx": { strip: ["bulk-move-desktop", "bulk-move-mobile"] },
  "pages/AccountsPage.jsx": { strip: ["account-form", "account-transfer"] },
  "pages/AccountDetailPage.jsx": { strip: ["account-form", "account-deactivate-confirm", "account-transfer", "account-adjust-balance"] },
  "pages/CardInvoiceReconciliationPage.jsx": { strip: ["card-invoice-reconciliation-page"] },
  "pages/CardInvoiceUndoPage.jsx": { strip: ["card-invoice-undo-page"] },
  "pages/DashboardPage.jsx": { strip: ["adjust-budget-desktop"] },
  "pages/LifeProjectsPage.jsx": { strip: ["goal-new", "goal-contribution"] },
  "pages/OrcamentosPage.jsx": { strip: ["budget-new", "budget-edit"] },
  "pages/PlannedVsActualPage.jsx": { strip: ["monthly-plan-edit"] },
  "pages/RecorrenciasPage.jsx": { strip: ["recurrence-delete-confirm"] },
  "pages/StatementImportUndoPage.jsx": { strip: ["statement-undo-page"] },
  "pages/StatementReconciliationPage.jsx": { strip: ["statement-reconciliation-page"] },
  "pages/TransacoesPage.jsx": { strip: ["confirm-action-modal", "confirm-action-inline", "bulk-move-desktop"] },
  // The card areas keep their own rows, one file per area, so parallel tickets never edit the same lines.
  ...CARD_HOME_WRITERS,
  ...CARD_DETAIL_WRITERS,
  ...CARD_ACTIONS_WRITERS,
  ...CARD_TRANSACTIONS_WRITERS,
  ...CARD_COMMITMENTS_WRITERS,
  ...CARD_ARCHIVE_WRITERS,
  // Debts and the personal/session screens also keep their rows in their own file.
  ...DEBTS_WRITERS,
  ...PERSONAL_SETTINGS_WRITERS,
  // The portfolio (Carteira) windows too.
  ...PORTFOLIO_WRITERS,
};

/** `.jsx` source without comments. */
const code = (rel) => fs.readFileSync(path.join(UI, rel), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
/** The strip is really in the JSX: drawn here, or by a shell/dialog that always draws it, or by a shell given `writes`. */
const drawsStrip = (rel) => /<(?:ClientAccountStrip|ReconciliationStrip|ModalShell|ConfirmDialog)[\s/>]/.test(code(rel))
  || /<(?:BottomSheet|SideDrawer|HubDialog|LedgerModal)\s[^<]*?\bwrites\b/.test(code(rel));
/** The shells themselves: the component that renders the strip for everybody who uses them. */
const SHELLS = ["accounts/ModalShell.jsx", "components/BottomSheet.jsx", "components/SideDrawer.jsx", "cardHub/HubDialog.jsx", "cardTransactions/LedgerDialogs.jsx", "statementImport/ReconciliationFrame.jsx"]
  .map((rel) => (rel.startsWith("components/") ? rel : `features/${rel}`));

describe("R11 — the list of surfaces is complete", () => {
  const ids = new Set([...SURFACES, ...COMPONENTS].map((surface) => surface.id));
  const reach = () => writeReach(SRC, {
    // Session, billing, profile and preferences are not the client's account (login and Perfil are out of the client view).
    apiIgnored: /^(auth|admin|checkout|subscriptions|plans|invitations|whatsappConnections|userPreferences|notifications|accessEvents|loginResilience|testFixtures|consultant|chat|financialImpact)\.ts$/,
    skipUi: (rel) => rel.startsWith("features/consultant/") || rel.startsWith("pages/consultant/"),
  });

  it("every file that can reach a write (through any hook or adapter) is in the table", () => {
    const { reachers } = reach();
    expect(reachers.length).toBeGreaterThan(15); // the discovery found the writers (not an empty scan)
    const missing = reachers.filter((file) => !(file in WRITERS));
    expect(missing, `files that can save but are in no table (give each a strip, an exempt reason or readonly): ${missing.join(", ")}`).toEqual([]);
    const stale = Object.keys(WRITERS).filter((file) => !reachers.includes(file));
    expect(stale, "table rows for files that no longer reach a write").toEqual([]);
  });

  it("the discovery follows hooks, adapters and re-exports", () => {
    const { reachers, writers } = reach();
    // RecorrenciasPage -> hook -> adapter (re-exported with `export *`) -> API.
    expect(reachers).toContain("pages/RecorrenciasPage.jsx");
    expect([...writers].some((key) => key.endsWith("useRecurringTransactionsData.js::useRecurringTransactionsData"))).toBe(true);
  });

  it("every row is well formed and every surface it names exists", () => {
    for (const [file, row] of Object.entries(WRITERS)) {
      expect(fs.existsSync(path.join(UI, file)), file).toBe(true);
      expect(Object.keys(row)).toHaveLength(1);
      if (row.strip) {
        expect(row.strip.length, file).toBeGreaterThan(0);
        for (const id of row.strip) expect(ids.has(id) || id in PROVEN_ELSEWHERE, `${file} -> ${id}`).toBe(true);
      } else {
        expect(String(row.exempt ?? row.readonly ?? "").length, `${file} needs a reason`).toBeGreaterThan(5);
      }
    }
    for (const [id, proof] of Object.entries(PROVEN_ELSEWHERE)) {
      expect(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), proof), "utf8"), `${id} in ${proof}`).toContain(id);
    }
  });

  it("the one-click actions are listed, with the reason", () => {
    for (const { file, action } of ONE_CLICK_ACTIONS) {
      expect(fs.existsSync(path.join(UI, file)), `${file} (${action})`).toBe(true);
    }
    expect(ONE_CLICK).toBe("one click, covered by the top band");
  });

  it("every listed surface really draws the strip in JSX (itself, or through a shell that does)", () => {
    for (const surface of [...SURFACES, ...COMPONENTS]) {
      expect(surface.files.some(drawsStrip), `${surface.id}: none of ${surface.files.join(", ")} draws the strip`).toBe(true);
    }
    for (const rel of SHELLS) {
      expect(/<(?:ClientAccountStrip|ReconciliationStrip)[\s/>]/.test(code(rel)), `${rel} does not render the strip`).toBe(true);
    }
    // The pages that name a strip surface of their own (not a shared dialog) draw it themselves.
    for (const [file, row] of Object.entries(WRITERS)) {
      if (!row.strip) continue;
      const own = [...SURFACES, ...COMPONENTS].filter((surface) => row.strip.includes(surface.id) && surface.files.includes(file));
      for (const surface of own) expect(drawsStrip(file), `${file} (${surface.id})`).toBe(true);
    }
  });
});
