// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { dismissTimezoneQuestion, isTimezoneQuestionDismissed, timezoneQuestionDismissedKey } from "../dismissedFlag.js";
import { evaluateTimezoneQuestion } from "../timezoneQuestionRule.js";

const T22 = new Date("2026-12-13T01:00:00Z");
const org = (over = {}) => ({ id: "org-1", timezone: "America/Sao_Paulo", timezone_confirmed: false, today: "2026-12-12", ...over });
const base = (over = {}) => ({
  sessionReady: true, onboardingRequired: false, isClientView: false, role: "owner", userId: "u1", organizationId: "org-1",
  organization: org(), deviceZone: "America/New_York", pathname: "/dashboard", dismissed: false, otherDialogOpen: false, now: T22, ...over,
});
const reason = (over) => evaluateTimezoneQuestion(base(over));

// F-Q1: mostra sse todas as condições; a razão diz qual falhou.
describe("evaluateTimezoneQuestion (F-Q1)", () => {
  it("owner on a New York device, organization SP unconfirmed: shows", () => {
    expect(reason()).toEqual({ show: true, reason: "show" });
  });
  it("Fortaleza device with an SP organization: hidden (equivalent zones, F-Z5)", () => {
    expect(reason({ deviceZone: "America/Fortaleza" })).toEqual({ show: false, reason: "equivalent" });
  });
  it("same zone id: hidden", () => {
    expect(reason({ deviceZone: "America/Sao_Paulo" }).reason).toBe("equivalent");
  });
  it.each(["member", "consultant", null])("role %s never sees it", (role) => {
    expect(reason({ role })).toEqual({ show: false, reason: "not-owner" });
  });
  it("a client organization (consultant view) never asks, even with owner role in the data", () => {
    expect(reason({ isClientView: true, role: "owner" })).toEqual({ show: false, reason: "client" });
  });
  it("already confirmed: hidden", () => {
    expect(reason({ organization: org({ timezone_confirmed: true }) })).toEqual({ show: false, reason: "confirmed" });
  });
  it("old contract without the flag: hidden (absence is not false)", () => {
    expect(reason({ organization: org({ timezone_confirmed: undefined }) }).show).toBe(false);
  });
  it.each(["/checkout", "/checkout/payment", "/oauth/consent", "/onboarding", "/login"])("blocked route %s", (pathname) => {
    expect(reason({ pathname })).toEqual({ show: false, reason: "route" });
  });
  it("dismissed flag set: hidden", () => {
    expect(reason({ dismissed: true })).toEqual({ show: false, reason: "dismissed" });
  });
  it("no organization loaded yet (or one for another id): waits", () => {
    expect(reason({ organization: null })).toEqual({ show: false, reason: "waiting-organization" });
    expect(reason({ organization: org({ id: "org-2" }) })).toEqual({ show: false, reason: "waiting-organization" });
  });
  it("session not ready or onboarding pending: hidden", () => {
    expect(reason({ sessionReady: false }).reason).toBe("session");
    expect(reason({ onboardingRequired: true }).reason).toBe("onboarding");
  });
  it("device zone unknown or invalid: hidden", () => {
    expect(reason({ deviceZone: null }).reason).toBe("no-device-zone");
    expect(reason({ deviceZone: "Mars/Olympus" }).reason).toBe("no-device-zone");
  });
  it("another sheet or dialog open (the passkey offer goes first): waits", () => {
    expect(reason({ otherDialogOpen: true })).toEqual({ show: false, reason: "other-dialog" });
  });
});

// F-Q3/F-Q4: a bandeira é por usuário E organização, neste aparelho.
describe("dismissed flag (F-Q3, F-Q4)", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => window.localStorage.clear());
  it("uses the key fincla_tz_question_dismissed:{userId}:{orgId}", () => {
    expect(timezoneQuestionDismissedKey("u1", "org-1")).toBe("fincla_tz_question_dismissed:u1:org-1");
  });
  it("is per organization and per user", () => {
    dismissTimezoneQuestion("u1", "org-1");
    expect(isTimezoneQuestionDismissed("u1", "org-1")).toBe(true);
    expect(isTimezoneQuestionDismissed("u1", "org-2")).toBe(false);
    expect(isTimezoneQuestionDismissed("u2", "org-1")).toBe(false);
  });
  it("without ids it neither reads nor writes", () => {
    dismissTimezoneQuestion(null, "org-1");
    expect(window.localStorage.length).toBe(0);
    expect(isTimezoneQuestionDismissed(null, "org-1")).toBe(false);
  });
});
