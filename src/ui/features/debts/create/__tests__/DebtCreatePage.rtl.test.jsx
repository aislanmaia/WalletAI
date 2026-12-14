// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { DebtCreatePage } from "../../../../pages/DebtCreatePage.jsx";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { fixtures, installCreateHttp, ok } from "./createHarness.js";
import { DebtsPage } from "../../../../pages/DebtsPage.jsx";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); clearDebtNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const next = () => fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
const typeInto = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("aviso depois de cadastrar (desktop: a lista fica atrás da janela)", () => {
  it("“{nome} cadastrado” + Desfazer sobrevive à troca para o detalhe (HIGH 1)", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/debts$/, reply: () => ok(fixtures.list) }] });
    function Shell() {
      const [path, setPath] = React.useState("/debts/new/quick");
      if (path !== "/debts/new/quick") return <div>detail {path}</div>;
      return <DebtCreatePage isMobile={false} organizationId="org-1" mode="quick" navigate={setPath} />;
    }
    render(<Shell />);
    fireEvent.click(screen.getByRole("radio", { name: /^Empréstimo/ })); next(); next(); next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
    typeInto("Valor da parcela", "612,40"); typeInto("Quantas faltam", "13"); typeInto("Próximo vencimento", "05/01/2027"); next();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    await screen.findByRole("heading", { name: "Confere?" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await screen.findByText(/^detail/);
    await new Promise((r) => setTimeout(r, 200));
    expect(screen.getByText("Empréstimo pessoal cadastrado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("no computador, alternar createMode (null -> quick -> complete -> null) mantém a lista montada e faz 1 só GET /debts", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/debts$/, reply: () => ok(fixtures.list) }] });
    const { rerender } = render(<DebtsPage isMobile={false} organizationId="org-1" createMode={null} />);
    await screen.findByText("Apartamento");
    const listRoot = document.querySelector('[data-page="debts"]');
    expect(listRoot).toBeTruthy();
    expect(http.count(/^\/debts$/)).toBe(1);

    rerender(<DebtsPage isMobile={false} organizationId="org-1" createMode="quick" />);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(document.querySelector('[data-page="debts"]')).toBe(listRoot);
    expect(http.count(/^\/debts$/)).toBe(1);

    rerender(<DebtsPage isMobile={false} organizationId="org-1" createMode="complete" />);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(document.querySelector('[data-page="debts"]')).toBe(listRoot);
    expect(http.count(/^\/debts$/)).toBe(1);

    rerender(<DebtsPage isMobile={false} organizationId="org-1" createMode={null} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector('[data-page="debts"]')).toBe(listRoot);
    expect(http.count(/^\/debts$/)).toBe(1);
  });
});
