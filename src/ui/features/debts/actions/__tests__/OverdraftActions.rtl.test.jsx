// @vitest-environment jsdom
// Cheque especial: Quitar, Pagamento extra, Editar, Arquivar e o atalho ?action=record-balance (provas da revisão independente).
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import family from "../../../../../api/__fixtures__/debt_family.example.json";

const api = vi.hoisted(() => ({
  getDebt: vi.fn(), getDebtSchedule: vi.fn(), listDebtEvents: vi.fn(), completeDebtTerms: vi.fn(), getRevolvingPayoff: vi.fn(), reverseDebtMovement: vi.fn(),
  settleDebt: vi.fn(), recordObservedBalance: vi.fn(), previewSettlement: vi.fn(), getPayoffEstimate: vi.fn(), updateDebt: vi.fn(), registerPrepayment: vi.fn(), previewPrepayment: vi.fn(),
}));
vi.mock("../../../../../api/debts", async (orig) => ({ ...(await orig()), ...api }));
vi.mock("../../../../../api/tags", () => ({ getCategoryCatalog: vi.fn(async () => ({ categories: [] })) }));
vi.mock("../../../../../api/accounts", () => ({ listAccounts: vi.fn(async () => [{ id: "acc-1", name: "Conta principal BRL", type: "checking", currency: "BRL", is_active: true, initial_date: "2020-01-01" }]) }));

import { clearCurrencyRegistry } from "../../../../money/currencyRegistry.js";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { DebtDetailScreen } from "../../detail/DebtDetailScreen.jsx";
import { DebtActionsHost } from "../DebtActionsHost.jsx";
import { eventText } from "../../detail/debtHistoryModel.js";
import { useUrlChoice } from "../../../../routing/useUrlChoice.js";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const clone = (x) => JSON.parse(JSON.stringify(x));
const TODAY = "2026-12-05";
const ORG = "org-1";
const calc = () => ({ ...clone(family.detail_overdraft_calculated), id: "d1", payment_account: { id: "acc-1", name: "Conta principal BRL" } });
const declared = () => ({ ...clone(family.detail_overdraft_declared), id: "d1" });
const text = (el) => (el?.textContent ?? "").replace(/\s/g, " ");
const host = (action, debt) => render(<DebtActionsHost action={action} debt={debt} schedule={null} organizationId={ORG} isMobile={false} today={TODAY} onClose={vi.fn()} onNavigate={vi.fn()} />);
const money = (amount) => ({ amount, currency: "BRL" });

beforeEach(() => {
  clearRequestMemory();
  api.getDebtSchedule.mockResolvedValue(clone(family.schedule));
  api.listDebtEvents.mockResolvedValue(clone(family.events));
  api.getRevolvingPayoff.mockResolvedValue(clone(family.revolving_payoff));
  // E25 no cheque especial: `amount` = saldo devido na data (exato), sem parcelas em aberto.
  api.getPayoffEstimate.mockResolvedValue({ calculation: { status: "calculated" }, on: TODAY, amount: money("1066.24"), amount_if_open_paid: null, principal_not_due: null, pro_rata_interest: money("66.24"), due_open: null, open_installments: [], principal_outstanding: null, future_interest: null, discount: null, lender_quote: null });
  api.previewSettlement.mockResolvedValue({ split: { paid: money("1066.24"), principal: money("1066.24"), cost: money("0.00"), principal_discount: null, interest_forgone: null, estimate_at_the_time: money("1066.24") }, open_installments: [], account_effect: { account: { id: "acc-1", name: "Conta principal BRL" }, new_account: null, signed_amount: money("-1066.24") } });
});
afterEach(() => { clearCurrencyRegistry(); clearDebtNotice(); cleanup(); vi.clearAllMocks(); });

