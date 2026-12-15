// @vitest-environment jsdom
// O "hoje" dos hooks de Cartões (SPEC-telas §3.6 linhas O, F-H1/F-H2): vem de quem chama (o da organização); sem ele o
// hook fica em Carregando e NÃO pede nada: nunca o dia do aparelho.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { clearRequestMemory } from "../requestKey.js";
import { installHttp, ok, card, invoiceWire } from "./httpDouble.js";
import { T22 } from "../../../../../time/__tests__/instants.js";

import { useCardAlerts } from "../useCardAlerts.js";
import { useCardInvoice } from "../useCardInvoice.js";
import { useInvoiceHistory } from "../useInvoiceHistory.js";

let http;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(T22); });
afterEach(() => { http?.uninstall(); vi.useRealTimers(); });
const principal = card();

describe("without the organization's day", () => {
  it("useCardInvoice: loading, no request, no invoice", () => {
    http = installHttp([{ match: /./, reply: () => ok(invoiceWire()) }]);
    const { result } = renderHook(() => useCardInvoice({ organizationId: "o1", card: principal, current: true }));
    expect(result.current).toMatchObject({ status: "loading", invoice: null });
    expect(http.calls).toHaveLength(0);
  });
  it("useInvoiceHistory: loading, no request, no list", () => {
    http = installHttp([{ match: /./, reply: () => ok({ monthly_data: [] }) }]);
    const { result } = renderHook(() => useInvoiceHistory({ organizationId: "o1", card: principal }));
    expect(result.current).toMatchObject({ status: "loading", invoices: [] });
    expect(http.calls).toHaveLength(0);
  });
  it("useCardAlerts: loading, no request, no alerts", () => {
    http = installHttp([{ match: /./, reply: () => ok({}) }]);
    const { result } = renderHook(() => useCardAlerts({ organizationId: "o1", cards: [principal] }));
    expect(result.current).toMatchObject({ status: "loading", alerts: [], isEmpty: false });
    expect(http.calls).toHaveLength(0);
  });
});

describe("the organization's day decides the situation (device already on 13/12 UTC; organization still on 12/12)", () => {
  const closesOn12 = () => invoiceWire({ month: "2026-12", closing_date: "2026-12-12", due_date: "2026-12-20" });
  it("an invoice closing on 12/12 is still open on the organization's 12/12 morning and closed on 13/12", async () => {
    http = installHttp([{ match: /\/invoices\/current$/, reply: () => ok(closesOn12()) }]);
    const before = renderHook(() => useCardInvoice({ organizationId: "o1", card: principal, current: true, today: "2026-12-11" }));
    await waitFor(() => expect(before.result.current.status).toBe("ready"));
    expect(before.result.current.invoice.status).toBe("open");
    clearRequestMemory();
    const on = renderHook(() => useCardInvoice({ organizationId: "o1", card: principal, current: true, today: "2026-12-12" }));
    await waitFor(() => expect(on.result.current.status).toBe("ready"));
    expect(on.result.current.invoice.status).toBe("closed");
  });
});
