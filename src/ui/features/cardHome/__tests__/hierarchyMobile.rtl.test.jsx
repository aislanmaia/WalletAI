// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { installHttp } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { upcomingBars } from "../../cards/model/upcomingChart.js";
import { CardHomePage } from "../CardHomePage.jsx";
import { RecentPurchasesCard } from "../RecentPurchasesCard.jsx";
import { UpcomingInstallmentsChart, upcomingNoteParts } from "../UpcomingInstallmentsChart.jsx";
import { TODAY, massRoutes } from "./homeMass.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY); window.innerWidth = 390; window.innerHeight = 844; });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); });

const inv = (year, month, status, amount, installments = []) => ({ invoice: { year, month }, status, installments_amount: { amount, currency: "BRL" }, installments });
const by = [
  inv(2026, 12, "open", "233.30", [{ description: "Tênis Nike", installment_number: 1, total_installments: 2 }]),
  inv(2027, 1, "forecast", "233.30"),
];

describe("upcomingBars: números do topo (celular)", () => {
  it("'Nesta fatura' = a barra atual; 'Até a última parcela' = soma de todas as barras", () => {
    const c = upcomingBars(by, { currency: "BRL" });
    expect(c.current).toMatchObject({ month: 12, cents: 23330, text: "R$ 233,30" });
    expect(c.totalCents).toBe(46660);
    expect(c.totalText).toBe("R$ 466,60");
  });
  it("valor desconhecido numa fatura: o total é null, nunca zero", () => {
    const c = upcomingBars([...by, { invoice: { year: 2027, month: 2 }, status: "forecast", installments_amount: null }], { currency: "BRL" });
    expect(c.totalCents).toBeNull();
    expect(c.totalText).toBeNull();
  });
});

describe("upcomingNoteParts", () => {
  it("uma compra: cabeça, mês final com ano e a linha da compra", () => {
    expect(upcomingNoteParts(by, { year: 2027, month: 1 })).toEqual({ head: "Tênis Nike 1/2 · falta 1", last: "janeiro/27", single: "Tênis Nike · parcela 1/2 · falta 1" });
  });
  it("várias compras: sem linha da compra", () => {
    const many = [inv(2026, 12, "open", "10", [{ description: "A", installment_number: 1, total_installments: 3 }, { description: "B", installment_number: 1, total_installments: 2 }]), by[1]];
    expect(upcomingNoteParts(many, { year: 2027, month: 1 }).single).toBeNull();
  });
});

describe("Parcelas que ainda vêm no celular (prancha 04/12)", () => {
  const mount = (props = {}) => {
    const chart = upcomingBars(by, { currency: "BRL" });
    return render(<UpcomingInstallmentsChart state="ready" chart={chart} noteParts={upcomingNoteParts(by, { year: 2027, month: 1 })} color="#F59E0B" isMobile onSeeInstallments={() => {}} {...props} />);
  };
  it("título e link dentro do card, dois números, barras com 'jan/27', dica centralizada e rodapé, nesta ordem", () => {
    const { container } = mount();
    const card = container.querySelector('[data-block="upcoming"]');
    const text = card.textContent.replace(/\s+/g, " ");
    expect(text.indexOf("Parcelas que ainda vêm")).toBeLessThan(text.indexOf("Ver parcelas"));
    expect(within(card).getByText("Nesta fatura (dezembro)")).toBeTruthy();
    expect(card.querySelector('[data-number="now"] b').textContent).toBe("R$ 233,30");
    expect(card.querySelector('[data-number="total"] b').textContent).toBe("R$ 466,60");
    expect([...card.querySelectorAll("[data-bar-month]")].map((b) => b.parentElement.lastChild.textContent)).toEqual(["dez", "jan/27"]);
    const hint = within(card).getByText("Toque numa barra para ver o valor");
    expect(hint.style.textAlign).toBe("center");
    const footer = within(card).getByTestId("upcoming-footer");
    expect(footer.textContent).toBe("Termina na fatura de janeiro/27Tênis Nike · parcela 1/2 · falta 1");
    expect(footer.querySelector("b").style.fontWeight).toBe("600");
    expect(within(card).getByRole("button", { name: /Ver parcelas/ }).style.minHeight).toBe("44px");
    expect(within(card).getByRole("button", { name: /Ver parcelas/ }).style.textDecoration).toBe("none");
  });
  it("sem dado de total: '—', nunca R$ 0,00", () => {
    const chart = { ...upcomingBars(by, { currency: "BRL" }), totalText: null, current: null };
    const { container } = mount({ chart });
    expect(container.querySelector('[data-number="total"] b').textContent).toBe("—");
    expect(container.querySelector('[data-number="now"] b').textContent).toBe("—");
  });
  it("várias compras: só 'Termina na fatura de …'", () => {
    const { container } = mount({ noteParts: { head: "A, B", last: "janeiro/27", single: null } });
    expect(container.querySelector('[data-testid="upcoming-footer"]').children.length).toBe(1);
  });
});

