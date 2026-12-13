import { describe, expect, it, vi } from "vitest";

import {
  ONBOARDING_TIMEZONE_NOTICE,
  initialOnboardingZone,
  pickTimezoneAction,
  saveOnboardingTimezone,
} from "../onboardingTimezone.js";

// F-K1: fuso inicial do cadastro = aparelho; sem aparelho, America/Sao_Paulo.
describe("initialOnboardingZone (F-K1)", () => {
  it("uses the device zone when it is a valid id", () => {
    expect(initialOnboardingZone("America/New_York")).toBe("America/New_York");
  });
  it("falls back to America/Sao_Paulo without a device zone", () => {
    expect(initialOnboardingZone(null)).toBe("America/Sao_Paulo");
    expect(initialOnboardingZone(undefined)).toBe("America/Sao_Paulo");
  });
  it("never accepts an offset or garbage as the device zone (F-Z8)", () => {
    expect(initialOnboardingZone("-03:00")).toBe("America/Sao_Paulo");
    expect(initialOnboardingZone("Mars/Olympus")).toBe("America/Sao_Paulo");
  });
});

// F-K2: confirmar se igual, trocar (PATCH) se diferente.
describe("pickTimezoneAction (F-K2)", () => {
  it("confirms when the chosen zone is the organization's", () => {
    expect(pickTimezoneAction({ chosen: "America/Sao_Paulo", organizationTimezone: "America/Sao_Paulo" })).toBe("confirm");
  });
  it("changes when they differ (reused organization SP, chosen NY)", () => {
    expect(pickTimezoneAction({ chosen: "America/New_York", organizationTimezone: "America/Sao_Paulo" })).toBe("change");
  });
  it("changes when the organization timezone is unknown (never assumes it matches)", () => {
    expect(pickTimezoneAction({ chosen: "America/Sao_Paulo", organizationTimezone: undefined })).toBe("change");
  });
});

const org = (timezone) => ({ id: "org-1", timezone, timezone_confirmed: false });
const conflict = () => Object.assign(new Error("409"), { response: { status: 409 } });

function deps(overrides = {}) {
  return {
    confirm: vi.fn(async (_id, timezone) => ({ ...org(timezone), timezone_confirmed: true })),
    change: vi.fn(async (_id, timezone) => ({ ...org(timezone), timezone_confirmed: true })),
    reload: vi.fn(async () => org("America/New_York")),
    ...overrides,
  };
}

describe("saveOnboardingTimezone (F-K2)", () => {
  it("confirms with the chosen zone when unchanged and never patches", async () => {
    const d = deps();
    const result = await saveOnboardingTimezone({ organization: org("America/Sao_Paulo"), chosen: "America/Sao_Paulo", ...d });
    expect(result).toMatchObject({ ok: true, action: "confirm" });
    expect(d.confirm).toHaveBeenCalledWith("org-1", "America/Sao_Paulo");
    expect(d.change).not.toHaveBeenCalled();
  });

  it("patches when the chosen zone differs from the reused organization's", async () => {
    const d = deps();
    const result = await saveOnboardingTimezone({ organization: org("America/Sao_Paulo"), chosen: "America/New_York", ...d });
    expect(result).toMatchObject({ ok: true, action: "change" });
    expect(d.change).toHaveBeenCalledWith("org-1", "America/New_York");
    expect(d.confirm).not.toHaveBeenCalled();
  });

  it("on a 409 from confirm re-reads the organization and patches with the chosen zone", async () => {
    const order = [];
    const d = deps({
      confirm: vi.fn(async () => { order.push("confirm"); throw conflict(); }),
      reload: vi.fn(async () => { order.push("reload"); return org("America/Manaus"); }),
      change: vi.fn(async (_id, tz) => { order.push("change"); return org(tz); }),
    });
    const result = await saveOnboardingTimezone({ organization: org("America/Sao_Paulo"), chosen: "America/Sao_Paulo", ...d });
    expect(order).toEqual(["confirm", "reload", "change"]);
    expect(d.change).toHaveBeenCalledWith("org-1", "America/Sao_Paulo");
    expect(result).toMatchObject({ ok: true, action: "change" });
  });

  it("after a 409, a re-read organization already on the chosen zone stops: success, no PATCH", async () => {
    const reread = { ...org("America/Sao_Paulo"), timezone_confirmed: true };
    const d = deps({ confirm: vi.fn(async () => { throw conflict(); }), reload: vi.fn(async () => reread) });
    const result = await saveOnboardingTimezone({ organization: org("America/Sao_Paulo"), chosen: "America/Sao_Paulo", ...d });
    expect(d.change).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, organization: reread });
  });

  it("after a 409, a re-read organization on another zone is patched to the chosen one", async () => {
    const d = deps({ confirm: vi.fn(async () => { throw conflict(); }), reload: vi.fn(async () => org("America/Manaus")) });
    const result = await saveOnboardingTimezone({ organization: org("America/Sao_Paulo"), chosen: "America/Sao_Paulo", ...d });
    expect(d.change).toHaveBeenCalledWith("org-1", "America/Sao_Paulo");
    expect(result).toMatchObject({ ok: true, action: "change" });
  });

  it("turns any failure into the exact notice and does not throw", async () => {
    const d = deps({ change: vi.fn(async () => { throw new Error("network"); }) });
    const result = await saveOnboardingTimezone({ organization: org("America/Sao_Paulo"), chosen: "America/New_York", ...d });
    expect(result).toEqual({ ok: false, notice: "Não foi possível salvar o fuso horário. Confira em Perfil › Organização." });
    expect(ONBOARDING_TIMEZONE_NOTICE).toBe(result.notice);
  });

  it("a 409 whose retry also fails is the notice, not a crash", async () => {
    const d = deps({ confirm: vi.fn(async () => { throw conflict(); }), change: vi.fn(async () => { throw new Error("500"); }) });
    const result = await saveOnboardingTimezone({ organization: org("America/Sao_Paulo"), chosen: "America/Sao_Paulo", ...d });
    expect(result.ok).toBe(false);
  });

  it("without an organization id there is nothing to save: the notice", async () => {
    const d = deps();
    const result = await saveOnboardingTimezone({ organization: null, chosen: "America/Sao_Paulo", ...d });
    expect(result.ok).toBe(false);
    expect(d.confirm).not.toHaveBeenCalled();
  });
});
