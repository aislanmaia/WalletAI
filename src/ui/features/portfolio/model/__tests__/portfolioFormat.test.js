import { describe, expect, it } from "vitest";
import {
  ABSENT, estimatedLabel, fmtCurrencyLines, fmtDate, fmtDateWithAge, fmtDaysAgo, fmtMoney, fmtParamMoney, fmtPercent,
  fmtQuote, fmtRelativeDate, fmtSignedMoney, gainTone, monthName, portfolioRequestKey, totalsView,
} from "../portfolioFormat.js";

const brl = (amount) => ({ amount, currency: "BRL" });
const usd = (amount) => ({ amount, currency: "USD" });

describe("R-G1: ausência nunca vira zero", () => {
  it("null, undefined e texto sem número viram “—”; nunca “R$ 0,00”", () => {
    for (const value of [null, undefined, "", "abc", { amount: null, currency: "BRL" }, {}]) expect(fmtMoney(value, "BRL")).toBe(ABSENT);
    expect(fmtSignedMoney(null, "BRL")).toBe(ABSENT);
    expect(fmtPercent(null)).toBe(ABSENT);
    expect(fmtParamMoney(null, "BRL")).toBeNull();
  });
  it("“0.00” digitado é dado: aparece “R$ 0,00” (e “-0.00” também não vira “−R$ 0,00”)", () => {
    expect(fmtMoney(brl("0.00"))).toBe("R$ 0,00");
    expect(fmtMoney(brl("-0.00"))).toBe("R$ 0,00");
    expect(fmtPercent("0.00")).toBe("0,00%");
    expect(fmtParamMoney(brl("0.00"))).toBe("R$ 0,00");
  });
  it("sem moeda conhecida não inventa real: “—”", () => {
    expect(fmtMoney("10.00")).toBe(ABSENT);
    expect(fmtMoney({ amount: "10.00", currency: "" })).toBe(ABSENT);
  });
});

describe("zero arredondado nas casas da moeda é zero, sem sinal (“−R$ 0,00” nunca)", () => {
  it("fmtMoney e fmtSignedMoney", () => {
    expect(fmtMoney(brl("-0.004"))).toBe("R$ 0,00");
    expect(fmtMoney(brl("-0.005"))).toBe("−R$ 0,01");
    expect(fmtSignedMoney(brl("-0.004"))).toBe("R$ 0,00");
    expect(fmtSignedMoney(brl("0.004"))).toBe("R$ 0,00");
    expect(fmtSignedMoney(brl("-0.005"))).toBe("−R$ 0,01");
    expect(fmtSignedMoney(brl("0.005"))).toBe("+R$ 0,01");
  });
  it("gainTone vê o valor arredondado: -0.004 é zero, -0.005 é perda", () => {
    expect(gainTone(brl("-0.004")).kind).toBe("flat");
    expect(gainTone(brl("0.004")).kind).toBe("flat");
    expect(gainTone(brl("-0.005")).kind).toBe("down");
    expect(gainTone(null, "-0.004").kind).toBe("flat");
  });
});

