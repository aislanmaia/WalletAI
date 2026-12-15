/**
 * R-G1 a R-G19 (SPEC-telas A3): uma regra por bloco, com o exemplo da tabela e os casos-limite.
 * Goldens: os números da tabela vêm de `qa/dividas-boards/numbers/*.py` (citados em cada linha da SPEC); as taxas anuais
 * foram conferidas fora do código com `Decimal` (Python): (1,0179)^12 − 1 = 0,23726… → 23,73%; (1,0179548)^12 − 1 =
 * 0,23806… → 23,81%; (1,12)^(1/12) − 1 = 0,0094887… → 0,95%.
 */
// O fuso fixo prova R-G7: em Fortaleza (UTC−3), 31/12 às 23h30 já é 01/01 em UTC.
process.env.TZ = "America/Fortaleza";

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ABSENT,
  UNAVAILABLE_REASON,
  actionAvailability,
  amortizationLabel,
  annualFromMonthly,
  authorshipLine,
  authorshipListMeta,
  blockState,
  debtRequestKey,
  engineValue,
  fmtAxisMoney,
  fmtAxisMonth,
  fmtDate,
  fmtDayMonth,
  fmtEstimate,
  fmtEstimatedRate,
  fmtMoney,
  fmtMonthName,
  fmtMonthYear,
  fmtParamMoney,
  fmtPercent,
  fmtRate,
  fmtSignedMoney,
  installmentsSummary,
  isCalculationUnavailable,
  localDateOf,
  monthlyFromAnnual,
  ordinal,
  ordinalOf,
  ordinalRange,
  persistentAlerts,
  productTypeLabel,
  remainingTotalText,
} from "../debtFormat.js";

const brl = (amount) => ({ amount, currency: "BRL" });

describe("R-G1 ausência nunca vira zero", () => {
  it("null em dinheiro, taxa e estimativa vira “—”", () => {
    expect(ABSENT).toBe("—");
    expect(fmtMoney(null)).toBe("—");
    expect(fmtMoney(undefined)).toBe("—");
    expect(fmtMoney({ amount: null, currency: "BRL" })).toBe("—");
    expect(fmtRate(null)).toBe("—");
    expect(fmtEstimate(null)).toBe("—");
    expect(fmtSignedMoney(null)).toBe("—");
  });
  it("zero de verdade aparece: \"0.00\" → “R$ 0,00”", () => {
    expect(fmtMoney(brl("0.00"))).toBe("R$ 0,00");
  });
  it("lixo no fio nunca vira número inventado", () => {
    expect(fmtMoney(brl("abc"))).toBe("—");
    expect(fmtMoney(brl(""))).toBe("—");
  });
});

describe("R-G2 erro nunca vira vazio", () => {
  it("erro é erro; sem dado não é “vazio”", () => {
    expect(blockState({ status: "error", data: null })).toBe("error");
    expect(blockState({ status: "loading", data: null })).toBe("loading");
    expect(blockState({ status: "ready", data: { items: [] } })).toBe("ready");
    expect(blockState({ status: "idle", data: null })).toBe("loading");
  });
  it("erro com dado em memória: mostra erro (sem dado velho de outra resposta)", () => {
    expect(blockState({ status: "ready", data: { items: [1] }, refreshError: { status: 500 } })).toBe("error");
  });
});

describe("R-G3 formato de dinheiro", () => {
  it("“R$ 1.873,47” e negativo de Transações “−R$ 1.992,00” (U+2212)", () => {
    expect(fmtMoney(brl("1873.47"))).toBe("R$ 1.873,47");
    expect(fmtMoney(brl("366783.88"))).toBe("R$ 366.783,88");
    expect(fmtSignedMoney(brl("-1992.00"))).toBe("−R$ 1.992,00");
    expect(fmtSignedMoney(brl("20000.00"))).toBe("+R$ 20.000,00");
  });
  it("moeda ≠ BRL usa o símbolo do registro, nunca “R$”", () => {
    expect(fmtMoney({ amount: "4200.00", currency: "USD" })).toBe("US$ 4.200,00");
  });
  it("valor solto pede a moeda; sem moeda nenhuma é “—”, nunca real suposto", () => {
    expect(fmtMoney("437.90", "BRL")).toBe("R$ 437,90");
    expect(fmtMoney("437.90")).toBe("—");
  });
});

