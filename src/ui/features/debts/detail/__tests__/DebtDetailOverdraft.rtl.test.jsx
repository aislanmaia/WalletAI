// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../../api/__fixtures__/debt_family.example.json";

// Camada de cliente mockada (as funções de `api/debts`); os hooks de leitura e de escrita são os de verdade.
const api = vi.hoisted(() => ({ getDebt: vi.fn(), getDebtSchedule: vi.fn(), listDebtEvents: vi.fn(), completeDebtTerms: vi.fn(), getRevolvingPayoff: vi.fn(), reverseDebtMovement: vi.fn() }));
vi.mock("../../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));

import { clearCurrencyRegistry } from "../../../../money/currencyRegistry.js";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { DebtDetailScreen } from "../DebtDetailScreen.jsx";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const clone = (x) => JSON.parse(JSON.stringify(x));
const TODAY = "2026-12-05";
const ORG = "org-1";
const renderScreen = (props = {}) => render(<DebtDetailScreen organizationId={ORG} debtId="d1" today={TODAY} {...props} />);
const spec = (id) => document.querySelector(`[data-spec="${id}"]`);
const text = (el) => (el?.textContent ?? "").replace(/\s/g, " ");
const PLAN = family.revolving_payoff;
const type = (value) => fireEvent.change(screen.getByLabelText("Pagando por mês"), { target: { value } });

beforeEach(() => {
  clearRequestMemory();
  api.getDebt.mockResolvedValue({ ...clone(family.detail_overdraft_calculated), id: "d1" });
  api.getDebtSchedule.mockResolvedValue(clone(family.schedule));
  api.listDebtEvents.mockResolvedValue(clone(family.events));
  api.getRevolvingPayoff.mockResolvedValue(clone(PLAN));
});
afterEach(() => { clearCurrencyRegistry(); clearDebtNotice(); cleanup(); vi.clearAllMocks(); });

describe("cheque especial calculado", () => {
  it("mostra o saldo de hoje, a taxa mensal e a próxima cobrança; nada de parcela, total a pagar ou “se quitar hoje”", async () => {
    renderScreen();
    expect(await screen.findByRole("heading", { name: "Cheque especial (calculado)" })).toBeTruthy();
    expect(text(spec("OD-balance"))).toContain("Saldo hoje");
    expect(text(spec("OD-balance"))).toContain("R$ 1.066,24");
    expect(text(spec("OD-balance"))).toContain("Juros ainda não cobrados: R$ 66,24");
    expect(text(spec("OD-balance"))).toContain("Saldo informado em 10/11/2026: R$ 1.000,00");
    expect(text(spec("OD-rate"))).toContain("8,00% ao mês");
    expect(text(spec("OD-rate"))).toContain("151,82% ao ano");
    expect(text(spec("OD-next"))).toContain("10/12/2026");
    expect(text(spec("OD-next"))).toContain("juros de R$ 80,00");
    expect(screen.queryByText("Total a pagar")).toBeNull();
    expect(screen.queryByText("Se quitar hoje")).toBeNull();
    expect(screen.queryByText(/parcelas informadas/)).toBeNull();
  });

  it("“sem pagar nada”: 3, 6 e 12 meses, cada um com a data e o saldo", async () => {
    renderScreen();
    const box = await waitFor(() => { const el = spec("OD-if-no-payment"); expect(el).toBeTruthy(); return el; });
    const t = text(box);
    expect(t).toMatch(/em 3 meses · 05\/03\/2027.*R\$ 1\.343,15/);
    expect(t).toMatch(/em 6 meses · 05\/06\/2027.*R\$ 1\.691,99/);
    expect(t).toMatch(/em 12 meses · 05\/12\/2027.*R\$ 2\.684,98/);
  });

  it("esconde a aba de parcelas e a de Simular; sobram Resumo e Termos e histórico", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: "Cheque especial (calculado)" });
    const tabs = within(screen.getByRole("tablist")).getAllByRole("tab").map((t) => t.textContent);
    expect(tabs).toEqual(["Resumo", "Termos e histórico"]);
    expect(api.getDebtSchedule).not.toHaveBeenCalled();
  });

  it("o menu oferece “Registrar pagamento” (diálogo próprio, não “Pagamento extra”) e “Quitar”", async () => {
    renderScreen();
    await screen.findByRole("heading", { name: "Cheque especial (calculado)" });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    expect(await screen.findByText("Quitar")).toBeTruthy();
    expect(screen.getByText("Registrar pagamento")).toBeTruthy();
    expect(screen.queryByText("Pagamento extra")).toBeNull();
  });

  it("taxa dentro do limite: sem aviso; a nota de escopo sempre aparece", async () => {
    renderScreen();
    await waitFor(() => expect(spec("OD-scope")).toBeTruthy());
    expect(spec("OD-legal-cap")).toBeNull();
    expect(text(spec("OD-scope"))).toBe("O cálculo não inclui IOF nem os juros diários entre uma cobrança e outra.");
  });

  it("taxa acima de 8% ao mês: aviso discreto com o limite legal", async () => {
    const d = { ...clone(family.detail_overdraft_calculated), id: "d1" };
    d.revolving.rate_above_legal_cap = true;
    d.revolving.rate = { value: "0.12", period: "month", basis: "effective" };
    api.getDebt.mockResolvedValue(d);
    renderScreen();
    const note = await waitFor(() => { const el = spec("OD-legal-cap"); expect(el).toBeTruthy(); return el; });
    expect(text(note)).toContain("limite legal do cheque especial");
    expect(text(note)).toContain("8% ao mês");
    expect(text(spec("OD-rate"))).toContain("12,00% ao mês");
  });

  it("saldo de hoje ausente é “—”, nunca R$ 0,00", async () => {
    const d = { ...clone(family.detail_overdraft_calculated), id: "d1" };
    d.revolving.balance_today = null;
    d.revolving.accrued_interest = null;
    d.revolving.monthly_interest_now = null;
    d.revolving.next_charge_date = null;
    api.getDebt.mockResolvedValue(d);
    renderScreen();
    await waitFor(() => expect(spec("OD-balance")).toBeTruthy());
    expect(text(spec("OD-balance"))).toContain("—");
    expect(text(spec("OD-balance"))).not.toMatch(/R\$ 0,00/);
    expect(text(spec("OD-next"))).not.toMatch(/R\$ 0,00/);
    expect(text(spec("OD-next"))).toContain("—");
  });
});

