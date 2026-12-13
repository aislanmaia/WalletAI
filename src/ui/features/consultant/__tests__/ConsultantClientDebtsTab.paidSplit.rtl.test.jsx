// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../api/__fixtures__/debt_family.example.json";
import split from "../../../../api/__fixtures__/debt_paid_split.example.json";

const api = vi.hoisted(() => ({ listDebts: vi.fn(), getDebtPaidSplit: vi.fn() }));
vi.mock("../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { ConsultantClientDebtsTab } from "../ConsultantClientDebtsTab.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const clone = (x) => JSON.parse(JSON.stringify(x));
const PERIOD = { start: "2026-12-01", end: "2026-12-31" };
const mount = (props = {}) => render(<ConsultantClientDebtsTab organizationId="org-cliente" clientName="Camila Andrade" currency="BRL" monthlyIncome={9809} today="2026-12-05" period={PERIOD} {...props} />);

beforeEach(() => {
  clearRequestMemory();
  api.listDebts.mockImplementation(async () => clone(family.list));
  api.getDebtPaidSplit.mockResolvedValue(clone(split));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); clearRequestMemory(); });

describe("aba Dívidas do consultor: Dívidas no período", () => {
  it("a mesma frase, do cliente, para o período do relatório; nenhuma ação", async () => {
    mount();
    const sentence = await screen.findByTestId("debt-paid-split-sentence");
    expect(sentence.textContent).toBe("Camila pagou R$ 5.620,41 em dívidas: R$ 3.178,81 de juros · R$ 2.441,60 abateram a dívida");
    expect(api.getDebtPaidSplit).toHaveBeenCalledWith("org-cliente", PERIOD);
    expect(screen.getByTestId("debt-paid-split-excluded").textContent).toBe("Parte dos pagamentos sem divisão conhecida (1)");
    expect(screen.queryByRole("button", { name: /pagar|quitar|extra/i })).toBeNull();
    expect(await screen.findByText("Apartamento")).toBeTruthy(); // o resto da aba segue igual
  });

  it("sem período do relatório, não pede nada", async () => {
    mount({ period: null });
    await screen.findByText("Apartamento");
    expect(api.getDebtPaidSplit).not.toHaveBeenCalled();
    expect(screen.queryByTestId("debt-paid-split-sentence")).toBeNull();
  });
});
