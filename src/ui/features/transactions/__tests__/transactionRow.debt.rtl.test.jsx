/** @vitest-environment jsdom */
/* A linha de Transações com dívidas (B7: TX12–TX16). A linha sem dívida é a de sempre e tem o teste dela em
   `transactionRow.rtl.test.jsx`; aqui só o que as dívidas acrescentam, mais a prova de que o resto não mudou. */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { TxRow } from "../shared/TransactionRow.jsx";
import { debtMovementsToRows } from "../debtMovementRows.js";

afterEach(cleanup);

const NB = " ";
const money = (amount) => ({ amount, currency: "BRL" });
const base = {
  id: "t1", date: "20/12/2026", desc: "Financiamento do carro", cat: "Financiamentos e dívidas", val: -1873.47,
  method: "Pix", type: "expense", icon: "🚗", rec: false, tags: [], currency: "BRL",
};
const installment = { ...base, debtLink: { debt_id: "debt-car", debt_name: "Financiamento do carro", role: "installment", installment_number: 13, installments_total: 48 } };

const settlementMovement = {
  id: "m1", kind: "settlement", label: "Abatimento de dívida", occurred_on: "2026-12-05",
  signed_amount: money("-50010.00"), amount: money("50010.00"), principal_amount: money("49403.17"), cost_amount: money("606.83"),
  account: { id: "acc-1", name: "Conta principal" }, reversed: false,
  debt: { id: "debt-car", name: "Financiamento do carro", status: "settled", product_type: "vehicle_loan" },
  description: "Quitação do Financiamento do carro",
};
const receivedMovement = {
  id: "m2", kind: "disbursement", label: "Empréstimo recebido", occurred_on: "2026-11-05",
  signed_amount: money("20000.00"), amount: money("20000.00"), principal_amount: money("20000.00"), cost_amount: null,
  account: { id: "acc-1", name: "Conta principal" }, reversed: false,
  debt: { id: "debt-b", name: "Empréstimo Banco B", status: "active", product_type: "personal_loan" },
  description: "Empréstimo Banco B",
};
const rowOf = (m) => debtMovementsToRows([m], {})[0];

const draw = (tx, props = {}) =>
  render(<TxRow tx={tx} isMobile={false} isSelected={false} onSelect={vi.fn()} coveringAnchor={null}
    dateLabel={{ top: "20 dez", sub: "dom" }} {...props} />);

const P21 = /não é (gasto|receita)/i;

describe("parte descontada do desconto em folha (K7-PAYROLL-BADGE)", () => {
  const offset = { ...base, id: "t9", desc: "Salário · parte descontada para Consignado INSS", val: 1873.47, type: "income",
    debtLink: { debt_id: "debt-inss", debt_name: "Consignado INSS", role: "payroll_offset", installment_number: 13, installments_total: 48 } };
  it("mostra “Desconto em folha · {dívida}” com o id do pacote, no computador e no celular", () => {
    for (const isMobile of [false, true]) {
      const { container, unmount } = draw(offset, { isMobile });
      const selo = container.querySelector('[data-spec="K7-PAYROLL-BADGE"]');
      expect(selo?.textContent).toBe("Desconto em folha · Consignado INSS");
      expect(container.querySelector('[data-spec="TX12"]')).toBeNull();
      unmount();
    }
  });
  it("o selo abre a dívida e o clique não abre a linha", () => {
    const onOpenDebt = vi.fn();
    const onSelect = vi.fn();
    const { container } = draw(offset, { onOpenDebt, onSelect });
    fireEvent.click(container.querySelector('[data-spec="K7-PAYROLL-BADGE"]'));
    expect(onOpenDebt).toHaveBeenCalledWith("debt-inss");
    expect(onSelect).not.toHaveBeenCalled();
  });
  it("a parcela da mesma dívida em folha mantém o selo de sempre", () => {
    const parcela = { ...installment, debtLink: { ...installment.debtLink, debt_id: "debt-inss", debt_name: "Consignado INSS" } };
    const { container } = draw(parcela);
    expect(container.querySelector('[data-spec="TX12"]')?.textContent).toBe("Consignado INSS · 13/48");
    expect(container.querySelector('[data-spec="K7-PAYROLL-BADGE"]')).toBeNull();
  });
});

