// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O: o ritmo do mês e a linha "hoje" do gráfico contam a partir do hoje da ORGANIZAÇÃO (SPEC-telas §3.6),
 * nunca do dia do aparelho. Aparelho em Tóquio no instante T22: lá já é 13/12, na organização (Brasília) ainda é 12/12.
 */
vi.mock("../../../../api/budgets", () => ({ previewTransactionImpact: vi.fn() }));
vi.mock("../../../../api/analytics", () => ({ getSpendingByDay: vi.fn(() => Promise.resolve({ points: [] })) }));
vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn(), updateOrganizationTimezone: vi.fn(), confirmOrganizationTimezone: vi.fn() }));

import { getSpendingByDay } from "../../../../api/analytics";
import { previewTransactionImpact } from "../../../../api/budgets";
import { getOrganization } from "../../../../api/organizations";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { T22 } from "../../../time/__tests__/instants.js";
import { useNovaTransacaoFinancialImpact } from "../useNovaTransacaoFinancialImpact.js";

const ORG = { id: "org", name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12" };
const PREVIEW = {
  category: { spent_after: "120", spent_before: "60", budget_amount: null, usage_percent_after: null, remaining_after: null, tag_name: "Mercado" },
  budgets_summary: { total_remaining_after: "0" },
  month_projection: null,
};
const props = { open: true, organizationId: "org", dataMode: "live", novaRecorrencia: false, recorre: false, impactPanelOpen: true,
  txDateYmd: "2026-12-12", categoryTagId: "t", tipo: "despesa", valorNum: 60, method: "pix", modalidade: "avista", parcelas: 1, cartao: "", accountId: null };

const withOrg = (initialOrganization) => ({ children }) => (
  <ActiveOrganizationProvider organizationId="org" initialOrganization={initialOrganization}>{children}</ActiveOrganizationProvider>
);

let previousTz;
beforeEach(() => {
  previousTz = process.env.TZ;
  process.env.TZ = "Asia/Tokyo"; // o aparelho já está em 13/12
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T22);
  vi.mocked(previewTransactionImpact).mockResolvedValue(PREVIEW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  if (previousTz === undefined) delete process.env.TZ; else process.env.TZ = previousTz;
  vi.clearAllMocks();
});

describe("useNovaTransacaoFinancialImpact — hoje da organização", () => {
  it("T22 com o aparelho à frente: a linha 'hoje' e o ritmo usam o dia da organização (12/12)", async () => {
    vi.mocked(getOrganization).mockResolvedValue(ORG);
    const { result } = renderHook(() => useNovaTransacaoFinancialImpact(props), { wrapper: withOrg(ORG) });
    await waitFor(() => expect(result.current.categoryProjectionMeta).not.toBeNull());
    expect(result.current.orgTodayStatus).toBe("ready");
    expect(result.current.refLineDay).toBe(12);
    // 120 gastos em 12 dias corridos do mês × 31 dias = 310 (com o dia do aparelho, 13, daria ~286).
    expect(result.current.categoryProjectionMeta.projectedEom).toBeCloseTo(310, 5);
    expect(getSpendingByDay).toBeDefined();
  });

  it("sem o hoje da organização (carregando): nada de linha nem de projeção, e o status diz carregando", async () => {
    vi.mocked(getOrganization).mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useNovaTransacaoFinancialImpact(props), { wrapper: withOrg(null) });
    await waitFor(() => expect(previewTransactionImpact).toHaveBeenCalled());
    await waitFor(() => expect(result.current.preview).not.toBeNull());
    expect(result.current.refLineDay).toBeNull();
    expect(result.current.categoryProjectionMeta).toBeNull();
    expect(result.current.orgTodayStatus).toBe("loading");
  });

  it("leitura da organização falhou: status de erro, sem projeção", async () => {
    vi.mocked(getOrganization).mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useNovaTransacaoFinancialImpact(props), { wrapper: withOrg(null) });
    await waitFor(() => expect(result.current.orgTodayStatus).toBe("error"));
    await waitFor(() => expect(result.current.preview).not.toBeNull());
    expect(result.current.refLineDay).toBeNull();
    expect(result.current.categoryProjectionMeta).toBeNull();
  });
});
