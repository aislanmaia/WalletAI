import { describe, expect, it } from "vitest";
import {
  debtBadgeLabel,
  debtMovementsRequest,
  debtMovementsToRows,
  mergeDebtMovementRows,
  movementBadgeLabel,
  settlementSplitLine,
} from "../debtMovementRows.js";

const NB = " ";
const money = (amount, currency = "BRL") => ({ amount, currency });

/* Formas de E24 copiadas de `debt_actions.example.json` (D3b), chaves `movements` e `movements_received`:
   a quitação de 05/12/2026 e a entrada de 05/11/2026. Os números são os goldens da SPEC (§4C, E24). */
const settlement = {
  id: "m-settle", kind: "settlement", label: "Abatimento de dívida", occurred_on: "2026-12-05",
  signed_amount: money("-50010.00"), amount: money("50010.00"), principal_amount: money("49403.17"),
  cost_amount: money("606.83"), cost_transaction_id: 8, interest_forgone: money("17434.68"),
  account: { id: "acc-1", name: "Conta principal" },
  debt: { id: "debt-car", name: "Financiamento do carro", status: "settled", product_type: "vehicle_loan" },
  description: "Quitação do Financiamento do carro", reconciled: false, reversed: false,
};
const disbursement = {
  id: "m-in", kind: "disbursement", label: "Empréstimo recebido", occurred_on: "2026-11-05",
  signed_amount: money("20000.00"), amount: money("20000.00"), principal_amount: money("20000.00"),
  cost_amount: null, cost_transaction_id: null, interest_forgone: null,
  account: { id: "acc-1", name: "Conta principal" },
  debt: { id: "debt-b", name: "Empréstimo Banco B", status: "active", product_type: "personal_loan" },
  description: "Empréstimo Banco B", reconciled: false, reversed: false,
};

describe("R-TX7: selo da parcela", () => {
  const link = { debt_name: "Financiamento do apartamento", role: "installment", installment_number: 34, installments_total: 240 };
  it("“{nome} · {n}/{total}”", () => {
    expect(debtBadgeLabel(link)).toBe("Financiamento do apartamento · 34/240");
    expect(debtBadgeLabel({ ...link, debt_name: "Empréstimo pessoal", installment_number: 11, installments_total: 24 })).toBe("Empréstimo pessoal · 11/24");
  });
  it("sem total: “{nome} · {n}ª”", () => {
    expect(debtBadgeLabel({ ...link, installment_number: 11, installments_total: null })).toBe("Financiamento do apartamento · 11ª");
  });
  it("sem vínculo (dívida excluída) e custo de movimentação: sem selo", () => {
    expect(debtBadgeLabel(null)).toBeNull();
    expect(debtBadgeLabel({ ...link, role: "movement_cost", installment_number: null })).toBeNull();
  });
  it("parte descontada do desconto em folha: “Desconto em folha · {dívida}”, sem o n/N", () => {
    expect(debtBadgeLabel({ ...link, role: "payroll_offset", debt_name: "Consignado INSS" })).toBe("Desconto em folha · Consignado INSS");
    expect(debtBadgeLabel({ ...link, role: "payroll_offset", debt_name: "" })).toBeNull();
  });
});

describe("TX13: selo da movimentação", () => {
  it("quitação → “{nome} · quitada”; empréstimo recebido → só o nome", () => {
    expect(movementBadgeLabel(settlement)).toBe("Financiamento do carro · quitada");
    expect(movementBadgeLabel(disbursement)).toBe("Empréstimo Banco B");
  });
});

describe("TX15: divisão sob o valor da quitação", () => {
  it("golden de dezembro: R$ 49.403,17 abateu a dívida · R$ 606,83 juros (gasto)", () => {
    expect(settlementSplitLine(settlement)).toBe(`R$${NB}49.403,17 abateu a dívida · R$${NB}606,83 juros (gasto)`);
  });
  it("custo não informado: só a primeira metade, nunca “R$ 0,00 juros”", () => {
    expect(settlementSplitLine({ ...settlement, cost_amount: null })).toBe(`R$${NB}49.403,17 abateu a dívida`);
  });
  it("empréstimo recebido e pagamento extra: sem frase (P21)", () => {
    expect(settlementSplitLine(disbursement)).toBeNull();
    expect(settlementSplitLine({ ...settlement, kind: "prepayment" })).toBeNull();
  });
});

