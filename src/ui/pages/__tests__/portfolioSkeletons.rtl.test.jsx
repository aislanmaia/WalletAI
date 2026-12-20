// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { SuggestionsSection } from "../../features/portfolio/suggestions/SuggestionsSection.jsx";
import { PortfolioCheckPage } from "../PortfolioCheckPage.jsx";

afterEach(cleanup);

describe("esqueletos da Carteira: só título e área vazia (o conteúdo é dos pacotes T; Meus Investimentos é do T1 e tem teste próprio)", () => {
  it("conferir valores: título no computador; no celular o título é da barra de cima", () => {
    const { rerender } = render(<PortfolioCheckPage organizationId="o1" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Conferir valores");
    rerender(<PortfolioCheckPage isMobile organizationId="o1" />);
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("SuggestionsSection devolve null (T10 preenche)", () => {
    const { container } = render(<SuggestionsSection />);
    expect(container).toBeEmptyDOMElement();
  });
});
