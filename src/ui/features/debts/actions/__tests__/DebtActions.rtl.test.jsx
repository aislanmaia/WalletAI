// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../../api/__fixtures__/debt_family.example.json";
import actions from "../../../../../api/__fixtures__/debt_actions.example.json";

const api = vi.hoisted(() => ({
  payInstallment: vi.fn(), registerPrepayment: vi.fn(), previewPrepayment: vi.fn(), settleDebt: vi.fn(), previewSettlement: vi.fn(), getPayoffEstimate: vi.fn(),
  undoDebtSettlement: vi.fn(), archiveDebt: vi.fn(), unarchiveDebt: vi.fn(), deleteDebt: vi.fn(), recordObservedBalance: vi.fn(), recordPayoffQuote: vi.fn(),
  updateDebt: vi.fn(), confirmPrepaymentApplication: vi.fn(), dismissInstallmentConfirmation: vi.fn(), completeDebtTerms: vi.fn(), reverseDebtMovement: vi.fn(), replayUndo: vi.fn(),
}));
vi.mock("../../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));
vi.mock("../../../../../api/tags", () => ({ getCategoryCatalog: vi.fn(async () => ({ categories: [{ id: "cat-moradia", label: "Moradia" }, { id: "cat-transporte", label: "Transporte" }] })) }));
vi.mock("../../../../../api/accounts", () => ({ listAccounts: vi.fn(async () => [{ id: "00000000-0000-4000-8000-000000000003", name: "Conta principal BRL", type: "checking", currency: "BRL", is_active: true, initial_date: "2020-01-01" }]) }));

import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { useRefetchOnDebtChange } from "../../model/hooks/debtInvalidation.js";
import { DebtActionsHost } from "../DebtActionsHost.jsx";
import { moneyInputText } from "../actionsCommon.jsx";

const clone = (x) => JSON.parse(JSON.stringify(x));
const TODAY = "2026-12-15";
const ORG = "org-1";
const ACC = "00000000-0000-4000-8000-000000000003";
const debt = () => clone(family.detail_calculated);
const row13 = () => clone(family.schedule.rows.find((r) => r.number === 13));
const schedule = () => clone(family.schedule);

/** Leitura montada da dívida: reage a `notifyDebtChanged` como os hooks reais (`onReload` = refez o pedido). */
function Reader({ reload }) { useRefetchOnDebtChange({ organizationId: ORG, debtId: debt().id, reload }); return null; }

function host(action, over = {}) {
  const onClose = vi.fn();
  const onReload = vi.fn();
  const onNavigate = vi.fn();
  const onOpenAction = vi.fn();
  render(<><Reader reload={onReload} /><DebtActionsHost action={action} debt={over.debt ?? debt()} schedule={schedule()} organizationId={ORG} isMobile={over.mobile ?? false} today={TODAY} onClose={onClose} onNavigate={onNavigate} onOpenAction={onOpenAction} /></>);
  return { onClose, onReload, onNavigate, onOpenAction };
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const err = (error, params = {}, status = 422) => ({ response: { status, data: { detail: { error, params } } } });

beforeEach(() => {
  clearRequestMemory();
  api.previewPrepayment.mockResolvedValue(clone(actions.prepayment_preview));
  api.getPayoffEstimate.mockResolvedValue({ calculation: {}, on: TODAY, amount: { amount: "50139.01", currency: "BRL" }, amount_if_open_paid: null, open_installments: [], lender_quote: null });
  api.previewSettlement.mockResolvedValue(clone(actions.settle_preview));
});
afterEach(() => { clearDebtNotice(); cleanup(); vi.clearAllMocks(); });

const spec = (id) => document.querySelector(`[data-spec="${id}"]`);
const specs = (ids) => ids.filter((id) => !spec(id));

describe("data-spec por linha da SPEC (paridade medida por id)", () => {
  it("Pagamento extra: A2, A3, A4, A5–A9 (A64 não), A10, A12 e o aviso A13", async () => {
    api.registerPrepayment.mockResolvedValue({ ...clone(actions.prepayment_response), account_created: null });
    host({ kind: "prepayment" });
    type("Valor", "10.000,00");
    await screen.findByText("R$ 7.276,18");
    fireEvent.click(screen.getByRole("checkbox", { name: /Não sei o que escolhi/ }));
    expect(specs(["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "A10", "A11", "A12"])).toEqual([]);
    expect(spec("A64")).toBeNull();
    click("Registrar pagamento extra");
    await waitFor(() => expect(spec("A13")?.textContent).toContain("Pagamento extra de R$ 10.000,00 registrado."));
  });
  it("A1, A30 e A60 ficam no título (<h2>, com caixa), não no wrapper sem caixa; A39 no diálogo", async () => {
    host({ kind: "prepayment" });
    expect(spec("A1").tagName).toBe("H2");
    expect(spec("A1").textContent).toBe("Pagamento extra");
    cleanup();
    host({ kind: "settle" });
    expect(spec("A30").tagName).toBe("H2");
    cleanup();
    host({ kind: "markPaid", installment: row13() });
    expect(spec("A60").tagName).toBe("H2");
    cleanup();
    expect(spec("A60")).toBeNull();
  });
  it("placeholder do campo em branco usa o símbolo da moeda da dívida (Quitar e multa)", async () => {
    const d = debt();
    d.currency = "USD";
    d.position.latest_lender_quote = null;
    host({ kind: "settle" }, { debt: d });
    expect(screen.getByLabelText("Valor pago").getAttribute("placeholder")).toBe("US$ —");
  });
  it("Pagamento extra com conta nova: o aviso é A23", async () => {
    api.registerPrepayment.mockResolvedValue({ ...clone(actions.prepayment_response), account_created: { id: "n", name: "FGTS" } });
    const d = debt();
    d.product_type = "mortgage";
    host({ kind: "prepayment" }, { debt: d });
    type("Valor", "15.000,00");
    await screen.findByText("R$ 7.276,18");
    fireEvent.click(screen.getByRole("checkbox", { name: /Não sei o que escolhi/ }));
    fireEvent.click(screen.getByRole("radio", { name: /De uma conta que ainda não está no Fincla/ }));
    type("Saldo atual", "23.480,00");
    click("Registrar pagamento extra");
    await waitFor(() => expect(spec("A23")?.textContent).toContain("Conta FGTS criada"));
    expect(spec("A13")).toBeNull();
  });
  it("Quitar: A30, A31 (com anotação), A34, A35, A36, A38, A39 e o aviso A40; A37 ausente", async () => {
    api.settleDebt.mockResolvedValue(clone(actions.settle_response));
    host({ kind: "settle" });
    await screen.findByText("Nenhuma: a 13ª só vence em 10/12.");
    expect(specs(["A30", "A31", "A34", "A35", "A36", "A38"])).toEqual([]);
    expect(spec("A32")).toBeNull();
    expect(spec("A37")).toBeNull();
    click("Continuar");
    await screen.findByText("Você pagou R$ 50.010,00 e deixou de pagar R$ 17.434,68 de juros.");
    expect(spec("A39")).toBeTruthy();
    click("Quitar dívida");
    await waitFor(() => expect(spec("A40")?.textContent).toContain("quitado"));
  });
  it("Marcar paga: A60, A61, A62 (sem excesso) e A63–A67 + A68 (com excesso)", async () => {
    api.payInstallment.mockResolvedValue(clone(actions.mark_paid_with_excess_response));
    host({ kind: "markPaid", installment: row13() });
    click("Paguei outro valor");
    type("Valor pago", "2.500,00");
    await screen.findByText("R$ 7.276,18");
    expect(specs(["A60", "A61", "A63", "A64", "A65", "A66", "A67"])).toEqual([]);
    fireEvent.click(await screen.findByRole("radio", { name: /Parcela menor, mesmo fim/ }));
    click("Marcar como paga e registrar extra");
    await waitFor(() => expect(spec("A68")?.textContent).toContain("de pagamento extra registrados"));
  });
  it("Marcar paga inteira: o aviso é A62", async () => {
    api.payInstallment.mockResolvedValue(clone(actions.mark_paid_response));
    host({ kind: "markPaid", installment: row13() });
    click("Marcar como paga");
    await waitFor(() => expect(spec("A62")?.textContent).toContain("13ª parcela marcada como paga."));
  });
  it("Editar dados: A71–A77", async () => {
    host({ kind: "edit" });
    await screen.findByRole("option", { name: "Transporte" });
    expect(specs(["A71", "A72", "A73", "A74", "A75", "A76", "A77"])).toEqual([]);
  });
  it("Informar saldo e valor para quitar: avisos A51 e A56", async () => {
    api.recordObservedBalance.mockResolvedValue({ ...debt(), undo: { method: "POST", path: "/x", body: {} } });
    api.recordPayoffQuote.mockResolvedValue({ ...debt(), undo: { method: "POST", path: "/x", body: {} } });
    host({ kind: "observedBalance" });
    type("Quanto o banco diz que você deve", "6.620,00");
    click("Salvar saldo");
    await waitFor(() => expect(spec("A51")?.textContent).toContain("Saldo de R$ 6.620,00 anotado."));
    cleanup();
    host({ kind: "payoffQuote" });
    type("Quanto o banco pediu para quitar", "50.010,00");
    fireEvent.click(screen.getByRole("button", { name: "Atendimento" }));
    click("Salvar valor");
    await waitFor(() => expect(spec("A56")?.textContent).toContain("Valor para quitar anotado."));
  });
});

describe("Quitar: erros e estados (revisão)", () => {
  const PAY_AFTER = "Há um pagamento registrado depois dessa data. Escolha uma data igual ou posterior a ele.";
  it("settled_on com pagamento depois (payment_after): a mensagem aparece inline na etapa 1 (E25) e na prévia (E27)", async () => {
    api.getPayoffEstimate.mockRejectedValue(err("DEBT_FIELD_INVALID", { field: "settled_on", reason: "payment_after" }));
    host({ kind: "settle" });
    expect(await screen.findByText(PAY_AFTER)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(true);
    cleanup();
    api.getPayoffEstimate.mockResolvedValue({ calculation: {}, on: TODAY, amount: { amount: "50139.01", currency: "BRL" }, amount_if_open_paid: null, open_installments: [], lender_quote: null });
    api.previewSettlement.mockRejectedValue(err("DEBT_FIELD_INVALID", { field: "settled_on", reason: "payment_after" }));
    host({ kind: "settle" });
    await screen.findByText("Nenhuma: a 13ª só vence em 10/12.");
    click("Continuar");
    expect(await screen.findByText(PAY_AFTER)).toBeTruthy();
  });
  it("MISMATCH vindo da PRÉVIA (E27): refaz o E25, volta ao passo 1 e mostra a mensagem", async () => {
    const est = { calculation: {}, on: TODAY, amount: { amount: "50139.01", currency: "BRL" }, amount_if_open_paid: null, open_installments: [], lender_quote: null };
    api.getPayoffEstimate.mockResolvedValue(est);
    api.previewSettlement.mockRejectedValue(err("DEBT_SETTLE_OPEN_INSTALLMENTS_MISMATCH", {}));
    host({ kind: "settle" });
    await screen.findByText("Nenhuma: a 13ª só vence em 10/12.");
    const before = api.getPayoffEstimate.mock.calls.length;
    click("Continuar");
    await waitFor(() => expect(api.getPayoffEstimate.mock.calls.length).toBeGreaterThan(before));
    expect(await screen.findByRole("button", { name: "Continuar" })).toBeTruthy();
    expect(screen.queryByText("Confirmar quitação")).toBeNull();
    expect(screen.getByText(/mudou|Confira/i)).toBeTruthy();
  });
  it("não deixa continuar enquanto a estimativa (E25) carrega", async () => {
    let release;
    api.getPayoffEstimate.mockReturnValue(new Promise((r) => { release = r; }));
    host({ kind: "settle" });
    expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(true);
    await act(async () => { release({ calculation: {}, on: TODAY, amount: { amount: "50139.01", currency: "BRL" }, amount_if_open_paid: null, open_installments: [], lender_quote: null }); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(false));
  });
  it("volta à etapa 1 com a mensagem do MISMATCH quando as parcelas em aberto mudam", async () => {
    api.settleDebt.mockRejectedValue(err("DEBT_SETTLE_OPEN_INSTALLMENTS_MISMATCH", {}, 409));
    host({ kind: "settle" });
    await screen.findByText("Nenhuma: a 13ª só vence em 10/12.");
    click("Continuar");
    await screen.findByText(/Você pagou R\$ 50\.010,00/);
    click("Quitar dívida");
    expect(await screen.findByText("As parcelas em aberto mudaram. Confira de novo.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeTruthy();
  });
  it("sem a contagem de parcelas (null) não escreve “As undefined parcelas”", async () => {
    const d = debt();
    d.installments = { ...d.installments, remaining: null };
    host({ kind: "settle" }, { debt: d });
    await screen.findByText("Nenhuma: a 13ª só vence em 10/12.");
    click("Continuar");
    await screen.findByText(/Você pagou R\$ 50\.010,00/);
    expect(document.body.textContent).not.toContain("undefined");
    expect(screen.getByText("As parcelas que faltavam")).toBeTruthy();
  });
});

describe("Marcar paga com excesso: erros de A70 (um texto, o botão certo)", () => {
  const UNAVAILABLE = "Agora o Fincla não consegue calcular o extra desta dívida. Marque só a parcela (R$ 1.873,47) e registre o extra depois.";
  const typeExcess = async () => { click("Paguei outro valor"); type("Valor pago", "2.500,00"); };
  it("E29 422 PREPAYMENT_EXCEEDS_BALANCE: texto uma vez + botão “Quitar” que abre o Quitar", async () => {
    api.previewPrepayment.mockRejectedValue(err("PREPAYMENT_EXCEEDS_BALANCE", { max: { amount: "1000.00", currency: "BRL" }, on: TODAY, after_installment_number: 12 }));
    const h = host({ kind: "markPaid", installment: row13() });
    await typeExcess();
    expect(await screen.findAllByText(/O que passou da parcela é maior do que falta do valor emprestado/)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    expect(h.onOpenAction).toHaveBeenCalledWith("settle");
  });
  it("E29 409 DEBT_CALCULATION_UNAVAILABLE: texto uma vez + “Marcar só a parcela” volta ao valor em aberto", async () => {
    api.previewPrepayment.mockRejectedValue(err("DEBT_CALCULATION_UNAVAILABLE", { engine_code: "X" }, 409));
    host({ kind: "markPaid", installment: row13() });
    await typeExcess();
    expect(await screen.findAllByText(UNAVAILABLE)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Marcar só a parcela" }));
    expect(screen.queryByText("Você pagou R$ 626,53 a mais.")).toBeNull();
    expect(screen.getByText(/R\$ 1\.873,47 \(parcela inteira\)/)).toBeTruthy();
  });
  it("dívida já indisponível: o mesmo texto e o botão “Marcar só a parcela”, sem duplicar", async () => {
    const d = clone(family.detail_unavailable);
    host({ kind: "markPaid", installment: row13() }, { debt: d });
    await typeExcess();
    expect(await screen.findAllByText(UNAVAILABLE)).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Marcar só a parcela" })).toHaveLength(1);
    expect(api.previewPrepayment).not.toHaveBeenCalled();
  });
  it("E16 com excesso devolve 409 DEBT_CALCULATION_UNAVAILABLE: texto uma vez + “Marcar só a parcela”", async () => {
    api.payInstallment.mockRejectedValue(err("DEBT_CALCULATION_UNAVAILABLE", { engine_code: "X" }, 409));
    host({ kind: "markPaid", installment: row13() });
    await typeExcess();
    await screen.findByText("R$ 3.543,84");
    fireEvent.click(await screen.findByRole("radio", { name: /Parcela menor, mesmo fim/ }));
    click("Marcar como paga e registrar extra");
    expect(await screen.findAllByText(UNAVAILABLE)).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Marcar só a parcela" })).toHaveLength(1);
  });
});

describe("Desfazer do extra que nasceu em Marcar paga (P18)", () => {
  it("E21 recusa (part_of_installment_payment): o aviso manda desfazer o pagamento da parcela, sem “Não foi possível salvar”", async () => {
    api.reverseDebtMovement.mockRejectedValue(err("DEBT_MOVEMENT_NOT_REVERSIBLE", { kind: "prepayment", reason: "part_of_installment_payment" }));
    const h = host({ kind: "undoPrepayment", movementId: "m-1" });
    expect(await screen.findByText("Este pagamento extra foi registrado junto com uma parcela. Para desfazer, desfaça o pagamento da parcela.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
    await waitFor(() => expect(h.onClose).toHaveBeenCalled());
  });
});

describe("celular: folhas com os botões de saída (revisão)", () => {
  const mobile = (action, over = {}) => host(action, { ...over, mobile: true });
  it("Quitar etapa 2 tem “Voltar” e volta à etapa 1", async () => {
    mobile({ kind: "settle" });
    await screen.findByText("Nenhuma: a 13ª só vence em 10/12.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(false));
    click("Continuar");
    await screen.findByText(/Você pagou R\$ 50\.010,00/);
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(await screen.findByRole("button", { name: "Continuar" })).toBeTruthy();
  });
  it("Desfazer quitação tem “Manter” e fecha sem gravar", async () => {
    const d = clone(actions.settle_response.debt);
    const h = mobile({ kind: "undoSettlement" }, { debt: d });
    fireEvent.click(await screen.findByRole("button", { name: "Manter" }));
    expect(h.onClose).toHaveBeenCalled();
    expect(api.undoDebtSettlement).not.toHaveBeenCalled();
  });
  it("Arquivar e Excluir têm “Cancelar”", async () => {
    mobile({ kind: "archive" });
    expect(await screen.findByRole("button", { name: "Cancelar" })).toBeTruthy();
    cleanup();
    mobile({ kind: "delete" });
    expect(await screen.findByRole("button", { name: "Cancelar" })).toBeTruthy();
  });
  it("as folhas de Pagamento extra, Marcar paga, Informar saldo, Informar valor e Editar abrem com o botão principal", async () => {
    mobile({ kind: "prepayment" });
    expect(await screen.findByRole("button", { name: "Registrar pagamento extra" })).toBeTruthy();
    cleanup();
    mobile({ kind: "markPaid", installment: row13() });
    expect(await screen.findByRole("button", { name: "Marcar como paga" })).toBeTruthy();
    cleanup();
    mobile({ kind: "observedBalance" });
    expect(await screen.findByRole("button", { name: "Salvar saldo" })).toBeTruthy();
    cleanup();
    mobile({ kind: "payoffQuote" });
    expect(await screen.findByRole("button", { name: "Salvar valor" })).toBeTruthy();
    cleanup();
    mobile({ kind: "edit" });
    expect(await screen.findByRole("button", { name: "Salvar" })).toBeTruthy();
  });
});

describe("Marcar paga em parcela parcial: o em aberto, não a parcela inteira (A61, A63)", () => {
  it("A63 mostra o em aberto (R$ 873,47) e o excesso é calculado sobre ele", async () => {
    const r = row13();
    r.status = "partially_paid";
    r.paid_amount = { amount: "1000.00", currency: "BRL" };
    host({ kind: "markPaid", installment: r });
    click("Paguei outro valor");
    type("Valor pago", "1.500,00");
    expect(await screen.findByText("Você pagou R$ 626,53 a mais.")).toBeTruthy();
    expect(screen.getByText(/A 13ª fica paga \(R\$ 873,47\) e os R\$ 626,53 viram pagamento extra/)).toBeTruthy();
  });
});

describe("B6.7 Marcar paga", () => {
  it("parcela inteira: Idempotency-Key, aviso e Desfazer reenvia o undo como veio (A60–A62)", async () => {
    const res = clone(actions.mark_paid_response);
    api.payInstallment.mockResolvedValue(res);
    const h = host({ kind: "markPaid", installment: row13() });
    expect(screen.getByText("(parcela inteira)", { exact: false }).textContent).toContain("R$ 1.873,47");
    click("Marcar como paga");
    await waitFor(() => expect(api.payInstallment).toHaveBeenCalled());
    const [org, id, seq, body, opts] = api.payInstallment.mock.calls[0];
    expect([org, id, seq]).toEqual([ORG, debt().id, 13]);
    expect(body).toEqual({ amount: "1873.47", paid_on: TODAY, account_id: ACC });
    expect(opts.idempotencyKey).toMatch(/^[A-Za-z0-9._:-]{8,}$/);
    expect(await screen.findByText("13ª parcela marcada como paga.")).toBeTruthy();
    expect(h.onReload).toHaveBeenCalled();
    expect(h.onClose).toHaveBeenCalled();
    api.replayUndo.mockResolvedValue({});
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(api.replayUndo).toHaveBeenCalledWith(ORG, res.undo, { idempotencyKey: expect.stringMatching(/^[A-Za-z0-9._:-]{8,}$/) }));
  });

  it("outro valor menor vira parcial com o que falta (R-A9)", async () => {
    api.payInstallment.mockResolvedValue(clone(actions.mark_paid_response));
    host({ kind: "markPaid", installment: row13() });
    click("Paguei outro valor");
    type("Valor pago", "1.000,00");
    expect(screen.getByText("Fica parcial.")).toBeTruthy();
    expect(screen.getByText(/Faltam R\$ 873,47 desta parcela/)).toBeTruthy();
    click("Marcar como paga");
    await waitFor(() => expect(api.payInstallment.mock.calls[0][3].amount).toBe("1000.00"));
    expect(api.payInstallment.mock.calls[0][3]).not.toHaveProperty("excess_application");
  });

  it("acima da parcela (P18): caixa do excesso, opções do E29, botão travado até escolher, uma gravação com excess_application (A63–A68)", async () => {
    const res = clone(actions.mark_paid_with_excess_response);
    api.payInstallment.mockResolvedValue(res);
    host({ kind: "markPaid", installment: row13() });
    click("Paguei outro valor");
    type("Valor pago", "2.500,00");
    expect(screen.getByText("Você pagou R$ 626,53 a mais.")).toBeTruthy();
    expect(await screen.findByText("Termina antes, mesma parcela")).toBeTruthy();
    await waitFor(() => expect(api.previewPrepayment).toHaveBeenCalled());
    expect(api.previewPrepayment.mock.calls.at(-1)[2]).toMatchObject({ installment_seq: 13, amount: "626.53", occurred_on: TODAY });
    const submit = screen.getByRole("button", { name: "Marcar como paga e registrar extra" });
    expect(submit.disabled).toBe(true);
    fireEvent.click(await screen.findByRole("radio", { name: /Parcela menor, mesmo fim/ }));
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(api.payInstallment).toHaveBeenCalledTimes(1));
    expect(api.payInstallment.mock.calls[0][3]).toEqual({ amount: "2500.00", paid_on: TODAY, account_id: ACC, excess_application: "reduce_payment" });
    expect(await screen.findByText("13ª parcela paga e R$ 1.000,00 de pagamento extra registrados.")).toBeTruthy();
  });

  it("“Não sei” envia excess_application: null (R-A13)", async () => {
    api.payInstallment.mockResolvedValue(clone(actions.mark_paid_with_excess_response));
    host({ kind: "markPaid", installment: row13() });
    click("Paguei outro valor");
    type("Valor pago", "2.500,00");
    fireEvent.click(await screen.findByRole("checkbox", { name: /Não sei o que escolhi/ }));
    expect(screen.getByText("Fica “termina antes · a confirmar”.")).toBeTruthy();
    click("Marcar como paga e registrar extra");
    await waitFor(() => expect(api.payInstallment.mock.calls[0][3]).toHaveProperty("excess_application", null));
  });

  it("erros de A70: PREPAYMENT_EXCEEDS_BALANCE com “Quitar” e conta indisponível com “Marcar só a parcela”; a janela não fecha", async () => {
    const h = host({ kind: "markPaid", installment: row13() });
    click("Paguei outro valor");
    type("Valor pago", "99.000,00");
    api.payInstallment.mockRejectedValueOnce(err("PREPAYMENT_EXCEEDS_BALANCE", { max: { amount: "48414.02", currency: "BRL" }, on: "2026-12-15", after_installment_number: 13 }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /Não sei o que escolhi/ }));
    click("Marcar como paga e registrar extra");
    expect(await screen.findByText(/O que passou da parcela é maior do que falta do valor emprestado em 15\/12, depois da 13ª parcela \(R\$ 48\.414,02\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    expect(h.onOpenAction).toHaveBeenCalledWith("settle");
  });

  it("409 conta indisponível: texto A70 e o botão troca o valor para a parcela inteira", async () => {
    host({ kind: "markPaid", installment: row13() });
    click("Paguei outro valor");
    type("Valor pago", "2.500,00");
    api.payInstallment.mockRejectedValueOnce(err("DEBT_CALCULATION_UNAVAILABLE", {}, 409));
    fireEvent.click(await screen.findByRole("checkbox", { name: /Não sei o que escolhi/ }));
    click("Marcar como paga e registrar extra");
    expect(await screen.findByText(/Agora o Fincla não consegue calcular o extra desta dívida\. Marque só a parcela \(R\$ 1\.873,47\)/)).toBeTruthy();
    click("Marcar só a parcela");
    expect(screen.getByText("(parcela inteira)", { exact: false })).toBeTruthy();
  });
});

describe("B6.9 resolver “a confirmar”", () => {
  it("“Não paguei” grava E18 e avisa com Desfazer", async () => {
    api.dismissInstallmentConfirmation.mockResolvedValue({ ...debt(), undo: { method: "POST", path: "/v1/x", body: null } });
    host({ kind: "notPaid", installment: { seq: 13, number: 13 } });
    await waitFor(() => expect(api.dismissInstallmentConfirmation).toHaveBeenCalledWith(ORG, debt().id, 13));
    expect(await screen.findByText("13ª parcela marcada como não paga.")).toBeTruthy();
  });
  it("escolha do banco grava E20 e avisa “Escolha registrada.”", async () => {
    api.confirmPrepaymentApplication.mockResolvedValue({ ...debt(), undo: { method: "POST", path: "/v1/y", body: null } });
    host({ kind: "confirmApplication", choice: "reduce_payment", application: { movement_id: "m1" } });
    await waitFor(() => expect(api.confirmPrepaymentApplication).toHaveBeenCalledWith(ORG, debt().id, "m1", "reduce_payment"));
    expect(await screen.findByText("Escolha registrada.")).toBeTruthy();
  });
});

describe("B6.1 Pagamento extra e B6.2 De onde saiu", () => {
  it("opções do banco com os números de E29 e envio com a escolha (A5–A7, A12, A13)", async () => {
    const res = { ...clone(actions.prepayment_response), account_created: null };
    api.registerPrepayment.mockResolvedValue(res);
    host({ kind: "prepayment" });
    type("Valor", "10.000,00");
    expect(await screen.findByText("R$ 7.276,18")).toBeTruthy();
    expect(screen.getByText("26 parcelas de R$ 1.873,47 (a última de R$ 1.458,28) · termina em fev/2029, 9 meses antes")).toBeTruthy();
    expect(screen.getByText("35 parcelas de R$ 1.486,50 · termina em nov/2029, como hoje")).toBeTruthy();
    expect(screen.getByText("Multa de antecipação: não informada.")).toBeTruthy();
    const submit = screen.getByRole("button", { name: "Registrar pagamento extra" });
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /Termina antes, mesma parcela/ }));
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(api.registerPrepayment).toHaveBeenCalled());
    const [, , body, opts] = api.registerPrepayment.mock.calls[0];
    expect(body).toEqual({ amount: "10000.00", occurred_on: TODAY, application: "reduce_term", penalty: null, source: { kind: "account", account_id: ACC } });
    expect(opts.idempotencyKey).toBeTruthy();
    expect(await screen.findByText("Pagamento extra de R$ 10.000,00 registrado.")).toBeTruthy();
  });

  it("dívida declarada: E19 devolve outcome null e a tela registra sem bloco de resultado nem “R$ 0,00” (application null)", async () => {
    const res = { ...clone(actions.prepayment_response), outcome: null, account_created: null };
    api.registerPrepayment.mockResolvedValue(res);
    const d = clone(family.detail_declared);
    d.payment_account = { id: ACC, name: "Conta principal BRL" };
    const h = host({ kind: "prepayment" }, { debt: d });
    expect(screen.getByText(/Sem a taxa, o Fincla não calcula o efeito do extra/)).toBeTruthy();
    type("Valor", "500,00");
    click("Registrar pagamento extra");
    await waitFor(() => expect(api.registerPrepayment).toHaveBeenCalled());
    expect(api.registerPrepayment.mock.calls[0][2]).toMatchObject({ amount: "500.00", application: null });
    expect(await screen.findByText("Pagamento extra de R$ 500,00 registrado.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("R$ 0,00");
    expect(h.onClose).toHaveBeenCalled();
  });
  it("DEBT_BUSY (reload): mostra a mensagem, recarrega o detalhe e refaz a prévia da janela", async () => {
    api.registerPrepayment.mockRejectedValue(err("DEBT_BUSY", {}, 409));
    const h = host({ kind: "prepayment" });
    type("Valor", "10.000,00");
    await screen.findByText("R$ 7.276,18");
    fireEvent.click(screen.getByRole("checkbox", { name: /Não sei o que escolhi/ }));
    const before = api.previewPrepayment.mock.calls.length;
    click("Registrar pagamento extra");
    expect(await screen.findByText("Esta dívida mudou enquanto você editava. Confira e tente de novo.")).toBeTruthy();
    expect(h.onReload).toHaveBeenCalled();
    await waitFor(() => expect(api.previewPrepayment.mock.calls.length).toBeGreaterThan(before));
  });
  it("A5 “Sem o extra” vem da mesma resposta E29 das opções, nunca de installments.remaining do E2", async () => {
    const d = debt();
    d.installments = { ...d.installments, remaining: 36 };
    host({ kind: "prepayment" }, { debt: d });
    expect(screen.queryByText(/Sem o extra/)).toBeNull();
    type("Valor", "10.000,00");
    const line = await screen.findByText(/^Sem o extra:/);
    expect(line.textContent).toMatch(/^Sem o extra: 35 parcelas de R\$ 1\.873,47 até nov\/2029/);
    expect(line.textContent).not.toContain("36 parcelas");
  });

  it("“Não sei” mostra A9 e grava application null; multa em branco nunca vira zero (R-A2, R-A4)", async () => {
    api.registerPrepayment.mockResolvedValue(clone(actions.prepayment_response));
    host({ kind: "prepayment" });
    type("Valor", "10.000,00");
    await screen.findByText("R$ 7.276,18");
    fireEvent.click(screen.getByRole("checkbox", { name: /Não sei o que escolhi/ }));
    expect(screen.getByText(/Quando a parcela de janeiro chegar, o Fincla pergunta se ela veio de R\$ 1\.873,47 \(termina antes\) ou de R\$ 1\.486,50 \(parcela menor\)/)).toBeTruthy();
    click("Registrar pagamento extra");
    await waitFor(() => expect(api.registerPrepayment).toHaveBeenCalled());
    expect(api.registerPrepayment.mock.calls[0][2]).toMatchObject({ application: null, penalty: null });
  });

  it("conta nova na mesma janela exige saldo e vai em source.new_account (R-A5)", async () => {
    api.registerPrepayment.mockResolvedValue({ ...clone(actions.prepayment_response), account_created: { id: "n", name: "FGTS" } });
    const d = debt();
    d.product_type = "mortgage";
    host({ kind: "prepayment" }, { debt: d });
    type("Valor", "15.000,00");
    await screen.findByText("R$ 7.276,18");
    fireEvent.click(screen.getByRole("checkbox", { name: /Não sei o que escolhi/ }));
    fireEvent.click(screen.getByRole("radio", { name: /De uma conta que ainda não está no Fincla/ }));
    expect(screen.getByLabelText("Nome da conta").value).toBe("FGTS");
    expect(screen.getByRole("button", { name: "Registrar pagamento extra" }).disabled).toBe(true);
    expect(screen.getByText(/Digite o saldo atual da conta \(pode ser R\$ 0,00\)/)).toBeTruthy();
    type("Saldo atual", "23.480,00");
    click("Registrar pagamento extra");
    await waitFor(() => expect(api.registerPrepayment).toHaveBeenCalled());
    expect(api.registerPrepayment.mock.calls[0][2].source).toEqual({ kind: "new_account", name: "FGTS", initial_balance: "23480.00", initial_date: TODAY, include_in_total: false });
    expect(await screen.findByText("Conta FGTS criada e pagamento extra registrado.")).toBeTruthy();
  });

  it("422 data futura aponta para o Simular; PREPAYMENT_EXCEEDS_BALANCE oferece Quitar (C-Erros)", async () => {
    const h = host({ kind: "prepayment" });
    type("Valor", "10.000,00");
    await screen.findByText("R$ 7.276,18");
    fireEvent.click(screen.getByRole("radio", { name: /Termina antes/ }));
    api.registerPrepayment.mockRejectedValueOnce(err("DEBT_MOVEMENT_DATE_IN_FUTURE", { today: TODAY, simulate_path: "/x" }));
    click("Registrar pagamento extra");
    expect(await screen.findByText("Para ver o efeito de um pagamento futuro, use Simular.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Simular ›" }));
    expect(h.onOpenAction).toHaveBeenCalledWith("goSimulate", { amount: "10.000,00" });
  });

  it("erro da prévia não trava: dá para registrar com “Não sei” (B6 §5)", async () => {
    api.previewPrepayment.mockRejectedValue({ response: { status: 500 } });
    host({ kind: "prepayment" });
    type("Valor", "10.000,00");
    expect(await screen.findByText("Não foi possível calcular as opções agora.")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /Não sei o que escolhi/ }));
    expect(screen.getByRole("button", { name: "Registrar pagamento extra" }).disabled).toBe(false);
  });

  it("declarado: sem opções do banco, nota própria, grava só o valor (R-A3)", async () => {
    api.registerPrepayment.mockResolvedValue(clone(actions.prepayment_response));
    host({ kind: "prepayment" }, { debt: clone(family.detail_declared) });
    type("Valor", "500,00");
    expect(screen.getByText(/Sem a taxa, o Fincla não calcula o efeito do extra/)).toBeTruthy();
    expect(screen.queryByText("Termina antes, mesma parcela")).toBeNull();
    click("Registrar pagamento extra");
    await waitFor(() => expect(api.registerPrepayment.mock.calls[0][2].application).toBeNull());
    expect(api.previewPrepayment).not.toHaveBeenCalled();
  });
});

describe("B6.3 Quitar e B6.4 Desfazer quitação", () => {
  it("com valor do banco anotado: campo preenchido, hint e confirmação com os números do BE (A31, A39)", async () => {
    const res = clone(actions.settle_response);
    api.settleDebt.mockResolvedValue(res);
    const h = host({ kind: "settle" });
    expect(screen.getByLabelText("Valor pago").value).toBe("50.010,00");
    expect(await screen.findByText(/valor do banco anotado em 05\/12 · o Fincla estimava ≈ R\$ 50\.139/)).toBeTruthy();
    expect(screen.getByText("Nenhuma: a 13ª só vence em 10/12.")).toBeTruthy();
    click("Continuar");
    expect(await screen.findByText("Você pagou R$ 50.010,00 e deixou de pagar R$ 17.434,68 de juros.")).toBeTruthy();
    expect(screen.getByText("R$ 49.403,17")).toBeTruthy();
    expect(screen.getByText("R$ 606,83")).toBeTruthy();
    expect(screen.getByText("R$ 67.444,68")).toBeTruthy();
    expect(screen.queryByText(/de desconto sobre o valor emprestado/)).toBeNull();
    click("Quitar dívida");
    await waitFor(() => expect(api.settleDebt).toHaveBeenCalled());
    expect(api.settleDebt.mock.calls[0][2]).toEqual({ paid_amount: "50010.00", settled_on: TODAY, source: { kind: "account", account_id: ACC }, open_installments: [] });
    expect(await screen.findByText("Financiamento do carro quitado.")).toBeTruthy();
    expect(h.onNavigate).toHaveBeenCalledWith("/debts");
  });

  it("pago menor que o principal: aviso do desconto na prévia e depois de gravar (P20)", async () => {
    const prev = clone(actions.settle_preview);
    prev.split.principal_discount = { amount: "9403.17", currency: "BRL" };
    api.previewSettlement.mockResolvedValue(prev);
    const res = clone(actions.settle_response);
    res.split.principal_discount = { amount: "9403.17", currency: "BRL" };
    api.settleDebt.mockResolvedValue(res);
    host({ kind: "settle" });
    type("Valor pago", "40.000,00");
    await screen.findByText("Nenhuma: a 13ª só vence em 10/12.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(false));
    click("Continuar");
    expect(await screen.findByText("O banco deu R$ 9.403,17 de desconto sobre o valor emprestado.")).toBeTruthy();
    click("Quitar dívida");
    expect(await screen.findByText("Financiamento do carro quitado. O banco deu R$ 9.403,17 de desconto sobre o valor emprestado.")).toBeTruthy();
  });

  it("sem anotação: campo vazio + estimativa; parcela em aberto exige escolha antes de continuar (A32, A36)", async () => {
    api.getPayoffEstimate.mockResolvedValue({ on: TODAY, amount: { amount: "50436.00", currency: "BRL" }, amount_if_open_paid: { amount: "48553.00", currency: "BRL" }, lender_quote: null,
      open_installments: [{ seq: 13, number: 13, due_date: "2026-12-10", amount: { amount: "1873.47", currency: "BRL" }, transaction_id: null }] });
    const d = debt();
    d.position.latest_lender_quote = null;
    host({ kind: "settle" }, { debt: d });
    expect(screen.getByLabelText("Valor pago").value).toBe("");
    expect(await screen.findByText(/o Fincla estima ≈ R\$ 50\.436 se a 13ª entrou no valor, ou ≈ R\$ 48\.553 se você já pagou a 13ª · o valor oficial vem do banco/)).toBeTruthy();
    type("Valor pago", "50.000,00");
    const go = screen.getByRole("button", { name: "Continuar" });
    expect(go.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Entrou no valor da quitação" }));
    expect(go.disabled).toBe(false);
  });

  it("Desfazer quitação lista as parcelas que voltam “a confirmar” e reenvia a escrita (A45, A46)", async () => {
    const d = debt();
    d.status = "settled";
    d.settlement = { settled_on: "2026-12-05", paid: { amount: "50010.00", currency: "BRL" }, principal: { amount: "1.00", currency: "BRL" }, cost: { amount: "0.00", currency: "BRL" }, interest_forgone: null, estimate_at_the_time: null, account: null, movement_id: "m", event_id: "e",
      reopens_if_undone: { installments: [{ seq: 13, number: 13, due_date: "2026-12-10", amount: { amount: "1873.47", currency: "BRL" } }, { seq: 14, number: 14, due_date: "2027-01-10", amount: { amount: "1873.47", currency: "BRL" } }], total: { amount: "3746.94", currency: "BRL" } } };
    api.undoDebtSettlement.mockResolvedValue(clone(actions.settle_undo_response));
    host({ kind: "undoSettlement" }, { debt: d });
    expect(screen.getByText("2 parcelas venceram desde a quitação.")).toBeTruthy();
    expect(screen.getByText("13ª · 10/12/2026 · R$ 1.873,47")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Manter quitada" })).toBeTruthy();
    click("Desfazer quitação");
    expect(await screen.findByText("Quitação desfeita.")).toBeTruthy();
    api.replayUndo.mockResolvedValue({});
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(api.replayUndo).toHaveBeenCalledWith(ORG, actions.settle_undo_response.undo, { idempotencyKey: expect.any(String) }));
  });
});

describe("B6.5/B6.6/B6.8/B6.10", () => {
  it("Informar saldo: nenhum chip → sem source; aviso e envio (A50–A51)", async () => {
    api.recordObservedBalance.mockResolvedValue({ ...debt(), undo: { method: "POST", path: "/v1/e/reverse", body: null } });
    host({ kind: "observedBalance" });
    type("Quanto o banco diz que você deve", "6.620,00");
    click("Salvar saldo");
    await waitFor(() => expect(api.recordObservedBalance).toHaveBeenCalled());
    expect(api.recordObservedBalance.mock.calls[0][2]).toEqual({ principal_outstanding: "6620.00", observed_on: TODAY });
    expect(await screen.findByText("Saldo de R$ 6.620,00 anotado.")).toBeTruthy();
  });
  it("Informar valor para quitar manda source quando há chip", async () => {
    api.recordPayoffQuote.mockResolvedValue({ ...debt(), undo: { method: "POST", path: "/v1/e/reverse", body: null } });
    host({ kind: "payoffQuote" });
    type("Quanto o banco pediu para quitar", "50.010,00");
    fireEvent.click(screen.getByRole("button", { name: "Atendimento" }));
    click("Salvar valor");
    await waitFor(() => expect(api.recordPayoffQuote.mock.calls[0][2]).toEqual({ amount: "50010.00", quoted_on: TODAY, source: "support" }));
    expect(await screen.findByText("Valor para quitar anotado.")).toBeTruthy();
  });
  it("valor do Quitar preenchido com a máscara da moeda da dívida (casas e separadores do registro), nunca vírgula fixa", () => {
    expect(moneyInputText("50010.00", "BRL")).toBe("50.010,00");
    expect(moneyInputText("50010.5", "USD")).toBe("50,010.50");
    expect(moneyInputText("1234567", "JPY")).toBe("1,234,567");
    expect(moneyInputText("abc", "BRL")).toBe("");
  });
  it("Editar dados: categoria do seletor de despesa vai em category_tag_id (A76, R-V6)", async () => {
    api.updateDebt.mockResolvedValue({ ...debt(), undo: { method: "PATCH", path: "/v1/debts/x", body: {} } });
    host({ kind: "edit" });
    const select = await screen.findByLabelText("Categoria");
    await screen.findByRole("option", { name: "Transporte" });
    fireEvent.change(select, { target: { value: "cat-transporte" } });
    click("Salvar");
    await waitFor(() => expect(api.updateDebt).toHaveBeenCalledWith(ORG, debt().id, { category_tag_id: "cat-transporte" }));
  });
  it("Editar dados: só os campos alterados vão no PATCH; sem mudança o Salvar fica desabilitado (R-A14)", async () => {
    api.updateDebt.mockResolvedValue({ ...debt(), undo: { method: "PATCH", path: "/v1/debts/x", body: { name: "Carro" } } });
    host({ kind: "edit" });
    expect(screen.getByRole("button", { name: "Salvar" }).disabled).toBe(true);
    type("Nome", "Carro novo");
    click("Salvar");
    await waitFor(() => expect(api.updateDebt).toHaveBeenCalledWith(ORG, debt().id, { name: "Carro novo" }));
    expect(await screen.findByText("Dados de Carro novo salvos.")).toBeTruthy();
  });
  it("Excluir com pagamentos ligados mostra o texto e o botão Arquivar (B6.8)", async () => {
    api.deleteDebt.mockRejectedValue(err("DEBT_HAS_LINKED_PAYMENTS", { installments: 4, movements: 0 }, 409));
    const h = host({ kind: "delete" });
    click("Excluir");
    expect(await screen.findByText("Esta dívida tem pagamentos registrados. Para tirá-la da lista, arquive.")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Arquivar" }));
    expect(h.onOpenAction).toHaveBeenCalledWith("archive");
  });
  it("Arquivar confirma, avisa e volta à Lista; Desarquivar não confirma", async () => {
    api.archiveDebt.mockResolvedValue({ ...debt(), undo: { method: "POST", path: "/v1/debts/x/unarchive", body: null } });
    const h = host({ kind: "archive" });
    expect(screen.getByText("Arquivar Financiamento do carro?")).toBeTruthy();
    click("Arquivar");
    expect(await screen.findByText("Financiamento do carro arquivada.")).toBeTruthy();
    expect(h.onNavigate).toHaveBeenCalledWith("/debts");
    cleanup();
    api.unarchiveDebt.mockResolvedValue({ ...debt(), undo: { method: "POST", path: "/v1/debts/x/archive", body: null } });
    host({ kind: "unarchive" });
    await waitFor(() => expect(api.unarchiveDebt).toHaveBeenCalled());
    expect(await screen.findByText("Financiamento do carro voltou para a lista.")).toBeTruthy();
  });
  it("acceptRate envia offer_rate como string decimal de implied_rate_offer.rate.value (E10, D67)", async () => {
    const d = clone(family.detail_offer_pending);
    api.completeDebtTerms.mockResolvedValue({ ...d, calculation_mode: "calculated" });
    host({ kind: "acceptRate" }, { debt: d });
    await waitFor(() => expect(api.completeDebtTerms).toHaveBeenCalledWith(ORG, d.id, { source: "implied_rate", offer_rate: d.implied_rate_offer.rate.value }));
    expect(typeof api.completeDebtTerms.mock.calls[0][2].offer_rate).toBe("string");
    expect(await screen.findByText("Usando a taxa estimada de 1,79% ao mês.")).toBeTruthy();
  });
});
