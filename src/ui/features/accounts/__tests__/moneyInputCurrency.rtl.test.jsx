// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountFormModal } from "../AccountFormModal.jsx";
import { AdjustBalanceModal } from "../AdjustBalanceModal.jsx";
import { TransferModal } from "../TransferModal.jsx";
import { clearCurrencyRegistry, setCurrencyRegistry } from "../../../money/currencyRegistry.js";
import { pasteMoney, typeMoney } from "../../../money/__tests__/moneyTyping.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

/**
 * #284 + F53: o campo é mascarado pela moeda (dígitos entram pelos centavos). O que o #284 garante
 * continua valendo no texto COLADO: em US$, "1,500" é mil e quinhentos — não 1,5; em R$ "1.500"
 * continua 1500 e "1,5" continua 1,5.
 */
beforeEach(() => setCurrencyRegistry([
  { code: "BRL", name: "Real brasileiro", symbol: "R$", decimal_places: 2, is_active: true },
  { code: "USD", name: "Dólar americano", symbol: "US$", decimal_places: 2, is_active: true },
]));
afterEach(() => {
  cleanup();
  clearCurrencyRegistry();
});

const CONTAS = [
  { account_id: "usd", name: "Wise USD", type: "checking", currency: "USD", balance: 0 },
  { account_id: "usd2", name: "Outra USD", type: "checking", currency: "USD", balance: 0 },
  { account_id: "brl", name: "Conta BRL", type: "checking", currency: "BRL", balance: 0 },
  { account_id: "brl2", name: "Outra BRL", type: "checking", currency: "BRL", balance: 0 },
];

function renderTransfer(from, to) {
  const onSubmit = vi.fn();
  render(<TransferModal accounts={CONTAS} onClose={() => {}} onSubmit={onSubmit} onQuote={() => new Promise(() => {})} />);
  const [fromSel, toSel] = screen.getAllByRole("combobox");
  fireEvent.change(fromSel, { target: { value: from } });
  fireEvent.change(toSel, { target: { value: to } });
  return onSubmit;
}

describe("TransferModal: cada valor lido na moeda da sua conta", () => {
  it("US$ → US$: digitar 150000 mostra '1,500.00' e sai como 1500; colar '1,500' dá o mesmo", () => {
    const onSubmit = renderTransfer("usd", "usd2");
    const field = screen.getByLabelText("Valor");
    typeMoney(field, "150000");
    expect(field).toHaveValue("1,500.00");
    pasteMoney(field, "1,500");
    expect(field).toHaveValue("1,500.00");
    fireEvent.click(screen.getByText("Transferir"));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ amount: 1500 }));
  });

  it("US$ ambíguo colado ('1234,567') é recusado: o campo fica vazio e não transfere", () => {
    const onSubmit = renderTransfer("usd", "usd2");
    const field = screen.getByLabelText("Valor");
    pasteMoney(field, "1234,567");
    expect(field).toHaveValue("");
    fireEvent.click(screen.getByText("Transferir"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("R$ → US$: a saída em R$ ('1.500,00' = 1500), a entrada em US$ ('2,000.50' = 2000,50)", () => {
    const onSubmit = renderTransfer("brl", "usd");
    typeMoney(screen.getByLabelText("Valor que sai"), "150000");
    typeMoney(screen.getByLabelText("Valor que entrou"), "200050");
    expect(screen.getByLabelText("Valor que sai")).toHaveValue("1.500,00");
    expect(screen.getByLabelText("Valor que entrou")).toHaveValue("2,000.50");
    fireEvent.click(screen.getByText("Transferir"));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ amount: 1500, to_amount: 2000.5 }));
  });

  it("R$ → R$: digitar 150 mostra '1,50' e colar '1,5' continua 1,5 (nada muda em real)", () => {
    const onSubmit = renderTransfer("brl", "brl2");
    const field = screen.getByLabelText("Valor");
    typeMoney(field, "150");
    expect(field).toHaveValue("1,50");
    pasteMoney(field, "1,5");
    expect(field).toHaveValue("1,50");
    fireEvent.click(screen.getByText("Transferir"));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ amount: 1.5 }));
  });
});

describe("AdjustBalanceModal: saldo desejado na moeda da conta", () => {
  const renderAdjust = (currency) => {
    const onSubmit = vi.fn();
    render(
      <AdjustBalanceModal account={{ id: "acc-1", name: "Conta", balance: 200, currency }} onClose={() => {}} onSubmit={onSubmit}
        isSaving={false} error="" loadAdjustments={vi.fn().mockResolvedValue([])} onDeleteAdjustment={vi.fn()} />,
    );
    return onSubmit;
  };
  const fillAndSave = (keys) => {
    typeMoney(screen.getByLabelText("Saldo desejado"), keys);
    fireEvent.change(screen.getByPlaceholderText(/conciliação/i), { target: { value: "extrato" } });
    fireEvent.click(screen.getByText("Depois"));
    fireEvent.click(screen.getByText("Aplicar ajuste"));
  };

  it("conta em US$: 150000 vira '1,500.00' e afirma 1500", () => {
    const onSubmit = renderAdjust("USD");
    fillAndSave("150000");
    expect(screen.getByLabelText("Saldo desejado")).toHaveValue("1,500.00");
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ asserted_balance: 1500 }));
  });

  it("conta em R$: 150000 vira '1.500,00' e afirma 1500", () => {
    const onSubmit = renderAdjust("BRL");
    fillAndSave("150000");
    expect(screen.getByLabelText("Saldo desejado")).toHaveValue("1.500,00");
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ asserted_balance: 1500 }));
  });
});

describe("AccountFormModal: saldo inicial na moeda escolhida", () => {
  it("conta em Dólar: 150000 vira '1,500.00' e saldo inicial 1500", () => {
    const onSubmit = vi.fn();
    render(<AccountFormModal onClose={() => {}} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByPlaceholderText(/Conta corrente/i), { target: { value: "Conta lá fora" } });
    fireEvent.click(screen.getByText(/Dólar/i));
    typeMoney(screen.getByLabelText("Saldo inicial"), "150000");
    expect(screen.getByLabelText("Saldo inicial")).toHaveValue("1,500.00");
    fireEvent.click(screen.getByText(/Salvar conta/i));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: "USD", initial_balance: 1500 }));
  });

  it("conta em Real: 150 vira '1,50' e saldo inicial 1,5", () => {
    const onSubmit = vi.fn();
    render(<AccountFormModal onClose={() => {}} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByPlaceholderText(/Conta corrente/i), { target: { value: "Minha conta" } });
    typeMoney(screen.getByLabelText("Saldo inicial"), "150");
    expect(screen.getByLabelText("Saldo inicial")).toHaveValue("1,50");
    fireEvent.click(screen.getByText(/Salvar conta/i));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: "BRL", initial_balance: 1.5 }));
  });
});
