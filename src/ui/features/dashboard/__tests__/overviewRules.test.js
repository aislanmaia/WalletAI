import { describe, it, expect } from "vitest";
import {
  balanceTone,
  greetingFor,
  hasNegativeBalance,
  overviewVerdict,
  periodRhythm,
  pickStatement,
} from "../overviewRules.js";

/** Formatadores determinísticos: o teste prende o TEXTO, não a formatação de moeda. */
const fmt = {
  money: (v) => `R$ ${Number(v).toFixed(2).replace(".", ",")}`,
  whole: (v) => `R$ ${Math.round(Math.abs(v))}`,
};

/** Entrada-base: nenhum estado se aplica. Cada teste liga só o que quer provar. */
const base = (over = {}) => ({
  fmt,
  monthName: "novembro",
  noActivity: false,
  baseCurrency: "BRL",
  balances: [{ currency: "BRL", amount: 1000 }],
  noIncomeSoFar: false,
  incomeToday: 0,
  pace: null,
  dueInvoice: null,
  budgetAlert: null,
  ...over,
});

const text = (st) => st.segments.map((s) => s.text).join("");
const strong = (st) => st.segments.filter((s) => s.strong).map((s) => s.text);

describe("periodRhythm — gasto acumulado contra o previsto pela renda", () => {
  const today = new Date(2026, 10, 27); // 27/11/2026, mês de 30 dias

  it("mês corrente: previsto = renda × dias decorridos ÷ dias do mês", () => {
    const r = periodRhythm({ spent: 512.4, monthlyIncome: 4800, rangeStart: "2026-11-01", rangeEnd: "2026-11-30", today });
    expect(r.expected).toBeCloseTo(4320, 6);
    expect(r.diff).toBe(-3808);
    expect(r.points).toBeCloseTo((-3808 / 4800) * 100, 6);
  });

  it("gasto acima do previsto dá diferença e pontos positivos", () => {
    const r = periodRhythm({ spent: 4960, monthlyIncome: 4800, rangeStart: "2026-11-01", rangeEnd: "2026-11-30", today });
    expect(r.diff).toBeCloseTo(640, 6);
    expect(r.points).toBeCloseTo((640 / 4800) * 100, 6);
  });

  it("sem renda, ou renda zero: não há régua", () => {
    const args = { spent: 100, rangeStart: "2026-11-01", rangeEnd: "2026-11-30", today };
    expect(periodRhythm({ ...args, monthlyIncome: null })).toBeNull();
    expect(periodRhythm({ ...args, monthlyIncome: 0 })).toBeNull();
  });

  it("gasto desconhecido não vira zero", () => {
    expect(periodRhythm({ spent: null, monthlyIncome: 4800, rangeStart: "2026-11-01", rangeEnd: "2026-11-30", today })).toBeNull();
  });

  it("a diferença é arredondada UMA vez, para reais inteiros; os pontos saem dela (R$ 0,30 não é 'a mais')", () => {
    const r = periodRhythm({ spent: 4320.3, monthlyIncome: 4800, rangeStart: "2026-11-01", rangeEnd: "2026-11-30", today });
    expect(r.diff).toBe(0);
    expect(r.points).toBe(0);
    expect(periodRhythm({ spent: 4320.6, monthlyIncome: 4800, rangeStart: "2026-11-01", rangeEnd: "2026-11-30", today }).diff).toBe(1);
  });

  it("período de um mês só mas parcial: renda e previsto proporcionais aos dias", () => {
    // 11 a 20/11 (10 dias): renda do recorte = 4800 × 10/30 = 1600; hoje 15 → 5 dias → previsto 800.
    const r = periodRhythm({ spent: 800, monthlyIncome: 4800, rangeStart: "2026-11-11", rangeEnd: "2026-11-20", today: new Date(2026, 10, 15) });
    expect(r.periodIncome).toBeCloseTo(1600, 6);
    expect(r.expected).toBeCloseTo(800, 6);
    expect(r.points).toBeCloseTo(0, 6);
  });

  it("mês encerrado: previsto é a renda inteira", () => {
    const r = periodRhythm({ spent: 5000, monthlyIncome: 4800, rangeStart: "2026-10-01", rangeEnd: "2026-10-31", today });
    expect(r.expected).toBeCloseTo(4800, 6);
    expect(r.diff).toBeCloseTo(200, 6);
  });

  it("os pontos do ritmo se medem pela renda MENSAL, mesmo num recorte parcial", () => {
    // 11 a 20/11: previsto até 15/11 = 800. Gasto 1280 → diferença 480 = 10% da renda mensal (4800), não 30% da do recorte (1600).
    const r = periodRhythm({ spent: 1280, monthlyIncome: 4800, rangeStart: "2026-11-11", rangeEnd: "2026-11-20", today: new Date(2026, 10, 15) });
    expect(r.diff).toBeCloseTo(480, 6);
    expect(r.points).toBeCloseTo(10, 6);
  });

  it("período que cruza meses não tem régua mensal", () => {
    expect(periodRhythm({ spent: 100, monthlyIncome: 4800, rangeStart: "2026-10-20", rangeEnd: "2026-11-10", today })).toBeNull();
  });

  it("período que ainda não começou: nada previsto até hoje", () => {
    const r = periodRhythm({ spent: 0, monthlyIncome: 4800, rangeStart: "2026-12-01", rangeEnd: "2026-12-31", today });
    expect(r.expected).toBe(0);
  });
});