describe("campo “Pagando por mês” (E31)", () => {
  it("sem valor nada é pedido; com valor mostra meses, data da quitação e juros no total", async () => {
    renderScreen();
    await screen.findByLabelText("Pagando por mês");
    expect(api.getRevolvingPayoff).not.toHaveBeenCalled();
    type("300,00");
    const box = await waitFor(() => { const el = spec("OD-payoff-ok"); expect(el).toBeTruthy(); return el; }, { timeout: 3000 });
    expect(api.getRevolvingPayoff).toHaveBeenCalledTimes(1);
    expect(api.getRevolvingPayoff.mock.calls[0].slice(0, 3)).toEqual([ORG, "d1", "300.00"]);
    const t = text(box);
    expect(t).toContain("Quita em 5 meses");
    expect(t).toContain("10/04/2027");
    expect(t).toContain("R$ 209,34");
    expect(t).toContain("R$ 1.209,34");
  });

  it("pagamento que não cobre os juros: “não termina” com o motivo dos juros do mês", async () => {
    api.getRevolvingPayoff.mockResolvedValue({ ...clone(PLAN), monthly_payment: { amount: "50.00", currency: "BRL" }, never_ends: true, monthly_interest: { amount: "80.00", currency: "BRL" }, months: null, payoff_date: null, total_interest: null, total_paid: null, last_payment: null });
    renderScreen();
    await screen.findByLabelText("Pagando por mês");
    type("50,00");
    const box = await waitFor(() => { const el = spec("OD-payoff-never_ends"); expect(el).toBeTruthy(); return el; }, { timeout: 3000 });
    expect(text(box)).toContain("Não termina");
    expect(text(box)).toMatch(/os juros do mês são R\$ 80,00, maiores que o pagamento/);
    expect(text(box)).not.toMatch(/50 anos/);
    expect(text(box)).not.toMatch(/R\$ 0,00/);
  });

  it("passa do horizonte: “não termina” com o motivo dos 50 anos", async () => {
    api.getRevolvingPayoff.mockResolvedValue({ ...clone(PLAN), never_ends: false, exceeds_horizon: true, months: null, payoff_date: null, total_interest: null, total_paid: null, last_payment: null });
    renderScreen();
    await screen.findByLabelText("Pagando por mês");
    type("80,01");
    const box = await waitFor(() => { const el = spec("OD-payoff-exceeds_horizon"); expect(el).toBeTruthy(); return el; }, { timeout: 3000 });
    expect(text(box)).toContain("Não termina");
    expect(text(box)).toContain("50 anos");
    expect(text(box)).not.toMatch(/juros do mês/);
  });

  it("erro do servidor vira aviso com “Tentar de novo”, nunca um resultado", async () => {
    api.getRevolvingPayoff.mockRejectedValueOnce({ response: { status: 500, data: { detail: { error: "BOOM", params: {} } } } }).mockResolvedValue(clone(PLAN));
    renderScreen();
    await screen.findByLabelText("Pagando por mês");
    type("300,00");
    expect(await screen.findByText("Não foi possível calcular agora.", {}, { timeout: 3000 })).toBeTruthy();
    expect(spec("OD-payoff-ok")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(spec("OD-payoff-ok")).toBeTruthy(), { timeout: 3000 });
  });

  it("valor inválido (zero) não pede nada", async () => {
    renderScreen();
    await screen.findByLabelText("Pagando por mês");
    type("0,00");
    await new Promise((r) => setTimeout(r, 600));
    expect(api.getRevolvingPayoff).not.toHaveBeenCalled();
  });
});

