// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PortfolioAlertCard } from "../PortfolioAlertCard.jsx";
import { avenue, cdb, TODAY } from "./alertFixtures.js";
import { rgb } from "./testKit.jsx";
import { T } from "../../../../tokens";

afterEach(cleanup);
const handlers = () => ({ onOpen: vi.fn(), onPrimary: vi.fn(), onSnooze: vi.fn(), onDismiss: vi.fn() });
const mount = (alert, props = {}) => render(<PortfolioAlertCard alert={alert} today={TODAY} {...handlers()} {...props} />);

describe("PortfolioAlertCard · desktop", () => {
  it("vencimento: selo escrito, frase com o nome em negrito e botão “Ver o investimento”", () => {
    mount(cdb);
    expect(screen.getByText("vence em 25 dias")).toBeInTheDocument();
    const strong = screen.getByText("CDB XP 110% do CDI");
    expect(strong.tagName).toBe("STRONG");
    expect(screen.getByText(/vence em 09\/01\/2027 · R\$\s34\.180,42 conferidos em 30\/11/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver o investimento" })).toBeInTheDocument();
  });

  it("sem atualizar: selo “falta conferir”, frase da conferência e botão “Conferir valor” em contorno âmbar", () => {
    mount(avenue);
    expect(screen.getByText("falta conferir")).toBeInTheDocument();
    expect(screen.getByText(/Sem conferência em novembro:/)).toBeInTheDocument();
    expect(screen.getByText(/último valor US\$\s1\.741,20 em 31\/10/)).toBeInTheDocument();
    const primary = screen.getByRole("button", { name: "Conferir valor" });
    expect(primary).toHaveStyle({ color: rgb(T.amberInk) });
  });

  it("vencido: o selo diz “venceu em …” e a frase não repete a data", () => {
    const overdue = { ...cdb, params: { ...cdb.params, status: "overdue", days_left: -3, maturity_on: "2026-12-12" } };
    mount(overdue);
    expect(screen.getByText("venceu em 12/12 · confira o valor")).toBeInTheDocument();
    expect(screen.queryByText(/vence em 12\/12/)).toBeNull();
  });

  it("ausência não vira zero: sem valor conferido a frase fica só com o nome", () => {
    const bare = { ...cdb, params: { ...cdb.params, value: null, checked_on: null } };
    mount(bare);
    expect(document.body.textContent).not.toContain("R$ 0,00");
    expect(document.body.textContent).not.toContain("conferidos");
  });

  it("o card inteiro abre o investimento (nome acessível “Abrir …”); o botão primário não abre duas vezes", () => {
    const h = handlers();
    render(<PortfolioAlertCard alert={cdb} today={TODAY} {...h} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir CDB XP 110% do CDI" }));
    expect(h.onOpen).toHaveBeenCalledWith(cdb);
    fireEvent.click(screen.getByRole("button", { name: "Ver o investimento" }));
    expect(h.onPrimary).toHaveBeenCalledWith(cdb);
    expect(h.onOpen).toHaveBeenCalledTimes(1);
  });

  it("Dispensar chama onDismiss sem abrir o card", () => {
    const h = handlers();
    render(<PortfolioAlertCard alert={cdb} today={TODAY} {...h} />);
    fireEvent.click(screen.getByRole("button", { name: "Dispensar" }));
    expect(h.onDismiss).toHaveBeenCalledWith(cdb);
    expect(h.onOpen).not.toHaveBeenCalled();
  });

  it("Adiar abre o menu só com as datas do servidor e escolher uma chama onSnooze(alert, until)", () => {
    const h = handlers();
    render(<PortfolioAlertCard alert={cdb} today={TODAY} {...h} />);
    fireEvent.click(screen.getByRole("button", { name: "Adiar" }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(3);
    fireEvent.click(within(menu).getByRole("menuitem", { name: /No dia em que vence/ }));
    expect(h.onSnooze).toHaveBeenCalledWith(cdb, "2027-01-09");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("somente leitura: sem Adiar, Dispensar nem botão primário; o card ainda abre", () => {
    const h = handlers();
    render(<PortfolioAlertCard alert={cdb} today={TODAY} readOnly {...h} />);
    expect(screen.queryByRole("button", { name: "Adiar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Dispensar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ver o investimento" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Abrir CDB/ }));
    expect(h.onOpen).toHaveBeenCalled();
  });

  it("ocupado: as ações ficam desabilitadas (sem toque duplo)", () => {
    mount(cdb, { busy: true });
    for (const name of ["Adiar", "Dispensar", "Ver o investimento"]) expect(screen.getByRole("button", { name })).toBeDisabled();
  });
});

describe("PortfolioAlertCard · celular", () => {
  it("linha que desliza com Adiar e Dispensar; Adiar abre a folha “Adiar o aviso do …”", () => {
    const h = handlers();
    render(<PortfolioAlertCard alert={cdb} today={TODAY} isMobile {...h} />);
    expect(screen.getByTestId("swipe-row")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Adiar" }));
    expect(screen.getByRole("dialog", { name: "Adiar o aviso do CDB XP 110% do CDI" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: /Em 7 dias \(22\/12\)/ }));
    expect(h.onSnooze).toHaveBeenCalledWith(cdb, "2026-12-22");
  });

  it("Dispensar do deslizar chama onDismiss", () => {
    const h = handlers();
    render(<PortfolioAlertCard alert={avenue} today={TODAY} isMobile {...h} />);
    fireEvent.click(screen.getByRole("button", { name: "Dispensar" }));
    expect(h.onDismiss).toHaveBeenCalledWith(avenue);
  });

  it("variante inline (dentro de outra tela): sem deslizar", () => {
    render(<PortfolioAlertCard alert={avenue} today={TODAY} isMobile variant="inline" {...handlers()} />);
    expect(screen.queryByTestId("swipe-row")).toBeNull();
    expect(screen.getByRole("button", { name: "Conferir valor" })).toBeInTheDocument();
  });

  it("inline no celular (não somente leitura) ainda oferece Adiar e Dispensar por um “Mais ações”", () => {
    const h = handlers();
    render(<PortfolioAlertCard alert={avenue} today={TODAY} isMobile variant="inline" {...h} />);
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Dispensar" }));
    expect(h.onDismiss).toHaveBeenCalledWith(avenue);
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Adiar" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /No fim do mês \(31\/12\)/ }));
    expect(h.onSnooze).toHaveBeenCalledWith(avenue, "2026-12-31");
  });

  it("inline somente leitura no celular: sem “Mais ações”", () => {
    render(<PortfolioAlertCard alert={avenue} today={TODAY} isMobile variant="inline" readOnly {...handlers()} />);
    expect(screen.queryByRole("button", { name: "Mais ações" })).toBeNull();
  });
});

describe("PortfolioAlertCard · uma linha (B10 AV2/AV7, prancha 16/12)", () => {
  it("computador: selo e frase na mesma linha, ações escondidas até o mouse/foco e “›” sempre", () => {
    const { container } = mount(cdb);
    const body = screen.getByRole("button", { name: /Abrir/ });
    expect(body.style.flexDirection).toBe("row");
    expect(container.querySelector("[data-chevron]")).not.toBeNull();
    const primary = screen.getByRole("button", { name: "Ver o investimento" });
    expect(primary.style.opacity).toBe("0");
    fireEvent.mouseEnter(container.querySelector("[data-alert-card]"));
    expect(primary.style.opacity).toBe("1");
    expect(screen.getByRole("button", { name: "Adiar" }).parentElement.style.opacity).toBe("1");
  });

  it("computador: foco por teclado dentro do cartão também revela as ações", () => {
    const { container } = mount(cdb);
    fireEvent.focus(screen.getByRole("button", { name: "Dispensar" }));
    expect(screen.getByRole("button", { name: "Ver o investimento" }).style.opacity).toBe("1");
    expect(container.querySelector("[data-alert-card]")).not.toBeNull();
  });

  it("celular (lista): sem botão de ação principal, só selo, frase e “›”; abrir leva ao alvo", () => {
    const { container } = render(<PortfolioAlertCard alert={cdb} today={TODAY} isMobile {...handlers()} />);
    expect(screen.queryByRole("button", { name: "Ver o investimento" })).toBeNull();
    expect(container.querySelector("[data-chevron]")).not.toBeNull();
  });
});