describe("parcela com selo (TX12)", () => {
  it("mostra “Financiamento do carro · 13/48” com data-spec TX12, no computador e no celular", () => {
    for (const isMobile of [false, true]) {
      const { container, unmount } = draw(installment, { isMobile });
      const selo = container.querySelector('[data-spec="TX12"]');
      expect(selo?.textContent).toBe("Financiamento do carro · 13/48");
      unmount();
    }
  });

  it("o selo é link para a dívida e o clique não abre a linha", () => {
    const onOpenDebt = vi.fn();
    const onSelect = vi.fn();
    const { container } = draw(installment, { onOpenDebt, onSelect });
    fireEvent.click(container.querySelector('[data-spec="TX12"]'));
    expect(onOpenDebt).toHaveBeenCalledWith("debt-car");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("sem onOpenDebt o selo é só texto (nada de botão morto)", () => {
    const { container } = draw(installment);
    expect(container.querySelector('button[data-spec="TX12"]')).toBeNull();
  });

  it("dívida excluída (debtLink null): sem selo, linha como a de sempre", () => {
    const { container } = draw({ ...installment, debtLink: null });
    expect(container.querySelector('[data-spec="TX12"]')).toBeNull();
  });
});

describe("quitação (TX13, TX14, TX15)", () => {
  it("computador: etiqueta no lugar da categoria, selo “· quitada”, −R$ 50.010,00 e a divisão embaixo", () => {
    const { container } = draw(rowOf(settlementMovement), { onFilterByCategory: vi.fn() });
    expect(container.querySelector('[data-spec="TX14"]')?.textContent).toBe("Abatimento de dívida");
    expect(container.querySelector('[data-spec="TX13"]')?.textContent).toBe("Financiamento do carro · quitada");
    expect(container.textContent).toContain(`−R$${NB}50.010,00`);
    expect(container.querySelector('[data-spec="TX15"]')?.textContent).toBe(
      `R$${NB}49.403,17 abateu a dívida · R$${NB}606,83 juros (gasto)`,
    );
    // A categoria não é botão de filtro: o lugar dela é da etiqueta.
    expect(container.querySelector('[aria-label^="Filtrar por categoria"]')).toBeNull();
  });

  it("celular: a divisão é só do computador", () => {
    const { container } = draw(rowOf(settlementMovement), { isMobile: true });
    expect(container.querySelector('[data-spec="TX15"]')).toBeNull();
    expect(container.querySelector('[data-spec="TX14"]')?.textContent).toBe("Abatimento de dívida");
    expect(container.querySelector('[data-spec="TX13"]')).not.toBeNull();
  });

  it("a linha de baixo não abre com “ · ” (movimentação não tem método de pagamento)", () => {
    const { container } = draw(rowOf(settlementMovement));
    expect(container.textContent).toContain("Conta principal");
    expect(container.textContent).not.toMatch(/ · Conta principal/);
  });
});

describe("empréstimo recebido (TX16)", () => {
  it("+R$ 20.000,00 em verde, etiqueta “Empréstimo recebido” e nenhuma frase embaixo", () => {
    const { container } = draw(rowOf(receivedMovement));
    expect(container.textContent).toContain(`+R$${NB}20.000,00`);
    expect(container.querySelector('[data-spec="TX14"]')?.textContent).toBe("Empréstimo recebido");
    expect(container.querySelector('[data-spec="TX15"]')).toBeNull();
    const valor = [...container.querySelectorAll("div")].find((d) => d.textContent === `+R$${NB}20.000,00`);
    expect(valor.style.color).toBe("rgb(5, 150, 105)");
  });
});

describe("P21: nada de “não é gasto” / “não é receita” na linha", () => {
  it("nem na quitação, nem no empréstimo, nem na parcela", () => {
    for (const tx of [rowOf(settlementMovement), rowOf(receivedMovement), installment]) {
      for (const isMobile of [false, true]) {
        const { container, unmount } = draw(tx, { isMobile });
        expect(container.textContent).not.toMatch(P21);
        unmount();
      }
    }
  });
});

describe("mês sem dívida", () => {
  it("a linha comum não ganha selo, etiqueta nem divisão", () => {
    const { container } = draw(base);
    expect(container.querySelector("[data-spec]")).toBeNull();
    expect(container.textContent).toContain("Financiamentos e dívidas");
  });
});
