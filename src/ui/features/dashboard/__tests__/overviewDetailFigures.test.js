import { describe, expect, it } from "vitest";
import { barLayout, daysLeftText, entriesText, growthRows, monthLabel, rhythmForecast } from "../overviewDetailFigures.js";

const money = (amount, currency = "BRL") => ({ amount: String(amount), currency });

describe("rhythmForecast — quanto já passou da renda (overIncome)", () => {
  it.each([
    [{ spent: 5140.4, periodIncome: 4500.1 }, 640.3],
    [{ spent: 4500.1, periodIncome: 4500.1 }, 0],
    [{ spent: 400, periodIncome: 4800 }, 0],
  ])("%j → %d", (input, expected) => {
    expect(rhythmForecast({ ...input, elapsedDays: 15, periodDays: 30 }).overIncome).toBeCloseTo(expected, 6);
  });
});

describe("rhythmForecast — a previsão do mês (D)", () => {
  it("é o gasto ÷ dias passados × dias do período (média deste mês repetida até o fim)", () => {
    const f = rhythmForecast({ spent: 4770, periodIncome: 6500, elapsedDays: 20, periodDays: 30 });
    expect(f.projected).toBeCloseTo(7155, 5);
    expect(f.spentPerDay).toBeCloseTo(238.5, 5);
    expect(f.remainingDays).toBe(10);
    // Meta por dia: o que sobra da renda dividido pelos dias que FALTAM (hoje não conta): (6500 − 4770) ÷ 10.
    expect(f.target).toBeCloseTo(173, 5);
  });

  it("a diferença sai dos valores EXIBIDOS (previsão e renda arredondadas): nunca difere R$ 1 do que está na tela", () => {
    // 5000 ÷ 7 × 31 = 22142,857… e renda 22141,6: exibidos 22.143 e 22.142; o cálculo bruto daria 1,257 → 1, mas o par exibido dá 1.
    const f = rhythmForecast({ spent: 5000, periodIncome: 22141.6, elapsedDays: 7, periodDays: 31 });
    expect(f.projectedRound).toBe(22143);
    expect(f.incomeRound).toBe(22142);
    expect(f.diff).toBe(f.projectedRound - f.incomeRound);
    // Outro par em que o arredondamento muda o resultado: 100,4 − 99,6 = 0,8 (→ 1), exibidos 100 e 100 → 0.
    const g = rhythmForecast({ spent: 100.4, periodIncome: 99.6, elapsedDays: 1, periodDays: 1 });
    expect(g.projectedRound - g.incomeRound).toBe(0);
    expect(g.diff).toBe(0);
  });

  it("a Sobra do verde nunca é negativa, no limite gasto = previsto ± R$ 0,50 (dia 15 de 30, renda 4.800)", () => {
    for (const spent of [2399.5, 2400, 2400.4]) {
      const f = rhythmForecast({ spent, periodIncome: 4800, elapsedDays: 15, periodDays: 30 });
      expect(f.surplus).toBeGreaterThanOrEqual(0);
    }
    // 2.399,5 → previsão 4.799 → sobra 1; 2.400,4 → previsão 4.800,8 (exibe 4.801) → sobra 0, não −1.
    expect(rhythmForecast({ spent: 2399.5, periodIncome: 4800, elapsedDays: 15, periodDays: 30 }).surplus).toBe(1);
    expect(rhythmForecast({ spent: 2400.4, periodIncome: 4800, elapsedDays: 15, periodDays: 30 }).surplus).toBe(0);
  });

  it("no último dia não há 'por dia': sem meta e sem dias restantes", () => {
    const f = rhythmForecast({ spent: 6000, periodIncome: 6500, elapsedDays: 30, periodDays: 30 });
    expect(f.remainingDays).toBe(0);
    expect(f.target).toBeNull();
  });

  it("já passou da renda: não existe meta que feche dentro dela", () => {
    const f = rhythmForecast({ spent: 7000, periodIncome: 6500, elapsedDays: 20, periodDays: 30 });
    expect(f.target).toBeNull();
  });

  it("sem dias passados ou sem valor: nada a prever (null, nunca zero)", () => {
    expect(rhythmForecast({ spent: 100, periodIncome: 6500, elapsedDays: 0, periodDays: 30 })).toBeNull();
    expect(rhythmForecast({ spent: null, periodIncome: 6500, elapsedDays: 5, periodDays: 30 })).toBeNull();
  });
});