describe("pickStatement — a primeira linha da tabela que se aplica", () => {
  it("1 · conta negativa sem receita no mês → urgente, 'no vermelho', ação Registrar receita", () => {
    const st = pickStatement(base({ balances: [{ currency: "BRL", amount: -2005.29 }], noIncomeSoFar: true }));
    expect(st.id).toBe("negative-no-income");
    expect(st.level).toBe("urgent");
    expect(text(st)).toBe("Sua conta está no vermelho e ainda não entrou receita em novembro.");
    expect(strong(st)).toEqual(["no vermelho"]);
    expect(st.action).toEqual({ kind: "register-income", label: "Registrar receita", style: "button" });
  });

  it("conta negativa MAS com receita no mês não é a linha 1", () => {
    const st = pickStatement(base({ balances: [{ currency: "BRL", amount: -50 }], noIncomeSoFar: false }));
    expect(st?.id).not.toBe("negative-no-income");
  });

  // Revisão de conjunto, achado 2: o sinal é o do servidor ("nenhuma receita neste mês até agora"), não a receita
  // do período inteiro: o salário lançado para 30/11 existe no período e ainda não entrou.
  it("o salário datado no futuro não desliga a linha 1: vale o sinal 'não entrou receita até hoje'", () => {
    const st = pickStatement(base({ balances: [{ currency: "BRL", amount: -50 }], noIncomeSoFar: true, periodIncome: 6000 }));
    expect(st.id).toBe("negative-no-income");
  });

  it("2 · fatura vence hoje → urgente, valor em negrito, ação Marcar como paga", () => {
    const st = pickStatement(base({ dueInvoice: { cardName: "Principal", amount: 1638.25, status: "closed" } }));
    expect(st.id).toBe("invoice-due-today");
    expect(st.level).toBe("urgent");
    expect(text(st)).toBe("A fatura do Principal (R$ 1638,25) vence hoje.");
    expect(strong(st)).toEqual(["R$ 1638,25"]);
    expect(st.action).toEqual({ kind: "mark-invoice-paid", label: "Marcar como paga", style: "button" });
  });

  it("fatura ainda aberta que vence hoje: mesma frase, mas a ação é Ver fatura (só fechada se marca paga)", () => {
    const st = pickStatement(base({ dueInvoice: { cardName: "Loja", amount: 90, status: "open" } }));
    expect(st.id).toBe("invoice-due-today");
    expect(st.action).toEqual({ kind: "view-invoice", label: "Ver fatura →", style: "link" });
  });

  it("3 · orçamento a 86% → atenção, categoria e % em negrito, 'faltam 10 dias', ação Ver Lazer →", () => {
    const st = pickStatement(base({ budgetAlert: { categoryName: "Lazer", categoryTagId: "tag-lazer", usagePercent: 86, daysRemaining: 10 } }));
    expect(st.id).toBe("budget-near-limit");
    expect(st.level).toBe("attention");
    expect(text(st)).toBe("Lazer já usou 86% do orçamento e faltam 10 dias.");
    expect(strong(st)).toEqual(["Lazer"]);
    expect(st.action).toEqual({ kind: "view-category", label: "Ver Lazer →", style: "link", categoryName: "Lazer", categoryTagId: "tag-lazer" });
  });

  it("último dia do mês (0 dias restantes): 'hoje é o último dia do mês', nunca 'faltam 0 dias' (QA4 BUG-04)", () => {
    const st = pickStatement(base({ budgetAlert: { categoryName: "Lazer", categoryTagId: "tag-lazer", usagePercent: 86, daysRemaining: 0 } }));
    expect(text(st)).toBe("Lazer já usou 86% do orçamento e hoje é o último dia do mês.");
    expect(text(st)).not.toMatch(/faltam|0 dias/);
  });

  it("sem a contagem de dias (null/undefined): a frase não cita dias, nunca 'hoje é o null'", () => {
    for (const daysRemaining of [null, undefined]) {
      const st = pickStatement(base({ budgetAlert: { categoryName: "Lazer", categoryTagId: "tag-lazer", usagePercent: 86, daysRemaining } }));
      expect(text(st)).toBe("Lazer já usou 86% do orçamento.");
    }
  });

  it("falta 1 dia no singular; o percentual é arredondado", () => {
    const st = pickStatement(base({ budgetAlert: { categoryName: "Lazer", usagePercent: 85.6, daysRemaining: 1 } }));
    expect(text(st)).toBe("Lazer já usou 86% do orçamento e falta 1 dia.");
  });

  it("4 · gasto R$ 640 acima do previsto → atenção, valor inteiro em negrito, ação Ver para onde foi →", () => {
    const st = pickStatement(base({ pace: { diff: 640.2, points: 13.3 } }));
    expect(st.id).toBe("above-forecast");
    expect(st.level).toBe("attention");
    expect(text(st)).toBe("Você gastou R$ 640 a mais que o previsto até hoje.");
    expect(strong(st)).toEqual(["R$ 640 a mais"]);
    expect(st.action).toEqual({ kind: "see-where-it-went", label: "Ver para onde foi →", style: "link" });
  });

  it("5 · entrou receita hoje e a conta voltou ao azul → bom, ação Ver o que entrou →", () => {
    const st = pickStatement(base({ incomeToday: 6500, balances: [{ currency: "BRL", amount: 4494.71 }] }));
    // Antes da receita o saldo era 4494,71 − 6500 < 0: voltou ao azul.
    expect(st.id).toBe("income-today");
    expect(st.level).toBe("good");
    expect(text(st)).toBe("Entrou R$ 6500,00 hoje e a conta voltou ao azul.");
    expect(strong(st)).toEqual(["R$ 6500,00"]);
    expect(st.action).toEqual({ kind: "see-income", label: "Ver o que entrou →", style: "link" });
  });

  it("receita hoje com a conta que já estava no azul: não é 'voltou ao azul'", () => {
    const st = pickStatement(base({ incomeToday: 500, balances: [{ currency: "BRL", amount: 4000 }] }));
    expect(st?.id).not.toBe("income-today");
  });

  it("receita hoje com o saldo em OUTRA moeda que a base: não dá para abater, não é 'voltou ao azul'", () => {
    const st = pickStatement(base({ incomeToday: 6500, balances: [{ currency: "USD", amount: 100 }] }));
    expect(st?.id).not.toBe("income-today");
  });

  it("6 · mês tranquilo: R$ 613 abaixo do previsto → bom, sem ação", () => {
    const st = pickStatement(base({ pace: { diff: -613.4, points: -9 } }));
    expect(st.id).toBe("calm-month");
    expect(st.level).toBe("good");
    expect(text(st)).toBe("Novembro segue tranquilo: você gastou R$ 613 a menos que o previsto até hoje.");
    expect(strong(st)).toEqual(["R$ 613 a menos"]);
    expect(st.action).toBeNull();
  });

  it("gasto no previsto (diferença que arredonda a zero) não afirma 'a mais' nem 'a menos'", () => {
    expect(pickStatement(base({ pace: { diff: 0.3, points: 0 } }))).toBeNull();
    expect(pickStatement(base({ pace: { diff: -0.3, points: 0 } }))).toBeNull();
  });

  it("mês tranquilo exige saldo conhecido: sem saldo não há frase boa", () => {
    expect(pickStatement(base({ balances: null, pace: { diff: -613, points: -9 } }))).toBeNull();
  });

  it("conta negativa não pode ser descrita como 'tranquila'", () => {
    // Com receita no mês, sem linha 1; o gasto está abaixo do previsto — mas o saldo é negativo.
    expect(pickStatement(base({ balances: [{ currency: "BRL", amount: -10 }], pace: { diff: -300, points: -6 } }))).toBeNull();
  });

  it("7 · período sem lançamentos (conta no azul) precede todas as linhas", () => {
    const st = pickStatement(base({
      noActivity: true,
      monthName: "dezembro",
      dueInvoice: { cardName: "Principal", amount: 10, status: "closed" },
      budgetAlert: { categoryName: "Lazer", usagePercent: 90, daysRemaining: 3 },
      pace: { diff: 900, points: 20 },
    }));
    expect(st.id).toBe("no-activity");
    expect(st.level).toBe("good");
    expect(text(st)).toBe("Dezembro começou com a conta no azul. Bom momento para registrar as primeiras contas do mês.");
    expect(strong(st)).toEqual(["Dezembro começou"]);
    expect(st.action).toBeNull();
  });

  it("período sem lançamentos com conta NEGATIVA não diz 'no azul': cai na regra da conta no vermelho", () => {
    const st = pickStatement(base({ noActivity: true, noIncomeSoFar: true, balances: [{ currency: "BRL", amount: -10 }] }));
    expect(st.id).toBe("negative-no-income");
  });

  it("período sem lançamentos com saldo desconhecido não afirma 'no azul'", () => {
    expect(pickStatement(base({ noActivity: true, balances: null }))).toBeNull();
  });

  describe("prioridade: com dois estados ao mesmo tempo vale o de cima da tabela", () => {
    it("conta negativa + orçamento em 86% → a frase da conta negativa", () => {
      const st = pickStatement(base({
        balances: [{ currency: "BRL", amount: -100 }],
        noIncomeSoFar: true,
        budgetAlert: { categoryName: "Lazer", usagePercent: 86, daysRemaining: 10 },
      }));
      expect(st.id).toBe("negative-no-income");
    });

    it("fatura hoje + orçamento 86% → a fatura", () => {
      const st = pickStatement(base({
        dueInvoice: { cardName: "Principal", amount: 10, status: "closed" },
        budgetAlert: { categoryName: "Lazer", usagePercent: 86, daysRemaining: 10 },
      }));
      expect(st.id).toBe("invoice-due-today");
    });

    it("orçamento 86% + gasto acima do previsto → o orçamento", () => {
      const st = pickStatement(base({
        budgetAlert: { categoryName: "Lazer", usagePercent: 86, daysRemaining: 10 },
        pace: { diff: 640, points: 13 },
      }));
      expect(st.id).toBe("budget-near-limit");
    });

    it("gasto acima do previsto + receita hoje → o gasto acima", () => {
      const st = pickStatement(base({
        pace: { diff: 640, points: 13 },
        incomeToday: 6500,
        balances: [{ currency: "BRL", amount: 100 }],
      }));
      expect(st.id).toBe("above-forecast");
    });

    it("receita hoje + mês tranquilo → a receita", () => {
      const st = pickStatement(base({
        pace: { diff: -613, points: -9 },
        incomeToday: 6500,
        balances: [{ currency: "BRL", amount: 100 }],
      }));
      expect(st.id).toBe("income-today");
    });
  });

  it("nenhuma linha se aplica → null (a tela não inventa frase)", () => {
    expect(pickStatement(base())).toBeNull();
  });

  it("duas moedas: conta é negativa se QUALQUER moeda estiver negativa (sem somar)", () => {
    const st = pickStatement(base({ noIncomeSoFar: true, balances: [{ currency: "BRL", amount: 5000 }, { currency: "USD", amount: -20 }] }));
    expect(st.id).toBe("negative-no-income");
  });
});