describe("1. Quitar no cheque especial", () => {
  const open = async () => {
    host({ kind: "settle" }, calc());
    const dlg = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dlg).getByLabelText("Valor pago").value).not.toBe(""));
    return dlg;
  };

  it("“Valor pago” vem com o saldo exato de hoje, a dica não tem “≈” nem arredonda, e não há linha de parcelas", async () => {
    const dlg = await open();
    expect(within(dlg).getByLabelText("Valor pago").value).toBe("1.066,24");
    const t = text(dlg);
    expect(t).toMatch(/saldo de hoje.*R\$ 1\.066,24/);
    expect(t).not.toContain("≈");
    expect(t).not.toMatch(/R\$ 1\.066(?!,)/);
    expect(t).not.toContain("Parcelas lançadas e não pagas");
    expect(t).not.toMatch(/parcelas?\b/i);
  });

  it("etapa 2: nada de “As 0 parcelas que faltavam”; pagando o saldo exato não há desconto nem excedente", async () => {
    const dlg = await open();
    await waitFor(() => expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByText("Você pagou R$ 1.066,24.");
    const t = text(screen.getByRole("dialog"));
    expect(t).not.toMatch(/parcelas? que faltavam/);
    expect(t).not.toContain("deixam de ser lançadas");
    expect(t).not.toContain("de desconto");
    expect(t).not.toContain("além do saldo");
    expect(dlg).toBeTruthy();
  });

  it("pagando menos que o saldo exato, o desconto do banco aparece (sobre o saldo, não sobre o “valor emprestado”)", async () => {
    api.previewSettlement.mockResolvedValue({ split: { paid: money("1000.00"), principal: money("1000.00"), cost: money("0.00"), principal_discount: money("66.24"), interest_forgone: null, estimate_at_the_time: money("1066.24") }, open_installments: [], account_effect: { account: { id: "acc-1", name: "Conta principal BRL" }, new_account: null, signed_amount: money("-1000.00") } });
    const dlg = await open();
    fireEvent.change(within(dlg).getByLabelText("Valor pago"), { target: { value: "1.000,00" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByText("Você pagou R$ 1.000,00.");
    const t = text(screen.getByRole("dialog"));
    expect(t).toContain("O banco deu R$ 66,24 de desconto sobre o saldo.");
    expect(t).not.toContain("valor emprestado");
  });

  it("pagando mais que o saldo, mostra o que o servidor devolveu: “R$ X além do saldo”", async () => {
    api.previewSettlement.mockResolvedValue({ split: { paid: money("1100.00"), principal: money("1066.24"), cost: money("33.76"), principal_discount: null, interest_forgone: null, estimate_at_the_time: money("1066.24") }, open_installments: [], account_effect: { account: { id: "acc-1", name: "Conta principal BRL" }, new_account: null, signed_amount: money("-1100.00") } });
    const dlg = await open();
    fireEvent.change(within(dlg).getByLabelText("Valor pago"), { target: { value: "1.100,00" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByText("Você pagou R$ 1.100,00.");
    const t = text(screen.getByRole("dialog"));
    expect(t).toContain("R$ 33,76 além do saldo");
    expect(t).not.toContain("de desconto");
  });
});

describe("2. atalho ?action=record-balance", () => {
  const Seed = () => { const [, set] = useUrlChoice("action", ["record-balance"]); React.useEffect(() => { set("record-balance"); }, []); return null; };
  it("calculado: abre “Informar saldo do banco”", async () => {
    api.getDebt.mockResolvedValue(calc());
    render(<><Seed /><DebtDetailScreen organizationId={ORG} debtId="d1" today={TODAY} /></>);
    const dlg = await screen.findByRole("dialog");
    expect(within(dlg).getByText("Informar saldo do banco")).toBeTruthy();
    expect(within(dlg).queryByText("Informe a taxa")).toBeNull();
  });
  it("declarado: abre “Informe a taxa”", async () => {
    api.getDebt.mockResolvedValue(declared());
    render(<><Seed /><DebtDetailScreen organizationId={ORG} debtId="d1" today={TODAY} /></>);
    const dlg = await screen.findByRole("dialog");
    expect(within(dlg).getByText("Informe a taxa")).toBeTruthy();
  });
});

describe("5. Pagamento extra no cheque especial", () => {
  it("o menu oferece “Registrar pagamento” (ativo) e esconde nos fechados", async () => {
    api.getDebt.mockResolvedValue(calc());
    render(<DebtDetailScreen organizationId={ORG} debtId="d1" today={TODAY} />);
    await screen.findByRole("heading", { name: "Cheque especial (calculado)" });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    expect(await screen.findByText("Registrar pagamento")).toBeTruthy();
  });

  it("diálogo próprio: sem “reduzir prazo ou parcela”, sem multa, valor vazio, teto como dica e a frase dos juros primeiro", async () => {
    host({ kind: "prepayment" }, calc());
    const dlg = await screen.findByRole("dialog");
    expect(within(dlg).getByLabelText("Valor").value).toBe("");
    const t = text(dlg);
    expect(t).toContain("Os juros já cobrados são pagos primeiro e o resto abate o saldo. Os juros que ainda vão ser cobrados ficam guardados para a próxima cobrança.");
    expect(t).toMatch(/Até R\$ 1\.066,24/);
    expect(t).not.toMatch(/prazo|parcela|Multa/);
    expect(api.previewPrepayment).not.toHaveBeenCalled();
  });

  it("chama E19 sem `application` nem `penalty`, com valor, data e conta", async () => {
    api.registerPrepayment.mockResolvedValue({ movement: {}, outcome: null, account_created: null, debt: calc(), warnings: [], undo: null });
    host({ kind: "prepayment" }, calc());
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Valor"), { target: { value: "300,00" } });
    await waitFor(() => expect(within(dlg).getByRole("button", { name: /Registrar/ }).disabled).toBe(false));
    fireEvent.click(within(dlg).getByRole("button", { name: /Registrar/ }));
    await waitFor(() => expect(api.registerPrepayment).toHaveBeenCalledTimes(1));
    const [org, id, body] = api.registerPrepayment.mock.calls[0];
    expect([org, id]).toEqual([ORG, "d1"]);
    expect(body).toEqual({ amount: "300.00", occurred_on: TODAY, source: expect.objectContaining({ kind: "account" }) });
    expect(body).not.toHaveProperty("application");
    expect(body).not.toHaveProperty("penalty");
  });

  it("(c) depois do pagamento lê `movement.revolving_split` (juros e abatimento); principal 0 = “o saldo não diminuiu”; sem divisão, só o valor pago; nunca lê cost_amount/principal_amount", async () => {
    const reply = (movement) => ({ movement, outcome: null, account_created: null, debt: calc(), warnings: [], undo: null });
    // cost_amount/principal_amount no cheque especial = (null, valor aplicado): não podem virar texto
    const mv = (split) => ({ principal_amount: money("300.00"), cost_amount: null, revolving_split: split });
    const pay = async (r) => {
      api.registerPrepayment.mockResolvedValue(reply(r));
      host({ kind: "prepayment" }, calc());
      const dlg = await screen.findByRole("dialog");
      fireEvent.change(within(dlg).getByLabelText("Valor"), { target: { value: "300,00" } });
      await waitFor(() => expect(within(dlg).getByRole("button", { name: /Registrar/ }).disabled).toBe(false));
      fireEvent.click(within(dlg).getByRole("button", { name: /Registrar/ }));
      return (await screen.findByText(/Pagamento de R\$ 300,00 registrado/)).textContent.replace(/\s/g, " ");
    };
    expect(await pay(mv({ interest: money("66.24"), principal: money("233.76"), pending: money("0.00") }))).toContain("R$ 66,24 de juros e R$ 233,76 abatidos do saldo");
    cleanup(); clearDebtNotice(); vi.clearAllMocks();
    expect(await pay(mv({ interest: money("300.00"), principal: money("0.00"), pending: money("0.00") }))).toContain("R$ 300,00 de juros; o saldo não diminuiu");
    cleanup(); clearDebtNotice(); vi.clearAllMocks();
    const kept = await pay(mv({ interest: money("0.00"), principal: money("233.76"), pending: money("66.24") }));
    expect(kept).toContain("R$ 233,76 abatidos do saldo; R$ 66,24 ficam guardados para os juros da próxima cobrança");
    expect(kept).not.toContain("R$ 0,00 de juros");
    cleanup(); clearDebtNotice(); vi.clearAllMocks();
    expect(await pay(mv({ interest: money("10.00"), principal: money("223.76"), pending: money("66.24") }))).toContain("R$ 10,00 de juros e R$ 223,76 abatidos do saldo; R$ 66,24 ficam guardados para os juros da próxima cobrança");
    cleanup(); clearDebtNotice(); vi.clearAllMocks();
    const plain = await pay(mv(null));
    expect(plain).not.toMatch(/de juros|abatidos/);
  });

  it("422 do teto mostra a mensagem do servidor com o valor máximo", async () => {
    api.registerPrepayment.mockRejectedValue({ response: { status: 422, data: { detail: { error: "PREPAYMENT_EXCEEDS_BALANCE", params: { max: "1066.24", on: TODAY, after_installment_number: null } } } } });
    host({ kind: "prepayment" }, calc());
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Valor"), { target: { value: "5.000,00" } });
    await waitFor(() => expect(within(dlg).getByRole("button", { name: /Registrar/ }).disabled).toBe(false));
    fireEvent.click(within(dlg).getByRole("button", { name: /Registrar/ }));
    const alert = await within(dlg).findByRole("alert");
    expect(text(alert)).toContain("O valor passa do saldo devido na data do pagamento.");
    expect(text(alert)).toContain("1.066,24");
    expect(text(alert)).not.toMatch(/emprestado|parcela/);
  });
});

describe("6. textos de parcela herdados", () => {
  it("Editar: só nome, com quem, categoria e observações; sem conta da parcela nem “Quando vencer”", async () => {
    host({ kind: "edit" }, calc());
    const dlg = await screen.findByRole("dialog");
    const t = text(dlg);
    expect(t).not.toContain("De onde sai a parcela");
    expect(t).not.toContain("vale para as próximas parcelas");
    expect(t).not.toContain("Quando vencer");
    expect(t).not.toContain("Baixa sozinha");
    expect(within(dlg).getByLabelText("Nome")).toBeTruthy();
    expect(within(dlg).getByLabelText("Categoria")).toBeTruthy();
  });

  it("Editar um empréstimo continua com a conta e a baixa", async () => {
    host({ kind: "edit" }, { ...clone(family.detail_calculated), id: "d1" });
    const dlg = await screen.findByRole("dialog");
    expect(text(dlg)).toContain("De onde sai a parcela");
    expect(text(dlg)).toContain("Quando vencer");
  });

  it("Arquivar: “O Fincla para de calcular os juros”, sem falar em parcelas", async () => {
    host({ kind: "archive" }, calc());
    const dlg = await screen.findByRole("dialog");
    expect(text(dlg)).toContain("O Fincla para de calcular os juros");
    expect(text(dlg)).not.toMatch(/parcelas/);
  });

  it("Arquivar um empréstimo mantém a frase das parcelas", async () => {
    host({ kind: "archive" }, { ...clone(family.detail_calculated), id: "d1" });
    expect(text(await screen.findByRole("dialog"))).toContain("As parcelas deixam de ser lançadas");
  });
});

describe("3. “Informar saldo do banco” no cheque especial: saldo velho demais", () => {
  it("o 422 `too_old` do E11 mostra “Use um saldo dos últimos 2 anos”", async () => {
    api.recordObservedBalance = api.recordObservedBalance ?? vi.fn();
    api.recordObservedBalance.mockRejectedValue({ response: { status: 422, data: { detail: { error: "DEBT_FIELD_INVALID", params: { field: "balance_as_of", reason: "too_old" } } } } });
    host({ kind: "observedBalance" }, calc());
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Quanto o banco diz que você deve"), { target: { value: "900,00" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Salvar saldo" }));
    expect(await within(dlg).findByText("Use um saldo dos últimos 2 anos")).toBeTruthy();
  });
});

describe("3. “Informe a taxa” (E10) com saldo velho demais", () => {
  it("o 422 `too_old` mostra a mesma mensagem", async () => {
    api.completeDebtTerms = api.completeDebtTerms ?? vi.fn();
    api.completeDebtTerms.mockRejectedValue({ response: { status: 422, data: { detail: { error: "DEBT_FIELD_INVALID", params: { field: "balance_as_of", reason: "too_old" } } } } });
    host({ kind: "setRate" }, { ...calc(), amortization: "declared", revolving: null });
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Juros ao mês (%)"), { target: { value: "8" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Salvar taxa" }));
    expect(await within(dlg).findByText("Use um saldo dos últimos 2 anos")).toBeTruthy();
  });
});

