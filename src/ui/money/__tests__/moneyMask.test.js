import { describe, expect, it } from "vitest";

import { parseBRL } from "../../features/accounts/accountMeta.js";
import { moneyInputStatus, parseMoneyInputFor } from "../moneyInput.js";
import { formatMoneyMinor, maskMoneyInput, maskMoneyText, moneyMaskProps, rewriteMoneyInputForCurrency, toggleMoneySign } from "../moneyMask.js";

/** Digita tecla a tecla, como o `<input>` faria: texto anterior + o caractere novo no fim. */
function typeKeys(keys, currency, opts) {
  let text = "";
  for (const key of keys) text = maskMoneyInput(text + key, currency, { ...opts, previous: text });
  return text;
}
/** Apaga com Backspace: tira o último caractere do texto atual. */
function backspace(text, currency, opts) {
  return maskMoneyInput(text.slice(0, -1), currency, { ...opts, previous: text });
}

describe("digita pelos centavos, na convenção da moeda", () => {
  it.each([
    ["BRL", "10000", "100,00"],
    ["USD", "10000", "100.00"],
    ["EUR", "10000", "100,00"],
    ["JPY", "10000", "10,000"],
    ["KRW", "10000", "10,000"],
    ["CLP", "10000", "10.000"],
    ["BRL", "5", "0,05"],
    ["USD", "5", "0.05"],
    ["JPY", "5", "5"],
    ["BRL", "123456789", "1.234.567,89"],
    ["USD", "123456789", "1,234,567.89"],
    ["EUR", "123456789", "1.234.567,89"],
    ["JPY", "1234567", "1,234,567"],
    ["BRL", "000", "0,00"],
    ["BRL", "0012", "0,12"],
  ])("%s: teclas %s → %s", (currency, keys, expected) => {
    expect(typeKeys(keys, currency)).toBe(expected);
  });

  it("não aceita mais dígitos do que o limite (nada de número que perde precisão)", () => {
    const full = typeKeys("1".repeat(15), "BRL");
    expect(maskMoneyInput(full + "1", "BRL", { previous: full })).toBe(full);
  });

  it("letras e símbolos são ignorados", () => {
    expect(maskMoneyInput("12a", "BRL")).toBe("0,12");
    expect(maskMoneyInput("-12", "BRL")).toBe("0,12");
  });
});

describe("ausência nunca vira zero", () => {
  it("campo vazio fica vazio", () => {
    expect(maskMoneyInput("", "BRL")).toBe("");
    expect(maskMoneyInput("abc", "USD")).toBe("");
  });
  it("Backspace tira o último dígito e, no último, volta ao vazio (não a 0,00)", () => {
    let text = typeKeys("1234", "BRL");
    expect(text).toBe("12,34");
    text = backspace(text, "BRL"); expect(text).toBe("1,23");
    text = backspace(text, "BRL"); expect(text).toBe("0,12");
    text = backspace(text, "BRL"); expect(text).toBe("0,01");
    text = backspace(text, "BRL"); expect(text).toBe("");
  });
  it("zero digitado de propósito é zero; apagar volta ao vazio", () => {
    let text = typeKeys("0", "USD");
    expect(text).toBe("0.00");
    expect(backspace(text, "USD")).toBe("");
  });
  it("JPY: um dígito, apagar volta ao vazio", () => {
    expect(backspace(typeKeys("7", "JPY"), "JPY")).toBe("");
    expect(backspace(typeKeys("75", "JPY"), "JPY")).toBe("7");
  });
  it("selecionar tudo e apagar esvazia", () => {
    expect(maskMoneyInput("", "BRL", { previous: "1.234,56" })).toBe("");
  });
});

describe("sinal negativo (só onde o campo aceita)", () => {
  it("'-' alterna o sinal e os dígitos seguem pelos centavos", () => {
    expect(typeKeys("-1500", "BRL", { allowNegative: true })).toBe("-15,00");
    expect(typeKeys("-1500", "USD", { allowNegative: true })).toBe("-15.00");
    expect(maskMoneyInput("-", "BRL", { allowNegative: true })).toBe("-");
    // Segundo '-' (em qualquer posição) volta ao positivo.
    expect(maskMoneyInput("--15,00", "BRL", { allowNegative: true, previous: "-15,00" })).toBe("15,00");
    expect(maskMoneyInput("1-5,00", "BRL", { allowNegative: true, previous: "15,00" })).toBe("-15,00");
  });
  it("campo sem sinal ignora o '-'", () => {
    expect(typeKeys("-15", "BRL")).toBe("0,15");
  });
  it("apagar o último dígito de um negativo deixa só o sinal", () => {
    expect(backspace("-0,05", "BRL", { allowNegative: true })).toBe("-");
    expect(maskMoneyInput("", "BRL", { allowNegative: true, previous: "-" })).toBe("");
  });
});

