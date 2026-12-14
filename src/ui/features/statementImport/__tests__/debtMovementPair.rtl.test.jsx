/** @vitest-environment jsdom */
// K7 bloco 3: o lançamento do banco pareado com uma movimentação de dívida diz quem o registrou, no lugar do "No Fincla"
// genérico (SPEC-consignado §4.4). Forma do BE: `fincla_match.kind = "debt_movement"`, `paired_debt_movement_id`,
// `paired_debt_name` (nulo sem nome).
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { FinclaMatchBox } from "../FinclaMatchBox.jsx";
import { StatusBadge } from "../SuggestedPairsStep.jsx";
import { normalizeStatementEntry } from "../../../../api/statementImports";

afterEach(cleanup);

const debtMatch = {
  kind: "debt_movement", transaction_id: null, transfer_id: null, description: "Empréstimo recebido", type: "debt_movement",
  value: 97375.1, currency: "BRL", date: "2026-11-30T00:00:00", day: "2026-11-30", status: null, paid_at: null, payment_method: null,
  category_name: null, tag_names: [], account_id: "acc-1", account_name: "Conta principal", from_account_name: null,
  to_account_name: null, differences: [], taken_by_entry_id: null, debt_movement_id: "mov-1",
};
const txMatch = { ...debtMatch, kind: "transaction", transaction_id: 7, type: "income", description: "Salário", status: "paid", paid_at: "2026-11-30T00:00:00", category_name: "Salário", debt_movement_id: null };
const entry = (over = {}) => ({
  id: "e1", date: "2026-11-30", bank_description: "CREDITO EMPRESTIMO", amount: 97375.1, currency: "BRL", answer: "pair", confirmed: true,
  fincla_match: debtMatch, paired_debt_movement_id: "mov-1", paired_debt_name: "Empréstimo pessoal", ...over,
});

describe("FinclaMatchBox com movimentação de dívida (K7-STMT-DEBT)", () => {
  it("diz “Já registrado pela dívida {nome}” no lugar de “No Fincla”", () => {
    const e = entry();
    const { container } = render(<FinclaMatchBox entry={e} match={e.fincla_match} accountName="Conta principal" />);
    const label = container.querySelector('[data-spec="K7-STMT-DEBT"]');
    expect(label.textContent).toBe("Já registrado pela dívida Empréstimo pessoal");
    expect(screen.queryByText(/No Fincla/)).toBeNull();
    expect(screen.queryByText("debt_movement")).toBeNull();
  });
  it("sem o nome da dívida: “Já registrado por uma dívida”", () => {
    const e = entry({ paired_debt_name: null });
    const { container } = render(<FinclaMatchBox entry={e} match={e.fincla_match} accountName="Conta principal" />);
    expect(container.querySelector('[data-spec="K7-STMT-DEBT"]').textContent).toBe("Já registrado por uma dívida");
  });
  it("não diz “Em aberto”: a situação paga/aberta é da transação, não da movimentação", () => {
    const e = entry();
    render(<FinclaMatchBox entry={e} match={e.fincla_match} accountName="Conta principal" />);
    expect(screen.queryByText("Em aberto")).toBeNull();
  });
  it("uma transação comum continua com “No Fincla” e sem o id do pacote", () => {
    const e = entry({ fincla_match: txMatch, paired_debt_movement_id: null, paired_debt_name: null });
    const { container } = render(<FinclaMatchBox entry={e} match={txMatch} accountName="Conta principal" />);
    expect(screen.getByText(/No Fincla/)).toBeTruthy();
    expect(container.querySelector('[data-spec="K7-STMT-DEBT"]')).toBeNull();
  });
});

describe("StatusBadge com movimentação de dívida (K7-STMT-DEBT)", () => {
  it("par confirmado: o selo diz quem registrou", () => {
    const { container } = render(<StatusBadge entry={entry()} />);
    expect(container.querySelector('[data-spec="K7-STMT-DEBT"]').textContent).toBe("Já registrado pela dívida Empréstimo pessoal");
    expect(screen.queryByText("Sim, já está no Fincla")).toBeNull();
  });
  it("sem o nome: “Já registrado por uma dívida”", () => {
    const { container } = render(<StatusBadge entry={entry({ paired_debt_name: null })} />);
    expect(container.querySelector('[data-spec="K7-STMT-DEBT"]').textContent).toBe("Já registrado por uma dívida");
  });
  it("par comum confirmado continua “Sim, já está no Fincla”; sugestão ainda não confirmada continua “Sugerido · falta confirmar”", () => {
    const common = entry({ fincla_match: txMatch, paired_debt_movement_id: null, paired_debt_name: null });
    const { container, rerender } = render(<StatusBadge entry={common} />);
    expect(container.textContent).toBe("Sim, já está no Fincla");
    rerender(<StatusBadge entry={entry({ confirmed: false })} />);
    expect(container.textContent).toBe("Sugerido · falta confirmar");
    expect(container.querySelector('[data-spec="K7-STMT-DEBT"]')).toBeNull();
  });
});

describe("normalizeStatementEntry (K4)", () => {
  const wire = { id: "e1", position: 0, date: "2026-11-30", bank_description: "X", amount: { amount: "97375.10", currency: "BRL" }, classification: "suggested", answer: "pair" };
  it("repassa paired_debt_movement_id e paired_debt_name; ausentes viram null", () => {
    expect(normalizeStatementEntry({ ...wire, paired_debt_movement_id: "mov-1", paired_debt_name: "Empréstimo pessoal" })).toMatchObject({ paired_debt_movement_id: "mov-1", paired_debt_name: "Empréstimo pessoal" });
    expect(normalizeStatementEntry(wire)).toMatchObject({ paired_debt_movement_id: null, paired_debt_name: null, suggested_debt_movement_id: null });
  });
});
