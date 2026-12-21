/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/** #284 + F53: o valor da meta é mascarado pela moeda dela; o que não se lê na moeda dela (colado) é recusado, nunca vira outro número. */

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), useSearch: () => ({}) }));

const createGoal = vi.fn().mockResolvedValue({});
vi.mock("../../features/goals/useGoalsData.js", () => ({
  useGoalsData: () => ({
    isLoading: false, isSaving: false, error: "", goals: [], hasLoaded: true,
    createGoal, updateGoal: vi.fn(), deleteGoal: vi.fn(), contribute: vi.fn(), reload: vi.fn(),
  }),
}));
let base = "USD";
let orgResponse = null;
vi.mock("../../../api/organizations", () => ({
  getOrganization: vi.fn(() => orgResponse ?? Promise.resolve({ id: "org-1", base_currency: base })),
}));

import { LifeProjectsPage } from "../LifeProjectsPage.jsx";
import { clearCurrencyRegistry, setCurrencyRegistry } from "../../money/currencyRegistry.js";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

beforeEach(() => {
  base = "USD";
  orgResponse = null;
  setCurrencyRegistry([
    { code: "BRL", name: "Real brasileiro", symbol: "R$", decimal_places: 2, is_active: true },
    { code: "USD", name: "Dólar americano", symbol: "US$", decimal_places: 2, is_active: true },
  ]);
});
afterEach(() => {
  cleanup();
  clearCurrencyRegistry();
  vi.clearAllMocks();
});

async function openNew(user) {
  render(<LifeProjectsPage organizationId="org-1" dataMode="live" />);
  await user.click(screen.getByRole("button", { name: "+ Novo projeto" }));
  await user.type(screen.getByPlaceholderText("ex: Reserva de emergência"), "Viagem");
}

describe("nova meta numa organização em US$", () => {
  it("'1234,567' colado é ambíguo: o campo recusa e continua vazio, nada de outro número", async () => {
    const user = userEvent.setup();
    await openNew(user);
    const meta = await screen.findByLabelText(/Valor da meta \(US\$\)/);
    fireEvent.paste(meta, { clipboardData: { getData: () => "1234,567" } });
    expect(meta).toHaveValue("");
    expect(createGoal).not.toHaveBeenCalled();
  });

  it("150000 mostra '1,500.00' e cria a meta com alvo 1500; colar '1,500' dá o mesmo", async () => {
    const user = userEvent.setup();
    await openNew(user);
    const meta = await screen.findByLabelText(/Valor da meta \(US\$\)/);
    await user.type(meta, "150000");
    expect(meta).toHaveValue("1,500.00");
    await user.clear(meta);
    fireEvent.paste(meta, { clipboardData: { getData: () => "1,500" } });
    expect(meta).toHaveValue("1,500.00");
    await user.click(screen.getByRole("button", { name: "Criar projeto" }));
    await waitFor(() => expect(createGoal).toHaveBeenCalledWith(expect.objectContaining({ target_amount: 1500 })));
  });
});

describe("nova meta numa organização em R$", () => {
  it("150000 mostra '1.500,00' e cria a meta com alvo 1500", async () => {
    base = "BRL";
    const user = userEvent.setup();
    await openNew(user);
    const meta = await screen.findByLabelText(/Valor da meta \(R\$\)/);
    await user.type(meta, "150000");
    expect(meta).toHaveValue("1.500,00");
    await user.click(screen.getByRole("button", { name: "Criar projeto" }));
    await waitFor(() => expect(createGoal).toHaveBeenCalledWith(expect.objectContaining({ target_amount: 1500 })));
  });
});

describe("moeda base ainda chegando", () => {
  it("'Criar projeto' fica travado até saber a moeda — e o número digitado atravessa a chegada da moeda sem mudar", async () => {
    let resolve;
    orgResponse = new Promise((r) => { resolve = r; });
    const user = userEvent.setup();
    await openNew(user);
    const meta = screen.getByLabelText(/Valor da meta/);
    await user.type(meta, "150000");
    const criar = screen.getByRole("button", { name: "Criar projeto" });
    expect(criar).toBeDisabled();
    await user.click(criar);
    expect(createGoal).not.toHaveBeenCalled();
    resolve({ id: "org-1", base_currency: "USD" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Criar projeto" })).toBeEnabled());
    // O mesmo NÚMERO, agora escrito na convenção do dólar.
    expect(screen.getByLabelText(/Valor da meta/)).toHaveValue("1,500.00");
    await user.click(screen.getByRole("button", { name: "Criar projeto" }));
    await waitFor(() => expect(createGoal).toHaveBeenCalledWith(expect.objectContaining({ target_amount: 1500 })));
  });
});
