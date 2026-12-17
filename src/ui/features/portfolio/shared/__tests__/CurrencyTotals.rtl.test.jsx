// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { T } from "../../../../tokens";
import { CurrencyTotals } from "../CurrencyTotals.jsx";
import { money, rgb } from "./testKit.jsx";

afterEach(cleanup);
const text = (container) => container.textContent.replace(/\s+/g, " ").trim();

const WITH_QUOTE = {
  total: money("112540.00"),
  by_currency: [money("103100.95"), money("1741.20", "USD")],
  consolidation: { target_currency: "BRL", rates: [{ base: "USD", quote: "BRL", rate: "5.4210", quoted_on: "2026-12-15" }], unavailable: null },
};
const NO_QUOTE = { total: null, by_currency: [money("103100.95"), money("1741.20", "USD")], consolidation: { target_currency: "BRL", rates: [], unavailable: "quote_unavailable" } };
const ONE = { total: money("103100.95"), by_currency: [money("103100.95")], consolidation: { target_currency: "BRL", rates: [], unavailable: null } };

describe("CurrencyTotals (R-G2, R-I1, R-I3)", () => {
  it("com cotação: consolidado grande, uma linha por moeda, a cotação usada e o trecho estimado", () => {
    const { container } = render(<CurrencyTotals totals={WITH_QUOTE} estimatedPart={[money("1000.00")]} today="2026-12-15" />);
    expect(text(container)).toBe("Investido ⓘ R$ 112.540,00 R$ 103.100,95 + US$ 1.741,20 · US$ 1 = R$ 5,4210 em 15/12 · inclui R$ 1.000,00 estimado");
    expect(screen.getByText("estimado")).toBeInTheDocument();
  });

  it("ⓘ do total explica a soma", () => {
    render(<CurrencyTotals totals={WITH_QUOTE} />);
    fireEvent.mouseEnter(screen.getByText("ⓘ"));
    expect(screen.getByText(/Soma do último valor conferido de cada instituição/)).toBeInTheDocument();
  });

  it("sem cotação: “—” no lugar do total, linha por moeda e o motivo; nunca soma as moedas", () => {
    const { container } = render(<CurrencyTotals totals={NO_QUOTE} today="2026-12-15" />);
    expect(text(container)).toContain("— R$ 103.100,95 + US$ 1.741,20");
    expect(text(container)).toContain("Sem cotação do dólar hoje, o Fincla não soma as duas moedas.");
    expect(container.textContent).not.toContain("104.842");
    expect(container.textContent).not.toContain("112.540");
    expect(container.textContent).not.toContain("US$ 1 =");
  });

  it("uma moeda só: o consolidado é o próprio total, sem cotação na linha", () => {
    const { container } = render(<CurrencyTotals totals={ONE} today="2026-12-15" />);
    expect(text(container)).toBe("Investido ⓘ R$ 103.100,95 R$ 103.100,95");
    expect(container.textContent).not.toContain("US$ 1 =");
  });

  it("sem parte estimada o trecho “inclui” some (nunca “inclui R$ 0,00”)", () => {
    const { container } = render(<CurrencyTotals totals={WITH_QUOTE} estimatedPart={[]} today="2026-12-15" />);
    expect(container.textContent).not.toContain("inclui");
    cleanup();
    const zero = render(<CurrencyTotals totals={WITH_QUOTE} estimatedPart={[money("0.00")]} today="2026-12-15" />);
    expect(zero.container.textContent).not.toContain("inclui");
  });

  it("carteira vazia (totals null) não mostra número nenhum", () => {
    const { container } = render(<CurrencyTotals totals={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("o consolidado vem do servidor: prop `consolidated` e `quote` mandam sobre o cálculo", () => {
    const { container } = render(<CurrencyTotals totals={WITH_QUOTE} consolidated={money("1.00")} quote={null} today="2026-12-15" />);
    expect(text(container)).toContain("R$ 1,00");
    expect(container.textContent).not.toContain("US$ 1 =");
  });

  it("computador usa 36 (display) e celular 28 (metric) no valor grande; o texto é o mesmo (Q-C1)", () => {
    const desk = render(<CurrencyTotals totals={WITH_QUOTE} estimatedPart={[money("1000.00")]} today="2026-12-15" />);
    expect(screen.getByText("R$ 112.540,00").style.fontSize).toBe("36px");
    const deskText = text(desk.container);
    cleanup();
    const mob = render(<CurrencyTotals totals={WITH_QUOTE} estimatedPart={[money("1000.00")]} today="2026-12-15" isMobile />);
    expect(screen.getByText("R$ 112.540,00").style.fontSize).toBe("28px");
    expect(text(mob.container)).toBe(deskText);
  });

  it("“—” grande em `T.ink` (molde L45)", () => {
    render(<CurrencyTotals totals={NO_QUOTE} />);
    expect(screen.getByText("—").style.color).toBe(rgb(T.ink));
  });

  it("só `quote_unavailable` fala de cotação; outro motivo usa um texto neutro e verdadeiro (nunca o código cru)", () => {
    const notConverted = { ...NO_QUOTE, consolidation: { ...NO_QUOTE.consolidation, unavailable: "not_converted" } };
    const { container } = render(<CurrencyTotals totals={notConverted} today="2026-12-15" />);
    expect(text(container)).toContain("O Fincla não soma moedas diferentes aqui.");
    expect(text(container)).not.toMatch(/Sem cotação/);
    expect(text(container)).not.toContain("not_converted");
    cleanup();
    const quote = render(<CurrencyTotals totals={NO_QUOTE} today="2026-12-15" />);
    expect(text(quote.container)).toContain("Sem cotação do dólar hoje");
  });
});
