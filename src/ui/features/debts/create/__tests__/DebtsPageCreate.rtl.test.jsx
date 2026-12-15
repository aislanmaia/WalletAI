// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const NAVIGATE = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig()),
  useRouter: () => ROUTER,
}));
const ROUTER = vi.hoisted(() => ({ navigate: (...a) => NAVIGATE(...a), state: { location: { pathname: "/debts/new/quick", search: {} } } }));

import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { DebtsPage } from "../../../../pages/DebtsPage.jsx";
import { fixtures, installCreateHttp, ok } from "./createHarness.js";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); NAVIGATE.mockClear(); });
afterEach(() => { cleanup(); clearDebtNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const next = () => fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
const typeInto = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const withList = () => installCreateHttp({ over: [{ method: "GET", match: /^\/debts$/, reply: () => ok(fixtures.list) }] });

describe("DebtsPage com createMode (montagem real de produção)", () => {
  it("computador: a lista e a janela de cadastro aparecem juntas, e o aviso de cadastrado sai ao concluir", async () => {
    http = withList();
    render(<DebtsPage isMobile={false} organizationId="org-1" createMode="quick" />);
    await screen.findByText("Apartamento");
    expect(document.querySelector('[data-page="debts"]')).toBeTruthy();
    expect(await screen.findByRole("dialog")).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: /^Empréstimo/ })); next(); next(); next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
    typeInto("Valor da parcela", "612,40"); typeInto("Quantas faltam", "13"); typeInto("Próximo vencimento", "05/01/2027"); next();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    await screen.findByRole("heading", { name: "Confere?" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(NAVIGATE).toHaveBeenCalled());
    expect(NAVIGATE.mock.calls[0][0].to).toMatch(/^\/debts\//);
    await new Promise((r) => setTimeout(r, 200));
    expect(screen.getByText("Empréstimo pessoal cadastrado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("celular: só a página de cadastro, sem a lista atrás", async () => {
    http = withList();
    render(<DebtsPage isMobile organizationId="org-1" createMode="quick" />);
    expect(await screen.findByRole("radio", { name: /^Empréstimo/ })).toBeTruthy();
    expect(document.querySelector('[data-page="debts"]')).toBeNull();
    expect(screen.queryByText("Apartamento")).toBeNull();
    expect(http.count(/^\/debts$/)).toBe(0);
  });
});
