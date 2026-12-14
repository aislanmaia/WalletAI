// @vitest-environment jsdom
// F-H1/F-H4: o prazo derivado (curto/médio/longo) de uma meta conta do hoje da ORGANIZAÇÃO dona dela; o consultor passa o dia
// do CLIENTE. Sem o dia, nada é lido (e nunca o relógio do aparelho entra no lugar).
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../api/organizations", () => ({ getOrganization: vi.fn() }));
vi.mock("../../../data/goalsAdapter.js", async (orig) => ({ ...(await orig()), listGoalsForUi: vi.fn() }));

import { getOrganization } from "../../../../api/organizations";
import { listGoalsForUi } from "../../../data/goalsAdapter.js";
import { ActiveOrganizationProvider } from "../../../time/ActiveOrganizationProvider.jsx";
import { useGoalsData } from "../useGoalsData.js";

const ORG = (today) => ({ id: "org-1", name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today });
const goal = { id: "g1", name: "Reserva", target_amount: 1000, current_amount: 0, deadline: "2027-03-31", status: "active", progress: 0 };
const wrapper = (org) => ({ children }) => <ActiveOrganizationProvider organizationId="org-1" initialOrganization={org}>{children}</ActiveOrganizationProvider>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2030-01-01T12:00:00Z")); // o aparelho, anos adiante: o prazo derivado dele seria "short" demais
  vi.mocked(getOrganization).mockResolvedValue(ORG("2026-12-12"));
  vi.mocked(listGoalsForUi).mockResolvedValue([goal]);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

describe("useGoalsData: o prazo conta do dia da organização", () => {
  it("meta com prazo em 31/03/2027 e a organização em 12/12/2026: curto prazo (4 meses), não 'sem prazo'", async () => {
    const { result } = renderHook(() => useGoalsData({ organizationId: "org-1" }), { wrapper: wrapper(ORG("2026-12-12")) });
    await waitFor(() => expect(result.current.goals).toHaveLength(1));
    expect(result.current.goals[0].term).toBe("short");
  });
  it("o consultor passa o dia do CLIENTE: o da organização ativa dele não vale", async () => {
    const { result } = renderHook(() => useGoalsData({ organizationId: "client-org", today: "2023-01-10" }), { wrapper: wrapper(ORG("2026-12-12")) });
    await waitFor(() => expect(result.current.goals).toHaveLength(1));
    expect(result.current.goals[0].term).toBe("long"); // 2023-01 → 2027-03: mais de 3 anos
  });
  it("sem o dia da organização nenhuma meta é lida", async () => {
    vi.mocked(getOrganization).mockReturnValue(new Promise(() => {}));
    renderHook(() => useGoalsData({ organizationId: "org-1" }), { wrapper: wrapper(null) });
    await act(async () => { await Promise.resolve(); });
    expect(listGoalsForUi).not.toHaveBeenCalled();
  });
});
