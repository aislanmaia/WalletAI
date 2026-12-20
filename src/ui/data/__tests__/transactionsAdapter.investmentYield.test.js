import { describe, expect, it } from "vitest";
import { mapApiTransactionToUi } from "../transactionsAdapter.js";

/* R-V9: o adaptador só repassa `investment_yield`; quem decide o que ele significa é o servidor. */
const base = { id: 7, type: "income", description: "Rendimento", value: 96.15, value_currency: "BRL", status: "paid", payment_method: "pix", tags: {} };

describe("mapApiTransactionToUi: investment_yield (B7)", () => {
  it("leva a oferta do servidor sem mexer", () => {
    const y = { status: "candidate", review_id: null, institution_name: "Nubank", author_label: null };
    expect(mapApiTransactionToUi({ ...base, investment_yield: y }).investmentYield).toEqual(y);
  });
  it("ausente ou null vira null, nunca undefined", () => {
    expect(mapApiTransactionToUi(base).investmentYield).toBeNull();
    expect(mapApiTransactionToUi({ ...base, investment_yield: null }).investmentYield).toBeNull();
  });
});
