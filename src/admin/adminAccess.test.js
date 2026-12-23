import { describe, expect, it } from "vitest";
import { adminAccess } from "./adminAccess";

const lapsedTrial = {
  blocked_at: null,
  subscription: { status: "pending_payment", courtesy_plan: "pro", courtesy_until: "2026-11-30T14:15:22.297696" },
  access: { state: "suspended", reason: "payment_pending" },
};

describe("adminAccess", () => {
  it("shows a lapsed courtesy without payment as no access, with the end date", () => {
    expect(adminAccess(lapsedTrial)).toEqual({
      tone: "suspended",
      short: "Sem acesso",
      detail: "Sem acesso: cortesia vencida em 30/11/2026, aguardando pagamento. Entra, mas só vê a tela de pagamento.",
    });
  });

  it("names the payment problem when there was no courtesy", () => {
    const user = { subscription: { status: "past_due" }, access: { state: "suspended", reason: "past_due" } };
    expect(adminAccess(user).detail).toBe("Sem acesso: pagamento em atraso. Entra, mas só vê a tela de pagamento.");
  });

  it("shows a running courtesy as open until its end", () => {
    const user = { subscription: { courtesy_plan: "pro", courtesy_until: "2026-12-30T14:00:00" }, access: { state: "open", reason: "courtesy" } };
    expect(adminAccess(user)).toMatchObject({ tone: "open", short: "Liberado", detail: "Liberado (cortesia até 30/12/2026)" });
  });

  it("puts the admin block first", () => {
    const user = { ...lapsedTrial, blocked_at: "2026-12-01T10:00:00", access: { state: "blocked", reason: "admin_block" } };
    expect(adminAccess(user)).toMatchObject({ tone: "blocked", short: "Bloqueado" });
  });

  it("never claims access when the API did not say", () => {
    expect(adminAccess({ blocked_at: null, subscription: { status: "pending_payment" } })).toMatchObject({ tone: "unknown", short: "Não informado" });
  });

  it("does not guess when the API could not verify", () => {
    expect(adminAccess({ access: { state: "unknown", reason: "invalid_subscription" } })).toMatchObject({ tone: "unknown", short: "Não verificado" });
  });
});
