// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { T } from "../../../../tokens";
import { GainText, reasonCopy, reasonText } from "../GainText.jsx";
import { money, rgb } from "./testKit.jsx";

afterEach(cleanup);
const text = (container) => container.textContent.replace(/\s+/g, " ").trim();

describe("reasonCopy / reasonText (F30)", () => {
  it("tem texto para todos os códigos do contrato", () => {
    for (const code of ["FIRST_CHECK", "FIRST_VALUATION", "FLOW_ANSWER_MISSING", "NOT_CHECKED_IN_MONTH", "CHAIN_BROKEN", "NON_POSITIVE_BASE", "MISSING_COST", "GAIN_ONLY_FROM_CONVERSION", "NO_INSTITUTION_IN_CURRENCY", "NO_DECLARATION", "BUCKET_HAS_NO_RETURN"]) {
      expect(reasonCopy[code], code).toEqual(expect.any(String));
    }
  });

  it("texto exato da F30 e mês por extenso minúsculo no meio da frase", () => {
    expect(reasonText({ code: "FIRST_CHECK", params: {} })).toBe("A primeira conferência é o ponto de partida: ainda não há o que comparar.");
    expect(reasonText({ code: "FLOW_ANSWER_MISSING", params: { month: "2026-10" } })).toBe("Falta dizer se você colocou ou tirou dinheiro em outubro.");
    expect(reasonText({ code: "NOT_CHECKED_IN_MONTH", params: { month: "2026-11" } })).toBe("Novembro não foi conferido.");
  });

  it("o mês também vem de fora quando o motivo não traz", () => {
    expect(reasonText({ code: "NOT_CHECKED_IN_MONTH", params: {} }, { month: "2026-11" })).toBe("Novembro não foi conferido.");
  });

  it("sem o mês, a frase não deixa buraco: tira o “em {mês}” ou cai no texto geral", () => {
    expect(reasonText({ code: "FLOW_ANSWER_MISSING", params: {} })).toBe("Falta dizer se você colocou ou tirou dinheiro.");
    expect(reasonText({ code: "NOT_CHECKED_IN_MONTH", params: {} })).toBe("Sem dados para calcular.");
  });

  it("código sem texto (ou sem motivo): “Sem dados para calcular.”, nunca o código cru", () => {
    expect(reasonText({ code: "ALGO_NOVO", params: {} })).toBe("Sem dados para calcular.");
    expect(reasonText(null)).toBe("Sem dados para calcular.");
  });
});

describe("GainText", () => {
  it("ganho: valor com sinal e %, `greenDeep`; kpi usa 22/600 e % 16/600", () => {
    const { container } = render(<GainText amount={money("1038.03")} pct="1.05" size="kpi" />);
    expect(text(container)).toBe("+R$ 1.038,03 · 1,05%");
    const value = screen.getByText("+R$ 1.038,03");
    expect(value.style.color).toBe(rgb(T.greenDeep));
    expect(value.style.fontSize).toBe("22px");
    expect(screen.getByText("1,05%").style.fontSize).toBe("16px");
  });

  it("perda: “−” (U+2212) e `redDeep`; % negativo também com “−”", () => {
    const { container } = render(<GainText amount={money("-28.40")} pct="-1.04" size="row" />);
    expect(text(container)).toBe("−R$ 28,40 · −1,04%");
    expect(screen.getByText("−R$ 28,40").style.color).toBe(rgb(T.redDeep));
  });

  it("verbo e período: “▼ rendeu −R$ 28,40 em novembro” e “▲ rendeu +R$ 838,78 em novembro”", () => {
    const { container, rerender } = render(<GainText amount={money("-28.40")} verb="rendeu" period="em novembro" size="inline" />);
    expect(text(container)).toContain("▼ rendeu −R$ 28,40 em novembro");
    rerender(<GainText amount={money("838.78")} verb="rendeu" period="em novembro" size="inline" />);
    expect(text(container)).toContain("▲ rendeu +R$ 838,78 em novembro");
  });

  it("ganho conhecido igual a zero é “= sem mudança”, não “R$ 0,00” (R-G6)", () => {
    const { container } = render(<GainText amount={money("0.00")} pct="0.00" period="em dezembro" size="row" />);
    expect(text(container)).toBe("= sem mudança em dezembro");
    expect(screen.getByText(/sem mudança/).style.color).toBe(rgb(T.inkGhost));
  });

  it("ausência nunca vira zero: missing=text → “sem dados para calcular”; missing=dash → “—”", () => {
    const { container, rerender } = render(<GainText amount={null} pct={null} missing="text" />);
    expect(text(container)).toBe("sem dados para calcular");
    expect(container.textContent).not.toMatch(/0,00/);
    rerender(<GainText amount={null} pct={null} missing="dash" />);
    expect(text(container)).toBe("—");
    expect(screen.getByText("—").style.color).toBe(rgb(T.inkGhost));
  });

  it("ausência com motivo: ⓘ com o texto da F30 por código", () => {
    render(<GainText amount={null} pct={null} missing="text" reason={{ code: "FIRST_CHECK", params: {} }} />);
    fireEvent.mouseEnter(screen.getByText("ⓘ"));
    expect(screen.getByText("A primeira conferência é o ponto de partida: ainda não há o que comparar.")).toBeInTheDocument();
  });

  it("motivo com código desconhecido: ⓘ diz “Sem dados para calcular.”", () => {
    render(<GainText amount={null} pct={null} missing="text" reason={{ code: "NOVO_CODIGO", params: {} }} />);
    fireEvent.mouseEnter(screen.getByText("ⓘ"));
    expect(screen.getByText("Sem dados para calcular.")).toBeInTheDocument();
    expect(screen.queryByText(/NOVO_CODIGO/)).toBeNull();
  });

  it("sem motivo, sem ⓘ", () => {
    render(<GainText amount={null} pct={null} missing="text" />);
    expect(screen.queryByText("ⓘ")).toBeNull();
  });

  it("ganho conhecido e porcentagem ausente: a % sai “—” com o motivo no ⓘ (nunca 0,00%)", () => {
    const { container } = render(<GainText amount={money("500.00")} pct={null} reason={{ code: "NON_POSITIVE_BASE", params: {} }} />);
    expect(text(container)).toContain("+R$ 500,00 · —");
    expect(container.textContent).not.toContain("0,00%");
    fireEvent.mouseEnter(screen.getByText("ⓘ"));
    expect(screen.getByText("O valor de partida era zero, então não dá para calcular a porcentagem.")).toBeInTheDocument();
  });

  it("moeda: usa a do próprio valor (US$) e a do `currency` só quando o valor não traz", () => {
    const { container } = render(<GainText amount={{ amount: "91.20", currency: "USD" }} pct="5.53" currency="BRL" size="inline" />);
    expect(text(container)).toBe("+US$ 91,20 · 5,53%");
    cleanup();
    const second = render(<GainText amount="91.20" currency="USD" size="inline" />);
    expect(text(second.container)).toContain("+US$ 91,20");
  });

  it("texto decimal sem moeda não vira seta colorida: cai em “sem dados para calcular”", () => {
    const { container } = render(<GainText amount="12.00" verb="rendeu" />);
    expect(text(container)).toBe("sem dados para calcular");
    expect(text(container)).not.toContain("▲");
    expect(container.querySelector("[data-gain='missing']")).not.toBeNull();
  });
});