describe("cheque especial declarado (sem taxa)", () => {
  beforeEach(() => { api.getDebt.mockResolvedValue({ ...clone(family.detail_overdraft_declared), id: "d1" }); });

  it("mostra o saldo, “sem taxa” e o botão “Informe a taxa”; nenhum juro, nenhum zero", async () => {
    renderScreen();
    expect(await screen.findByRole("heading", { name: "Cheque especial" })).toBeTruthy();
    expect(text(spec("OD-balance"))).toContain("Quanto você deve");
    expect(text(spec("OD-balance"))).toContain("R$ 1.000,00");
    expect(text(spec("OD-balance"))).toContain("Sem a taxa, o Fincla não calcula os juros");
    expect(text(spec("OD-rate"))).toContain("—");
    expect(text(spec("OD-next"))).toContain("—");
    expect(screen.getByText("sem taxa")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Informe a taxa" })).toBeTruthy();
    expect(screen.queryByLabelText("Pagando por mês")).toBeNull();
    expect(screen.queryByText(/parcelas informadas/)).toBeNull();
    const tabs = within(screen.getByRole("tablist")).getAllByRole("tab").map((t) => t.textContent);
    expect(tabs).toEqual(["Resumo", "Termos e histórico"]);
  });

  it("“Informe a taxa” chama E10 só com `rate` mensal efetiva e recarrega a dívida", async () => {
    const calculated = { ...clone(family.detail_overdraft_calculated), id: "d1", undo: null };
    api.completeDebtTerms.mockResolvedValue(calculated);
    api.getDebt.mockResolvedValueOnce({ ...clone(family.detail_overdraft_declared), id: "d1" }).mockResolvedValue(calculated);
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Informe a taxa" }));
    const dialog = await screen.findByRole("dialog");
    const input = within(dialog).getByLabelText("Juros ao mês (%)");
    fireEvent.change(input, { target: { value: "8" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar taxa" }));
    await waitFor(() => expect(api.completeDebtTerms).toHaveBeenCalledTimes(1));
    expect(api.completeDebtTerms).toHaveBeenCalledWith(ORG, "d1", { source: "contract_terms", rate: { value: "0.08", period: "month", basis: "effective" } });
    await waitFor(() => expect(text(spec("OD-rate"))).toContain("8,00% ao mês"));
    expect(api.getDebt).toHaveBeenCalledTimes(2);
  });

  it("taxa zero ou acima de 20% não sai: o texto explica e nada é enviado", async () => {
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Informe a taxa" }));
    const dialog = await screen.findByRole("dialog");
    const input = within(dialog).getByLabelText("Juros ao mês (%)");
    for (const bad of ["0", "25"]) {
      fireEvent.change(input, { target: { value: bad } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Salvar taxa" }));
      expect(await within(dialog).findByText("Digite os juros ao mês: maior que zero e até 20%.")).toBeTruthy();
    }
    expect(api.completeDebtTerms).not.toHaveBeenCalled();
  });

  it("erro do servidor na taxa fica na janela, com o texto do código", async () => {
    api.completeDebtTerms.mockRejectedValue({ response: { status: 422, data: { detail: { error: "DEBT_TERMS_INVALID", params: { field: "rate" } } } } });
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Informe a taxa" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Juros ao mês (%)"), { target: { value: "8" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar taxa" }));
    expect((await within(dialog).findByRole("alert")).textContent.length).toBeGreaterThan(5);
  });

  it("consultor (só leitura): sem “Informe a taxa”", async () => {
    renderScreen({ readOnly: true });
    await screen.findByRole("heading", { name: "Cheque especial" });
    expect(screen.queryByRole("button", { name: "Informe a taxa" })).toBeNull();
    expect(text(spec("OD-balance"))).toContain("foi informado");
  });
});

describe("(b) e (d) contrato novo do cheque especial", () => {
  it("(d) `rate_above_legal_cap: null` (fora do BR) é “sem aviso”", async () => {
    const d = { ...clone(family.detail_overdraft_calculated), id: "d1" };
    d.revolving.rate_above_legal_cap = null;
    api.getDebt.mockResolvedValue(d);
    renderScreen();
    await waitFor(() => expect(spec("OD-scope")).toBeTruthy());
    expect(spec("OD-legal-cap")).toBeNull();
  });

  it("(b) cheque especial ativo e calculado com `revolving: null` não quebra: saldo da dívida, sem “Informe a taxa” e sem campo de pagamento", async () => {
    const d = { ...clone(family.detail_overdraft_calculated), id: "d1", revolving: null };
    api.getDebt.mockResolvedValue(d);
    renderScreen();
    expect(await screen.findByRole("heading", { name: "Cheque especial (calculado)" })).toBeTruthy();
    expect(text(spec("OD-balance"))).toContain("R$ 1.066,24");
    expect(screen.queryByRole("button", { name: "Informe a taxa" })).toBeNull();
    expect(screen.queryByLabelText("Pagando por mês")).toBeNull();
    expect(screen.queryByText(/Sem a taxa/)).toBeNull();
  });
});

describe("2. E31 numa dívida que deixou de estar ativa (409 DEBT_NOT_ACTIVE)", () => {
  it("diz que a dívida não está ativa, sem “Tentar de novo”, e recarrega o detalhe", async () => {
    api.getRevolvingPayoff.mockRejectedValue({ response: { status: 409, data: { detail: { error: "DEBT_NOT_ACTIVE", params: { status: "settled" } } } } });
    renderScreen();
    fireEvent.change(await screen.findByLabelText("Pagando por mês"), { target: { value: "300,00" } });
    expect(await screen.findByText("Esta dívida não está ativa.", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByText("Não foi possível calcular agora.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    await waitFor(() => expect(api.getDebt.mock.calls.length).toBeGreaterThan(1));
  });
});

describe("4. cheque especial declarado fora do BRL (só o Brasil é calculado)", () => {
  const usd = () => {
    const d = { ...clone(family.detail_overdraft_declared), id: "d1", currency: "USD" };
    for (const k of ["remaining_total", "principal_outstanding"]) d[k] = { amount: "1000.00", currency: "USD" };
    d.terms.jurisdiction = "US";
    return d;
  };
  it("sem “Informe a taxa”: mostra a nota “Por enquanto o Fincla guarda os números que você informou…”", async () => {
    api.getDebt.mockResolvedValue(usd());
    renderScreen();
    await screen.findByRole("heading", { name: "Cheque especial" });
    expect(screen.queryByRole("button", { name: "Informe a taxa" })).toBeNull();
    expect(text(spec("OD-rate"))).toContain("Por enquanto o Fincla guarda os números que você informou");
    expect(text(spec("OD-balance"))).toContain("US$");
  });
  it("em BRL declarado o botão continua", async () => {
    api.getDebt.mockResolvedValue({ ...clone(family.detail_overdraft_declared), id: "d1" });
    renderScreen();
    expect(await screen.findByRole("button", { name: "Informe a taxa" })).toBeTruthy();
  });
  it("se o E10 devolve a dívida ainda declarada, o aviso diz isso em vez de prometer o cálculo", async () => {
    const still = { ...clone(family.detail_overdraft_declared), id: "d1", undo: null };
    api.completeDebtTerms.mockResolvedValue(still);
    api.getDebt.mockResolvedValue({ ...clone(family.detail_overdraft_declared), id: "d1" });
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Informe a taxa" }));
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Juros ao mês (%)"), { target: { value: "8" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Salvar taxa" }));
    expect(await screen.findByText(/Taxa anotada\. Por enquanto o Fincla guarda os números/)).toBeTruthy();
  });
});

describe("R2. a jurisdição do contrato decide a taxa (a moeda é só reserva)", () => {
  it("BRL com jurisdição fora do BR: sem “Informe a taxa” e o atalho record-balance abre o saldo, não a taxa", async () => {
    const d = { ...clone(family.detail_overdraft_declared), id: "d1" };
    d.terms.jurisdiction = "PT";
    api.getDebt.mockResolvedValue(d);
    renderScreen();
    await screen.findByRole("heading", { name: "Cheque especial" });
    expect(screen.queryByRole("button", { name: "Informe a taxa" })).toBeNull();
    expect(text(spec("OD-rate"))).toContain("Por enquanto o Fincla guarda");
  });
  it("USD sem jurisdição: cai na moeda (sem botão)", async () => {
    const d = { ...clone(family.detail_overdraft_declared), id: "d1", currency: "USD" };
    d.terms.jurisdiction = null;
    api.getDebt.mockResolvedValue(d);
    renderScreen();
    await screen.findByRole("heading", { name: "Cheque especial" });
    expect(screen.queryByRole("button", { name: "Informe a taxa" })).toBeNull();
  });
  it("jurisdição BR em BRL: o botão continua", async () => {
    const d = { ...clone(family.detail_overdraft_declared), id: "d1" };
    d.terms.jurisdiction = "BR";
    api.getDebt.mockResolvedValue(d);
    renderScreen();
    expect(await screen.findByRole("button", { name: "Informe a taxa" })).toBeTruthy();
  });
});
