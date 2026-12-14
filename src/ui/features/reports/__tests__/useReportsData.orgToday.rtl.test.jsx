/** @vitest-environment jsdom */
import React from "react";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * T22: o hook entrega ao adapter o hoje da ORGANIZAÇÃO (aparelho em UTC já em 10/12; organização ainda em 09/12).
 * O adapter corta o ritmo diário nesse dia (provado em reportsAdapter.orgToday); aqui se prova que o hook o PASSA.
 * Provedor de verdade, sem mock do hoje; o dublê é só a leitura do adapter.
 */
const fetchMock = vi.fn();
vi.mock("../../../data/reportsAdapter.js", async (importOriginal) => ({ ...(await importOriginal()), fetchReportsAnalytics: (...args) => fetchMock(...args) }));
vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));

import { useReportsData } from "../useReportsData.js";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { getOrganization } from "../../../../api/organizations";

const ORG = { id: "org-1", name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-09" };
const wrapper = ({ children }) => <ActiveOrganizationProvider organizationId="org-1" initialOrganization={ORG}>{children}</ActiveOrganizationProvider>;
const result = { monthlyData: [{ m: "dez", r: 1, g: 1 }], drift: { driftData: [], driftColors: {} }, compositionData: [] };

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-10T01:00:00Z")); fetchMock.mockResolvedValue(result); vi.mocked(getOrganization).mockResolvedValue(ORG); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

describe("useReportsData — o hoje que vai para o adapter", () => {
  it("lê com o dia da organização (2026-12-09), não com o do aparelho (2026-12-10)", async () => {
    const { result: hook } = renderHook(() => useReportsData({ organizationId: "org-1", periodo: "6m" }), { wrapper });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls.every(([, , today]) => today === "2026-12-09")).toBe(true);
    await waitFor(() => expect(hook.current.hasRealData).toBe(true));
  });
});
