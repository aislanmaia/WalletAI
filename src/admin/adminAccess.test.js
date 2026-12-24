import { describe, expect, it } from "vitest";
import { adminAccess } from "./adminAccess";

const NOW = new Date("2026-12-23T12:00:00Z");
const lapsedTrial = {
  blocked_at: null,
  subscription: { status: "pending_payment", courtesy_plan: "pro", courtesy_until: "2026-11-30T14:15:22.297696" },
  access: { state: "suspended", reason: "payment_pending" },
};

describe("adminAccess", () => {
  it("shows a lapsed courtesy without payment as no access, with the end date", () => {
    expect(adminAccess(lapsedTrial, NOW)).toEqual({
      tone: "suspended",
      short: "Sem acesso",
      why: "cortesia vencida em 30/11/2026, aguardando pagamento. Entra, mas só vê a tela de pagamento.",
      detail: "Sem acesso: cortesia vencida em 30/11/2026, aguardando pagamento. Entra, mas só vê a tela de pagamento.",
    });
  });

  it("does not blame a courtesy without an end date or one still in the future", () => {
    const noDate = { ...lapsedTrial, subscription: { ...lapsedTrial.subscription, courtesy_until: null } };
    const future = { ...lapsedTrial, subscription: { ...lapsedTrial.subscription, courtesy_until: "2027-01-10T00:00:00" } };
    for (const user of [noDate, future]) {
      expect(adminAccess(user, NOW).why).toBe("aguardando pagamento. Entra, mas só vê a tela de pagamento.");
    }
  });

  it("names the payment problem when there was no courtesy", () => {
    const user = { subscription: { status: "past_due" }, access: { state: "suspended", reason: "past_due" } };
    expect(adminAccess(user, NOW).detail).toBe("Sem acesso: pagamento em atraso. Entra, mas só vê a tela de pagamento.");
  });

  it("shows a running courtesy as open until its end", () => {
    const user = { subscription: { courtesy_plan: "pro", courtesy_until: "2026-12-30T14:00:00" }, access: { state: "open", reason: "courtesy" } };
    expect(adminAccess(user, NOW)).toMatchObject({ tone: "open", short: "Liberado", why: "cortesia até 30/12/2026" });
  });

  it("puts the admin block first, with or without its date", () => {
    const user = { ...lapsedTrial, blocked_at: "2026-12-01T10:00:00", access: { state: "blocked", reason: "admin_block" } };
    expect(adminAccess(user, NOW)).toMatchObject({ tone: "blocked", short: "Bloqueado", why: "pelo admin em 01/12/2026" });
    expect(adminAccess({ access: { state: "blocked", reason: "admin_block" } }, NOW).why).toBe("pelo admin");
  });

  it("never claims access when the API did not say", () => {
    expect(adminAccess({ blocked_at: null, subscription: { status: "pending_payment" } }, NOW)).toMatchObject({ tone: "unknown", short: "Não informado", why: null });
  });

  it("does not guess when the API could not verify", () => {
    expect(adminAccess({ access: { state: "unknown", reason: "invalid_subscription" } }, NOW)).toMatchObject({ tone: "unknown", short: "Não verificado" });
  });
});
