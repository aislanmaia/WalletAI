import { describe, expect, it } from "vitest";
import { dividendsNote, gainPeriodLabel, gainView, stableText, variationText } from "../portfolioReturns.js";

const brl = (amount) => ({ amount, currency: "BRL" });

describe("gainView: só escolha de texto dos campos do servidor (R-G4, R-G5, R-G7)", () => {
  it("R-G4: XP em novembro, +R$ 838,78 · 1,30%", () => {
    expect(gainView({ gain: brl("838.78"), percent: "1.30", reason: null })).toMatchObject({
      known: true, kind: "up", tone: "greenDeep", arrow: "▲ +", amountText: "+R$ 838,78", percentText: "1,30%", missingText: null, reasonCode: null,
    });
  });
  it("R-G1: sem gain e sem percent, em frase: “sem dados para calcular” + o código do servidor; nunca R$ 0,00", () => {
    const view = gainView({ gain: null, percent: null, reason: { code: "FLOW_ANSWER_MISSING", params: {} } });
    expect(view).toMatchObject({ known: false, kind: "missing", tone: "inkGhost", arrow: "", missingText: "sem dados para calcular", reasonCode: "FLOW_ANSWER_MISSING" });
    expect(view.amountText).toBe("—");
    expect(view.percentText).toBe("—");
  });
  it("R-G1: número solto usa “—” no lugar da frase", () => {
    expect(gainView({ gain: null, percent: null }, { missing: "dash" }).missingText).toBe("—");
  });
  it("R-G1: ganho zero de verdade é dado: R$ 0,00 · 0,00%, tom “=”", () => {
    expect(gainView({ gain: brl("0.00"), percent: "0.00" })).toMatchObject({ known: true, kind: "flat", arrow: "=", amountText: "R$ 0,00", percentText: "0,00%" });
  });
  it("R-G8: perda em vermelho, “▼ −”, com U+2212", () => {
    expect(gainView({ gain: brl("-28.40"), percent: "-1.04" })).toMatchObject({ kind: "down", tone: "redDeep", arrow: "▼ −", amountText: "−R$ 28,40", percentText: "−1,04%" });
  });
  it("só o percentual faltando não inventa zero: o número do ganho aparece e o percentual fica “—”", () => {
    expect(gainView({ gain: brl("5000.00"), percent: null })).toMatchObject({ known: true, amountText: "+R$ 5.000,00", percentText: "—" });
  });
  it("sem argumentos não quebra", () => {
    expect(gainView()).toMatchObject({ known: false });
  });
  it("R-G5: o acumulado é o do servidor (3,38% · R$ 2.080,00), formatado sem recalcular", () => {
    expect(gainView({ gain: brl("2080.00"), percent: "3.38" })).toMatchObject({ amountText: "+R$ 2.080,00", percentText: "3,38%" });
  });
});

describe("R-G6: variação estável não é variação desconhecida", () => {
  it("conhecida igual a zero: “= sem mudança em dezembro”", () => {
    expect(variationText(brl("0.00"), "2026-12")).toBe("= sem mudança em dezembro");
    expect(stableText("2026-12")).toBe("= sem mudança em dezembro");
    expect(stableText(null)).toBe("= sem mudança");
  });
  it("desconhecida: sem frase de estável (a tela diz “sem dados para calcular”, sem seta)", () => {
    expect(variationText(null, "2026-12")).toBeNull();
    expect(variationText(undefined, "2026-12")).toBeNull();
  });
  it("com valor: o valor com sinal", () => {
    expect(variationText(brl("-1360.00"), "2026-12")).toBe("−R$ 1.360,00");
    expect(variationText(brl("12.00"), "2026-12")).toBe("+R$ 12,00");
  });
});

describe("R-G7: proventos", () => {
  it("com dividendos: “com R$ 200,00 de dividendos”", () => {
    expect(dividendsNote(brl("200.00"))).toBe("com R$ 200,00 de dividendos");
  });
  it("null ou ausente: sem trecho (nunca “R$ 0,00 de dividendos”)", () => {
    expect(dividendsNote(null)).toBeNull();
    expect(dividendsNote(undefined)).toBeNull();
  });
  it("zero informado é dado", () => {
    expect(dividendsNote(brl("0.00"))).toBe("com R$ 0,00 de dividendos");
  });
});

describe("rótulo do período", () => {
  it("“rendeu em novembro”", () => {
    expect(gainPeriodLabel("2026-11")).toBe("rendeu em novembro");
    expect(gainPeriodLabel(null)).toBe("rendeu");
  });
});
