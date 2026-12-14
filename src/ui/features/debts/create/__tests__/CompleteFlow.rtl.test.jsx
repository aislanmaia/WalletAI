// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { useDebt } from "../../model/hooks/useDebt.js";
import { CompleteFlow } from "../CompleteFlow.jsx";
import { CompleteTermsFlow } from "../CompleteTermsFlow.jsx";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { ACCOUNT, CREATED, fail, fixtures, installCreateHttp, ok } from "./createHarness.js";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); clearDebtNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const TODAY = "2026-12-05";
const caps = { method: "GET", match: /\/financial\/capabilities$/, reply: () => ok(fixtures.capabilities) };
const install = ({ preview = fixtures.preview_complete_from_today, over = [], ...rest } = {}) =>
  installCreateHttp({ preview: undefined, over: [...over, caps, { method: "POST", match: /^\/debts\/preview$/, reply: (c) => ok(typeof preview === "function" ? preview(c.data) : preview) }], ...rest });
const mount = (props = {}) => {
  const navigate = vi.fn();
  render(<CompleteFlow organizationId="org-1" isMobile={false} navigate={navigate} today={TODAY} {...props} />);
  return { navigate };
};
const header = () => within(screen.getByRole("dialog")).getByText(/^Cadastro completo · passo/).textContent;
const next = () => fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
const typeInto = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const radio = (name) => fireEvent.click(screen.getByRole("radio", { name }));

async function throughRate({ mode = "balance" } = {}) {
  radio(/^Financiamento de veículo/); next();
  await screen.findByRole("heading", { name: "Quanto você pegou?" });
  if (mode === "balance") { radio(/^A partir de hoje/); typeInto("Saldo de hoje", "49.403,17"); } else { radio(/^Desde o começo/); typeInto("Valor financiado", "60.000,00"); }
  next();
  await screen.findByRole("heading", { name: "Qual a taxa de juros?" });
  typeInto("Taxa de juros", "1,79"); next();
  await screen.findByRole("heading", { name: "Como as parcelas são calculadas?" });
  await screen.findByRole("radio", { name: /Tabela Price/ });
  next();
  await screen.findByRole("heading", { name: "E as parcelas?" });
}
async function fillInstallments({ mode = "balance", paid = "12", firstDue = "10/12/2025", contractPayment = "" } = {}) {
  if (mode === "balance") { typeInto("Quantas faltam", "36"); typeInto("Próximo vencimento", "10/12/2026"); } else {
    typeInto("Data do contrato", "05/11/2025"); typeInto("1ª parcela", firstDue); typeInto("Número de parcelas", "48"); typeInto("Quantas você já pagou?", paid);
  }
  if (contractPayment) typeInto(/Parcela do contrato/, contractPayment);
}
async function toPreview(opts = {}) {
  await throughRate(opts);
  await fillInstallments(opts);
  next();
  await screen.findByRole("heading", { name: "Mais alguma coisa?" });
  fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ }));
  next();
}

