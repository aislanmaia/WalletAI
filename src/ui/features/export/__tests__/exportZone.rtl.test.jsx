/** @vitest-environment jsdom */
// Fuso e dia do arquivo exportado (SPEC-telas §3.6): o fuso enviado é o da ORGANIZAÇÃO (nunca o do aparelho) e o nome
// do arquivo leva o hoje do USUÁRIO (F-H3), quando o servidor não manda nome.
import React from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const exportMock = vi.fn();
vi.mock("../../../../api/transactions", () => ({ exportTransactions: (...args) => exportMock(...args) }));
const saveBlobMock = vi.fn();
vi.mock("../saveBlob.js", () => ({ saveBlob: (...args) => saveBlobMock(...args) }));
vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));

import { getOrganization } from "../../../../api/organizations";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { T22 } from "../../../time/__tests__/instants.js";
import { ExportPanel } from "../ExportPanel.jsx";
import { exportTimezone } from "../exportRequest.js";

const SUMMARY = { total_transactions: 1, total_income: 1, total_expenses: 0, total_refunds: 0, balance: 1, currency: "BRL", unsettled_count: 0, consolidation: { target_currency: "BRL", rates: [], unavailable: null }, result_by_currency: [{ currency: "BRL", total_transactions: 1, total_income: 1, total_expenses: 0, total_refunds: 0, balance: 1 }] };
const org = (over = {}) => ({ id: "org-1", name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12", ...over });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T22);
  vi.mocked(getOrganization).mockResolvedValue(org());
  exportMock.mockResolvedValue({ blob: new Blob(["x"]), fileName: null });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); vi.restoreAllMocks(); });

function renderPanel(user = { timezone: null }) {
  render(
    <ActiveOrganizationProvider organizationId="org-1" initialOrganization={org()} user={user}>
      <ExportPanel title="Transações" filePrefix="transacoes" filtersText={[]} filterParams={{ organization_id: "org-1" }} count={1} summary={SUMMARY} onClose={() => {}} />
    </ActiveOrganizationProvider>,
  );
  return screen.getByRole("dialog", { name: "Exportar" });
}
const waitOrg = async () => { await vi.waitFor(() => expect(getOrganization).toHaveBeenCalled()); await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };

describe("export zone and file day", () => {
  it("sends the organization's zone even when the device is somewhere else", async () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: "Asia/Tokyo" });
    const panel = renderPanel();
    await waitOrg();
    await vi.waitFor(() => expect(within(panel).getByRole("button", { name: "Exportar PDF" })).toBeEnabled());
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(within(panel).getByRole("button", { name: "Exportar PDF" }));
    await waitFor(() => expect(exportMock).toHaveBeenCalled());
    expect(exportMock.mock.calls[0][0].timezone).toBe("America/Sao_Paulo");
  });
  it("names the file with the user's day: a Tokyo member at T22 gets 13/12", async () => {
    const panel = renderPanel({ timezone: "Asia/Tokyo" });
    await waitOrg();
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(within(panel).getByRole("button", { name: "Exportar PDF" }));
    await waitFor(() => expect(saveBlobMock).toHaveBeenCalledWith(expect.any(Blob), "transacoes-2026-12-13.pdf"));
  });
  it("a member without a zone of their own gets the organization's day (12/12)", async () => {
    const panel = renderPanel({ timezone: null });
    await waitOrg();
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(within(panel).getByRole("button", { name: "Exportar PDF" }));
    await waitFor(() => expect(saveBlobMock).toHaveBeenCalledWith(expect.any(Blob), "transacoes-2026-12-12.pdf"));
  });
});

describe("exportTimezone", () => {
  it("passes a valid organization zone through and sends nothing when it is unknown (never the device's)", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: "Asia/Tokyo" });
    expect(exportTimezone("America/New_York")).toBe("America/New_York");
    expect(exportTimezone(null)).toBeUndefined();
    expect(exportTimezone("not/azone")).toBeUndefined();
  });
});
