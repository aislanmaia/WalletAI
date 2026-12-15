import { describe, expect, it } from "vitest";
import { linkErrorText } from "../debtLinkCopy.js";

const refusal = (reason) => ({ response: { status: 422, data: { detail: { error: "DEBT_LINK_REFUSED", params: { reason } } } } });

describe("recusas novas do vínculo", () => {
  it.each([
    ["transaction_without_account", "a transação não tem conta. Escolha a conta dela em Transações e tente de novo."],
    ["goal_contribution", "essa transação está guardada numa meta. Desfaça o aporte na meta e tente de novo."],
    ["transaction_in_use", "essa transação está sendo usada em outro lugar do Fincla."],
  ])("%s", (reason, text) => {
    expect(linkErrorText(refusal(reason))).toBe(`Não deu para vincular: ${text}`);
  });
});