describe("R-G4 taxa do contrato", () => {
  const month = { value: "0.0179", period: "month", basis: "effective" };
  const year = { value: "0.237261138843657862667", period: "year", basis: "effective" };
  it("lista “1,79% a.m.”, frases “1,79% ao mês”; anual “23,73% a.a.” / “23,73% ao ano”", () => {
    expect(fmtRate(month)).toBe("1,79% a.m.");
    expect(fmtRate(month, { style: "long" })).toBe("1,79% ao mês");
    expect(fmtRate(year)).toBe("23,73% a.a.");
    expect(fmtRate(year, { style: "long" })).toBe("23,73% ao ano");
  });
  it("0,0179 ao mês → 23,73% ao ano (2 casas)", () => {
    expect(fmtPercent(annualFromMonthly("0.0179"), 2)).toBe("23,73");
  });
  it("taxa anual informada → mensal equivalente (1+a)^(1/12)−1", () => {
    expect(fmtPercent(monthlyFromAnnual("0.12"), 2)).toBe("0,95");
    expect(fmtPercent(monthlyFromAnnual(annualFromMonthly("0.0179")), 4)).toBe("1,7900");
  });
  it("taxa zero aparece como zero", () => {
    expect(fmtRate({ value: "0", period: "month", basis: "effective" })).toBe("0,00% a.m.");
  });
});

describe("R-G5 taxa estimada", () => {
  it("2 casas “≈ 1,79%”, “≈ 2,75%”", () => {
    expect(fmtEstimatedRate("0.0179")).toBe("≈ 1,79%");
    expect(fmtEstimatedRate("0.0275")).toBe("≈ 2,75%");
  });
  it("3 casas nas frases de comparação: 1,795% e 1,807%", () => {
    expect(fmtEstimatedRate("0.0179548", { decimals: 3 })).toBe("≈ 1,795%");
    expect(fmtEstimatedRate("0.01807", { decimals: 3 })).toBe("≈ 1,807%");
  });
  it("anual sempre 2 casas: 0,0179548 ao mês → 23,81%", () => {
    expect(fmtPercent(annualFromMonthly("0.0179548"), 2)).toBe("23,81");
  });
  it("aceita Rate do fio", () => {
    expect(fmtEstimatedRate({ value: "0.0179", period: "month", basis: "effective" })).toBe("≈ 1,79%");
  });
});

describe("R-G6 estimativa de quitação", () => {
  it("sem centavos, metade para cima no real: 50.139,01 → “≈ R$ 50.139”; 17.305,67 → “≈ R$ 17.306”", () => {
    expect(fmtEstimate(brl("50139.01"))).toBe("≈ R$ 50.139");
    expect(fmtEstimate(brl("17305.67"))).toBe("≈ R$ 17.306");
  });
  it("metade exata sobe; abaixo da metade desce", () => {
    expect(fmtEstimate(brl("35067.50"))).toBe("≈ R$ 35.068");
    expect(fmtEstimate(brl("35067.49"))).toBe("≈ R$ 35.067");
  });
  it("no dia de um valor do banco anotado: valor exato, sem “≈”", () => {
    expect(fmtEstimate(brl("50010.00"), { exact: true })).toBe("R$ 50.010,00");
  });
});

