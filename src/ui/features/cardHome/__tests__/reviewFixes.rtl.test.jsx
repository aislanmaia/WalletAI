// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { fail, hold, installHttp, invoiceWire, money, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { CardHomePage } from "../CardHomePage.jsx";
import { TODAY, loja, massRoutes, principal, travel } from "./homeMass.js";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY); window.innerWidth = 1440; window.innerHeight = 900; });
afterEach(() => { cleanup(); http?.uninstall(); vi.useRealTimers(); delete window.matchMedia; });

const mount = (props = {}) => render(<CardHomePage organizationId="org-1" navigate={() => {}} {...props} />);
const plain = (s) => s.replace(/ /g, " ").replace(/\s+/g, " ").trim();
const noOverdue = ok({ count: 0, total_amount: null, by_currency: [], oldest_due_date: null, items: [] });
const usdTravel = { ...travel, currency: "USD", credit_limit: money(1000, "USD"), used_limit: money(100, "USD") };

describe("tiles com duas moedas (R1): o texto do dinheiro nunca é cortado nem remendado", () => {
  it("Próximo vencimento com fatura em US$: '02/12 · Travel' e 'US$ 100,00' inteiros", async () => {
    http = installHttp(massRoutes({
      cards: ok([principal, usdTravel]), overdue: noOverdue,
      cur3: ok(invoiceWire({ month: "2026-11", status: "closed", due_date: "2026-12-02", total_amount: money(100, "USD") })),
      inv3: ok(invoiceWire({ month: "2026-11", status: "closed", due_date: "2026-12-02", total_amount: money(100, "USD") })),
    }));
    mount();
    const tile = await waitFor(() => { const t = document.querySelector('[data-tile="Próximo vencimento"]'); if (!t || !/US\$/.test(t.textContent)) throw new Error("wait"); return t; });
    expect(plain(tile.textContent)).toBe("Próximo vencimento02/12 · TravelUS$ 100,00");
  });

  it("Comprometido com parcelas em duas moedas: um total por moeda e 'até jul/27' sem recorte de texto", async () => {
    const usdWithInstallments = { ...usdTravel, future_installments: { amount: money(50, "USD"), last_invoice: { year: 2027, month: 8 } } };
    http = installHttp(massRoutes({
      cards: ok([principal, usdWithInstallments]), overdue: noOverdue,
      cur3: ok(invoiceWire({ month: "2026-11", status: "closed", due_date: "2026-12-02", total_amount: money(100, "USD") })),
      inv3: ok(invoiceWire({ month: "2026-11", status: "closed", due_date: "2026-12-02", total_amount: money(100, "USD") })),
    }));
    mount();
    const tile = await waitFor(() => { const t = document.querySelector('[data-tile="Comprometido em parcelas"]'); if (!t || !/US\$/.test(t.textContent)) throw new Error("wait"); return t; });
    const text = plain(tile.textContent);
    expect(text).toContain("R$ 5.622,62");
    expect(text).toContain("US$ 50,00");
    expect(text).toContain("até ago/27 · ver parcelas");
  });
});

describe("esqueleto da carteira (R2, §5 situação 1): 1 cartão + 2 faixas na altura final", () => {
  const slotHeight = (mobile) => (mobile ? 176 + 2 * 40 : 220 + 2 * 52);
  it.each([[false, 324], [true, 256]])("celular=%s: a altura do esqueleto é a da pilha (%i), com 3 formas", async (mobile, height) => {
    expect(slotHeight(mobile)).toBe(height);
    const slow = hold();
    http = installHttp([{ match: /\/credit-cards$/, reply: () => slow.reply() }, ...massRoutes()]);
    mount({ isMobile: mobile });
    const sk = await screen.findByTestId("wallet-skeleton");
    expect(sk.style.height).toBe(`${height}px`);
    expect(sk.children).toHaveLength(3);
    slow.release(ok([principal, loja, travel]));
    await screen.findByLabelText("Carteira com 3 cartões");
    expect(screen.queryByTestId("wallet-skeleton")).toBeNull();
  });
});

describe("ausência de dado nunca vira total (C1, C2)", () => {
  it("C1: vencidas da organização com erro 500: estado de erro, sem total, todos os cartões nomeados", async () => {
    http = installHttp(massRoutes({ overdue: fail(500) }));
    mount();
    const block = await waitFor(() => { const b = document.querySelector('[data-block="payable"]'); if (!b || !/Não foi possível somar/.test(b.textContent)) throw new Error("wait"); return b; });
    const text = plain(block.textContent);
    expect(text).toContain("Não foi possível somar as faturas de Principal, Loja, Travel.");
    expect(text).not.toMatch(/R\$ \d/);
    expect(text).not.toContain("Nenhuma fatura a pagar");
  });

  it("C2: falha só da fatura do MÊS ANTERIOR de um cartão: o total não sai e o cartão é nomeado", async () => {
    http = installHttp(massRoutes({}).map((r) => (String(r.match) === String(/\/credit-cards\/3\/invoices\/2026\/10$/) ? { ...r, reply: () => fail(500) } : r)));
    mount();
    const block = await waitFor(() => { const b = document.querySelector('[data-block="payable"]'); if (!b || !/Não foi possível somar/.test(b.textContent)) throw new Error("wait"); return b; });
    const text = plain(block.textContent);
    expect(text).toContain("Não foi possível somar as faturas de Travel.");
    expect(text).not.toMatch(/R\$ \d/);
  });
});
