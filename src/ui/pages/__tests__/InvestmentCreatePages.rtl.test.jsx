// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { clearRequestMemory } from "../../features/cards/model/hooks/requestKey.js";
import { clearPortfolioNotice } from "../../features/portfolio/shared/portfolioNotice.jsx";
import { bucketPosition, installCreateHttp, institution, money, ok, positionDetail } from "../../features/portfolio/create/__tests__/harness.js";
import { IdleDeclarationPage } from "../IdleDeclarationPage.jsx";
import { InvestmentCreatePage, navigateTo } from "../InvestmentCreatePage.jsx";

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); clearPortfolioNotice(); http?.uninstall(); http = null; });

describe("navigateTo", () => {
  it("separa ?query em search e não inventa search sem query", () => {
    const router = { navigate: vi.fn() };
    navigateTo(router, "/investments/new/complete?account=acc-1");
    expect(router.navigate).toHaveBeenCalledWith({ to: "/investments/new/complete", search: { account: "acc-1" } });
    navigateTo(router, "/investments");
    expect(router.navigate).toHaveBeenLastCalledWith({ to: "/investments" });
  });
});

describe("InvestmentCreatePage", () => {
  it("mode=quick abre o cadastro rápido", async () => {
    http = installCreateHttp({});
    render(<InvestmentCreatePage organizationId="org-1" mode="quick" today="2026-12-15" navigate={vi.fn()} />);
    expect((await screen.findByRole("dialog")).textContent).toMatch(/Cadastro rápido/);
  });

  it("review #1 · mode=quick com `accountId` (?account=) abre com a instituição escolhida", async () => {
    http = installCreateHttp({});
    render(<InvestmentCreatePage organizationId="org-1" mode="quick" accountId="acc-xp" today="2026-12-15" navigate={vi.fn()} />);
    const xp = await screen.findByRole("radio", { name: /XP Investimentos/ });
    await waitFor(() => expect(xp).toHaveAttribute("aria-checked", "true"));
  });

  it("#11 · as telas de verdade levam a marca de rota (data-page) que a lista procura", async () => {
    http = installCreateHttp({});
    const { container } = render(<InvestmentCreatePage organizationId="org-1" mode="quick" today="2026-12-15" navigate={vi.fn()} />);
    await screen.findByRole("dialog");
    expect(container.querySelector("[data-page='investment-create'][data-mode='quick']")).not.toBeNull();
  });

  it("mode=complete com accountId carrega a instituição de origem", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /institutions\/acc-xp$/, reply: () => ok(institution()) }] });
    render(<InvestmentCreatePage organizationId="org-1" mode="complete" today="2026-12-15" accountId="acc-xp" navigate={vi.fn()} />);
    await waitFor(() => expect(http.calls.some((c) => /institutions\/acc-xp$/.test(c.path))).toBe(true));
  });

  it("Q-B6-2 · mode=complete com `editId` abre o modo edição do investimento (E3), não o cadastro", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /^\/investments\/positions\/pos-cdb$/, reply: () => ok(positionDetail()) }] });
    render(<InvestmentCreatePage organizationId="org-1" mode="complete" editId="pos-cdb" today="2026-12-15" navigate={vi.fn()} />);
    expect(await screen.findByDisplayValue("CDB XP 110% do CDI")).toBeInTheDocument();
    expect(screen.getByRole("dialog").textContent).toContain("Editar investimento");
    expect(http.calls.some((c) => /institution-suggestions/.test(c.path))).toBe(false);
  });

  it("mode desconhecido não renderiza fluxo", () => {
    http = installCreateHttp({});
    const { container } = render(<InvestmentCreatePage organizationId="org-1" mode="x" navigate={vi.fn()} />);
    expect(container.querySelector("[data-page='investment-create']")).not.toBeNull();
  });
});

describe("IdleDeclarationPage", () => {
  it("sem accountId não chama a API", () => {
    http = installCreateHttp({});
    render(<IdleDeclarationPage organizationId="org-1" accountId={null} navigate={vi.fn()} />);
    expect(http.calls).toHaveLength(0);
  });

  it("#11 · a página do idle leva `data-page` e `data-account-id`", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /institutions\/acc-xp$/, reply: () => ok(institution({ positions: [bucketPosition({ value: money("5000.00") })] })) }] });
    const { container } = render(<IdleDeclarationPage organizationId="org-1" accountId="acc-xp" navigate={vi.fn()} />);
    await screen.findByRole("dialog");
    expect(container.querySelector("[data-page='idle-declaration'][data-account-id='acc-xp']")).not.toBeNull();
  });

  it("com accountId abre “O que tem aqui?”", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /institutions\/acc-xp$/, reply: () => ok(institution({ positions: [bucketPosition({ value: money("5000.00") })] })) },
      { method: "POST", match: /preview$/, reply: () => ok({ available: money("5000.00"), items_total: money("0.00"), bucket_after: money("5000.00"), new_money_declared: null, exceeds: false, excess: null }) }] });
    render(<IdleDeclarationPage organizationId="org-1" accountId="acc-xp" navigate={vi.fn()} />);
    expect(await screen.findByRole("dialog", { name: /sem detalhe\?$/ })).toBeInTheDocument();
  });

  it("F36 · `amount` chega ao “Quanto” do item novo", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /institutions\/acc-xp$/, reply: () => ok(institution({ positions: [bucketPosition({ value: money("5000.00") })] })) },
      { method: "POST", match: /preview$/, reply: () => ok({ available: money("5000.00"), items_total: money("0.00"), bucket_after: money("5000.00"), new_money_declared: null, exceeds: false, excess: null }) }] });
    render(<IdleDeclarationPage organizationId="org-1" accountId="acc-xp" amount="1500.50" navigate={vi.fn()} />);
    await screen.findByRole("dialog", { name: /sem detalhe\?$/ });
    fireEvent.click(screen.getByRole("button", { name: "+ Informar outro investimento" }));
    await waitFor(() => expect(screen.getByLabelText("Quanto")).toHaveValue("1.500,50"));
  });
});