describe("R1. Quitar no cheque especial DECLARADO", () => {
  const EST = { calculation: { status: "declared" }, on: TODAY, amount: null, amount_if_open_paid: null, open_installments: [], lender_quote: null };
  const split = (paid, discount) => ({ split: { paid: { amount: paid, currency: "BRL" }, principal: { amount: "1000.00", currency: "BRL" }, cost: { amount: "0.00", currency: "BRL" }, principal_discount: discount ? { amount: discount, currency: "BRL" } : null, interest_forgone: null, estimate_at_the_time: null }, open_installments: [], account_effect: { account: { id: "acc-1", name: "Conta principal BRL" }, new_account: null, signed_amount: { amount: "-" + paid, currency: "BRL" } } });
  it("etapa 1 sem texto de parcela e com o saldo informado pré-preenchido; etapa 2 sem parcelas, sem “Faltava pagar” e sem a nota do desconto de juros", async () => {
    api.getPayoffEstimate.mockResolvedValue(EST);
    api.previewSettlement.mockResolvedValue(split("800.00", "200.00"));
    host({ kind: "settle" }, { ...declared(), payment_account: { id: "acc-1", name: "Conta principal BRL" } });
    const dlg = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dlg).getByLabelText("Valor pago").value).toBe("1.000,00"));
    expect(text(dlg)).not.toMatch(/Parcelas lançadas e não pagas/);
    fireEvent.change(within(dlg).getByLabelText("Valor pago"), { target: { value: "800,00" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Continuar" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByText(/Você pagou R\$ 800,00/);
    const t = text(screen.getByRole("dialog"));
    expect(t).toContain("Saldo informado");
    expect(t).not.toMatch(/Faltava pagar|parcelas que faltavam|0 parcelas|nunca vira transação/);
    expect(t).toContain("desconto sobre o saldo");
  });
});

