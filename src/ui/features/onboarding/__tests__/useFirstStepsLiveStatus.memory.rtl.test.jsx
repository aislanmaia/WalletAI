// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listBudgets } from "../../../../api/budgets";
import { listGoals } from "../../../../api/goals";
import { listTransactions } from "../../../../api/transactions";
import { useFirstStepsLiveStatus } from "../useFirstStepsLiveStatus.js";

vi.mock("../../../../api/budgets", () => ({ listBudgets: vi.fn() }));
vi.mock("../../../../api/goals", () => ({ listGoals: vi.fn() }));
vi.mock("../../../../api/transactions", () => ({ listTransactions: vi.fn() }));

const probe = (organizationId) => renderHook(() => useFirstStepsLiveStatus({ organizationId, enabled: true, refreshToken: 0 }));

beforeEach(() => {
  localStorage.clear();
  listTransactions.mockReset().mockResolvedValue({ pagination: { total: 3 } });
  listBudgets.mockReset().mockResolvedValue({ budgets: [{ id: "b1" }] });
  listGoals.mockReset().mockResolvedValue([]);
});
afterEach(() => { cleanup(); });

describe("first steps: once complete, the organization stops being probed", () => {
  it("does not ask the server again after both steps were seen complete", async () => {
    const first = probe("org-a");
    await waitFor(() => expect(first.result.current).toEqual({ completedTx: true, completedBudget: true, loaded: true }));
    first.unmount();
    expect(listTransactions).toHaveBeenCalledTimes(1);

    const second = probe("org-a");
    expect(second.result.current).toEqual({ completedTx: true, completedBudget: true, loaded: true });
    expect(listTransactions).toHaveBeenCalledTimes(1);
    expect(listBudgets).toHaveBeenCalledTimes(1);
    expect(listGoals).toHaveBeenCalledTimes(1);
  });

  it("keeps probing while a step is still missing", async () => {
    listTransactions.mockResolvedValue({ pagination: { total: 0 } });
    const first = probe("org-a");
    await waitFor(() => expect(first.result.current.loaded).toBe(true));
    first.unmount();
    const second = probe("org-a");
    await waitFor(() => expect(second.result.current.loaded).toBe(true));
    expect(listTransactions).toHaveBeenCalledTimes(2);
  });

  it("remembers per organization: another organization is still probed", async () => {
    const first = probe("org-a");
    await waitFor(() => expect(first.result.current.loaded).toBe(true));
    first.unmount();
    const other = probe("org-b");
    await waitFor(() => expect(other.result.current.loaded).toBe(true));
    expect(listTransactions).toHaveBeenCalledTimes(2);
  });
});
