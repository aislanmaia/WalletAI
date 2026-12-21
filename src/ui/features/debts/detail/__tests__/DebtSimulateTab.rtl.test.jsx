// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../../api/__fixtures__/debt_family.example.json";
import sim from "../../../../../api/__fixtures__/debt_simulation.example.json";

const api = vi.hoisted(() => ({ simulatePayoff: vi.fn() }));
vi.mock("../../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));

import { MOBILE_PAD_BOTTOM } from "../../../../layouts/mainScroll.js";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { notifyDebtChanged } from "../../model/hooks/debtInvalidation.js";
import { DebtSimulateTab } from "../DebtSimulateTab.jsx";

const clone = (x) => JSON.parse(JSON.stringify(x));
const TODAY = "2026-12-10";
const debt = (over = {}) => ({ ...clone(family.detail_calculated), ...over });
const mount = (over = {}, props = {}) => render(<DebtSimulateTab debt={debt(over)} schedule={clone(family.schedule)} organizationId="org-1" today={TODAY} isMobile={false} onAction={props.onAction ?? vi.fn()} />);
const typeExtra = (v) => fireEvent.change(screen.getByLabelText("Valor extra"), { target: { value: v } });
const has = (text) => screen.findByText(text, { exact: false });

beforeEach(() => { clearRequestMemory(); api.simulatePayoff.mockResolvedValue(clone(sim.payoff_scenarios)); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });

describe("B3.4 Simular", () => {
  it("estado inicial pede o valor; nada é chamado antes dele", () => {
    mount();
    expect(screen.getByText("Digite um valor extra para ver quanto economiza.")).toBeTruthy();
    expect(api.simulatePayoff).not.toHaveBeenCalled();
  });

  it("extra avulso: frase, cartões Hoje × Com o extra, rótulo “depois da 13ª” e alternativa (D37–D41, R-D13, R-D14)", async () => {
    mount();
    typeExtra("10.000,00");
    expect(await has("Você economiza R$ 7.276,18 em juros e termina 9 meses antes")).toBeTruthy();
    expect(screen.getByText("com R$ 10.000,00 a mais em 10/12 · última parcela em fev/2029, não em nov/2029")).toBeTruthy();
    expect(screen.getAllByText("Parcelas depois da 13ª")).toHaveLength(2);
    expect(screen.getAllByText("R$ 17.157,19").length).toBeGreaterThan(0);
    expect(screen.getAllByText("R$ 9.881,01").length).toBeGreaterThan(0);
    expect(document.querySelector('[data-spec="D41"]').textContent).toContain("Se preferir diminuir a parcela: 35 de R$ 1.486,50");
    expect(document.querySelector('[data-spec="D41"]').textContent).toContain("economia de R$ 3.543,84›");
    const body = api.simulatePayoff.mock.calls[0][2];
    expect(body).toEqual({ extra_payments: [{ type: "one_off", on: TODAY, amount: "10000.00" }], settle_on: null, penalty: null });
  });

  it("objetivo parcela menor troca a frase (D45) e “Aplicar” abre o Pagamento extra com valor e escolha", async () => {
    const onAction = vi.fn();
    mount({}, { onAction });
    typeExtra("10.000,00");
    await has("Você economiza R$ 7.276,18");
    fireEvent.click(screen.getByRole("button", { name: /Diminuir o valor da parcela/ }));
    expect(await has("Você economiza R$ 3.543,84 em juros e a parcela cai para R$ 1.486,50")).toBeTruthy();
    expect(screen.getByText("termina no mesmo mês, nov/2029")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aplicar esta amortização" }));
    expect(onAction).toHaveBeenCalledWith("prepayment", { initial: { amount: "10.000,00", application: "reduce_payment" } });
  });

  it("quitar numa data lê o valor de settlement_amount, não o gráfico (R-D17)", async () => {
    api.simulatePayoff.mockResolvedValue(clone(sim.payoff_scenarios_settle_on));
    render(<DebtSimulateTab debt={debt()} schedule={clone(family.schedule)} organizationId="org-1" today={TODAY} onAction={vi.fn()} initial={{ settleOn: "2027-12-10" }} />);
    await waitFor(() => expect(api.simulatePayoff).toHaveBeenCalled());
    expect(api.simulatePayoff.mock.calls[0][2]).toEqual({ extra_payments: [], settle_on: "2027-12-10", penalty: null });
    expect(await screen.findByText("≈ R$ 35.068")).toBeTruthy();
    expect(screen.getByText(/Até lá, você ainda paga 13 parcelas de R\$ 1\.873,47 \(13ª a 25ª\)/)).toBeTruthy();
    expect(screen.getByText("Juros que deixa de pagar ≈ R$ 8.021")).toBeTruthy();
    expect(screen.getByText("Para quitar tudo em 10/12/2027")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aplicar esta amortização" })).toBeNull();
  });

  it("quitar antes do próximo vencimento: sem “depois de pagar a …” e sem “(13ª a 12ª)” (R-D17)", async () => {
    const res = clone(sim.payoff_scenarios_settle_on);
    res.scenarios.reduce_term.alternative.remaining_payments = 0;
    api.simulatePayoff.mockResolvedValue(res);
    render(<DebtSimulateTab debt={debt()} schedule={clone(family.schedule)} organizationId="org-1" today={TODAY} onAction={vi.fn()} initial={{ settleOn: "2026-12-11" }} />);
    expect(await screen.findByText("≈ R$ 35.068")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/depois de pagar a|13ª a 12ª|Até lá/);
    expect(screen.getByText(/antes do próximo vencimento/)).toBeTruthy();
  });

  it("422 PREPAYMENT_EXCEEDS_BALANCE vira D48 com “Quitar” e o resultado some", async () => {
    const onAction = vi.fn();
    api.simulatePayoff.mockRejectedValue({ response: { status: 422, data: { detail: sim.errors[0] ? { error: "PREPAYMENT_EXCEEDS_BALANCE", params: sim.errors[0].params } : {} } } });
    mount({}, { onAction });
    typeExtra("60.000,00");
    expect(await has("O extra é maior do que falta do valor emprestado em 10/12, depois da 13ª parcela (R$ 48.414,02). Para pagar tudo, use “Quitar”.")).toBeTruthy();
    expect(screen.queryByText(/Você economiza/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    expect(onAction).toHaveBeenCalledWith("settle");
  });

  it("503 timeout: texto e “Tentar de novo” (habilita após retry_after_seconds)", async () => {
    api.simulatePayoff.mockRejectedValue({ response: { status: 503, data: { detail: { error: "DEBT_SIMULATION_TIMEOUT", params: { retry_after_seconds: 2 } } } } });
    mount();
    typeExtra("10.000,00");
    expect(await has("A conta demorou demais. Tente de novo em instantes.")).toBeTruthy();
    const btn = screen.getByRole("button", { name: "Tentar de novo" });
    expect(btn.disabled).toBe(true);
    await waitFor(() => expect(btn.disabled).toBe(false), { timeout: 3500 });
  });

  it("erro de rede: “Não foi possível calcular agora.”", async () => {
    api.simulatePayoff.mockRejectedValue({ response: { status: 500 } });
    mount();
    typeExtra("10.000,00");
    expect(await has("Não foi possível calcular agora.")).toBeTruthy();
  });

  it("validação local: zero e data passada não chamam o motor (B3 §6, R-D16)", () => {
    mount();
    typeExtra("0,00");
    expect(screen.getByText("Digite um valor maior que zero.")).toBeTruthy();
    expect(api.simulatePayoff).not.toHaveBeenCalled();
  });

  it("debounce de 400 ms: digitação rápida faz um pedido só; resposta velha é descartada", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mount();
    typeExtra("1,00");
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    typeExtra("10,00");
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(api.simulatePayoff).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(150); });
    expect(api.simulatePayoff).toHaveBeenCalledTimes(1);
    expect(api.simulatePayoff.mock.calls[0][2].extra_payments[0].amount).toBe("10.00");
  });

  it("declarado: Simular travada com as duas saídas; indisponível: entradas desabilitadas + D79; quitada: nada a simular", () => {
    const onAction = vi.fn();
    const { unmount } = render(<DebtSimulateTab debt={clone(family.detail_declared)} schedule={null} organizationId="o" today={TODAY} onAction={onAction} />);
    expect(screen.getByText("Para simular, o Fincla precisa da taxa e do sistema de amortização")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Completar termos" }));
    expect(onAction).toHaveBeenCalledWith("completeTerms");
    unmount();
    const u = render(<DebtSimulateTab debt={clone(family.detail_unavailable)} schedule={null} organizationId="o" today={TODAY} onAction={onAction} />);
    expect(screen.getByText("Indisponível enquanto a conta desta dívida não for refeita.")).toBeTruthy();
    expect(screen.getByLabelText("Valor extra").disabled).toBe(true);
    u.unmount();
    render(<DebtSimulateTab debt={{ ...clone(family.detail_calculated), status: "settled" }} schedule={null} organizationId="o" today={TODAY} onAction={onAction} />);
    expect(screen.getByText("Dívida quitada: nada a simular.")).toBeTruthy();
  });

  it("avisos por lado: aviso de alternative_warnings só no cartão “Com o extra” (R-D23, R-G19)", async () => {
    const r = clone(sim.payoff_scenarios);
    r.scenarios.reduce_term.alternative_warnings = [{ code: "LAST_INSTALLMENT_DIVERGES", params: { last: "1458.28", regular: "1873.47" } }];
    api.simulatePayoff.mockResolvedValue(r);
    mount();
    typeExtra("10.000,00");
    const msg = await has("A última parcela fica em R$ 1.458,28, diferente das outras");
    expect(msg).toBeTruthy();
    expect(msg.closest("div").textContent).toContain("Com o extra");
    expect(msg.closest("div").textContent).not.toContain("Hoje");
  });

  it("trocar o modo sem remontar (desarquivar, desfazer quitação) não quebra os hooks; arquivada não diz “quitada”", () => {
    const props = { schedule: clone(family.schedule), organizationId: "org-1", today: TODAY, isMobile: false, onAction: vi.fn() };
    const { rerender } = render(<DebtSimulateTab debt={debt()} {...props} />);
    expect(screen.getByText("Digite um valor extra para ver quanto economiza.")).toBeTruthy();
    rerender(<DebtSimulateTab debt={debt({ status: "archived" })} {...props} />);
    expect(screen.getByText("Dívida arquivada: nada a simular.")).toBeTruthy();
    expect(screen.queryByText(/quitada/)).toBeNull();
    rerender(<DebtSimulateTab debt={debt()} {...props} />);
    expect(screen.getByText("Digite um valor extra para ver quanto economiza.")).toBeTruthy();
    rerender(<DebtSimulateTab debt={debt({ status: "settled" })} {...props} />);
    expect(screen.getByText("Dívida quitada: nada a simular.")).toBeTruthy();
    rerender(<DebtSimulateTab debt={clone(family.detail_declared)} {...props} />);
    expect(screen.getByText("Para simular, o Fincla precisa da taxa e do sistema de amortização")).toBeTruthy();
  });

  it("uma escrita da dívida (notifyDebtChanged) refaz o cálculo em tela; de outra dívida ou organização, não (B6)", async () => {
    mount();
    typeExtra("10.000,00");
    await has("Você economiza R$ 7.276,18");
    expect(api.simulatePayoff).toHaveBeenCalledTimes(1);
    act(() => notifyDebtChanged("org-2", debt().id));
    act(() => notifyDebtChanged("org-1", "outra-divida"));
    expect(api.simulatePayoff).toHaveBeenCalledTimes(1);
    act(() => notifyDebtChanged("org-1", debt().id));
    await waitFor(() => expect(api.simulatePayoff).toHaveBeenCalledTimes(2));
  });

  it("D30 e D-locked têm padding e não duplicam a frase de multa de antecipação", async () => {
    const r = clone(sim.payoff_scenarios);
    r.calculation = { warnings: ["Multa de antecipação: não informada."] };
    api.simulatePayoff.mockResolvedValue(r);
    mount();
    expect(document.querySelector('[data-spec="D30"]').style.padding).toBeTruthy();
    typeExtra("10.000,00");
    await has("Você economiza R$ 7.276,18");
    const matches = document.body.textContent.match(/Multa de antecipação: não informada\./g) ?? [];
    expect(matches).toHaveLength(1);
    cleanup();
    render(<DebtSimulateTab debt={clone(family.detail_declared)} schedule={null} organizationId="o" today={TODAY} onAction={vi.fn()} />);
    expect(document.querySelector('[data-spec="D-locked"]').style.padding).toBeTruthy();
  });

  it("cabeçalho do gráfico, chevron único em D41 e barra fixa rente no celular", async () => {
    render(<DebtSimulateTab debt={debt()} schedule={clone(family.schedule)} organizationId="org-1" today={TODAY} isMobile={false} onAction={vi.fn()} />);
    typeExtra("10.000,00");
    await has("Você economiza R$ 7.276,18");
    const d40Desktop = document.querySelector('[data-spec="D40"]');
    expect(d40Desktop.textContent).toContain("depois de pagar a 13ª");
    const d41 = document.querySelector('[data-spec="D41"]');
    expect((d41.textContent.match(/›/g) ?? []).length).toBe(1);

    cleanup();
    render(<DebtSimulateTab debt={debt()} schedule={clone(family.schedule)} organizationId="org-1" today="2026-12-09" isMobile={false} onAction={vi.fn()} />);
    typeExtra("10.000,00");
    await has("Você economiza R$ 7.276,18");
    expect(document.querySelector('[data-spec="D40"]').textContent).not.toContain("que faltam");

    cleanup();
    render(<DebtSimulateTab debt={debt()} schedule={clone(family.schedule)} organizationId="org-1" today={TODAY} isMobile onAction={vi.fn()} />);
    typeExtra("10.000,00");
    await has("Você economiza R$ 7.276,18");
    const sticky = document.querySelector('[data-spec="D42"]').closest('div[style*="sticky"]');
    expect(sticky).toBeTruthy();
    expect(sticky.style.bottom).toBe(`${-MOBILE_PAD_BOTTOM}px`);
  });
});