describe("R3b. desfazer e histórico do pagamento no cheque especial", () => {
  const undone = () => ({ movement: {}, debt: calc(), warnings: [], undo: null });
  it("desfazer diz “Pagamento desfeito.” no cheque especial e “Pagamento extra desfeito.” nas outras dívidas", async () => {
    api.reverseDebtMovement.mockResolvedValue(undone());
    host({ kind: "undoPrepayment", movementId: "m-1" }, calc());
    expect(await screen.findByText("Pagamento desfeito.")).toBeTruthy();
    cleanup(); clearDebtNotice();
    host({ kind: "undoPrepayment", movementId: "m-1" }, { ...calc(), product_type: "personal_loan", amortization: "price" });
    expect(await screen.findByText("Pagamento extra desfeito.")).toBeTruthy();
  });
  it("histórico: “Pagamento de R$ …” sem “termina antes · a confirmar”; nas outras, “Pagamento extra de …”", () => {
    const ev = { type: "PREPAYMENT_APPLIED", amount: money("300.00"), payload: { application: null }, movement: { id: "m1" } };
    const od = eventText(ev, calc());
    expect(od.title).toBe("Pagamento de R$ 300,00");
    expect(od.detail ?? "").not.toMatch(/termina antes|confirmar/);
    expect(eventText(ev, { ...calc(), product_type: "personal_loan" }).title).toBe("Pagamento extra de R$ 300,00");
  });
});