describe("overviewVerdict — Bom / Atenção / Urgente", () => {
  it("saldo negativo leva a Urgente mesmo com o ritmo bom", () => {
    const calm = { level: "good" };
    expect(overviewVerdict({ statement: calm, balanceNegative: true, totalsKnown: true })).toBe("urgent");
  });

  it("sem saldo negativo, o nível da frase escolhida", () => {
    expect(overviewVerdict({ statement: { level: "attention" }, balanceNegative: false, totalsKnown: true })).toBe("attention");
    expect(overviewVerdict({ statement: { level: "urgent" }, balanceNegative: false, totalsKnown: true })).toBe("urgent");
    expect(overviewVerdict({ statement: { level: "good" }, balanceNegative: false, totalsKnown: true })).toBe("good");
  });

  it("sem frase e com totais conhecidos: Bom", () => {
    expect(overviewVerdict({ statement: null, balanceNegative: false, totalsKnown: true })).toBe("good");
  });

  it("sem saldo conhecido (totais ok) o veredito é neutro, não Bom", () => {
    expect(overviewVerdict({ statement: null, balanceNegative: false, totalsKnown: false })).toBe("neutral");
    expect(overviewVerdict({ statement: { level: "good" }, balanceNegative: false, totalsKnown: false })).toBe("neutral");
  });

  it("totais desconhecidos sem nada urgente: neutro, nunca um Bom confiante", () => {
    expect(overviewVerdict({ statement: null, balanceNegative: false, totalsKnown: false })).toBe("neutral");
  });
});

