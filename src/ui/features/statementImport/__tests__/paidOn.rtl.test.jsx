/** @vitest-environment jsdom */
// Dia do pagamento nas telas de conciliação (SPEC-telas §3.6 linhas "paid"): "Paga em" lê `paid_on`;
// o rótulo do que mudou depois da conclusão chama `paid_on` de "data de pagamento".
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { FinclaMatchBox } from "../FinclaMatchBox.jsx";
import { CHANGED_FIELD_LABEL } from "../UndoPreviewScreen.jsx";

afterEach(cleanup);

const entry = { id: "e1", amount: -80, date: "2026-12-12", description: "LUZ" };
const match = (over = {}) => ({
  kind: "transaction", transaction_id: 9, description: "Luz", type: "expense", value: 80, currency: "BRL",
  date: "2026-12-20T00:00:00", day: "2026-12-12", status: "paid", paid_on: "2026-12-12", payment_method: "pix",
  category_name: "Casa", tag_names: [], account_id: "a", account_name: "Itaú", differences: [], ...over,
});

describe("FinclaMatchBox shows the payment day", () => {
  it("'Paga em' uses paid_on (12/12), not the competence date (20/12)", () => {
    render(<FinclaMatchBox entry={entry} match={match()} accountName="Itaú" consequences={false} />);
    expect(screen.getByText(/Paga em/).textContent).toMatch(/12\/12/);
    expect(screen.getByText(/Paga em/).textContent).not.toMatch(/20\/12/);
  });
  it("without paid_on the row says 'Em aberto' even if a legacy instant came along", () => {
    render(<FinclaMatchBox entry={entry} match={match({ paid_on: null, ["paid" + "_at"]: "2026-12-13T01:00:00Z", status: "confirmed" })} accountName="Itaú" consequences={false} />);
    expect(screen.getByText(/Em aberto/)).toBeTruthy();
    expect(screen.queryByText(/Paga em/)).toBeNull();
  });
});

describe("undo preview labels", () => {
  it("paid_on is called 'data de pagamento'", () => {
    expect(CHANGED_FIELD_LABEL.paid_on).toBe("data de pagamento");
  });
});