describe("R-G7 datas locais (nunca UTC)", () => {
  it("“10/12/2026”, curta “10/12”, mês “nov/2029”, eixo “nov/25”", () => {
    expect(fmtDate("2026-12-10")).toBe("10/12/2026");
    expect(fmtDayMonth("2026-12-10")).toBe("10/12");
    expect(fmtMonthYear("2029-11-10")).toBe("nov/2029");
    expect(fmtAxisMonth("2025-11-10")).toBe("nov/25");
    expect(fmtMonthName("2027-01-10")).toBe("janeiro");
    expect(fmtMonthName("2026-03-10")).toBe("março");
    expect(fmtMonthName(null)).toBe("—");
  });
  it("eixo Y do gráfico: “R$ 60 mil”, “R$ 1,3 mi”, “R$ 0”; ausência “—”", () => {
    expect(fmtAxisMoney("60000", "BRL")).toBe("R$ 60 mil");
    expect(fmtAxisMoney("30000.00", "BRL")).toBe("R$ 30 mil");
    expect(fmtAxisMoney("1250000", "BRL")).toBe("R$ 1,3 mi");
    expect(fmtAxisMoney("0", "BRL")).toBe("R$ 0");
    expect(fmtAxisMoney(null, "BRL")).toBe("—");
  });
  it("virada de ano: 31/12 às 23h30 em Fortaleza ainda é 31/12 (toISOString daria 01/01)", () => {
    const night = new Date(2026, 11, 31, 23, 30);
    expect(night.toISOString().slice(0, 10)).toBe("2027-01-01");
    expect(localDateOf(night.toISOString())).toBe("2026-12-31");
  });
  it("instante do BE (UTC) vira a data local de quem vê", () => {
    expect(localDateOf("2027-01-01T01:00:00Z")).toBe("2026-12-31");
    expect(fmtDate("2027-01-01T01:00:00Z")).toBe("31/12/2026");
  });
  it("data ausente ou inválida é “—”", () => {
    expect(fmtDate(null)).toBe("—");
    expect(fmtMonthYear("nada")).toBe("—");
  });
});

describe("R-G8 ordinal de parcela", () => {
  it("“13ª”, “1ª a 8ª”, “13ª de 48”", () => {
    expect(ordinal(13)).toBe("13ª");
    expect(ordinalRange(1, 8)).toBe("1ª a 8ª");
    expect(ordinalOf(13, 48)).toBe("13ª de 48");
  });
  it("intervalo de uma só é a própria", () => {
    expect(ordinalRange(1, 1)).toBe("1ª");
  });
});

describe("R-G10 nome do tipo no detalhe", () => {
  it.each([
    ["personal_loan", "Empréstimo"],
    ["payroll_loan", "Consignado"],
    ["vehicle_loan", "Veículo"],
    ["mortgage", "Imóvel"],
    ["other", "Outra dívida"],
  ])("%s → %s", (type, label) => expect(productTypeLabel(type)).toBe(label));
  it("tipo que o piloto não cadastra cai em “Outra dívida”", () => {
    expect(productTypeLabel("bnpl")).toBe("Outra dívida");
    expect(productTypeLabel(undefined)).toBe("Outra dívida");
  });
});

describe("R-G11 sistema", () => {
  it("“Tabela Price” (meta) / “Price” (celular); “SAC”; declarado “parcelas informadas”", () => {
    expect(amortizationLabel("price")).toBe("Tabela Price");
    expect(amortizationLabel("price", { isMobile: true })).toBe("Price");
    expect(amortizationLabel("sac")).toBe("SAC");
    expect(amortizationLabel("sac", { isMobile: true })).toBe("SAC");
    expect(amortizationLabel("declared")).toBe("parcelas informadas");
  });
  it("sistema sem texto na SPEC (taxa zero) não inventa rótulo", () => {
    expect(amortizationLabel("zero_rate")).toBeNull();
  });
});