describe("R4. E19 recusa por “deixaria outro pagamento a mais” (`params.reason` distingue)", () => {
  const refuse = async (max) => {
    api.registerPrepayment.mockRejectedValue({ response: { status: 422, data: { detail: { error: "PREPAYMENT_EXCEEDS_BALANCE", message: "qualquer texto", params: { max: money(max), on: TODAY, after_installment_number: null, reason: "overpays_another" } } } } });
    host({ kind: "prepayment" }, calc());
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Valor"), { target: { value: "300,00" } });
    await waitFor(() => expect(within(dlg).getByRole("button", { name: /Registrar/ }).disabled).toBe(false));
    fireEvent.click(within(dlg).getByRole("button", { name: /Registrar/ }));
    return text(await within(dlg).findByRole("alert"));
  };
  it("com máximo: diz que um pagamento já registrado passaria do devido e mostra o máximo", async () => {
    const t = await refuse("120.50");
    expect(t).toContain("Esse valor faria um pagamento já registrado passar do que era devido. O máximo nesta data é");
    expect(t).toContain("120,50");
    expect(t).not.toContain("passa do saldo devido");
  });
  it("com máximo 0,00: nenhum pagamento cabe, sem “R$ 0,00”", async () => {
    const t = await refuse("0.00");
    expect(t).toContain("Nesta data não cabe mais nenhum pagamento: um pagamento posterior já quitou o saldo.");
    expect(t).not.toContain("0,00");
  });
  it("reason `exceeds_balance` ou ausente: texto do teto do saldo, mesmo com a mensagem do outro caso", async () => {
    for (const reason of ["exceeds_balance", undefined]) {
      cleanup(); clearDebtNotice(); vi.clearAllMocks();
      api.registerPrepayment.mockRejectedValue({ response: { status: 422, data: { detail: { error: "PREPAYMENT_EXCEEDS_BALANCE", message: "O valor deixaria outro pagamento a mais; use no máximo o valor indicado.", params: { max: money("120.50"), on: TODAY, after_installment_number: null, ...(reason ? { reason } : null) } } } } });
      host({ kind: "prepayment" }, calc());
      const dlg = await screen.findByRole("dialog");
      fireEvent.change(within(dlg).getByLabelText("Valor"), { target: { value: "300,00" } });
      await waitFor(() => expect(within(dlg).getByRole("button", { name: /Registrar/ }).disabled).toBe(false));
      fireEvent.click(within(dlg).getByRole("button", { name: /Registrar/ }));
      const t = text(await within(dlg).findByRole("alert"));
      expect(t).toContain("O valor passa do saldo devido na data do pagamento. O máximo é");
    }
  });
  it("reason `exceeds_balance` com max 0,00: “Nesta data não há saldo devido para pagar.”", async () => {
    api.registerPrepayment.mockRejectedValue({ response: { status: 422, data: { detail: { error: "PREPAYMENT_EXCEEDS_BALANCE", params: { max: money("0.00"), on: TODAY, after_installment_number: null, reason: "exceeds_balance" } } } } });
    host({ kind: "prepayment" }, calc());
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Valor"), { target: { value: "300,00" } });
    await waitFor(() => expect(within(dlg).getByRole("button", { name: /Registrar/ }).disabled).toBe(false));
    fireEvent.click(within(dlg).getByRole("button", { name: /Registrar/ }));
    const t = text(await within(dlg).findByRole("alert"));
    expect(t).toContain("Nesta data não há saldo devido para pagar.");
    expect(t).not.toContain("0,00");
  });
});
