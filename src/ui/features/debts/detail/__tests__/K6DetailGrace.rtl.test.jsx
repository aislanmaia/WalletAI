// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../../api/__fixtures__/debt_family.example.json";

const api = vi.hoisted(() => ({ getDebt: vi.fn(), getDebtSchedule: vi.fn(), listDebtEvents: vi.fn() }));
vi.mock("../../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));

import { clearCurrencyRegistry } from "../../../../money/currencyRegistry.js";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { DebtDetailScreen } from "../DebtDetailScreen.jsx";

const clone = (x) => JSON.parse(JSON.stringify(x));
const spec = (id) => document.querySelector(`[data-spec="${id}"]`);
const OWNER = family.preview_grace_implied_rate;

async function openTerms(debt) {
  api.getDebt.mockResolvedValue(debt);
  render(<DebtDetailScreen organizationId="org-1" debtId="d1" today="2026-12-05" />);
  fireEvent.click(await screen.findByRole("tab", { name: "Termos e histórico" }));
  await screen.findByText("Termos");
}

beforeEach(() => {
  clearRequestMemory();
  api.getDebtSchedule.mockResolvedValue(clone(family.schedule));
  api.listDebtEvents.mockResolvedValue(clone(family.events));
});
afterEach(() => { clearCurrencyRegistry(); clearDebtNotice(); cleanup(); vi.clearAllMocks(); });

describe("K6 bloco 1: Termos do detalhe", () => {
  it("dívida com carência e taxa calculada pela parcela mostra as linhas do cadastro", async () => {
    const debt = clone(family.detail_calculated);
    debt.grace = clone(OWNER.grace);
    debt.rates = clone(OWNER.rates);
    await openTerms(debt);
    expect(spec("K6-GRACE").textContent).toBe("Carência: 57 dias · R$ 5.202,70 de juros somados ao saldo");
    expect(spec("K6-RATE-CONTRACT").textContent).toBe("Taxa do contrato: 2,65% a.m.");
    expect(spec("K6-RATE-USED").textContent).toBe("Taxa que fecha com a parcela: 2,68% a.m.");
    expect(spec("K6-RATE-INFO")).not.toBeNull();
  });

  it("dívida de antes (sem carência, taxa do contrato) não ganha linha nenhuma", async () => {
    await openTerms(clone(family.detail_calculated));
    for (const id of ["K6-GRACE", "K6-RATE-CONTRACT", "K6-RATE-USED", "K6-RATE-INFO"]) expect(spec(id), id).toBeNull();
  });
});