describe("B5 passos e prévia", () => {
  it("“A partir de hoje”: 7 passos, prévia com o golden 67.444,68 e corpo de balance", async () => {
    http = install();
    mount();
    await waitFor(() => expect(header()).toBe("Cadastro completo · passo 1 de 7"));
    await toPreview({ mode: "balance" });
    expect(await screen.findByText("R$ 67.444,68")).toBeTruthy();
    expect(screen.getByText("R$ 49.403,17")).toBeTruthy();
    const previewCall = [...http.calls].reverse().find((c) => /preview$/.test(c.path));
    expect(previewCall.data).toMatchObject({ entry_mode: "complete", opening_mode: "balance", balance: "49403.17", remaining_installments: 36, next_due_date: "2026-12-10", amortization: "price" });
    expect(previewCall.data.rate).toEqual({ value: "0.0179", period: "month", basis: "effective" });
  });

  it("conversão da taxa aparece enquanto digita (= 23,73% ao ano)", async () => {
    http = install();
    mount();
    radio(/^Financiamento de veículo/); next();
    radio(/^A partir de hoje/); typeInto("Saldo de hoje", "100,00"); next();
    await screen.findByRole("heading", { name: "Qual a taxa de juros?" });
    typeInto("Taxa de juros", "1,79");
    expect(screen.getByText("= 23,73% ao ano")).toBeTruthy();
  });

  it("0 pagas com 1ª parcela futura: passo “O dinheiro caiu na conta?” (8 passos), escolha obrigatória", async () => {
    http = install({ preview: fixtures.preview_complete_from_today });
    mount();
    await throughRate({ mode: "contract" });
    await fillInstallments({ mode: "contract", paid: "0", firstDue: "10/01/2027" });
    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    expect(header()).toMatch(/passo 6 de 8$/);
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    await screen.findByRole("heading", { name: "O dinheiro caiu na sua conta?" });
    expect(header()).toMatch(/passo 7 de 8$/);
    next();
    expect(await screen.findByText("Escolha se o dinheiro caiu na conta.")).toBeTruthy();
    radio(/^Não, foi direto/);
    expect(screen.getByText(/Só a dívida nasce/)).toBeTruthy();
  });

  it("capacidades falhando: frase, Tentar de novo e sem Continuar", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /\/financial\/capabilities$/, reply: () => fail(500) }] });
    mount();
    radio(/^Financiamento de veículo/); next();
    radio(/^A partir de hoje/); typeInto("Saldo de hoje", "100,00"); next();
    typeInto("Taxa de juros", "1,79"); next();
    expect(await screen.findByText("Não foi possível carregar as opções de cálculo.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });
});