describe("R-G12 autoria", () => {
  const consultant = { created_by: { user_id: "u1", name: "Ricardo Mendes", role: "consultant" }, entry_mode: "complete", created_at: "2026-07-18T15:00:00Z" };
  const quick = { created_by: { user_id: "u2", name: "Camila Souza", role: "owner" }, entry_mode: "quick", created_at: "2026-12-05T12:00:00Z" };
  const complete = { ...quick, entry_mode: "complete" };
  it("consultoria no detalhe: nome completo + “· consultoria” + data", () => {
    expect(authorshipLine(consultant)).toBe("Cadastrada por Ricardo Mendes · consultoria · 18/07/2026");
  });
  it("consultoria na lista: primeiro nome", () => {
    expect(authorshipListMeta(consultant)).toBe("cadastrada por Ricardo · consultoria");
  });
  it("dono pelo rápido e pelo completo", () => {
    expect(authorshipLine(quick)).toBe("Cadastrada por Camila · cadastro rápido · 05/12/2026");
    expect(authorshipLine(complete)).toBe("Cadastrada por Camila · 05/12/2026");
    expect(authorshipListMeta(complete)).toBeNull();
  });
  it("autor removido da org: o nome guardado continua, nunca “—”", () => {
    const gone = { ...consultant, created_by: { user_id: null, name: "Ricardo Mendes", role: "consultant" } };
    expect(authorshipLine(gone)).toContain("Ricardo Mendes");
    expect(authorshipLine(gone)).not.toContain("—");
  });
});

describe("R-G14 avisos não somem com período", () => {
  it("atraso, “a confirmar” e escolha pendente aparecem só pelos fatos, sem mês", () => {
    const item = { overdue: { count: 1, amount: brl("1873.47"), since: "2026-12-10" }, to_confirm_count: 2, pending_application_count: 1, this_month: null };
    expect(persistentAlerts(item)).toEqual(["overdue", "to_confirm", "pending_application"]);
  });
  it("sem fato, sem aviso", () => {
    expect(persistentAlerts({ overdue: null, to_confirm_count: 0, pending_application_count: 0 })).toEqual([]);
  });
});

describe("R-G15 chave de pedido por organização", () => {
  it("a organização é sempre a 2ª parte da chave (a memória esquece por ela)", () => {
    expect(JSON.parse(debtRequestKey("debt", "org-A", "d-1"))[1]).toBe("org-A");
    expect(debtRequestKey("debt", "org-A", "d-1")).not.toBe(debtRequestKey("debt", "org-B", "d-1"));
  });
  it("sem organização não há chave (nada é pedido)", () => {
    expect(debtRequestKey("debt", null, "d-1")).toBeNull();
  });
});

/* R-G16 e R-G17 valem para todo texto do módulo de Dívidas: a varredura lê os arquivos de produção da pasta. */
const DEBTS_DIR = path.resolve(__dirname, "../..");
const sourceFiles = (dir) => readdirSync(dir).flatMap((name) => {
  const full = path.join(dir, name);
  if (statSync(full).isDirectory()) return name === "__tests__" ? [] : sourceFiles(full);
  return /\.(js|jsx)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
});

describe("R-G16 nunca “saldo devedor” como rótulo do Fincla", () => {
  it("só aparece entre aspas, como o banco chama", () => {
    const files = sourceFiles(DEBTS_DIR);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/saldo devedor/gi)) {
        const before = text[m.index - 1];
        const after = text[m.index + m[0].length];
        expect(`${before}${after}`, `${path.basename(file)}: “saldo devedor” fora de aspas`).toBe("“”");
      }
    }
  });
});

describe("R-G17 sem selo de veredito", () => {
  it("nenhum texto chama dívida de cara, barata ou saudável (o rótulo de ordem “Mais cara primeiro” é permitido)", () => {
    for (const file of sourceFiles(DEBTS_DIR)) {
      const text = readFileSync(file, "utf8").replace(/Mais cara primeiro/g, "");
      expect(text, path.basename(file)).not.toMatch(/\b(barata|saudável|saudavel|cara)\b/i);
    }
  });
});

