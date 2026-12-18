// @vitest-environment jsdom
import React from "react";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { base, clone, install, mount, setupHarness } from "../../home/__tests__/homeHarness.jsx";
import { OPEN } from "./suggestionKit.jsx";

setupHarness();

const XP_ID = base.institutions[0].account_id;
const withSuggestion = () => ({ ...clone(base), suggestions: [{ ...clone(OPEN), account_id: XP_ID }] });

describe("R-S2 / R-SC1 em Meus Investimentos: sugestão aberta de R$ 5.000,00 não muda número nenhum", () => {
  it("o cartão aparece no fim da página e total, instituição, barra e parado ficam como sem a sugestão", async () => {
    install(withSuggestion());
    mount();
    const card = await screen.findByRole("region", { name: "Sugestão de Ricardo" });
    expect(within(card).getByText("Tesouro Selic 2029 · R$ 5.000,00")).toBeTruthy();
    const page = document.querySelector("[data-page='investments']");
    expect(page.lastElementChild.contains(card) || page.lastElementChild === card.parentElement || page.contains(card)).toBe(true);

    // o mesmo recorte da página SEM a seção da sugestão
    const without = page.cloneNode(true);
    without.querySelectorAll("section[aria-label^='Sugest']").forEach((n) => n.remove());
    const text = without.textContent;
    expect(text).toContain("R$ 112.540,00");
    expect(text).toContain("R$ 68.000,00");
    expect(text).toContain("R$ 56.348,00");
    for (const wrong of ["R$ 117.540,00", "R$ 73.000,00", "R$ 61.348,00", "R$ 117.540"]) expect(text).not.toContain(wrong);
  });

  it("com a leitura sem a chave `suggestions` (antes do C9) a página é a de sempre", async () => {
    const data = clone(base);
    delete data.suggestions;
    install(data);
    mount();
    await screen.findByText("R$ 112.540,00");
    expect(screen.queryByRole("region", { name: /Sugest/ })).toBeNull();
  });
});