describe("não bate / P11 / P12 / sem dados", () => {
  const goPreviewWithContractPayment = async () => {
    await throughRate({ mode: "contract" });
    await fillInstallments({ mode: "contract", contractPayment: "1.875,60" });
    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    await screen.findByRole("heading", { name: "Prévia das parcelas" });
  };

  it("CC9 trava “Cadastrar dívida” até escolher; “Usar a do contrato” destrava e vai no corpo", async () => {
    http = install({ preview: fixtures.preview_complete_mismatch });
    mount();
    await goPreviewWithContractPayment();
    expect(await screen.findByText(/A parcela do contrato \(R\$ 1\.875,60\) é R\$ 2,13 maior que a calculada/)).toBeTruthy();
    expect(screen.getByText("Enquanto não escolher, o botão de cadastrar espera.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Usar a do contrato" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts")).toBe(true));
    const created = http.calls.find((c) => c.method === "POST" && c.path === "/debts");
    expect(created.data).toMatchObject({ payment_source: "contract", contract_payment_amount: "1875.60", payment_account_id: ACCOUNT.id });
  });

  it("“Corrigir a taxa” volta ao passo da taxa", async () => {
    http = install({ preview: fixtures.preview_complete_mismatch });
    mount();
    await goPreviewWithContractPayment();
    fireEvent.click(await screen.findByRole("button", { name: "Corrigir a taxa" }));
    expect(await screen.findByRole("heading", { name: "Qual a taxa de juros?" })).toBeTruthy();
  });

  it("selo verde quando a parcela bate", async () => {
    const matches = { ...fixtures.preview_complete_mismatch, payment_check: { ...fixtures.preview_complete_mismatch.payment_check, informed: { amount: "1873.47", currency: "BRL" }, difference: { amount: "0.00", currency: "BRL" }, matches: true } };
    http = install({ preview: matches });
    mount();
    await goPreviewWithContractPayment();
    expect(await screen.findByText("A parcela do contrato bate com a calculada: R$ 1.873,47.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false);
  });

  it("P11: o aviso da última parcela só aparece com LAST_INSTALLMENT_DIVERGES", async () => {
    http = install({ preview: fixtures.preview_p11 });
    mount();
    await toPreview({ mode: "balance" });
    expect(await screen.findByText(/A última parcela fica em R\$ 4\.698,21/)).toBeTruthy();
    cleanup(); http.uninstall(); clearRequestMemory();
    http = install({ preview: fixtures.preview_complete_from_today });
    mount();
    await toPreview({ mode: "balance" });
    await screen.findByText("R$ 67.444,68");
    expect(screen.queryByText(/A última parcela fica em/)).toBeNull();
  });

  it("P12: caixa âmbar só com o código do BE e sem parcela do contrato digitada", async () => {
    const withWarning = { ...fixtures.preview_complete_from_today, calculation: { ...fixtures.preview_complete_from_today.calculation, warnings: [{ code: "FIRST_PERIOD_NOT_ONE_MONTH", params: { days: 35 } }] } };
    http = install({ preview: withWarning });
    mount();
    await throughRate({ mode: "balance" });
    await fillInstallments({ mode: "balance" });
    expect(await screen.findByText(/O 1º vencimento tem 35 dias/)).toBeTruthy();
    expect(screen.getByText("Parcela calculada pelo Fincla: R$ 1.873,47 por mês")).toBeTruthy();
    typeInto(/Parcela do contrato/, "1.873,47");
    await waitFor(() => expect(screen.queryByText(/O 1º vencimento tem 35 dias/)).toBeNull());
  });

  it("sem o código do BE não há caixa P12", async () => {
    http = install({ preview: fixtures.preview_complete_from_today });
    mount();
    await throughRate({ mode: "balance" });
    await fillInstallments({ mode: "balance" });
    await waitFor(() => expect(http.calls.some((c) => /preview$/.test(c.path))).toBe(true));
    expect(screen.queryByText(/O 1º vencimento tem/)).toBeNull();
  });

  it("INSUFFICIENT_DATA: frase fixa e ainda cadastra", async () => {
    http = install({ preview: fixtures.preview_unsupported });
    mount();
    await toPreview({ mode: "balance" });
    expect(await screen.findByText("Por enquanto o Fincla guarda os números que você informou; o cálculo dos juros chega em breve.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false);
  });
});

describe("completar termos (E10)", () => {
  it("abre sobre a dívida existente e grava source=contract_terms em complete-terms", async () => {
    http = install({ over: [
      { method: "GET", match: /^\/debts\/d1$/, reply: () => ok({ id: "d1", name: "Empréstimo pessoal", product_type: "personal_loan", currency: "BRL" }) },
      { method: "POST", match: /\/debts\/d1\/complete-terms$/, reply: () => ok({ id: "d1", undo: { method: "POST", path: "/v1/debts/d1/undo", body: null } }) },
    ] });
    const navigate = vi.fn();
    render(<CompleteTermsFlow organizationId="org-1" debtId="d1" isMobile={false} navigate={navigate} today={TODAY} />);
    await screen.findByRole("heading", { name: "Quanto você pegou?" });
    expect(within(screen.getByRole("dialog")).getByText(/passo 1 de 5$/)).toBeTruthy();
    radio(/^A partir de hoje/); typeInto("Saldo de hoje", "49.403,17"); next();
    typeInto("Taxa de juros", "1,79"); next();
    await screen.findByRole("radio", { name: /Tabela Price/ });
    fireEvent.click(screen.getByRole("radio", { name: /Tabela Price/ })); next();
    await fillInstallments({ mode: "balance" });
    next();
    await screen.findByRole("heading", { name: "Prévia das parcelas" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/debts/d1"));
    const call = http.calls.find((c) => /complete-terms$/.test(c.path));
    expect(call.data).toMatchObject({ source: "contract_terms", opening_mode: "balance", balance: "49403.17" });
  });
});

describe("recorrência candidata no completo (R-CR6)", () => {
  const seguro = fixtures.adoption_candidates.items[1];
  // Sem filtro o BE só acha pela categoria; com parcela e dia, acha a recorrência certa (R-A4).
  const onlyWhenFiltered = (items) => ({ method: "GET", match: /adoption-candidates$/, reply: (c) => ok({ items: c.params.installment_amount ? items : [] }) });

  it("candidata só por valor e dia: o passo aparece, a prévia carrega e a adoção vai no E4", async () => {
    http = install({ over: [onlyWhenFiltered([seguro])] });
    mount();
    await throughRate({ mode: "balance" });
    await fillInstallments({ mode: "balance" });
    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ }));
    await waitFor(() => expect(header()).toMatch(/de 8$/));
    next();
    await screen.findByRole("heading", { name: "Essa parcela já está cadastrada como recorrência?" });
    fireEvent.click(await screen.findByRole("radio", { name: new RegExp(seguro.description) }));
    next();
    await screen.findByRole("heading", { name: "Prévia das parcelas" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false), { timeout: 3000 });
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts")).toBe(true));
    expect(http.calls.find((c) => c.method === "POST" && c.path === "/debts").data.adopt_series_id).toBe(seguro.series_id);
    await screen.findByText(/cadastrado|agora é a dívida/);
    expect(document.querySelector('[data-spec="CC11"]')).toBeTruthy();
  });

  it("o passo existe e a escolha não foi feita: o cadastro não segue sem ela (nada some em silêncio)", async () => {
    http = install({ over: [onlyWhenFiltered([seguro])] });
    mount();
    await throughRate({ mode: "balance" });
    await fillInstallments({ mode: "balance" });
    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ }));
    await waitFor(() => expect(header()).toMatch(/de 8$/));
    next();
    await screen.findByRole("heading", { name: "Essa parcela já está cadastrada como recorrência?" });
    expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(true);
    expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts")).toBe(false);
  });
});

describe("E4 leva Idempotency-Key e o corpo do contrato completo", () => {
  const finish = async () => {
    await screen.findByRole("heading", { name: "Prévia das parcelas" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts")).toBe(true));
  };

  it("“Desde o começo”: datas, nº de parcelas e já pagas no E4, com Idempotency-Key", async () => {
    http = install({ preview: fixtures.preview_complete_from_today });
    mount();
    await toPreview({ mode: "contract" });
    await finish();
    const body = http.calls.find((c) => c.method === "POST" && c.path === "/debts").data;
    expect(body).toMatchObject({ entry_mode: "complete", opening_mode: "contract", original_principal: "60000.00", origination_date: "2025-11-05", first_due_date: "2025-12-10", number_of_payments: 48, installments_paid_before: 12, payment_account_id: ACCOUNT.id });
    expect(body).not.toHaveProperty("disbursement");
    const write = http.requests.find((r) => r.method === "POST" && r.path === "/debts");
    expect(write.key).toBeTruthy();
  });

  it("disbursement “Sim”: conta, data e valor que caiu vão no E4", async () => {
    http = install({ preview: fixtures.preview_complete_from_today });
    mount();
    await throughRate({ mode: "contract" });
    await fillInstallments({ mode: "contract", paid: "0", firstDue: "10/01/2027" });
    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ })); next();
    await screen.findByRole("heading", { name: "O dinheiro caiu na sua conta?" });
    radio(/^Sim, caiu na conta/);
    typeInto("Valor que caiu", "59.000,00");
    next();
    await finish();
    const body = http.calls.find((c) => c.method === "POST" && c.path === "/debts").data;
    expect(body.disbursement).toEqual({ account_id: ACCOUNT.id, amount: "59000.00", occurred_on: TODAY });
  });
});

describe("erros da prévia (B5 §6, B4 §5)", () => {
  const rangeFail = (params) => fail(422, { error: "DEBT_TERMS_INVALID", params });

  it("taxa fora da faixa: volta ao passo da taxa com a frase no campo e não segue", async () => {
    http = install({ preview: () => { throw new Error("unused"); }, over: [{ method: "POST", match: /^\/debts\/preview$/, reply: () => rangeFail({ field: "rate", max: "0.2" }) }] });
    mount();
    await throughRate({ mode: "balance" });
    await fillInstallments({ mode: "balance" });
    expect(await screen.findByRole("heading", { name: "Qual a taxa de juros?" })).toBeTruthy();
    expect(screen.getByText("Confira a taxa: de 0% a 20% ao mês.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(true);
    typeInto("Taxa de juros", "1,5");
    await waitFor(() => expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(false));
  });

  it("prazo fora da faixa: a frase fica em “Quantas faltam” e o passo não segue", async () => {
    http = install({ over: [{ method: "POST", match: /^\/debts\/preview$/, reply: () => rangeFail({ field: "number_of_payments", max: 600 }) }] });
    mount();
    await throughRate({ mode: "balance" });
    await fillInstallments({ mode: "balance" });
    expect(await screen.findByText("Quantas parcelas: de 1 a 600.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(true);
  });

  it("qualquer outro erro da prévia NÃO trava o cadastro", async () => {
    http = install({ over: [{ method: "POST", match: /^\/debts\/preview$/, reply: () => fail(500) }] });
    mount();
    await toPreview({ mode: "balance" });
    expect(await screen.findByText("Não foi possível calcular agora.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cadastrar dívida" }).disabled).toBe(false);
  });
});

describe("desfazer de completar termos", () => {
  it("reenvia o undo do BE inalterado (caminho próprio), com a mesma Idempotency-Key, e chama onSaved/onUndone", async () => {
    const undo = { method: "POST", path: "/v1/debts/d1/revert-xyz", body: { restore: true } };
    http = install({ over: [
      { method: "GET", match: /^\/debts\/d1$/, reply: () => ok({ id: "d1", name: "Empréstimo pessoal", product_type: "personal_loan", currency: "BRL" }) },
      { method: "POST", match: /\/debts\/d1\/complete-terms$/, reply: () => ok({ id: "d1", undo }) },
      { method: "POST", match: /\/debts\/d1\/revert-xyz$/, reply: () => ok({ id: "d1" }) },
    ] });
    const onSaved = vi.fn(); const onUndone = vi.fn();
    render(<CompleteTermsFlow organizationId="org-1" debtId="d1" isMobile={false} navigate={vi.fn()} today={TODAY} onSaved={onSaved} onUndone={onUndone} />);
    await screen.findByRole("heading", { name: "Quanto você pegou?" });
    radio(/^A partir de hoje/); typeInto("Saldo de hoje", "49.403,17"); next();
    typeInto("Taxa de juros", "1,79"); next();
    await screen.findByRole("radio", { name: /Tabela Price/ });
    fireEvent.click(screen.getByRole("radio", { name: /Tabela Price/ })); next();
    await fillInstallments({ mode: "balance" }); next();
    await screen.findByRole("heading", { name: "Prévia das parcelas" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Dados da dívida completados.")).toBeTruthy();
    expect(onSaved).toHaveBeenCalledWith({ id: "d1" });
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(http.calls.some((c) => c.path === "/debts/d1/revert-xyz")).toBe(true));
    expect(http.requests.find((r) => r.path === "/debts/d1/revert-xyz").key).toBeTruthy();
    await waitFor(() => expect(onUndone).toHaveBeenCalled());
  });
});

describe("R-CR5 e copy do completo", () => {
  it("“Desde o começo” com 12 pagas: a recorrência para na véspera da PRÓXIMA parcela (13ª), não da 1ª do contrato", async () => {
    const seguro = { ...fixtures.adoption_candidates.items[1], stops_on: null };
    http = install({ preview: fixtures.preview_complete_mismatch, over: [{ method: "GET", match: /adoption-candidates$/, reply: (c) => ok({ items: c.params.installment_amount ? [seguro] : [] }) }] });
    mount();
    await throughRate({ mode: "contract" });
    await fillInstallments({ mode: "contract" });
    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    expect(screen.getByText("Confirmo cada uma")).toBeTruthy();
    expect(screen.queryByText(/CET ao ano · opcional/)).toBeNull();
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ }));
    await waitFor(() => expect(header()).toMatch(/de 8$/));
    next();
    await screen.findByRole("heading", { name: "Essa parcela já está cadastrada como recorrência?" });
    fireEvent.click(await screen.findByRole("radio", { name: new RegExp(seguro.description) }));
    expect(await screen.findByText(/para em 09\/12\/2026/)).toBeTruthy();
    const filtered = http.calls.filter((c) => /adoption-candidates$/.test(c.path) && c.params.installment_amount).at(-1);
    expect(filtered.params.next_due_date).toBe("2026-12-10");
  });

  it("P11: subtítulo com “Price” e “R$ 10.000,00 em 100 parcelas”; totais vêm de `remaining`", async () => {
    http = install({ preview: fixtures.preview_p11 });
    mount();
    await toPreview({ mode: "balance" });
    expect(await screen.findByText(/Price · .*R\$ 10\.000,00 em 100 parcelas/)).toBeTruthy();
    expect(screen.queryByText(/Tabela Price/)).toBeNull();
    expect(screen.getByText("Falta do valor emprestado")).toBeTruthy();
    expect(screen.getByText("Juros que ainda vão correr")).toBeTruthy();
    expect(screen.getByText("R$ 123.499,20")).toBeTruthy();
  });
});

describe("Desfazer de completar termos atualiza um detalhe já montado", () => {
  it("o hook de leitura da dívida refaz o pedido depois do Desfazer", async () => {
    let name = "Empréstimo antigo";
    const undo = { method: "POST", path: "/v1/debts/d1/revert-xyz", body: { restore: true } };
    http = install({ over: [
      { method: "GET", match: /^\/debts\/d1$/, reply: () => ok({ id: "d1", name, product_type: "personal_loan", currency: "BRL" }) },
      { method: "POST", match: /\/debts\/d1\/complete-terms$/, reply: () => { name = "Empréstimo completo"; return ok({ id: "d1", undo }); } },
      { method: "POST", match: /\/debts\/d1\/revert-xyz$/, reply: () => { name = "Empréstimo revertido"; return ok({ id: "d1" }); } },
    ] });
    function Detail() { const d = useDebt({ organizationId: "org-1", debtId: "d1" }); return <span data-testid="mounted-detail">{d.data?.name ?? "..."}</span>; }
    render(<><Detail /><CompleteTermsFlow organizationId="org-1" debtId="d1" isMobile={false} navigate={vi.fn()} today={TODAY} /></>);
    await screen.findByRole("heading", { name: "Quanto você pegou?" });
    radio(/^A partir de hoje/); typeInto("Saldo de hoje", "49.403,17"); next();
    typeInto("Taxa de juros", "1,79"); next();
    await screen.findByRole("radio", { name: /Tabela Price/ });
    fireEvent.click(screen.getByRole("radio", { name: /Tabela Price/ })); next();
    await fillInstallments({ mode: "balance" }); next();
    await screen.findByRole("heading", { name: "Prévia das parcelas" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await screen.findByText("Dados da dívida completados.");
    await waitFor(() => expect(screen.getByTestId("mounted-detail").textContent).toBe("Empréstimo completo"));
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(screen.getByTestId("mounted-detail").textContent).toBe("Empréstimo revertido"));
  });
});

describe("erro na busca filtrada de recorrências no completo", () => {
  it("mostra o passo com a frase e “Tentar de novo”, sem escondê-lo, e o cadastro não grava sem escolha", async () => {
    http = install({ over: [{ method: "GET", match: /adoption-candidates$/, reply: (c) => (c.params.installment_amount ? fail(500) : ok({ items: [] })) }] });
    mount();
    await throughRate({ mode: "balance" });
    await fillInstallments({ mode: "balance" });
    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    fireEvent.click(await screen.findByRole("radio", { name: /Conta principal/ }));
    await waitFor(() => expect(header()).toMatch(/de 8$/));
    next();
    await screen.findByRole("heading", { name: "Essa parcela já está cadastrada como recorrência?" });
    expect(screen.getByText("Não foi possível conferir as recorrências.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
    expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts")).toBe(false);
  });
});

describe("UX no celular: conta única, indicadores de opção, prévia empilhada e rodapé", () => {
  it("passo 6 exibe rótulo 'De onde sai a parcela', indicadores com 2 contas e pré-seleciona com 1 conta", async () => {
    http = install();
    mount();
    await throughRate({ mode: "balance" });
    await fillInstallments({ mode: "balance" });
    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    expect(screen.getByText("De onde sai a parcela")).toBeTruthy();
    const accountBlock = document.querySelector('[data-spec="CC6-account"]');
    expect(accountBlock.querySelectorAll('[data-radio-indicator="unchecked"]')).toHaveLength(2);
    next();
    expect(screen.getByText("Escolha de onde sai a parcela.")).toBeTruthy();

    cleanup(); http.uninstall(); clearRequestMemory();
    http = install({ accounts: [ACCOUNT] });
    mount();
    await throughRate({ mode: "balance" });
    await fillInstallments({ mode: "balance" });
    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    await waitFor(() => expect(document.querySelector('[data-spec="CC6-account"] [data-radio-indicator="checked"]')).toBeTruthy());
    next();
    await screen.findByRole("heading", { name: "Prévia das parcelas" });
  });

  it("prévia no celular (passo 7): lista empilhada, 3 totais e rodapé fora de position:sticky", async () => {
    http = install({ accounts: [ACCOUNT] });
    mount({ isMobile: true });
    await throughRate({ mode: "balance" });
    await fillInstallments({ mode: "balance" });
    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    await waitFor(() => expect(document.querySelector('[data-spec="CC6-account"] [data-radio-indicator="checked"]')).toBeTruthy());
    next();
    await screen.findByRole("heading", { name: "Prévia das parcelas" });
    const list = await waitFor(() => {
      const el = document.querySelector('[data-spec="CC8-table"]');
      expect(el?.getAttribute("role")).toBe("list");
      return el;
    });
    expect(within(list).getAllByRole("listitem").length).toBeGreaterThan(0);
    expect(list.textContent).toMatch(/juros .+ · abate .+/);
    expect(screen.getByText("Total a pagar")).toBeTruthy();
    expect(screen.getByText("Falta do valor emprestado")).toBeTruthy();
    expect(screen.getByText("Juros que ainda vão correr")).toBeTruthy();
    expect(screen.getByText("R$ 67.444,68")).toBeTruthy();
    expect(document.querySelector('[data-spec="create-footer"]').style.position).not.toBe("sticky");
  });
});

describe("Descoberta de taxa pelo valor da parcela (passo 3 em branco)", () => {
  it("Price: exige parcela no passo 5, exibe CC5-inferred, mostra CC8-inferred na prévia e omite rate no POST /debts", async () => {
    http = install({
      accounts: [ACCOUNT],
      preview: (body) => ({
        ...fixtures.preview_complete_from_today,
        payment_check: null,
        inferred_rate: body.rate ? null : { value: "0.0179000758", period: "month", basis: "effective" },
        inferred_rate_annual: body.rate ? null : { value: "0.2373", period: "year", basis: "effective" },
      }),
    });
    mount();
    await screen.findByRole("heading", { name: "Que tipo de dívida?" });
    radio(/^Financiamento de veículo/); next();
    await screen.findByRole("heading", { name: "Quanto você pegou?" });
    radio(/^A partir de hoje/); typeInto("Saldo de hoje", "49.403,17"); next();
    await screen.findByRole("heading", { name: "Qual a taxa de juros?" });
    expect(screen.getByText("Não sabe a taxa? Deixe em branco e informe a parcela no passo 5: o Fincla descobre.")).toBeTruthy();
    next();
    await screen.findByRole("heading", { name: "Como as parcelas são calculadas?" });
    await screen.findByRole("radio", { name: /Tabela Price/ });
    next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
    typeInto("Quantas faltam", "36");
    typeInto("Próximo vencimento", "10/12/2026");
    next();
    expect(await screen.findByText("Digite o valor da parcela para descobrir a taxa.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "E as parcelas?" })).toBeTruthy();

    typeInto(/Valor da parcela do contrato/, "1.873,47");
    const box5 = await waitFor(() => {
      const el = document.querySelector('[data-spec="CC5-inferred"]');
      expect(el).toBeTruthy();
      return el;
    });
    expect(box5.textContent).toBe("Taxa descoberta: ≈ 1,79% ao mês (23,73% ao ano).");
    const previewCall = [...http.calls].reverse().find((c) => /preview$/.test(c.path));
    expect(previewCall.data).not.toHaveProperty("rate");
    expect(previewCall.data.contract_payment_amount).toBe("1873.47");

    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    await waitFor(() => expect(document.querySelector('[data-spec="CC6-account"] [data-radio-indicator="checked"]')).toBeTruthy());
    next();
    await screen.findByRole("heading", { name: "Prévia das parcelas" });
    expect(screen.getByText(/Price · ≈ 1,79% ao mês/)).toBeTruthy();
    const box8 = document.querySelector('[data-spec="CC8-inferred"]');
    expect(box8).toBeTruthy();
    expect(box8.textContent).toContain("Taxa estimada a partir da parcela informada: ≈ 1,79% ao mês (23,73% ao ano).");
    expect(within(box8).getByRole("button", { name: "Informar outra taxa" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Cadastrar dívida" }));
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && c.path === "/debts")).toBe(true));
    const saveCall = http.calls.find((c) => c.method === "POST" && c.path === "/debts");
    expect(saveCall.data).not.toHaveProperty("rate");
    expect(saveCall.data.contract_payment_amount).toBe("1873.47");
  });

  it("SAC (contrato e a partir de hoje): adapta rótulos no passo 5 e “Informar outra taxa” volta para o passo 3", async () => {
    http = install({
      accounts: [ACCOUNT],
      preview: () => ({
        ...fixtures.preview_complete_from_today,
        payment_check: null,
        inferred_rate: { value: "0.0179", period: "month", basis: "effective" },
        inferred_rate_annual: { value: "0.2373", period: "year", basis: "effective" },
      }),
    });
    mount();
    radio(/^Financiamento de veículo/); next();
    await screen.findByRole("heading", { name: "Quanto você pegou?" });
    radio(/^A partir de hoje/); typeInto("Saldo de hoje", "36.000,00"); next();
    await screen.findByRole("heading", { name: "Qual a taxa de juros?" });
    next();
    await screen.findByRole("heading", { name: "Como as parcelas são calculadas?" });
    radio(/^SAC/); next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
    next();
    expect(await screen.findByText("Digite o valor da próxima parcela para descobrir a taxa.")).toBeTruthy();
    expect(screen.getByLabelText("Valor da próxima parcela")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Voltar/ }));
    fireEvent.click(screen.getByRole("button", { name: /Voltar/ }));
    fireEvent.click(screen.getByRole("button", { name: /Voltar/ }));
    await screen.findByRole("heading", { name: "Quanto você pegou?" });
    radio(/^Desde o começo/); typeInto("Valor financiado", "60.000,00"); next();
    await screen.findByRole("heading", { name: "Qual a taxa de juros?" });
    next();
    await screen.findByRole("heading", { name: "Como as parcelas são calculadas?" });
    radio(/^SAC/); next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
    next();
    expect(await screen.findByText("Digite o valor da 1ª parcela do contrato para descobrir a taxa.")).toBeTruthy();
    typeInto("Data do contrato", "05/11/2025");
    typeInto("1ª parcela", "10/12/2025");
    typeInto("Número de parcelas", "48");
    typeInto("Quantas você já pagou?", "12");
    typeInto(/Valor da 1ª parcela do contrato/, "2.324,00");
    await waitFor(() => expect(document.querySelector('[data-spec="CC5-inferred"]')).toBeTruthy());
    next();
    await screen.findByRole("heading", { name: "Mais alguma coisa?" });
    await waitFor(() => expect(document.querySelector('[data-spec="CC6-account"] [data-radio-indicator="checked"]')).toBeTruthy());
    next();
    await screen.findByRole("heading", { name: "Prévia das parcelas" });
    fireEvent.click(screen.getByRole("button", { name: "Informar outra taxa" }));
    expect(await screen.findByRole("heading", { name: "Qual a taxa de juros?" })).toBeTruthy();
  });

  it("422 IMPLIED_RATE_NOT_FOUND na prévia mostra erro no passo 5 e bloqueia Continuar até editar", async () => {
    let bad = true;
    http = install({
      over: [{
        method: "POST",
        match: /^\/debts\/preview$/,
        reply: () => (bad
          ? fail(422, { error: "DEBT_TERMS_INVALID", params: { field: "contract_payment_amount", engine_code: "IMPLIED_RATE_NOT_FOUND" } })
          : ok({ ...fixtures.preview_complete_from_today, payment_check: null, inferred_rate: { value: "0.0179", period: "month", basis: "effective" }, inferred_rate_annual: { value: "0.2373", period: "year", basis: "effective" } })),
      }],
    });
    mount();
    radio(/^Financiamento de veículo/); next();
    radio(/^A partir de hoje/); typeInto("Saldo de hoje", "49.403,17"); next();
    await screen.findByRole("heading", { name: "Qual a taxa de juros?" });
    next();
    await screen.findByRole("heading", { name: "Como as parcelas são calculadas?" });
    await screen.findByRole("radio", { name: /Tabela Price/ }); next();
    await screen.findByRole("heading", { name: "E as parcelas?" });
    typeInto("Quantas faltam", "36");
    typeInto("Próximo vencimento", "10/12/2026");
    typeInto(/Valor da parcela do contrato/, "500,00");
    expect(await screen.findByText("Com esses números o Fincla não achou uma taxa. Confira o saldo e a parcela.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(true);

    bad = false;
    typeInto(/Valor da parcela do contrato/, "1.873,47");
    await waitFor(() => expect(document.querySelector('[data-spec="CC5-inferred"]')).toBeTruthy());
    expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(false);
  });
});

