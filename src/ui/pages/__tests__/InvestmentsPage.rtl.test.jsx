// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import base from "../../../api/__fixtures__/investments/investments_portfolio_base.json";
import { clearRequestMemory } from "../../features/cards/model/hooks/requestKey.js";
import { installHttp, ok } from "../../features/portfolio/model/__tests__/portfolioHttpDouble.js";
import { InvestmentsPage } from "../InvestmentsPage.jsx";

let http;
beforeEach(() => { clearRequestMemory(); http = installHttp([{ method: "GET", match: /^\/investments$/, reply: () => ok(base) }]); });
afterEach(() => { cleanup(); http.uninstall(); clearRequestMemory(); });

describe("InvestmentsPage: /investments e /investments/new/$mode (B1/B2, A7)", () => {
  it.each([false, true])("lê a carteira da organização e mostra “Meus Investimentos” (isMobile=%s)", async (isMobile) => {
    const { container } = render(<InvestmentsPage isMobile={isMobile} organizationId="o1" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Meus Investimentos");
    expect(await screen.findByText("R$ 112.540,00")).toBeTruthy();
    expect(container.querySelector("[data-page='investments']")).not.toBeNull();
    expect(container.querySelector("[data-page='investment-create']")).toBeNull();
    expect(http.calls[0].params).toEqual({ organization_id: "o1", sort: "value" });
  });

  it("computador: o cadastro abre por cima e a lista continua montada, sem ler a carteira de novo", async () => {
    const { container, rerender } = render(<InvestmentsPage organizationId="o1" />);
    await screen.findByText("R$ 112.540,00");
    rerender(<InvestmentsPage organizationId="o1" createMode="quick" />);
    expect(container.querySelector("[data-page='investments']")).not.toBeNull();
    expect(container.querySelector("[data-page='investment-create']")).toHaveAttribute("data-mode", "quick");
    expect(screen.getByText("R$ 112.540,00")).toBeTruthy();
    expect(http.count(/^\/investments$/)).toBe(1);
  });

  it("celular: a tela inteira troca entre a lista e o cadastro", async () => {
    const { container, rerender } = render(<InvestmentsPage isMobile organizationId="o1" createMode="complete" />);
    expect(container.querySelector("[data-page='investments']")).toBeNull();
    expect(container.querySelector("[data-page='investment-create']")).toHaveAttribute("data-mode", "complete");
    rerender(<InvestmentsPage isMobile organizationId="o1" />);
    expect(container.querySelector("[data-page='investments']")).not.toBeNull();
    expect(await screen.findByText("R$ 112.540,00")).toBeTruthy();
  });
});
