// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { QuickCreateFlow } from "../QuickCreateFlow.jsx";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { CREATED, installCreateHttp, fail, ok, fixtures } from "./createHarness.js";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); clearDebtNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const TODAY = "2026-12-05";
const mount = () => {
  const navigate = vi.fn();
  render(<QuickCreateFlow organizationId="org-1" isMobile={false} navigate={navigate} today={TODAY} />);
  return { navigate };
};
const dialog = () => screen.getByRole("dialog");
const header = () => within(dialog()).getByText(/^Cadastro rápido · passo/);
const next = () => fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
const typeInto = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const previews = () => http.calls.filter((c) => c.method === "POST" && c.path === "/debts/preview");
const DECLARED_PREVIEW = { ...fixtures.preview_overdraft, calculation: { ...fixtures.preview_overdraft.calculation, status: "declared", bundle: null }, mode: "declared", revolving: null };

async function reachOverdraftStep() {
  fireEvent.click(screen.getByRole("radio", { name: /^Cheque especial/ }));
  next();
  expect(screen.getByLabelText("Nome").value).toBe("Cheque especial");
  next();
  await screen.findByRole("heading", { name: "Quanto você deve no cheque especial?" });
}

describe("cadastro rápido do cheque especial", () => {
  it("são 4 passos (tipo, nome, os três campos, revisão): sem parcelas, conta nem recorrência", async () => {
    http = installCreateHttp({ candidates: fixtures.adoption_candidates, preview: fixtures.preview_overdraft });
    mount();
    fireEvent.click(screen.getByRole("radio", { name: /^Cheque especial/ }));
    await waitFor(() => expect(header().textContent).toBe("Cadastro rápido · passo 1 de 4"));
    next(); next();
    await screen.findByRole("heading", { name: "Quanto você deve no cheque especial?" });
    expect(header().textContent).toBe("Cadastro rápido · passo 3 de 4");
    expect(screen.getByLabelText("Quanto está devendo")).toBeTruthy();
    expect(screen.getByLabelText("Em que data")).toBeTruthy();
    expect(screen.getByLabelText("Juros ao mês (%)")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Não sei" })).toBeTruthy();
    expect(screen.queryByLabelText("Valor da parcela")).toBeNull();
    expect(screen.queryByLabelText("Quantas faltam")).toBeNull();
  });

  it("a data começa em hoje, no fuso local", async () => {
    http = installCreateHttp({ preview: fixtures.preview_overdraft });
    mount();
    await reachOverdraftStep();
    expect(screen.getByLabelText("Em que data").value).toMatch(/05\/12\/2026|2026-12-05/);
  });

  it("Continuar sem saldo ou sem taxa explica e não avança", async () => {
    http = installCreateHttp({ preview: fixtures.preview_overdraft });
    mount();
    await reachOverdraftStep();
    next();
    expect(screen.getByText("Digite quanto está devendo.")).toBeTruthy();
    expect(screen.getByText("Digite os juros ao mês (maior que zero) ou marque “Não sei”.")).toBeTruthy();
    expect(header().textContent).toContain("passo 3");
    typeInto("Quanto está devendo", "1.000,00");
    typeInto("Juros ao mês (%)", "25");
    next();
    expect(screen.getByText(/não passam de 20%/)).toBeTruthy();
    expect(previews()).toHaveLength(0);
  });

  it("com taxa: a prévia vai só com saldo, data e taxa; a revisão mostra o saldo de hoje e o “sem pagar” de 3, 6 e 12 meses; grava sem campo de parcela", async () => {
    http = installCreateHttp({ preview: fixtures.preview_overdraft, created: CREATED("od-1") });
    const { navigate } = mount();
    await reachOverdraftStep();
    typeInto("Quanto está devendo", "1.000,00");
    typeInto("Juros ao mês (%)", "8");
    next();
    await screen.findByRole("heading", { name: "Confere?" });
    await waitFor(() => expect(screen.getByText("Saldo hoje")).toBeTruthy());
    expect(previews()[0].data).toEqual({
      entry_mode: "quick", name: "Cheque especial", product_type: "overdraft", balance: "1000.00", balance_as_of: TODAY,
      rate: { value: "0.08", period: "month", basis: "effective" },
    });
    const review = document.querySelector('[data-spec="OD-review"]');
    const t = review.textContent.replace(/\s/g, " ");
    expect(t).toContain("R$ 1.066,24");
    expect(t).toMatch(/em 3 meses · 05\/03\/2027R\$ 1\.343,15/);
    expect(t).toMatch(/em 6 meses · 05\/06\/2027R\$ 1\.691,99/);
    expect(t).toMatch(/em 12 meses · 05\/12\/2027R\$ 2\.684,98/);
    expect(t).toContain("8,00% ao mês");
    expect(t).toContain("O cálculo não inclui IOF");
    expect(document.querySelector('[data-spec="OD-legal-cap"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/debts/od-1"));
    const post = http.calls.find((c) => c.method === "POST" && c.path === "/debts");
    expect(post.data).toEqual({ ...previews()[0].data, currency: "BRL" });
    expect(post.data).not.toHaveProperty("installment_amount");
    expect(post.data).not.toHaveProperty("payment_account_id");
  });

  it("taxa acima de 8%: a revisão traz o aviso do limite legal", async () => {
    const hot = JSON.parse(JSON.stringify(fixtures.preview_overdraft));
    hot.revolving.rate_above_legal_cap = true;
    http = installCreateHttp({ preview: hot });
    mount();
    await reachOverdraftStep();
    typeInto("Quanto está devendo", "1.000,00");
    typeInto("Juros ao mês (%)", "12");
    next();
    const note = await waitFor(() => { const el = document.querySelector('[data-spec="OD-legal-cap"]'); expect(el).toBeTruthy(); return el; });
    expect(note.textContent).toContain("limite legal do cheque especial");
  });

  it("“Não sei”: cria declarada (sem `rate`), a revisão mostra o saldo informado, sem juros e sem zero", async () => {
    http = installCreateHttp({ preview: DECLARED_PREVIEW, created: CREATED("od-2") });
    const { navigate } = mount();
    await reachOverdraftStep();
    typeInto("Quanto está devendo", "1.000,00");
    fireEvent.click(screen.getByRole("checkbox", { name: "Não sei" }));
    expect(screen.getByLabelText("Juros ao mês (%)").value).toBe("");
    next();
    await screen.findByRole("heading", { name: "Confere?" });
    await waitFor(() => expect(document.querySelector('[data-spec="OD-declared"]')).toBeTruthy());
    expect(previews()[0].data).not.toHaveProperty("rate");
    const t = document.querySelector('[data-spec="OD-review"]').textContent.replace(/\s/g, " ");
    expect(t).toContain("R$ 1.000,00");
    expect(t).toContain("sem taxa");
    expect(t).not.toContain("Saldo hoje");
    expect(t).not.toMatch(/R\$ 0,00/);
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/debts/od-2"));
    expect(http.calls.find((c) => c.method === "POST" && c.path === "/debts").data).not.toHaveProperty("rate");
  });

  it("3. “Não sei” desabilita o campo de taxa e limpa o valor; digitar desmarca o “Não sei”; desmarcar reabilita", async () => {
    http = installCreateHttp({ preview: DECLARED_PREVIEW });
    mount();
    await reachOverdraftStep();
    typeInto("Juros ao mês (%)", "8");
    const box = () => screen.getByRole("checkbox", { name: "Não sei" });
    fireEvent.click(box());
    const rate = screen.getByLabelText("Juros ao mês (%)");
    expect(rate.disabled).toBe(true);
    expect(rate.value).toBe("");
    expect(box().checked).toBe(true);
    fireEvent.change(rate, { target: { value: "9" } });
    expect(box().checked).toBe(false);
    expect(screen.getByLabelText("Juros ao mês (%)").disabled).toBe(false);
    fireEvent.click(box());
    fireEvent.click(box());
    expect(screen.getByLabelText("Juros ao mês (%)").disabled).toBe(false);
  });

  it("8. servidor devolve declarada mesmo com a taxa digitada: mostra o motivo e não mostra a taxa como se fosse usada", async () => {
    http = installCreateHttp({ preview: DECLARED_PREVIEW, created: CREATED("od-3") });
    mount();
    await reachOverdraftStep();
    typeInto("Quanto está devendo", "1.000,00");
    typeInto("Juros ao mês (%)", "8");
    next();
    await screen.findByRole("heading", { name: "Confere?" });
    const note = await waitFor(() => { const el = document.querySelector('[data-spec="OD-not-calculated"]'); expect(el).toBeTruthy(); return el; });
    expect(note.textContent).toContain("Por enquanto o Fincla guarda os números que você informou");
    const t = document.querySelector('[data-spec="OD-review"]').textContent.replace(/\s/g, " ");
    expect(t).not.toContain("8,00% ao mês");
    expect(t).not.toContain("Saldo hoje");
    expect(document.querySelector('[data-spec="OD-declared"]')).toBeNull();
  });

  it("(a) o campo de data não deixa escolher mais de 24 meses atrás; o servidor recusando (too_old) mostra a frase", async () => {
    const tooOld = { error: "DEBT_FIELD_INVALID", params: { field: "balance_as_of", reason: "too_old" } };
    http = installCreateHttp({ over: [{ method: "POST", match: /^\/debts\/preview$/, reply: () => fail(422, tooOld) }] });
    mount();
    await reachOverdraftStep();
    typeInto("Quanto está devendo", "1.000,00");
    typeInto("Juros ao mês (%)", "8");
    next();
    expect(await screen.findByText("Use um saldo dos últimos 2 anos")).toBeTruthy();
    expect(screen.queryByText("Não foi possível calcular agora.")).toBeNull();
  });

  it("voltar da revisão leva ao passo dos três campos, com o que foi digitado", async () => {
    http = installCreateHttp({ preview: fixtures.preview_overdraft });
    mount();
    await reachOverdraftStep();
    typeInto("Quanto está devendo", "1.000,00");
    typeInto("Juros ao mês (%)", "8");
    next();
    await screen.findByRole("heading", { name: "Confere?" });
    fireEvent.click(screen.getByRole("button", { name: /Deve em/ }));
    await screen.findByRole("heading", { name: "Quanto você deve no cheque especial?" });
    expect(screen.getByLabelText("Juros ao mês (%)").value).toBe("8");
  });

  it("trocar para um empréstimo volta aos passos de parcelas", async () => {
    http = installCreateHttp({ preview: fixtures.preview_overdraft });
    mount();
    fireEvent.click(screen.getByRole("radio", { name: /^Cheque especial/ }));
    fireEvent.click(screen.getByRole("radio", { name: /^Empréstimo/ }));
    await waitFor(() => expect(header().textContent).toBe("Cadastro rápido · passo 1 de 6"));
  });
});
