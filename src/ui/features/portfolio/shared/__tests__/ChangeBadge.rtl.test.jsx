// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { T } from "../../../../tokens";
import { ChangeBadge } from "../ChangeBadge.jsx";
import { money, rgb } from "./testKit.jsx";

afterEach(cleanup);
const text = (container) => container.textContent.replace(/\s+/g, " ").trim();

describe("ChangeBadge", () => {
  it("subiu: ▲ com “+”, verde", () => {
    const { container } = render(<ChangeBadge amount={money("1000.00")} period="em dezembro" />);
    expect(text(container)).toBe("▲ +R$ 1.000,00 em dezembro");
    const badge = container.querySelector("[data-change]");
    expect(badge.dataset.change).toBe("up");
    expect(badge.style.background).toBe(rgb(T.greenLight));
    expect(badge.style.color).toBe(rgb(T.greenDeep));
  });

  it("caiu: ▼ com “−” (U+2212), vermelho", () => {
    const { container } = render(<ChangeBadge amount={money("-1360.00")} period="em dezembro" />);
    expect(text(container)).toBe("▼ −R$ 1.360,00 em dezembro");
    const badge = container.querySelector("[data-change]");
    expect(badge.style.background).toBe(rgb(T.redLight));
    expect(badge.style.color).toBe(rgb(T.redDeep));
  });

  it("verbo: “▲ rendeu +R$ 1.038,03 em novembro”", () => {
    const { container } = render(<ChangeBadge amount={money("1038.03")} verb="rendeu" period="em novembro" />);
    expect(text(container)).toBe("▲ rendeu +R$ 1.038,03 em novembro");
  });

  it("estável conhecido: “= sem mudança em dezembro” cinza (R-G6), nunca R$ 0,00", () => {
    const { container } = render(<ChangeBadge amount={money("0.00")} period="em dezembro" />);
    expect(text(container)).toBe("= sem mudança em dezembro");
    const badge = container.querySelector("[data-change]");
    expect(badge.dataset.change).toBe("flat");
    expect(badge.style.background).toBe(rgb(T.grayLight));
    expect(badge.style.color).toBe(rgb(T.inkMid));
    expect(container.textContent).not.toContain("0,00");
  });

  it("desconhecido não é selo: texto “sem dados para calcular” em `inkGhost`, sem seta, com ⓘ", () => {
    const { container } = render(<ChangeBadge amount={null} period="em dezembro" />);
    expect(container.querySelector("[data-change]")).toBeNull();
    const t = screen.getByText("sem dados para calcular");
    expect(t.style.color).toBe(rgb(T.inkGhost));
    expect(container.textContent).not.toMatch(/[▲▼=]/);
    fireEvent.mouseEnter(screen.getByText("ⓘ"));
    expect(screen.getByText("Sem dados para calcular.")).toBeInTheDocument();
  });

  it("com motivo do servidor, o ⓘ usa o texto do código", () => {
    render(<ChangeBadge amount={null} reason={{ code: "NOT_CHECKED_IN_MONTH", params: { month: "2026-11" } }} />);
    fireEvent.mouseEnter(screen.getByText("ⓘ"));
    expect(screen.getByText("Novembro não foi conferido.")).toBeInTheDocument();
  });

  it("compact usa a fonte menor", () => {
    const { container } = render(<ChangeBadge amount={money("5.00")} compact />);
    expect(container.querySelector("[data-change]").style.fontSize).toBe("12px");
  });

  it("aceita o valor como texto com a moeda do `currency` (US$)", () => {
    const { container } = render(<ChangeBadge amount="91.20" currency="USD" />);
    expect(text(container)).toBe("▲ +US$ 91,20");
  });
});
