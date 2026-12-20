// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { OPACITY, SIZE, T } from "../../../../tokens";
import { PortfolioHistoryChart } from "../PortfolioHistoryChart.jsx";
import { money, rgb } from "./testKit.jsx";

afterEach(cleanup);
const POINTS = [
  { date: "2026-08-31", value: money("26000.00") },
  { date: "2026-09-30", value: money("28500.00") },
  { date: "2026-10-31", value: money("30000.00") },
  { date: "2026-11-30", value: money("33000.00") },
];

describe("PortfolioHistoryChart", () => {
  it("desenha uma linha sólida azul (sem listras, sem área) com altura 220 no computador e 140 no celular", () => {
    const { container, rerender } = render(<PortfolioHistoryChart points={POINTS} currency="BRL" ariaLabel="Valor em cada conferência" />);
    const plot = container.querySelector("[data-chart-plot]");
    expect(plot.style.height).toBe(`${SIZE.historyChart.h}px`);
    const line = container.querySelector('[data-part="past"]');
    expect(line.getAttribute("stroke")).toBe(T.blue);
    expect(line.getAttribute("fill")).toBe("none");
    expect(container.querySelector("pattern")).toBeNull();
    expect(screen.getByRole("img", { name: "Valor em cada conferência" })).toBeInTheDocument();
    rerender(<PortfolioHistoryChart points={POINTS} currency="BRL" isMobile />);
    expect(container.querySelector("[data-chart-plot]").style.height).toBe(`${SIZE.historyChart.hMobile}px`);
  });

  it("`height` manda sobre o padrão", () => {
    const { container } = render(<PortfolioHistoryChart points={POINTS} currency="BRL" height={180} />);
    expect(container.querySelector("[data-chart-plot]").style.height).toBe("180px");
  });

  it("eixo Y só topo e base (maior e menor valor); eixo X do primeiro ao último ponto", () => {
    const { container } = render(<PortfolioHistoryChart points={POINTS} currency="BRL" today="2026-12-15" />);
    const y = container.querySelector("[data-axis-y]");
    expect(y.textContent).toBe("R$ 33.000R$ 26.000");
    const x = container.querySelector("[data-axis-x]");
    expect(x.textContent).toContain("31/08");
    expect(x.textContent).toContain("30/11");
  });

  it("ponto estimado (hoje): trecho final e ponto com `OPACITY.forecast`, rótulo “hoje” em negrito", () => {
    const { container } = render(<PortfolioHistoryChart points={POINTS} estimatedPoint={{ date: "2026-12-15", value: money("34000.00") }} currency="BRL" today="2026-12-15" />);
    const forecast = container.querySelector('[data-part="forecast"]');
    expect(forecast.getAttribute("stroke-opacity")).toBe(String(OPACITY.forecast));
    expect(forecast.getAttribute("stroke-dasharray")).toBeNull();
    expect(container.querySelector('[data-part="past"]').getAttribute("stroke-opacity")).toBe("1");
    expect(container.querySelector("[data-estimated-dot]").style.opacity).toBe(String(OPACITY.forecast));
    expect(container.querySelector("[data-axis-x]").textContent).toContain("hoje");
  });

  it("ponto marcado `estimated` na lista também fica claro (mês não conferido)", () => {
    const pts = [...POINTS.slice(0, 3), { ...POINTS[3], estimated: true }];
    const { container } = render(<PortfolioHistoryChart points={pts} currency="BRL" />);
    expect(container.querySelector('[data-part="forecast"]')).not.toBeNull();
  });

  it("valores iguais: linha reta no meio (estável), nada de divisão por zero", () => {
    const flat = POINTS.map((p) => ({ ...p, value: money("30000.00") }));
    const { container } = render(<PortfolioHistoryChart points={flat} currency="BRL" />);
    const d = container.querySelector('[data-part="past"]').getAttribute("d");
    expect(d).not.toMatch(/NaN|Infinity/);
    const ys = [...d.matchAll(/,([\d.]+)/g)].map((m) => m[1]);
    expect(new Set(ys).size).toBe(1);
  });

  it("ponto sem valor não vira zero: é pulado; menos de 2 pontos não desenha nada", () => {
    const { container, rerender } = render(<PortfolioHistoryChart points={[POINTS[0], { date: "2026-09-30", value: null }, POINTS[2]]} currency="BRL" />);
    expect(container.querySelector('[data-part="past"]').getAttribute("d").match(/[ML]/g)).toHaveLength(2);
    expect(container.querySelector("[data-axis-y]").textContent).toBe("R$ 30.000R$ 26.000");
    rerender(<PortfolioHistoryChart points={[POINTS[0]]} currency="BRL" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<PortfolioHistoryChart points={[]} currency="BRL" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("rótulo do eixo X vem do ponto quando ele traz `label` (conta de dinheiro: meses)", () => {
    const pts = POINTS.map((p, i) => ({ ...p, label: ["ago", "set", "out", "nov"][i] }));
    const { container } = render(<PortfolioHistoryChart points={pts} currency="BRL" />);
    expect(container.querySelector("[data-axis-x]").textContent).toContain("ago");
    expect(container.querySelector("[data-axis-x]").textContent).toContain("nov");
  });

  it("R-DC4: eixo Y arredondado a milhar (topo para cima, base para baixo)", () => {
    const pts = [{ date: "2026-06-30", value: money("27410.20") }, { date: "2026-11-30", value: money("31918.67") }];
    const { container } = render(<PortfolioHistoryChart points={pts} currency="BRL" />);
    expect(container.querySelector("[data-axis-y]").textContent).toBe("R$ 32.000R$ 27.000");
  });

  it("todos os meses no eixo X quando há até 13 pontos", () => {
    const months = ["jun", "jul", "ago", "set", "out", "nov"];
    const pts = months.map((label, i) => ({ date: `2026-${String(6 + i).padStart(2, "0")}-28`, value: money(String(27000 + i * 700)), label }));
    const { container } = render(<PortfolioHistoryChart points={pts} estimatedPoint={{ date: "2026-12-15", value: money("30678.67") }} currency="BRL" />);
    const x = container.querySelector("[data-axis-x]").textContent;
    for (const m of months) expect(x).toContain(m);
    expect(x).toContain("hoje");
  });

  it("celular: um ponto desenhado por valor conferido; computador não desenha pontos", () => {
    const { container, rerender } = render(<PortfolioHistoryChart points={POINTS} currency="BRL" isMobile />);
    expect(container.querySelectorAll("[data-point-dot]")).toHaveLength(POINTS.length);
    rerender(<PortfolioHistoryChart points={POINTS} currency="BRL" />);
    expect(container.querySelectorAll("[data-point-dot]")).toHaveLength(0);
  });
});
