import { describe, expect, it } from "vitest";
import { availableLimitOrNull, mapCreditCardToModalPickerRow, mapCreditCardToUi } from "../creditCardsAdapter.js";

/** Cartão cru da API (dinheiro já desembrulhado em número por `unwrapMoney`). */
const raw = (over = {}) => ({
  id: 7, public_id: "p7", brand: "Visa", last4: "1111", due_day: 10, closing_day: 3,
  description: "Nubank", currency: "BRL", credit_limit: null, used_limit: 450, available_limit: null, ...over,
});

describe("limite não informado nunca vira R$ 0,00", () => {
  it.each([null, undefined, 0])("sem limite (%s): disponível é nulo", (credit_limit) => {
    expect(availableLimitOrNull(raw({ credit_limit }))).toBeNull();
  });

  it("com limite: usa o disponível do servidor, mesmo quando é zero (limite esgotado)", () => {
    expect(availableLimitOrNull(raw({ credit_limit: 3000, available_limit: 1200 }))).toBe(1200);
    expect(availableLimitOrNull(raw({ credit_limit: 3000, available_limit: 0 }))).toBe(0);
  });

  it("com limite e sem disponível do servidor: limite menos usado, sem passar de zero", () => {
    expect(availableLimitOrNull(raw({ credit_limit: 3000, used_limit: 450 }))).toBe(2550);
    expect(availableLimitOrNull(raw({ credit_limit: 300, used_limit: 450 }))).toBe(0);
  });

  it("cartão da tela (adapter): limite e disponível nulos sem limite", () => {
    const ui = mapCreditCardToUi({ card: raw() });
    expect(ui.limite).toBeNull();
    expect(ui.disponivel).toBeNull();
  });

  it("seletor da Nova transação: disp nulo sem limite, número com limite", () => {
    expect(mapCreditCardToModalPickerRow(raw()).disp).toBeNull();
    expect(mapCreditCardToModalPickerRow(raw({ credit_limit: 3000, available_limit: 2550 })).disp).toBe(2550);
  });
});