describe("R-G2: moeda por conta, total só com cotação", () => {
  it("cada valor sai na moeda dele, mesmo quando a moeda informada é outra", () => {
    expect(fmtMoney(usd("1741.20"), "BRL")).toBe("US$ 1.741,20");
    expect(fmtMoney(brl("103100.95"))).toBe("R$ 103.100,95");
    expect(fmtMoney(brl("-28.40"))).toBe("−R$ 28,40");
  });
  it("com cotação: consolidado, uma linha por moeda e a cotação que o sustenta", () => {
    const totals = {
      total: brl("112540.00"),
      by_currency: [brl("103100.95"), usd("1741.20")],
      consolidation: { target_currency: "BRL", rates: [{ base: "USD", quote: "BRL", rate: "5.4210", quoted_on: "2026-12-15" }], unavailable: null },
    };
    const view = totalsView(totals);
    expect(fmtMoney(view.consolidated)).toBe("R$ 112.540,00");
    expect(fmtCurrencyLines(view.lines)).toBe("R$ 103.100,95 + US$ 1.741,20");
    expect(fmtQuote(view.quotes[0], "2026-12-15")).toBe("US$ 1 = R$ 5,4210 em 15/12");
  });
  it("a cotação é formatada como número pt-BR, de texto ou de número, sem mexer no texto cru", () => {
    const q = (rate) => fmtQuote({ base: "USD", quote: "BRL", rate, quoted_on: "2026-12-15" }, "2026-12-15");
    expect(q("5.4210")).toBe("US$ 1 = R$ 5,4210 em 15/12");
    expect(q(5.421)).toBe("US$ 1 = R$ 5,4210 em 15/12");
    expect(q("1234.5678")).toBe("US$ 1 = R$ 1.234,5678 em 15/12");
    expect(q("abc")).toBeNull();
    expect(q(null)).toBeNull();
  });
  it("sem cotação: nenhum consolidado (“—”), nada somado, linha por moeda, motivo repassado", () => {
    const totals = {
      total: null,
      by_currency: [brl("103100.95"), usd("1741.20")],
      consolidation: { target_currency: "BRL", rates: [{ base: "USD", quote: "BRL", rate: "5.4210", quoted_on: "2026-12-15" }], unavailable: "quote_unavailable" },
    };
    const view = totalsView(totals);
    expect(view.consolidated).toBeNull();
    expect(fmtMoney(view.consolidated, "BRL")).toBe(ABSENT);
    expect(view.lines).toHaveLength(2);
    expect(view.quotes).toEqual([]);
    expect(view.unavailable).toBe("quote_unavailable");
  });
  it("sem totais (carteira vazia): tudo ausente", () => {
    expect(totalsView(null)).toEqual({ consolidated: null, lines: [], quotes: [], unavailable: null });
    expect(fmtCurrencyLines([])).toBe(ABSENT);
    expect(fmtQuote(null)).toBeNull();
  });
});

describe("R-G3: “estimado” só quando value_status = estimated", () => {
  it("estimado, conferido e ausente", () => {
    expect(estimatedLabel({ value_status: "estimated" })).toBe("estimado");
    expect(estimatedLabel({ value_status: "checked" })).toBeNull();
    expect(estimatedLabel({ value_status: "exact" })).toBeNull();
    expect(estimatedLabel(null)).toBeNull();
    expect(estimatedLabel({})).toBeNull();
  });
  it("dinheiro novo pendente sozinho não faz “estimado”: quem diz é o value_status do servidor", () => {
    expect(estimatedLabel({ value_status: "checked", pending_new_money: { amount: { amount: "1000.00", currency: "BRL" } } })).toBeNull();
  });
});

describe("R-G8: cor e seta do rendimento", () => {
  it("positivo, negativo, zero e ausente", () => {
    expect(gainTone(brl("838.78"))).toEqual({ kind: "up", tone: "greenDeep", arrow: "▲ +" });
    expect(gainTone(brl("-28.40"))).toEqual({ kind: "down", tone: "redDeep", arrow: "▼ −" });
    expect(gainTone(brl("0.00"))).toEqual({ kind: "flat", tone: "inkGhost", arrow: "=" });
    expect(gainTone(null)).toEqual({ kind: "missing", tone: "inkGhost", arrow: "" });
  });
  it("o sinal de menos é U+2212, nunca o hífen", () => {
    expect(gainTone(brl("-1.00")).arrow).toContain("−");
    expect(fmtSignedMoney(brl("-28.40"))).toBe("−R$ 28,40");
    expect(fmtPercent("-1.04", { signed: true })).toBe("−1,04%");
  });
  it("dinheiro com sinal: +R$ para positivo, zero sem sinal", () => {
    expect(fmtSignedMoney(brl("838.78"))).toBe("+R$ 838,78");
    expect(fmtSignedMoney(brl("0.00"))).toBe("R$ 0,00");
    expect(fmtSignedMoney(usd("91.20"))).toBe("+US$ 91,20");
  });
  it("sem gain, o percentual decide a cor; sem os dois, ausente", () => {
    expect(gainTone(null, "1.30").kind).toBe("up");
    expect(gainTone(null, null).kind).toBe("missing");
  });
});