describe("Últimas compras no celular (prancha 04/12)", () => {
  const rows = [
    { id: 1, description: "Sorveteria Gelato", value: "148.05", type: "expense", date: "2026-11-26", value_currency: "BRL" },
    { id: 2, description: "Tênis Nike", value: "233.30", type: "expense", date: "2026-12-19", value_currency: "BRL", installment_info: [{ installment_number: 1, total_installments: 2, purchase_date: "2026-11-19" }] },
  ];
  it("título e 'Ver extrato ›' dentro do card, sem 'neste cartão'; linha: nome e valor, e embaixo data (+ parcela)", () => {
    const { container } = render(<RecentPurchasesCard state="ready" rows={rows} limit={4} cardCurrency="BRL" layout="mobile" onSeeStatement={() => {}} />);
    const card = container.querySelector('[data-block="recent"]');
    expect(card.textContent).not.toContain("neste cartão");
    expect(within(card).getByText("Últimas compras")).toBeTruthy();
    expect(within(card).getByRole("button", { name: /Ver extrato/ }).textContent).toBe("Ver extrato›");
    const lines = [...card.querySelectorAll("[data-purchase]")];
    expect(lines.map((l) => [...l.children].map((c) => c.textContent.replace(/\u00a0/g, " ")))).toEqual([
      ["Sorveteria Gelato", "−R$ 148,05", "26/11"],
      ["Tênis Nike", "−R$ 233,30", "19/11 · parcela 1/2 · falta 1"],
    ]);
    expect(lines[0].style.minHeight).toBe("52px");
  });
});

describe("card da fatura em foco no celular (prancha 04/12)", () => {
  it("cabeçalho em dois andares com a etiqueta à direita; valor e vencimento na mesma linha; sem 'Ver fatura' sobrando", async () => {
    http = installHttp(massRoutes());
    render(<CardHomePage organizationId="org-1" isMobile navigate={() => {}} urlCard="p1" />);
    const focused = await screen.findByLabelText("Fatura do cartão em foco");
    const row = await within(focused).findByRole("button", { name: "Abrir a fatura de novembro" });
    expect([...row.querySelectorAll("span, h2")].some((e) => e.textContent === "Principal ••4821")).toBe(true);
    expect(row.querySelector("h2").textContent).toBe("Fatura de novembro");
    expect(row.querySelector("[data-status]")).toBeTruthy();
    // só uma etiqueta de situação no card (a faixa larga abaixo do título saiu)
    expect(focused.querySelectorAll("[data-status]").length).toBe(1);
    const children = [...focused.children].map((c) => c.textContent);
    expect(children.findIndex((t) => /R\$ 1\.638,25/.test(t))).toBeGreaterThan(0);
    expect(within(focused).queryByRole("button", { name: "Ver fatura" })).toBeNull();
  });
});
