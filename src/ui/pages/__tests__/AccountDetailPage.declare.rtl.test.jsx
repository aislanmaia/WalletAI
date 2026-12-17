/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import overviewFixture from "../../../api/__fixtures__/investments/accounts_overview.json";
import monthEndFixture from "../../../api/__fixtures__/investments/accounts_month_end_balances.json";
import monthSummaryFixture from "../../../api/__fixtures__/investments/accounts_month_summary.json";
import { clearRequestMemory } from "../../features/cards/model/hooks/requestKey.js";
import { installHttp, ok } from "../../features/portfolio/model/__tests__/portfolioHttpDouble.js";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal()),
  useRouter: () => ({ navigate, subscribe: () => () => {}, state: { location: { search: {} } } }),
}));
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());
// O modal em si tem teste próprio (TransferDone): aqui só interessa o que a página faz com `onDeclare`.
vi.mock("../../features/accounts/TransferModal.jsx", () => ({
  TransferModal: ({ onDeclare }) => <button type="button" onClick={() => onDeclare({ accountId: "<id:4>", amount: { amount: "500.00", currency: "BRL" } })}>declarar</button>,
}));

import { AccountDetailPage } from "../AccountDetailPage.jsx";

const ORG = "org-1";
const ACCOUNTS = [
  { id: "<id:3>", name: "Conta principal", type: "checking" },
  { id: "<id:4>", name: "XP Investimentos", type: "investment" },
].map((a) => ({ ...a, organization_id: ORG, currency: "BRL", is_active: true, include_in_total: a.type !== "investment", initial_balance: { amount: "0", currency: "BRL" } }));

let http;
beforeEach(() => {
  clearRequestMemory();
  http = installHttp([
    { match: /^\/accounts\/overview/, reply: () => ok(overviewFixture) },
    { match: /month-end-balances/, reply: () => ok(monthEndFixture) },
    { match: /month-summary/, reply: () => ok(monthSummaryFixture) },
    { match: /^\/transactions/, reply: () => ok({ data: [], pagination: { has_next: false, total: 0 } }) },
    { match: /^\/transfers/, reply: () => ok([]) },
    { match: /^\/accounts$/, reply: () => ok(ACCOUNTS) },
    { match: /^\/balances/, reply: () => ok({ as_of: "2026-12-15T09:00:00", total: { amount: "0", currency: "BRL" }, consolidation: { target_currency: "BRL", rates: [], unavailable: null }, accounts: ACCOUNTS.map((a) => ({ account_id: a.id, name: a.name, type: a.type, include_in_total: a.include_in_total, balance: { amount: "1.00", currency: "BRL" }, initial_balance: a.initial_balance })) }) },
    { match: /^\/statement-imports/, reply: () => ok([]) },
  ]);
});
afterEach(() => { cleanup(); http.uninstall(); navigate.mockReset(); });

describe("F36-2 · 'Dizer onde apliquei'", () => {
  it("abre o 'O que tem aqui?' com `amount` (decimal), nunca `prefillAmount`", async () => {
    render(<AccountDetailPage organizationId={ORG} accountId="<id:3>" />);
    await userEvent.click(await screen.findByRole("button", { name: "⇄ Transferir" }));
    await userEvent.click(screen.getByRole("button", { name: "declarar" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/investments/idle/%3Cid%3A4%3E", search: { amount: "500.00" } });
  });
});
