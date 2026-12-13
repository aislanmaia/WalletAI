// @vitest-environment jsdom
// Dia do pagamento e "hoje do usuário" no adaptador (SPEC-telas §3.6 linhas "paid" e "U", F-L1, F-L5):
// `paid_on` lido e enviado como dia civil (nunca instante); o dia de hoje entra por parâmetro, nunca do aparelho.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildCreateTransactionPayload,
  defaultTransactionDateIso,
  initialNovaTransacaoDateYmd,
  mapApiTransactionToUi,
  readStoredNovaTransacaoDate,
  transactionDateIsoFromYmd,
  writeStoredNovaTransacaoDate,
} from "../transactionsAdapter.js";
import { T22 } from "../../time/__tests__/instants.js";

const base = { organizationId: "org-1", tipo: "despesa", description: "x", value: 10, paymentMethodKey: "pix", categoryTagId: 1, dateIso: "2026-12-12T12:00:00" };
const apiTx = (over = {}) => ({ id: 1, description: "Luz", type: "expense", value: 50, payment_method: "pix", date: "2026-12-20T12:00:00", status: "confirmed", paid_on: null, tags: {}, ...over });

describe("reading paid_on", () => {
  it("maps paidOn from the response day (status paid)", () => {
    expect(mapApiTransactionToUi(apiTx({ status: "paid", paid_on: "2026-12-12" })).paidOn).toBe("2026-12-12");
  });
  it("is null when not paid", () => {
    expect(mapApiTransactionToUi(apiTx()).paidOn).toBeNull();
  });
  it("never falls back to the legacy instant", () => {
    const legacy = mapApiTransactionToUi(apiTx({ status: "paid", ["paid" + "_at"]: "2026-12-13T01:00:00Z" }));
    expect(legacy.paidOn).toBeNull();
  });
});

describe("writing paid_on (F-L5)", () => {
  it("sends the chosen civil day, as typed, never an instant", () => {
    const p = buildCreateTransactionPayload({ ...base, accountId: "acc-1", paidOn: "2026-12-13" });
    expect(p.paid_on).toBe("2026-12-13");
    expect(p).not.toHaveProperty("paid" + "_at");
  });
  it("omits it when pending", () => {
    expect(buildCreateTransactionPayload({ ...base, accountId: "acc-1", paidOn: null })).not.toHaveProperty("paid_on");
  });
});

describe("the suggested day comes from the caller (user today), never from the device", () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(T22); });
  afterEach(() => vi.useRealTimers());

  it("initial day = user today passed in (Tokyo member at T22: 13/12), whatever the device clock says", () => {
    expect(initialNovaTransacaoDateYmd("org-1", null, "2026-12-13")).toBe("2026-12-13");
  });
  it("no today yet: no day invented", () => {
    expect(initialNovaTransacaoDateYmd("org-1", null, null)).toBeNull();
  });
  it("the remembered day is valid only on the user day it was saved (savedOn)", () => {
    writeStoredNovaTransacaoDate("org-1", "2026-12-05", "2026-12-12");
    expect(readStoredNovaTransacaoDate("org-1", "2026-12-12")).toBe("2026-12-05");
    expect(readStoredNovaTransacaoDate("org-1", "2026-12-13")).toBeNull();
  });
  it("a remembered day is not read without today", () => {
    writeStoredNovaTransacaoDate("org-1", "2026-12-05", "2026-12-12");
    expect(readStoredNovaTransacaoDate("org-1", null)).toBeNull();
  });
  it("default ISO and from-ymd fallbacks use the given today (noon), none without it", () => {
    expect(defaultTransactionDateIso("2026-12-13")).toBe("2026-12-13T12:00:00");
    expect(defaultTransactionDateIso(null)).toBeNull();
    expect(transactionDateIsoFromYmd("2026-12-05", "2026-12-13")).toBe("2026-12-05T12:00:00");
    expect(transactionDateIsoFromYmd(null, "2026-12-13")).toBe("2026-12-13T12:00:00");
    expect(transactionDateIsoFromYmd("", null)).toBeNull();
  });
});