describe("R-G18 conta indisponível", () => {
  const unavailable = {
    calculation: { status: "unavailable", reasons: [], warnings: [], assumptions: [], error_code: "NEGATIVE_AMORTIZATION" },
    remaining_total: null,
    remaining_total_display: { count: 36, installment: brl("1873.47") },
    installments: { paid: 12, total: 48, remaining: 36 },
    future_interest: brl("18041.51"),
    principal_paid_share: "0.1766",
    position: { payoff_today: { amount: brl("50139.01") } },
  };
  const calculated = { ...unavailable, calculation: { ...unavailable.calculation, status: "calculated", error_code: null }, remaining_total: brl("67444.68") };
  it("carro com a 13ª vencida: “36 × R$ 1.873,47”, “12 pagas · 36 restantes”, juros “—”", () => {
    expect(isCalculationUnavailable(unavailable)).toBe(true);
    expect(remainingTotalText(unavailable)).toBe("36 × R$ 1.873,47");
    expect(installmentsSummary(unavailable.installments)).toBe("12 pagas · 36 restantes");
    expect(fmtMoney(engineValue(unavailable, "future_interest"))).toBe("—");
    expect(engineValue(unavailable, "payoff_today")).toBeNull();
    expect(engineValue(unavailable, "principal_paid_share")).toBeNull();
  });
  it("calculada mostra o número do BE", () => {
    expect(isCalculationUnavailable(calculated)).toBe(false);
    expect(remainingTotalText(calculated)).toBe("R$ 67.444,68");
    expect(fmtMoney(engineValue(calculated, "future_interest"))).toBe("R$ 18.041,51");
  });
  it("oferta de taxa pendente (R-C6): total null também vira “{n} × R$ {parcela}”", () => {
    expect(remainingTotalText({ ...calculated, remaining_total: null })).toBe("36 × R$ 1.873,47");
  });
  it("sem total e sem exibição: “—”", () => {
    expect(remainingTotalText({ calculation: { status: "calculated" }, remaining_total: null, remaining_total_display: null })).toBe("—");
  });
  it("E19, E22/E27, E25, E26 e E29 desabilitados com o motivo D79; o resto liberado", () => {
    expect(UNAVAILABLE_REASON).toBe("Indisponível enquanto a conta desta dívida não for refeita.");
    expect(actionAvailability(unavailable)).toEqual({
      prepayment: false, settle: false, simulate: false, payoffEstimate: false,
      markPaid: true, undoPrepayment: true, observedBalance: true, payoffQuote: true, edit: true,
      dismissConfirmation: true, confirmApplication: true, archive: true, delete: true, undoSettlement: true,
      reason: UNAVAILABLE_REASON,
    });
    expect(actionAvailability(calculated).prepayment).toBe(true);
    expect(actionAvailability(calculated).reason).toBeNull();
  });
  it("contagem no singular", () => {
    expect(installmentsSummary({ paid: 1, total: 2, remaining: 1 })).toBe("1 paga · 1 restante");
  });
});

describe("R-G19 dinheiro dentro de aviso e erro", () => {
  it("\"437.90\" → “R$ 437,90” com a moeda da dívida", () => {
    expect(fmtParamMoney("437.90", "BRL")).toBe("R$ 437,90");
    expect(fmtParamMoney("437.90", "USD")).toBe("US$ 437,90");
    expect(fmtParamMoney({ amount: "49403.17", currency: "BRL" })).toBe("R$ 49.403,17");
  });
  it("parâmetro ausente ou ruim: null (o aviso sai sem o trecho), nunca “R$ NaN”", () => {
    expect(fmtParamMoney(undefined, "BRL")).toBeNull();
    expect(fmtParamMoney("x", "BRL")).toBeNull();
    expect(fmtParamMoney("437.90", null)).toBeNull();
  });
});
