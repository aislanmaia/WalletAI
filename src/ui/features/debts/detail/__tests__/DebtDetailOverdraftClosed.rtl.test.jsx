// @vitest-environment jsdom
// Cheque especial quitado/arquivado/declarado arquivado, “Último pagamento” e o campo “Pagando por mês” (provas da revisão independente).
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../../api/__fixtures__/debt_family.example.json";

const api = vi.hoisted(() => ({ getDebt: vi.fn(), getDebtSchedule: vi.fn(), listDebtEvents: vi.fn(), getRevolvingPayoff: vi.fn(), reverseDebtMovement: vi.fn() }));
vi.mock("../../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));

import { clearCurrencyRegistry } from "../../../../money/currencyRegistry.js";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { DebtDetailScreen } from "../DebtDetailScreen.jsx";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const clone = (x) => JSON.parse(JSON.stringify(x));
const TODAY = "2026-12-05";
const text = (el) => (el?.textContent ?? "").replace(/\s/g, " ");
const calc = (over = {}) => ({ ...clone(family.detail_overdraft_calculated), id: "d1", ...over });
const declared = (over = {}) => ({ ...clone(family.detail_overdraft_declared), id: "d1", ...over });
const settlement = () => ({ settled_on: "2026-12-05", paid: { amount: "1066.24", currency: "BRL" }, principal: { amount: "1066.24", currency: "BRL" }, cost: { amount: "0.00", currency: "BRL" }, principal_discount: null, interest_forgone: null, estimate_at_the_time: { amount: "1066.24", currency: "BRL" }, account: { id: "a", name: "Conta principal BRL" }, movement_id: "m", event_id: "e", reopens_if_undone: { installments: [], total: null } });
const mount = (props = {}) => render(<DebtDetailScreen organizationId="org-1" debtId="d1" today={TODAY} {...props} />);
const hot = (d) => { d.revolving.rate_above_legal_cap = true; return d; };

beforeEach(() => {
  clearRequestMemory();
  api.listDebtEvents.mockResolvedValue({ items: [], next_cursor: null });
  api.getDebtSchedule.mockResolvedValue(clone(family.schedule));
  api.getRevolvingPayoff.mockResolvedValue(clone(family.revolving_payoff));
});
afterEach(() => { clearCurrencyRegistry(); clearDebtNotice(); cleanup(); vi.clearAllMocks(); });

const noProjection = () => {
  expect(screen.queryByText("Sem pagar nada")).toBeNull();
  expect(screen.queryByLabelText("Pagando por mês")).toBeNull();
  expect(document.querySelector('[data-spec="OD-legal-cap"]')).toBeNull();
  expect(screen.queryByText(/limite legal/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Informe a taxa" })).toBeNull();
};

describe("4. cheque especial quitado ou arquivado", () => {
  it("quitado (mesmo com o bloco `revolving` presente): sem projeção, sem “Pagando por mês”, sem aviso de 8%", async () => {
    api.getDebt.mockResolvedValue(hot(calc({ status: "settled", settlement: settlement() })));
    mount();
    await screen.findByRole("heading", { name: "Cheque especial (calculado)" });
    await waitFor(() => expect(document.querySelector('[role="tabpanel"]')).toBeTruthy());
    noProjection();
  });

  it("quitado: o bloco mostra a data, o valor pago e “Dívida quitada”, sem falar em parcelas nem em juros que deixou de pagar", async () => {
    api.getDebt.mockResolvedValue(calc({ status: "settled", settlement: settlement() }));
    mount();
    await screen.findByRole("heading", { name: "Cheque especial (calculado)" });
    const t = text(document.querySelector('[data-page="debtDetail"]'));
    expect(t).toContain("Quitada em 05/12/2026");
    expect(t).toMatch(/R\$ 1\.066,24/);
    expect(t).toContain("Dívida quitada");
    expect(t).not.toMatch(/parcelas?\b/i);
    expect(t).not.toContain("deixou de pagar");
    expect(t).not.toContain("quitadas juntas");
  });

  it("arquivado (calculado): sem projeção, sem “Pagando por mês”, sem aviso de 8% e sem próxima cobrança", async () => {
    api.getDebt.mockResolvedValue(hot(calc({ status: "archived", archived_at: "2026-12-01T10:00:00Z" })));
    mount();
    await screen.findByRole("heading", { name: "Cheque especial (calculado)" });
    await waitFor(() => expect(document.querySelector('[role="tabpanel"]')).toBeTruthy());
    noProjection();
    expect(text(document.querySelector('[data-spec="OD-next"]') ?? document.body)).not.toContain("10/12/2026");
  });

  it("arquivado declarado (7): sem o botão “Informe a taxa”", async () => {
    api.getDebt.mockResolvedValue(declared({ status: "archived", archived_at: "2026-12-01T10:00:00Z" }));
    mount();
    await screen.findByRole("heading", { name: "Cheque especial" });
    expect(screen.queryByRole("button", { name: "Informe a taxa" })).toBeNull();
  });

  it("ativo calculado continua com tudo (a regra é pelo status)", async () => {
    api.getDebt.mockResolvedValue(hot(calc()));
    mount();
    expect(await screen.findByLabelText("Pagando por mês")).toBeTruthy();
    expect(document.querySelector('[data-spec="OD-legal-cap"]')).toBeTruthy();
  });
});

describe("6. E31: “Último pagamento”", () => {
  it("a linha que fecha o plano não diz “parcela”", async () => {
    api.getDebt.mockResolvedValue(calc());
    mount();
    fireEvent.change(await screen.findByLabelText("Pagando por mês"), { target: { value: "300,00" } });
    const box = await waitFor(() => { const el = document.querySelector('[data-spec="OD-payoff-ok"]'); expect(el).toBeTruthy(); return el; }, { timeout: 3000 });
    expect(text(box)).toContain("Último pagamento");
    expect(text(box)).not.toMatch(/Última parcela/);
  });
});

describe("campo “Pagando por mês”: corrida, valores inválidos e 422", () => {
  it("resposta antiga que chega depois não sobrescreve a nova", async () => {
    api.getDebt.mockResolvedValue(calc());
    let resolveOld;
    api.getRevolvingPayoff.mockImplementation((org, id, mp) => (mp === "300.00"
      ? new Promise((r) => { resolveOld = r; })
      : Promise.resolve({ ...clone(family.revolving_payoff), monthly_payment: { amount: "500.00", currency: "BRL" }, months: 3 })));
    mount();
    const input = await screen.findByLabelText("Pagando por mês");
    fireEvent.change(input, { target: { value: "300,00" } });
    await waitFor(() => expect(api.getRevolvingPayoff).toHaveBeenCalledTimes(1), { timeout: 2000 });
    fireEvent.change(input, { target: { value: "500,00" } });
    await screen.findByText("Quita em 3 meses", {}, { timeout: 2000 });
    await act(async () => { resolveOld(clone(family.revolving_payoff)); await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByText("Quita em 5 meses")).toBeNull();
    expect(screen.getByText("Quita em 3 meses")).toBeTruthy();
  });

  it("valor negativo e texto não pedem nada", async () => {
    api.getDebt.mockResolvedValue(calc());
    mount();
    const input = await screen.findByLabelText("Pagando por mês");
    for (const v of ["-50", "abc", ""]) fireEvent.change(input, { target: { value: v } });
    await new Promise((r) => setTimeout(r, 600));
    expect(api.getRevolvingPayoff).not.toHaveBeenCalled();
  });

  it("422 do servidor vira só “Não foi possível calcular agora.”", async () => {
    api.getDebt.mockResolvedValue(calc());
    api.getRevolvingPayoff.mockRejectedValue({ response: { status: 422, data: { detail: { error: "DEBT_FIELD_INVALID", params: { field: "monthly_payment", reason: "invalid" } } } } });
    mount();
    fireEvent.change(await screen.findByLabelText("Pagando por mês"), { target: { value: "300,00" } });
    expect(await screen.findByText("Não foi possível calcular agora.", {}, { timeout: 2000 })).toBeTruthy();
  });

  it("consultor (só leitura): sem ⋯ e só o botão de voltar; o campo de simulação aparece", async () => {
    api.getDebt.mockResolvedValue(calc());
    mount({ readOnly: true });
    await screen.findByLabelText("Pagando por mês");
    expect(screen.queryByRole("button", { name: "Mais ações" })).toBeNull();
    expect(screen.queryAllByRole("button").map((b) => b.textContent)).toEqual(["‹ Dívidas"]);
  });
});

describe("Termos do cheque especial", () => {
  it("o quitado não mostra o bloco de parcelas nos termos", async () => {
    api.getDebt.mockResolvedValue(calc({ status: "settled", settlement: settlement() }));
    mount();
    fireEvent.click(await screen.findByRole("tab", { name: "Termos e histórico" }));
    expect(text(await screen.findByRole("tabpanel"))).not.toMatch(/parcela/i);
  });
});