describe("balanceTone — a cor do card", () => {
  it("vermelho com saldo total negativo, mesmo com veredito bom", () => {
    expect(balanceTone({ balanceNegative: true, verdict: "good" })).toBe("red");
  });
  it("âmbar com veredito Atenção", () => {
    expect(balanceTone({ balanceNegative: false, verdict: "attention" })).toBe("amber");
  });
  it("verde nos demais, inclusive o período sem lançamentos", () => {
    expect(balanceTone({ balanceNegative: false, verdict: "good" })).toBe("green");
  });
  it("Urgente por outro motivo (fatura que vence hoje) com saldo positivo é âmbar, não vermelho", () => {
    expect(balanceTone({ balanceNegative: false, verdict: "urgent" })).toBe("amber");
  });
  it("saldo desconhecido (sem lista de saldos) fica neutro, mesmo com veredito Atenção ou Urgente", () => {
    expect(balanceTone({ balanceNegative: false, verdict: "urgent", balanceKnown: false })).toBe("neutral");
    expect(balanceTone({ balanceNegative: false, verdict: "attention", balanceKnown: false })).toBe("neutral");
  });
  it("veredito neutro (totais desconhecidos) não pinta de verde", () => {
    expect(balanceTone({ balanceNegative: false, verdict: "neutral" })).toBe("neutral");
  });
});

