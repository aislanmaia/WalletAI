// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { installHttp, ok } from "../../model/hooks/__tests__/debtHttpDouble.js";
import fixtures from "../../../../../api/__fixtures__/debt_family.example.json";
import { cardOverdueWarnings } from "../listModel.js";
import { DebtsListPage } from "../DebtsListPage.jsx";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); window.localStorage.clear(); });
afterEach(() => { cleanup(); clearDebtNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const late = (id, name, due) => ({ card_id: id, card_name: name, overdue_invoice: { year: 2026, month: 11, due_date: due, amount: { amount: "100.00", currency: "BRL" } } });
const fine = (id, name) => ({ card_id: id, card_name: name, overdue_invoice: null });
const withCards = (by_card) => ({ ...fixtures.list, card_commitments: { ...fixtures.list.card_commitments, by_card } });
const install = (list) => installHttp([
  { method: "GET", match: /adoption-candidates$/, reply: () => ok({ items: [] }) },
  { method: "GET", match: /^\/debts$/, reply: (c) => (c.params.status === "closed" ? ok({ ...fixtures.list, items: [], groups: [] }) : ok(list)) },
]);
const SENTENCE = (name, day) => `Fatura do ${name} venceu em ${day} e não está marcada como paga. Se pagou só uma parte, o resto vira rotativo, com juros altos.`;

describe("B3 aviso de fatura vencida na linha de cartões", () => {
  it("modelo: nada a avisar, uma frase, e “e mais N” acima de duas", () => {
    expect(cardOverdueWarnings({ status: "error" })).toBeNull();
    expect(cardOverdueWarnings({ status: "ok", by_card: [fine(1, "A")] })).toBeNull();
    const three = cardOverdueWarnings({ status: "ok", by_card: [late(3, "C", "2026-12-03"), late(1, "A", "2026-12-01"), late(2, "B", "2026-12-02")] });
    expect(three.lines.map((l) => l.key)).toEqual([1, 2]);
    expect(three.moreText).toBe("e mais 1 cartão");
    const five = cardOverdueWarnings({ status: "ok", by_card: [1, 2, 3, 4, 5].map((n) => late(n, `C${n}`, `2026-12-0${n}`)) });
    expect(five.moreText).toBe("e mais 3 cartões");
  });

  it("a linha de cartões mostra a frase do cartão atrasado e mantém “Ver em Cartões”", async () => {
    http = install(withCards([late(1, "Nubank", "2026-12-03"), fine(2, "Itaú")]));
    const onOpen = vi.fn();
    render(<DebtsListPage organizationId="org-1" navigate={onOpen} today="2026-12-05" />);
    expect(await screen.findByText(SENTENCE("Nubank", "03/12"))).toBeTruthy();
    expect(screen.queryByText(/Fatura do Itaú/)).toBeNull();
    expect(screen.getAllByText(/Ver em Cartões/).length).toBeGreaterThan(0);
  });

  it("com 3 cartões atrasados mostra 2 frases e “e mais 1 cartão”", async () => {
    http = install(withCards([late(1, "A", "2026-12-01"), late(2, "B", "2026-12-02"), late(3, "C", "2026-12-03")]));
    render(<DebtsListPage organizationId="org-1" navigate={vi.fn()} today="2026-12-05" />);
    expect(await screen.findByText(SENTENCE("A", "01/12"))).toBeTruthy();
    expect(screen.getByText(SENTENCE("B", "02/12"))).toBeTruthy();
    expect(screen.queryByText(/Fatura do C /)).toBeNull();
    expect(screen.getByText("e mais 1 cartão")).toBeTruthy();
  });

  it("no celular mostra a mesma frase", async () => {
    http = install(withCards([late(1, "Nubank", "2026-12-03")]));
    render(<DebtsListPage organizationId="org-1" navigate={vi.fn()} today="2026-12-05" isMobile />);
    expect(await screen.findByText(SENTENCE("Nubank", "03/12"))).toBeTruthy();
  });

  it("sem cartão atrasado não aparece aviso", async () => {
    http = install(withCards([fine(1, "Nubank")]));
    render(<DebtsListPage organizationId="org-1" navigate={vi.fn()} today="2026-12-05" />);
    await screen.findByText("Apartamento");
    expect(screen.queryByTestId("card-overdue-warnings")).toBeNull();
  });
});