describe("colar: o inequívoco primeiro, depois a máscara", () => {
  it.each([
    ["1.234,56", "BRL", "1.234,56"],
    ["1234.56", "BRL", "1.234,56"],
    ["R$ 1.234,56", "BRL", "1.234,56"],
    ["1234,5", "BRL", "1.234,50"],
    ["1.234", "BRL", "1.234,00"],
    ["1,234.56", "USD", "1,234.56"],
    ["1234.56", "USD", "1,234.56"],
    ["1.234,56", "USD", "1,234.56"],
    ["US$ 1,234.56", "USD", "1,234.56"],
    ["52,40", "USD", "52.40"],
    ["1,500", "JPY", "1,500"],
    ["¥ 1500", "JPY", "1,500"],
    ["1.234.567,89", "EUR", "1.234.567,89"],
    ["  ", "BRL", ""],
  ])("%s em %s → %s", (pasted, currency, expected) => {
    expect(maskMoneyText(pasted, currency)).toBe(expected);
  });
  it.each([["abc", "BRL"], ["1,2,3", "BRL"], ["1.5", "JPY"], ["1.2345", "BRL"], ["-5", "BRL"]])(
    "%s em %s não dá para ler: null (o campo fica como está)", (pasted, currency) => {
      expect(maskMoneyText(pasted, currency)).toBeNull();
    });
  it("negativo colado só entra onde o campo aceita", () => {
    expect(maskMoneyText("-1.234,56", "BRL", { allowNegative: true })).toBe("-1.234,56");
  });
  it("o evento de colar usa o leitor e impede a inserção crua", () => {
    const seen = [];
    const props = moneyMaskProps({ value: "", currency: "USD", onValueChange: (v) => seen.push(v) });
    let prevented = false;
    props.onPaste({ clipboardData: { getData: () => "R$ 1.234,56" }, preventDefault: () => { prevented = true; } });
    expect(prevented).toBe(true);
    expect(seen).toEqual(["1,234.56"]);
  });
  it("colar ilegível não muda o campo", () => {
    const seen = [];
    const props = moneyMaskProps({ value: "1,00", currency: "USD", onValueChange: (v) => seen.push(v) });
    props.onPaste({ clipboardData: { getData: () => "abc" }, preventDefault: () => {} });
    expect(seen).toEqual([]);
  });
});

describe("teclado: sempre numérico (o sinal vem do botão)", () => {
  it("inputMode", () => {
    expect(moneyMaskProps({ value: "", currency: "BRL", onValueChange() {} }).inputMode).toBe("numeric");
    expect(moneyMaskProps({ value: "", currency: "BRL", allowNegative: true, onValueChange() {} }).inputMode).toBe("numeric");
  });

  it("toggleMoneySign alterna o sinal do texto", () => {
    expect(toggleMoneySign("")).toBe("-");
    expect(toggleMoneySign("-")).toBe("");
    expect(toggleMoneySign("1,00")).toBe("-1,00");
    expect(toggleMoneySign("-1,00")).toBe("1,00");
  });
});

describe("o texto mascarado sai igual pelos parsers atuais", () => {
  const AMOUNTS = [0, 0.05, 0.5, 1, 12.34, 100, 999.99, 1000, 1234.56, 99999.99, 123456.78, 1234567.89, 9876543.21];
  const minorOf = (value, decimals) => String(Math.round(value * 10 ** decimals));

  it.each([["BRL"], ["EUR"], ["ARS"], ["CLP"], ["USD"], ["GBP"], ["CAD"], ["JPY"], ["KRW"], ["CHF"]])(
    "%s: máscara → parseMoneyInputFor devolve o valor pretendido", (currency) => {
      const decimals = ["JPY", "KRW", "CLP"].includes(currency) ? 0 : 2;
      for (const value of AMOUNTS) {
        const intended = decimals === 0 ? Math.round(value) : value;
        const masked = formatMoneyMinor(minorOf(intended, decimals), currency);
        expect(parseMoneyInputFor(masked, currency), `${currency} ${masked}`).toBe(intended);
        expect(moneyInputStatus(masked, currency)).toBe("ok");
        // O mesmo texto, digitado tecla a tecla, dá o mesmo texto.
        expect(typeKeys(minorOf(intended, decimals), currency)).toBe(masked);
        // Colar o texto mascarado é idempotente (re-mascarar valor pré-preenchido não muda nada).
        expect(maskMoneyText(masked, currency)).toBe(masked);
      }
    });

  it("negativos leem como o campo lê hoje", () => {
    for (const currency of ["BRL", "USD", "EUR", "JPY"]) {
      const decimals = currency === "JPY" ? 0 : 2;
      const masked = formatMoneyMinor(decimals === 0 ? "1234567" : "123456789", currency, true);
      const intended = decimals === 0 ? -1234567 : -1234567.89;
      expect(parseMoneyInputFor(masked, currency)).toBe(intended);
    }
  });

  it("os parsers legados de campo leem o texto de BRL igual", () => {
    const masked = "1.234.567,89";
    expect(parseBRL(masked)).toBe(1234567.89);
    expect(Number(String(masked).replace(/\s/g, "").replace(/\./g, "").replace(",", "."))).toBe(1234567.89); // PlannedVsActual
  });
});

describe("troca de moeda reescreve o texto sem mudar o número", () => {
  it("BRL → USD → JPY", () => {
    expect(rewriteMoneyInputForCurrency("1.234,56", "BRL", "USD")).toBe("1,234.56");
    expect(rewriteMoneyInputForCurrency("1,234.56", "USD", "BRL")).toBe("1.234,56");
    expect(rewriteMoneyInputForCurrency("1.500,00", "BRL", "JPY")).toBe("1,500");
  });
  it("não leva o número quando a moeda nova perderia casas, nem texto ilegível", () => {
    expect(rewriteMoneyInputForCurrency("1.500,50", "BRL", "JPY")).toBeNull();
    expect(rewriteMoneyInputForCurrency("-", "BRL", "USD")).toBeNull();
  });
  it("vazio volta vazio", () => {
    expect(rewriteMoneyInputForCurrency("", "BRL", "USD")).toBe("");
  });
});
