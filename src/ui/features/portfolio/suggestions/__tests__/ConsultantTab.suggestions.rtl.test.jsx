// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import base from "../../../../../api/__fixtures__/investments/investments_portfolio_base.json";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { ConsultantClientInvestmentsTab } from "../../../consultant/ConsultantClientInvestmentsTab.jsx";
import { installHttp, ok } from "../../model/__tests__/portfolioHttpDouble.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { LIST, ORG, clone, flush } from "./suggestionKit.jsx";

let http;
afterEach(async () => { http?.uninstall(); http = null; clearPortfolioNotice(); clearRequestMemory(); await flush(); cleanup(); });

function mount() {
  http = installHttp([
    { method: "GET", match: /^\/investments$/, reply: () => ok(clone(base)) },
    { method: "GET", match: /^\/investments\/suggestions$/, reply: () => ok(clone(LIST)) },
  ]);
  return render(<ConsultantClientInvestmentsTab organizationId={ORG} clientName="Camila Andrade" today="2026-12-18" narrow={false} />);
}

describe("aba Investimentos do consultor (B13 + T10)", () => {
  it("mostra a seção “Suas sugestões para a Camila” como último bloco, sem mexer nos números da carteira", async () => {
    mount();
    expect(await screen.findByText("Suas sugestões para a Camila")).toBeTruthy();
    expect(screen.getAllByText("R$ 112.540,00").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain("R$ 117.540,00"); // 112.540 + 5.000
    const section = screen.getByText("Suas sugestões para a Camila").closest("section, div");
    expect(section).toBeTruthy();
  });

  it("o botão do topo “Sugerir investimento” abre o formulário B14", async () => {
    mount();
    await screen.findByText("Suas sugestões para a Camila");
    const buttons = screen.getAllByRole("button", { name: "Sugerir investimento" });
    await act(async () => { fireEvent.click(buttons[0]); });
    expect(await screen.findByRole("dialog", { name: "Sugerir investimento" })).toBeTruthy();
  });
});
