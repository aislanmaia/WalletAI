// @vitest-environment jsdom
import React, { useState } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MoneyInput } from "../MoneyInput.jsx";
import { clearCurrencyRegistry, setCurrencyRegistry } from "../currencyRegistry.js";
import { formatMoneyMinor } from "../moneyMask.js";
import { useAmountInput } from "../../features/novaTransacao/useValorInput.js";
import { backspaceMoney, pasteMoney, typeMoney } from "./moneyTyping.js";

afterEach(cleanup);

function Harness({ initial = "", currency = "BRL", allowNegative = false, spy = null, normalize = null }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <MoneyInput aria-label="valor" value={value} currency={currency} allowNegative={allowNegative} onNormalize={normalize ?? undefined}
        onValueChange={(text) => { spy?.(text); setValue(text); }} />
      <output data-testid="state">{value}</output>
    </>
  );
}
const field = () => screen.getByLabelText("valor");

describe("<MoneyInput>", () => {
  it("digita pelos centavos e usa o teclado numérico", async () => {
    render(<Harness />);
    expect(field()).toHaveAttribute("inputmode", "numeric");
    await userEvent.setup().type(field(), "10000");
    expect(field()).toHaveValue("100,00");
  });

  it.each([["BRL", "100,00"], ["EUR", "100,00"], ["USD", "100.00"], ["JPY", "10,000"]])("%s: 10000 → %s", async (currency, expected) => {
    render(<Harness currency={currency} />);
    await userEvent.setup().type(field(), "10000");
    expect(field()).toHaveValue(expected);
  });

  it("Backspace tira o último dígito e o último leva ao vazio, nunca a 0,00", async () => {
    render(<Harness initial="" />);
    const user = userEvent.setup();
    await user.type(field(), "123");
    expect(field()).toHaveValue("1,23");
    await user.type(field(), "{Backspace}");
    expect(field()).toHaveValue("0,12");
    await user.type(field(), "{Backspace}{Backspace}");
    expect(field()).toHaveValue("");
    expect(screen.getByTestId("state")).toHaveTextContent("");
  });

  it("valor pré-preenchido (edição) aparece mascarado na moeda do campo", () => {
    const spy = vi.fn();
    render(<Harness initial="1234.5" currency="USD" spy={spy} />);
    expect(field()).toHaveValue("1,234.50");
    render(<Harness initial="1.500,00" currency="JPY" />);
    expect(screen.getAllByLabelText("valor")[1]).toHaveValue("1,500");
  });

  it("pré-preenchido que não dá para ler (ou perderia casas) fica como está", () => {
    render(<Harness initial="1.500,50" currency="JPY" />);
    expect(field()).toHaveValue("1.500,50");
  });

  it("trocar a moeda reescreve o mesmo número na convenção nova", () => {
    const { rerender } = render(<MoneyInput aria-label="valor" value="1.234,56" currency="BRL" onValueChange={() => {}} />);
    const seen = [];
    rerender(<MoneyInput aria-label="valor" value="1.234,56" currency="USD" onValueChange={(t) => seen.push(t)} />);
    expect(seen).toEqual(["1,234.56"]);
  });

  it("a re-máscara automática vai por onNormalize, a digitação por onValueChange", () => {
    const normalize = vi.fn();
    const spy = vi.fn();
    render(<Harness initial="500" spy={spy} normalize={normalize} />);
    expect(normalize).toHaveBeenCalledWith("500,00");
    expect(spy).not.toHaveBeenCalled();
    typeMoney(field(), "1");
    expect(spy).toHaveBeenCalled();
  });

  it("colar: '1.234,56', '1234.56' e 'R$ 1.234,56' caem no mesmo valor", () => {
    render(<Harness />);
    for (const text of ["1.234,56", "1234.56", "R$ 1.234,56"]) {
      fireEvent.change(field(), { target: { value: "" } });
      pasteMoney(field(), text);
      expect(field()).toHaveValue("1.234,56");
    }
  });

  it("colar ilegível não mexe no campo", () => {
    render(<Harness initial="1,00" />);
    pasteMoney(field(), "abc");
    expect(field()).toHaveValue("1,00");
  });

  it("campo que aceita negativo mantém o teclado numérico e tem um botão de sinal", () => {
    render(<Harness allowNegative />);
    expect(field()).toHaveAttribute("inputmode", "numeric");
    const toggle = screen.getByRole("button", { name: "Valor negativo" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(field()).toHaveValue("-");
    typeMoney(field(), "1500");
    expect(field()).toHaveValue("-15,00");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(toggle);
    expect(field()).toHaveValue("15,00");
    fireEvent.click(toggle);
    expect(field()).toHaveValue("-15,00");
  });

  it("colar um negativo continua valendo no campo com sinal", () => {
    render(<Harness allowNegative />);
    pasteMoney(field(), "-1.234,56");
    expect(field()).toHaveValue("-1.234,56");
  });

  it("campo sem negativo não mostra o botão de sinal", () => {
    render(<Harness />);
    expect(screen.queryByRole("button", { name: "Valor negativo" })).not.toBeInTheDocument();
  });

  it("colar ilegível mostra o aviso e ele some na próxima digitação", () => {
    render(<Harness initial="1,00" />);
    pasteMoney(field(), "abc");
    expect(screen.getByText("Não entendi o valor colado")).toBeInTheDocument();
    expect(field()).toHaveValue("1,00");
    typeMoney(field(), "5");
    expect(screen.queryByText("Não entendi o valor colado")).not.toBeInTheDocument();
    expect(field()).toHaveValue("10,05");
  });

  it("texto já mascarado na moeda não é reescrito (3 casas não se relê como milhar)", () => {
    setCurrencyRegistry([
      { code: "BRL", name: "Real", symbol: "R$", decimal_places: 2, is_active: true },
      { code: "KWD", name: "Dinar", symbol: "KD", decimal_places: 3, is_active: true },
    ]);
    const spy = vi.fn();
    const initial = formatMoneyMinor("1500", "KWD");
    render(<Harness initial={initial} currency="KWD" spy={spy} />);
    expect(field()).toHaveValue(initial);
    expect(spy).not.toHaveBeenCalled();
    clearCurrencyRegistry();
  });

  it("campo sem negativo ignora o '-'", () => {
    render(<Harness />);
    typeMoney(field(), "-1500");
    expect(field()).toHaveValue("15,00");
  });

  it("o cursor fica no fim", () => {
    render(<Harness initial="1,00" />);
    field().focus();
    field().setSelectionRange(0, 0);
    fireEvent.change(field(), { target: { value: "91,00" } });
    expect(field()).toHaveValue("91,00");
    expect(field().selectionStart).toBe(5);
  });
});

describe("campo de valor da Nova Transação (useAmountInput)", () => {
  const keyEvent = (key) => ({ key, preventDefault() {}, stopPropagation() {}, currentTarget: { selectionStart: 0, selectionEnd: 0 } });
  const press = (result, keys) => { for (const key of keys) act(() => result.current.handleAmountKey(keyEvent(key))); };

  it.each([["BRL", "100,00", 100], ["USD", "100.00", 100], ["JPY", "10,000", 10000]])("%s: 10000 → %s", (currency, text, num) => {
    const { result } = renderHook(() => useAmountInput({ open: true, descFocused: true, currency }));
    press(result, "10000");
    expect(result.current.amount).toBe(text);
    expect(result.current.amountNum).toBe(num);
  });

  it("apagar o último dígito volta a vazio", () => {
    const { result } = renderHook(() => useAmountInput({ open: true, descFocused: true, currency: "USD" }));
    press(result, "5");
    expect(result.current.amount).toBe("0.05");
    press(result, ["Backspace"]);
    expect(result.current.amount).toBe("");
  });

  it("colar '1.234,56' em US$ cai em 1,234.56", () => {
    const { result } = renderHook(() => useAmountInput({ open: true, descFocused: true, currency: "USD" }));
    act(() => result.current.handleAmountPaste({ clipboardData: { getData: () => "R$ 1.234,56" }, preventDefault() {} }));
    expect(result.current.amount).toBe("1,234.56");
    expect(result.current.amountNum).toBe(1234.56);
  });

  it("trocar de conta/moeda mantém o número", () => {
    const { result, rerender } = renderHook(({ currency }) => useAmountInput({ open: true, descFocused: true, currency }), { initialProps: { currency: "BRL" } });
    press(result, "123450");
    expect(result.current.amount).toBe("1.234,50");
    rerender({ currency: "USD" });
    expect(result.current.amount).toBe("1,234.50");
    expect(result.current.amountNum).toBe(1234.5);
  });

  it("trocar para uma moeda que não carrega o número exato mantém o texto e avisa (nunca arredonda)", () => {
    const { result, rerender } = renderHook(({ currency }) => useAmountInput({ open: true, descFocused: true, currency }), { initialProps: { currency: "BRL" } });
    press(result, "1250");
    expect(result.current.amount).toBe("12,50");
    rerender({ currency: "JPY" });
    expect(result.current.amountConflict).toBe(true);
    expect(result.current.amount).toBe("12,50");
    expect(result.current.amountNum).toBe(0); // bloqueia salvar
    rerender({ currency: "BRL" }); // voltou: o número está intacto
    expect(result.current.amountConflict).toBe(false);
    expect(result.current.amountNum).toBe(12.5);
  });

  it("o número inteiro cabe em ¥ e passa; valor grande que estoura o teto na outra moeda avisa", () => {
    const { result, rerender } = renderHook(({ currency }) => useAmountInput({ open: true, descFocused: true, currency }), { initialProps: { currency: "BRL" } });
    press(result, "1200");
    rerender({ currency: "JPY" });
    expect(result.current.amountConflict).toBe(false);
    expect(result.current.amount).toBe("12");
    const big = renderHook(({ currency }) => useAmountInput({ open: true, descFocused: true, currency }), { initialProps: { currency: "JPY" } });
    press(big.result, "9999999");
    big.rerender({ currency: "USD" }); // ¥ 9.999.999 → US$ 999.999.900 (passa do teto)
    expect(big.result.current.amountConflict).toBe(true);
    expect(big.result.current.amountNum).toBe(0);
  });

  it("digitar depois do aviso recomeça o valor e limpa o aviso", () => {
    const { result, rerender } = renderHook(({ currency }) => useAmountInput({ open: true, descFocused: true, currency }), { initialProps: { currency: "BRL" } });
    press(result, "1250");
    rerender({ currency: "JPY" });
    press(result, "5");
    expect(result.current.amountConflict).toBe(false);
    expect(result.current.amount).toBe("5");
  });

  it("colar acima do teto recusa e deixa o campo como está", () => {
    const { result } = renderHook(() => useAmountInput({ open: true, descFocused: true, currency: "BRL" }));
    press(result, "1234");
    act(() => result.current.handleAmountPaste({ clipboardData: { getData: () => "R$ 150.000,00" }, preventDefault() {} }));
    expect(result.current.amount).toBe("12,34");
    expect(result.current.pasteRefused).toBe(true);
    press(result, "5");
    expect(result.current.pasteRefused).toBe(false);
    act(() => result.current.handleAmountPaste({ clipboardData: { getData: () => "99.999,99" }, preventDefault() {} }));
    expect(result.current.amount).toBe("99.999,99");
  });
});