describe("percentual em pontos (half-up só na exibição)", () => {
  it("formata em pt-BR com 2 casas", () => {
    expect(fmtPercent("1.30")).toBe("1,30%");
    expect(fmtPercent("13.93")).toBe("13,93%");
    expect(fmtPercent("1.3")).toBe("1,30%");
    expect(fmtPercent("1.30", { signed: true })).toBe("+1,30%");
  });
  it("arredonda metade para cima, sem ponto flutuante", () => {
    expect(fmtPercent("1.005")).toBe("1,01%");
    expect(fmtPercent("1.004")).toBe("1,00%");
    expect(fmtPercent("-1.005")).toBe("−1,01%");
    expect(fmtPercent("0.004")).toBe("0,00%");
    expect(fmtPercent("-0.004")).toBe("0,00%");
  });
});

describe("R-G12: datas pelo dia da organização", () => {
  const today = "2026-12-15";
  it("dd/mm no ano corrente, dd/mm/aaaa fora dele", () => {
    expect(fmtDate("2026-11-30", today)).toBe("30/11");
    expect(fmtDate("2025-11-30", today)).toBe("30/11/2025");
    expect(fmtDate("2027-01-09", today)).toBe("09/01/2027");
    expect(fmtDate(null, today)).toBe(ABSENT);
    expect(fmtDate("2026-11-30")).toBe("30/11");
  });
  it("há N dias, hoje e ontem; futuro não tem “há”", () => {
    expect(fmtDaysAgo("2026-11-30", today)).toBe("há 15 dias");
    expect(fmtDaysAgo("2026-12-15", today)).toBe("hoje");
    expect(fmtDaysAgo("2026-12-14", today)).toBe("ontem");
    expect(fmtDaysAgo("2026-12-16", today)).toBeNull();
    expect(fmtDaysAgo(null, today)).toBeNull();
    expect(fmtRelativeDate("2026-12-14", today)).toBe("ontem");
    expect(fmtRelativeDate("2026-12-15", today)).toBe("hoje");
    expect(fmtRelativeDate("2026-12-10", today)).toBe("10/12");
  });
  it("“30/11 · há 15 dias”", () => {
    expect(fmtDateWithAge("2026-11-30", today)).toBe("30/11 · há 15 dias");
  });
  it("virada de ano: 31/12 → 01/01 é “ontem” e mostra o ano", () => {
    expect(fmtDaysAgo("2026-12-31", "2027-01-01")).toBe("ontem");
    expect(fmtDate("2026-12-31", "2027-01-01")).toBe("31/12/2026");
    expect(fmtDaysAgo("2026-02-28", "2026-03-01")).toBe("ontem");
  });
  it("o dia é o da organização que veio na resposta: nunca o relógio da máquina", () => {
    expect(fmtDaysAgo("1999-01-01", "1999-01-02")).toBe("ontem");
  });
  it("nome do mês", () => {
    expect(monthName("2026-12")).toBe("dezembro");
    expect(monthName("2026-03-31")).toBe("março");
    expect(monthName(null)).toBeNull();
    expect(monthName("2026-13")).toBeNull();
  });
});

describe("chave de pedido", () => {
  it("carrega a organização e some sem ela", () => {
    expect(portfolioRequestKey("summary", "org-a", "value")).toContain("org-a");
    expect(portfolioRequestKey("summary", null, "value")).toBeNull();
    expect(portfolioRequestKey("summary", "org-a", "value")).not.toBe(portfolioRequestKey("summary", "org-b", "value"));
  });
});