describe("greetingFor — pela hora local", () => {
  it.each([
    [5, "Bom dia"],
    [11, "Bom dia"],
    [12, "Boa tarde"],
    [17, "Boa tarde"],
    [18, "Boa noite"],
    [2, "Boa noite"],
  ])("%sh → %s", (h, expected) => {
    expect(greetingFor(new Date(2026, 10, 27, h, 30))).toBe(expected);
  });
});

describe("conta negativa sem receita vence a fatura que vence hoje", () => {
  it("a linha 1 (negative-no-income) precede a linha 2 (fatura de hoje)", () => {
    const st = pickStatement(
      base({
        balances: [{ currency: "BRL", amount: -50 }],
        noIncomeSoFar: true,
        dueInvoice: { cardName: "Principal", amount: 100, currency: "BRL", status: "closed" },
      }),
    );
    expect(st.id).toBe("negative-no-income");
    expect(st.action.kind).toBe("register-income");
  });
});

describe("hasNegativeBalance — qualquer moeda negativa, em qualquer posição", () => {
  it("moeda negativa primeiro (BRL −20, USD 300)", () => {
    expect(hasNegativeBalance([{ currency: "BRL", amount: -20 }, { currency: "USD", amount: 300 }])).toBe(true);
  });
  it("moeda negativa por último e tudo positivo", () => {
    expect(hasNegativeBalance([{ currency: "BRL", amount: 20 }, { currency: "USD", amount: -300 }])).toBe(true);
    expect(hasNegativeBalance([{ currency: "BRL", amount: 0 }, { currency: "USD", amount: 300 }])).toBe(false);
  });
  it("saldo desconhecido não é negativo", () => {
    expect(hasNegativeBalance(null)).toBe(false);
  });
});
