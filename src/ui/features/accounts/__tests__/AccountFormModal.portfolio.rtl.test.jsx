// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountFormModal } from "../AccountFormModal.jsx";
import { AccountTypeIcon, accountTypeTones, isPortfolioAccountType } from "../accountMeta.js";
import { colorTone } from "../../../tokens";
import { T } from "../../../tokens";
import { clearCurrencyRegistry, setCurrencyRegistry } from "../../../money/currencyRegistry.js";

beforeEach(() => setCurrencyRegistry([{ code: "BRL", name: "Real brasileiro", symbol: "R$", decimal_places: 2, is_active: true }]));
afterEach(() => { cleanup(); clearCurrencyRegistry(); });

const conta = (type) => ({ id: "a1", name: "Conta", type, currency: "BRL", initial_balance: 0, include_in_total: true });

describe("R-MC15 · conta de investimento não entra no saldo disponível", () => {
  it("conta de dinheiro oferece 'Incluir no saldo disponível'", () => {
    render(<AccountFormModal account={conta("checking")} onClose={() => {}} onSubmit={() => {}} />);
    expect(screen.getByText("Incluir no saldo disponível")).toBeInTheDocument();
  });

  it("investimento esconde a chave e grava include_in_total = false", () => {
    const onSubmit = vi.fn();
    render(<AccountFormModal account={conta("investment")} onClose={() => {}} onSubmit={onSubmit} />);
    expect(screen.queryByText("Incluir no saldo disponível")).toBeNull();
    fireEvent.click(screen.getByText(/Salvar/i));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ include_in_total: false }));
  });
});

describe("ícone de tipo de conta (A2: colorTone, sem hex solto)", () => {
  it("fundo e traço vêm de colorTone da cor-base do tipo", () => {
    expect(accountTypeTones("checking")).toEqual({ background: colorTone(T.purple, "tint"), stroke: colorTone(T.purple, "strong") });
    expect(accountTypeTones("investment")).toEqual({ background: colorTone(T.blue, "tint"), stroke: colorTone(T.blue, "strong") });
    expect(accountTypeTones("crypto").stroke).toBe(colorTone(T.teal, "strong"));
  });

  it("tipo desconhecido cai no da carteira em espécie; o ícone é decorativo e tem o tamanho pedido", () => {
    const { container } = render(<AccountTypeIcon type="nao-existe" size={32} />);
    const el = container.firstChild;
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.style.width).toBe("32px");
    expect(accountTypeTones("nao-existe")).toEqual(accountTypeTones("wallet"));
  });

  it("investment e crypto são da carteira; o resto é dinheiro", () => {
    expect(["investment", "crypto"].every(isPortfolioAccountType)).toBe(true);
    expect(["checking", "savings", "wallet"].some(isPortfolioAccountType)).toBe(false);
  });
});
