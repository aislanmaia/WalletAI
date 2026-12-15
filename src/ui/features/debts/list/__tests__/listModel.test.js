import { describe, expect, it } from "vitest";
import {
  SORT_FAMILY, SORT_RATE, activeCountText, cardOverdueWarnings, familyBarParts, aggregateText, closedLinkText, groupItems, isEmptyList, rowMeta, readSortPreference, recurrenceNotice, writeSortPreference,
} from "../listModel.js";
import fixtures from "../../../../../api/__fixtures__/debt_family.example.json";

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

describe("ordenação (R-L5)", () => {
  it("dentro do grupo segue a ordem de debt_ids do BE, sem reordenar no cliente", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(groupItems({ debt_ids: ["c", "a", "b"] }, items).map((i) => i.id)).toEqual(["c", "a", "b"]);
    expect(groupItems({ debt_ids: ["b", "c", "a"] }, items).map((i) => i.id)).toEqual(["b", "c", "a"]);
  });
  it("a preferência volta no padrão (tipo) quando o valor é estranho ou não há armazenamento", () => {
    const s = store();
    expect(readSortPreference(s)).toBe(SORT_FAMILY);
    writeSortPreference(SORT_RATE, s);
    expect(readSortPreference(s)).toBe(SORT_RATE);
    s.setItem("fincla.debts.listSort", "lixo");
    expect(readSortPreference(s)).toBe(SORT_FAMILY);
    expect(readSortPreference(null)).toBe(SORT_FAMILY);
  });
});

describe("ausência nunca vira zero (R-G1)", () => {
  it("total nulo é “—”", () => {
    expect(aggregateText({ total: null, by_currency: [] })).toBe("—");
    expect(aggregateText(null)).toBe("—");
  });
});

describe("contagens e Vazio (R-L, R-V)", () => {
  it("contagem da lista", () => {
    expect(activeCountText(3, true)).toBe("3 dívidas ativas · cartões à parte, só leitura");
    expect(activeCountText(1, false)).toBe("1 dívida ativa");
  });
  it("Vazio só com totals nulo; lista ainda não carregada não é Vazio (R-V4)", () => {
    expect(isEmptyList(fixtures.list_empty)).toBe(true);
    expect(isEmptyList(fixtures.list)).toBe(false);
    expect(isEmptyList(null)).toBe(false);
  });
  it("aviso de recorrências: 0 sem aviso, 1 e n com o texto derivado (R-V1)", () => {
    expect(recurrenceNotice([])).toBeNull();
    const one = recurrenceNotice([{ reasons: ["category"] }]);
    expect(one.lead).toBe("Encontramos 1 recorrência que parece parcela.");
    expect(one.ask).toBe("Quer transformá-la em dívida?");
    expect(one.seeLabel).toBe("Ver a 1");
    const two = recurrenceNotice(fixtures.adoption_candidates.items.slice(0, 2).map((c) => ({ ...c, reasons: ["category"] })));
    expect(two.lead).toBe("Encontramos 2 recorrências que parecem parcelas.");
    expect(two.categoryLine).toBe("As duas estão na categoria Financiamentos e dívidas.");
    expect(two.seeLabel).toBe("Ver as 2");
    expect(recurrenceNotice([{ reasons: ["category"] }, { reasons: ["amount"] }]).categoryLine).toBeNull();
  });
  it("link das quitadas só com quitadas ou arquivadas (P1)", () => {
    expect(closedLinkText({ settled: 0, archived: 0 })).toBeNull();
    expect(closedLinkText({ settled: 1, archived: 1 })).toBe("Dívidas quitadas e arquivadas (2) ›");
  });
});

describe("barra por família (R-L2)", () => {
  const money = (a) => ({ total: { amount: a, currency: "BRL" } });
  it("família com total 0 e cartões com 0 ficam fora; o resto em ordem decrescente", () => {
    const groups = [{ family: "vehicle", remaining_total: money("67444.68") }, { family: "personal", remaining_total: money("0.00") }, { family: "home", remaining_total: money("284418.00") }];
    const parts = familyBarParts(groups, { status: "ok", total: money("0.00") }, () => "x");
    expect(parts.map((p) => p.key)).toEqual(["home", "vehicle"]);
  });
});

describe("cardOverdueWarnings: stable order", () => {
  it("same due date → by card name, so the two shown never swap between reloads", () => {
    const inv = { year: 2026, month: 11, due_date: "2026-12-05", amount: { amount: "10.00", currency: "BRL" } };
    const cards = (order) => ({ status: "ok", by_card: order.map(([id, name]) => ({ card_id: id, card_name: name, overdue_invoice: inv })) });
    const a = cardOverdueWarnings(cards([[3, "Itaú"], [1, "Nubank"], [2, "Inter"]]));
    const b = cardOverdueWarnings(cards([[1, "Nubank"], [2, "Inter"], [3, "Itaú"]]));
    expect(a.lines.map((l) => l.key)).toEqual([2, 3]);
    expect(b.lines.map((l) => l.key)).toEqual([2, 3]);
    expect(a.moreText).toBe("e mais 1 cartão");
  });
});

describe("cheque especial na lista", () => {
  const od = { id: "od", product_type: "overdraft", amortization: "revolving", installments: { paid: 0, total: null, remaining: 0 } };
  const loan = { id: "ln", product_type: "personal_loan", amortization: "price", installments: { paid: 3, total: 12, remaining: 9 } };

  it("a linha diz “sem parcelas”, nunca “faltam 0”", async () => {
    const { itemProgressText } = await import("../listModel.js");
    expect(itemProgressText(od)).toBe("sem parcelas");
    expect(itemProgressText({ ...od, amortization: "declared" })).toBe("sem parcelas");
    expect(itemProgressText(loan)).toBe("3/12 · faltam 9");
  });

  it("o cheque especial calculado sai do aviso “sem taxa”; o declarado continua nele", async () => {
    const { excludedWarning } = await import("../listModel.js");
    const totals = { future_interest_excluded_count: 2, future_interest_excluded: [{ debt_id: "od", name: "Cheque especial" }, { debt_id: "x", name: "Empréstimo" }] };
    expect(excludedWarning(totals, [od])).toMatchObject({ count: 1, first: { debt_id: "x" } });
    expect(excludedWarning({ future_interest_excluded_count: 1, future_interest_excluded: [{ debt_id: "od", name: "Cheque especial" }] }, [od])).toBeNull();
    expect(excludedWarning({ future_interest_excluded_count: 1, future_interest_excluded: [{ debt_id: "od", name: "Cheque especial" }] }, [{ ...od, amortization: "declared" }])).toMatchObject({ count: 1 });
    expect(excludedWarning(totals)).toMatchObject({ count: 2 });
  });

  it("nota dos juros: só aparece com cheque especial calculado na lista", async () => {
    const { revolvingInterestNote } = await import("../listModel.js");
    expect(revolvingInterestNote([od])).toMatch(/não tem prazo/);
    expect(revolvingInterestNote([loan])).toBeNull();
    expect(revolvingInterestNote(null)).toBeNull();
  });
});

describe("meta da linha: autoria da consultoria", () => {
  it("“cadastrada por {primeiro nome} · consultoria”", () => {
    const item = { counterparty_name: "Banco X", created_by: { name: "Ricardo Mendes", role: "consultant" }, entry_mode: "complete" };
    expect(rowMeta(item).text).toBe("Banco X · cadastrada por Ricardo · consultoria");
  });
});
