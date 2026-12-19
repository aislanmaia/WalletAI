import { describe, expect, it } from "vitest";
import preview from "../../../../../api/__fixtures__/investments/income_conversion_preview.json";
import { authorSuffix, buildEffect, convertedDescription, convertedMeta, convertedNoticeText, monthName, rowViewOf } from "../conversionModel.js";

/* Goldens: os números do exemplo da SPEC (B7 R-CV2: 6.296,15 − 96,15 = 6.200,00; Nubank 12.098,40), vindos da fixture do servidor. */
describe("monthName (R-CV5)", () => {
  it("mês por extenso e minúsculo, de 'YYYY-MM' e de 'YYYY-MM-DD'", () => {
    expect(monthName("2026-10")).toBe("outubro");
    expect(monthName("2026-03-31")).toBe("março");
    expect(monthName("2026-12-01")).toBe("dezembro");
  });
  it("sem data válida, null", () => {
    expect(monthName(null)).toBeNull();
    expect(monthName("2026-13")).toBeNull();
    expect(monthName("")).toBeNull();
  });
});

describe("buildEffect (R-CV2)", () => {
  it("as três frases do exemplo da SPEC", () => {
    const e = buildEffect(preview, "2026-10-31");
    expect(e.incomeLine).toBe("Receitas de outubro: R$ 6.296,15 → R$ 6.200,00");
    expect(e.gainLine).toBe("Nubank rendeu em outubro: +R$ 96,15");
    expect(e.valueLine).toBe("Nubank: valor continua R$ 12.098,40");
    expect(e.parts.income[1]).toBe("R$ 6.200,00");
  });
  it("ganho null: a frase 'rendeu em' some; nunca '+R$ 0,00'", () => {
    const e = buildEffect({ ...preview, institution_month_gain: null }, "2026-10-31");
    expect(e.gainLine).toBeNull();
    expect(JSON.stringify(e)).not.toMatch(/R\$ 0,00/);
    expect(e.valueLine).toBe("Nubank: valor continua R$ 12.098,40");
  });
  it("valor da instituição null: a frase some; nunca 'R$ 0,00'", () => {
    const e = buildEffect({ ...preview, institution_value: null }, "2026-10-31");
    expect(e.valueLine).toBeNull();
    expect(e.gainLine).toBe("Nubank rendeu em outubro: +R$ 96,15");
  });
  it("ganho zero digitado pelo servidor é dado: aparece como R$ 0,00 sem sinal", () => {
    const e = buildEffect({ ...preview, institution_month_gain: { amount: "0.00", currency: "BRL" } }, "2026-10-31");
    expect(e.gainLine).toBe("Nubank rendeu em outubro: R$ 0,00");
  });
  it("moeda é a do próprio valor, nunca real suposto e nunca convertida (R-CV6)", () => {
    const eur = (amount) => ({ amount, currency: "EUR" });
    const e = buildEffect({ ...preview, income_before: eur("1000.00"), income_after: eur("900.00"), institution_month_gain: eur("100.00"), institution_value: eur("5000.00") }, "2026-10-31");
    expect(e.incomeLine).toContain("€");
    expect(e.gainLine).toContain("€");
    expect(e.valueLine).toContain("€");
    expect(JSON.stringify(e)).not.toContain("R$");
  });
  it("'Receitas de' usa o income_month do servidor; 'rendeu em' usa o mês da data do lançamento", () => {
    const e = buildEffect({ ...preview, income_month: "2026-09" }, "2026-10-02");
    expect(e.incomeLine.startsWith("Receitas de setembro")).toBe(true);
    expect(e.gainLine).toContain("rendeu em outubro");
  });
});

describe("autoria e linha convertida (CV8)", () => {
  it("a própria pessoa não leva nome; consultor leva; conector nunca leva nome, nem com consultant: true", () => {
    expect(authorSuffix(null)).toBe("");
    expect(authorSuffix({ kind: "consultant", name: "Ricardo" })).toBe(" · por Ricardo");
    expect(authorSuffix({ kind: "connector", name: "Claude", consultant: true })).toBe(" · por um assistente de IA conectado");
    expect(authorSuffix({ kind: "connector", name: null, consultant: false })).toBe(" · por um assistente de IA conectado");
  });
  const y = { status: "converted", review_id: "r1", institution_name: "Nubank", author_label: null };
  it("descrição e meta", () => {
    expect(convertedDescription(y)).toBe("Rendimento · Nubank");
    expect(convertedMeta(y)).toBe("rendimento do investimento · Nubank");
    expect(convertedMeta({ ...y, author_label: { kind: "consultant", name: "Ricardo" } })).toBe("rendimento do investimento · Nubank · por Ricardo");
  });
  it("rowViewOf só muda a linha convertida; candidata e sem oferta voltam o mesmo objeto", () => {
    const base = { id: 1, desc: "Rendimento", method: "Pix", investmentYield: null };
    expect(rowViewOf(base)).toBe(base);
    const cand = { ...base, investmentYield: { ...y, status: "candidate" } };
    expect(rowViewOf(cand)).toBe(cand);
    const conv = { ...base, investmentYield: y };
    const view = rowViewOf(conv);
    expect(view).toMatchObject({ desc: "Rendimento · Nubank", method: "rendimento do investimento · Nubank", id: 1 });
    expect(rowViewOf(conv)).toBe(view);
    expect(conv.desc).toBe("Rendimento");
  });
});

describe("aviso (CV10)", () => {
  it("frase positiva com a instituição e o mês de competência", () => {
    expect(convertedNoticeText("Nubank", "2026-10")).toBe("Agora conta como rendimento: Nubank. Saiu das receitas de outubro.");
  });
});

describe("mês desconhecido (revisão #523, 8)", () => {
  it("nunca imprime 'null': a parte 'de {mês}' sai", () => {
    const e = buildEffect({ ...preview, income_month: null }, null);
    expect(e.incomeLine).toBe("Receitas: R$ 6.296,15 → R$ 6.200,00");
    expect(e.gainLine).toBe("Nubank rendeu: +R$ 96,15");
    expect(convertedNoticeText("Nubank", null)).toBe("Agora conta como rendimento: Nubank. Saiu das receitas.");
    expect(JSON.stringify([e, convertedNoticeText("Nubank", "x")])).not.toContain("null");
  });
});
