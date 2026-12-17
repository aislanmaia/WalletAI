// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { SuggestionsSection } from "../../features/portfolio/suggestions/SuggestionsSection.jsx";
import { AccountDetailPage } from "../AccountDetailPage.jsx";
import { IdleDeclarationPage } from "../IdleDeclarationPage.jsx";
import { InvestmentCreatePage } from "../InvestmentCreatePage.jsx";
import { InvestmentDetailPage } from "../InvestmentDetailPage.jsx";
import { InvestmentsPage } from "../InvestmentsPage.jsx";
import { PortfolioCheckPage } from "../PortfolioCheckPage.jsx";

afterEach(cleanup);

describe("esqueletos da Carteira: só título e área vazia (o conteúdo é dos pacotes T)", () => {
  it.each([false, true])("InvestmentsPage (isMobile=%s) mostra “Meus Investimentos” e nada mais", (isMobile) => {
    const { container } = render(<InvestmentsPage isMobile={isMobile} organizationId="o1" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Meus Investimentos");
    expect(container.querySelector("[data-page='investments']").children).toHaveLength(1);
    expect(container.querySelector("[data-page='investment-create']")).toBeNull();
  });

  it("computador: o cadastro abre por cima e a lista continua montada; celular: a tela inteira troca", () => {
    const { container, rerender } = render(<InvestmentsPage organizationId="o1" createMode="quick" />);
    expect(container.querySelector("[data-page='investments']")).not.toBeNull();
    expect(container.querySelector("[data-page='investment-create']")).toHaveAttribute("data-mode", "quick");
    rerender(<InvestmentsPage isMobile organizationId="o1" createMode="complete" />);
    expect(container.querySelector("[data-page='investments']")).toBeNull();
    expect(container.querySelector("[data-page='investment-create']")).toHaveAttribute("data-mode", "complete");
  });

  it("conferir valores: título no computador; no celular o título é da barra de cima", () => {
    const { rerender } = render(<PortfolioCheckPage organizationId="o1" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Conferir valores");
    rerender(<PortfolioCheckPage isMobile organizationId="o1" />);
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it.each([
    ["detalhe do investimento", (p) => <InvestmentDetailPage {...p} positionId="p1" />, "investment-detail", "data-position-id"],
    ["O que tem aqui?", (p) => <IdleDeclarationPage {...p} accountId="a1" />, "idle-declaration", "data-account-id"],
    ["detalhe da conta", (p) => <AccountDetailPage {...p} accountId="a1" />, "account-detail", "data-account-id"],
    ["cadastro", (p) => <InvestmentCreatePage {...p} mode="quick" />, "investment-create", "data-mode"],
  ])("%s: um título e o id da rota na página", (_n, make, page, attr) => {
    const { container } = render(make({ organizationId: "o1", isMobile: true }));
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    expect(container.querySelector(`[data-page='${page}']`)).toHaveAttribute(attr);
  });

  it("SuggestionsSection devolve null (T10 preenche)", () => {
    const { container } = render(<SuggestionsSection />);
    expect(container).toBeEmptyDOMElement();
  });
});