describe("debtMovementsToRows", () => {
  const range = { dateStart: "2026-12-01", dateEnd: "2026-12-31" };

  it("quitação de dezembro: −50.010,00 em 05/12/2026, etiqueta no lugar da categoria", () => {
    const [row] = debtMovementsToRows([settlement], range);
    expect(row).toMatchObject({
      id: "debt-movement:m-settle", kind: "debtMovement", desc: "Quitação do Financiamento do carro",
      val: -50010, currency: "BRL", date: "05/12/2026", listDateYmd: "2026-12-05",
      movementKind: "Abatimento de dívida", debtBadge: "Financiamento do carro · quitada",
      accountLabel: "Conta principal", icon: "🚗", settled: true, settleable: false,
    });
  });

  it("empréstimo recebido de novembro: +20.000,00 em 05/11/2026", () => {
    const [row] = debtMovementsToRows([disbursement], { dateStart: "2026-11-01", dateEnd: "2026-11-30" });
    expect(row).toMatchObject({ val: 20000, date: "05/11/2026", movementKind: "Empréstimo recebido", debtBadge: "Empréstimo Banco B", icon: "🏦" });
  });

  it("TX22: sem conta não aparece; estornada e fora do período também não", () => {
    expect(debtMovementsToRows([{ ...settlement, account: null }], range)).toEqual([]);
    expect(debtMovementsToRows([{ ...settlement, reversed: true }], range)).toEqual([]);
    expect(debtMovementsToRows([settlement], { dateStart: "2026-11-01", dateEnd: "2026-11-30" })).toEqual([]);
  });

  it("valor ilegível não vira R$ 0,00: a linha não entra", () => {
    expect(debtMovementsToRows([{ ...settlement, signed_amount: null }], range)).toEqual([]);
  });

  it("E24 vazio ou ausente: nada", () => {
    expect(debtMovementsToRows([], range)).toEqual([]);
    expect(debtMovementsToRows(undefined, range)).toEqual([]);
  });
});

describe("mergeDebtMovementRows", () => {
  const tx = (id, ymd) => ({ id, listDateYmd: ymd });
  const [mov] = debtMovementsToRows([settlement], { dateStart: "2026-12-01", dateEnd: "2026-12-31" });

  it("intercala por data, mais recente primeiro", () => {
    const merged = mergeDebtMovementRows([tx("a", "2026-12-20"), tx("b", "2026-12-01")], [mov]);
    expect(merged.map((r) => r.id)).toEqual(["a", "debt-movement:m-settle", "b"]);
  });

  it("lista paginada: a movimentação mais antiga que a última linha carregada espera a próxima página", () => {
    const merged = mergeDebtMovementRows([tx("a", "2026-12-20")], [mov], { hasMore: true });
    expect(merged.map((r) => r.id)).toEqual(["a"]);
  });
});

describe("debtMovementsRequest (E24 só com o período inteiro)", () => {
  const range = { date_start: "2026-12-01", date_end: "2026-12-31" };
  it("período completo, sem conta: um pedido", () => {
    const r = debtMovementsRequest("org-1", range, []);
    expect(r.queries).toEqual([{ dateStart: "2026-12-01", dateEnd: "2026-12-31" }]);
    expect(r.key).toContain("org-1");
  });
  it("várias contas: um pedido por conta", () => {
    expect(debtMovementsRequest("org-1", range, ["a", "b"]).queries.map((q) => q.accountId)).toEqual(["a", "b"]);
  });
  it("sem date_end (ou sem date_start, ou sem organização): nenhum pedido", () => {
    expect(debtMovementsRequest("org-1", { date_start: "2026-12-01" }, [])).toBeNull();
    expect(debtMovementsRequest("org-1", { date_start: "2026-12-01", date_end: "" }, [])).toBeNull();
    expect(debtMovementsRequest("org-1", { date_end: "2026-12-31" }, [])).toBeNull();
    expect(debtMovementsRequest("", range, [])).toBeNull();
  });
  it("a chave muda com organização, período e conta", () => {
    const k = (o, r, a) => debtMovementsRequest(o, r, a).key;
    expect(new Set([k("o1", range, []), k("o2", range, []), k("o1", { ...range, date_end: "2026-12-30" }, []), k("o1", range, ["a"])]).size).toBe(4);
  });
});

describe("TX15: quitação do cheque especial é tratada à parte; zero conhecido não vira linha", () => {
  const od = (paid, cost) => ({ ...settlement, label: "Pagamento de dívida · Cheque especial", amount: money(paid), signed_amount: money(`-${paid}`), principal_amount: money(paid), cost_amount: cost == null ? null : money(cost), interest_forgone: null, debt: { id: "d-od", name: "Cheque especial", status: "settled", product_type: "overdraft" } });
  it("pagamento exato (cost 0,00): “Quitou o saldo R$ X”, sem excedente, juros nem “abateu a dívida”", () => {
    expect(settlementSplitLine(od("1066.24", "0.00"))).toBe(`Quitou o saldo R$${NB}1.066,24`);
  });
  it("pagamento a mais: X = pago − excedente e “R$ Y além do saldo calculado”, sem “juros” nem “(gasto)”", () => {
    const t = settlementSplitLine(od("1100.00", "33.76"));
    expect(t).toBe(`Quitou o saldo R$${NB}1.066,24 · R$${NB}33,76 além do saldo calculado`);
    expect(t).not.toMatch(/juros|gasto|abateu/);
  });
  it("outras dívidas: custo 0,00 não gera “R$ 0,00 juros (gasto)”", () => {
    expect(settlementSplitLine({ ...settlement, cost_amount: money("0.00") })).toBe(`R$${NB}49.403,17 abateu a dívida`);
  });
});