describe("growthRows — 'Onde mais cresceu' (D)", () => {
  const trendAlert = (tag, name, spent, average, currency = "BRL") => ({
    category: { tag_id: tag, name },
    trend: { spent: money(spent, currency), average: money(average, currency) },
  });

  it("até 3 categorias, a maior alta primeiro, só as que subiram, na moeda base", () => {
    const rows = growthRows(
      [
        trendAlert("a", "Transporte", 195, 100),
        trendAlert("b", "Alimentação", 640, 300),
        trendAlert("c", "Lazer", 90, 100),
        trendAlert("d", "Delivery", 280, 100),
        trendAlert("e", "Saúde", 900, 100, "USD"),
        trendAlert("f", "Casa", 150, 100),
      ],
      [],
      "BRL",
    );
    expect(rows.map((r) => [r.name, r.increase])).toEqual([["Alimentação", 340], ["Delivery", 180], ["Transporte", 95]]);
  });

  it("a mesma categoria não entra duas vezes (aviso de orçamento + tendência)", () => {
    const rows = growthRows([trendAlert("a", "Lazer", 500, 300), trendAlert("a", "Lazer", 500, 300)], [], "BRL");
    expect(rows).toHaveLength(1);
  });

  it("categoria 'em dia' que passou da média também cresce; a mesma tag num aviso e em dia fica com a MAIOR alta", () => {
    const onTrack = [{ category: { tag_id: "m", name: "Moradia" }, spent: money(1900), average: money(1800) }];
    expect(growthRows([], onTrack, "BRL")).toEqual([{ tagId: "m", name: "Moradia", increase: 100, currency: "BRL" }]);
    const dup = growthRows([trendAlert("m", "Moradia", 2000, 1800)], onTrack, "BRL");
    expect(dup).toHaveLength(1);
    expect(dup[0].increase).toBe(200);
  });

  it("sem nenhuma alta: lista vazia (a seção some)", () => {
    expect(growthRows([trendAlert("a", "Lazer", 90, 100)], [{ category: { tag_id: "z", name: "Moradia" }, spent: money(100), average: money(100) }], "BRL")).toEqual([]);
  });
});

describe("textos do detalhe", () => {
  it("'Faltam N dias' não conta hoje; no último dia vira 'último dia do mês' e não tem 'por dia'", () => {
    expect(daysLeftText(10, "R$ 8")).toBe("faltam 10 dias · cerca de R$ 8 por dia");
    expect(daysLeftText(1, "R$ 8")).toBe("falta 1 dia · cerca de R$ 8 por dia");
    expect(daysLeftText(10, null)).toBe("faltam 10 dias");
    expect(daysLeftText(0, "R$ 8")).toBe("último dia do mês");
  });

  it("'N lançamentos · média de R$ X por lançamento' (nunca 'pedidos')", () => {
    expect(entriesText(12, "R$ 45")).toBe("12 lançamentos · média de R$ 45 por lançamento");
    expect(entriesText(1, "R$ 540")).toBe("1 lançamento · média de R$ 540 por lançamento");
    expect(entriesText(0, null)).toBeNull();
    expect(entriesText(null, null)).toBeNull();
  });

  it("nomes de mês curtos para as barras", () => {
    expect(monthLabel("2026-08")).toBe("ago");
    expect(monthLabel("2026-11-20")).toBe("nov");
  });
});

describe("barLayout — barras proporcionais e linha na mesma escala", () => {
  it("a maior barra (ou a linha) ocupa o máximo; as demais são proporcionais", () => {
    const l = barLayout([860, 920, 920, 1240], 900, 100);
    expect(l.heights).toEqual([69, 74, 74, 100]);
    expect(l.line).toBe(73);
  });
  it("tudo zero: barras de altura zero, sem divisão por zero", () => {
    expect(barLayout([0, 0], 0, 100)).toEqual({ heights: [0, 0], line: 0 });
  });
});

describe("growthRows — ausência não vira zero", () => {
  it("a média sem valor (amount: null) não conta como 0: a categoria não 'cresceu' R$ 50", () => {
    const alerts = [{ category: { tag_id: "t1", name: "Lazer" }, trend: { spent: money(50), average: { amount: null, currency: "BRL" } } }];
    expect(growthRows(alerts, [], "BRL")).toEqual([]);
  });
  it("com a média conhecida (inclusive 0) a alta aparece", () => {
    const alerts = [{ category: { tag_id: "t1", name: "Lazer" }, trend: { spent: money(50), average: money("0.00") } }];
    expect(growthRows(alerts, [], "BRL")).toEqual([{ tagId: "t1", name: "Lazer", increase: 50, currency: "BRL" }]);
  });
});
