// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../data/sessionAdapter", () => ({
  isAuthenticated: vi.fn(() => true),
  getCurrentUser: vi.fn(),
  getMyOrganizations: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  requestPasswordReset: vi.fn(),
  resetPasswordWithToken: vi.fn(),
  formatSessionApiError: vi.fn((error) => String(error?.message ?? error)),
}));

import { getCurrentUser, getMyOrganizations } from "../../data/sessionAdapter";
import { useSession } from "../../features/auth/useSession.js";

const OWN = "22222222-2222-4222-8222-222222222222";
const organization = { id: OWN, name: "Casa", timezone: "America/Sao_Paulo", timezone_confirmed: true, today: "2026-12-12" };

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(getCurrentUser).mockResolvedValue({ id: "u", timezone: null, onboarding_completed: true, subscription: { is_entitled: true, status: "active" } });
  vi.mocked(getMyOrganizations).mockResolvedValue({ organizations: [{ organization, membership: { id: "m", role: "owner" } }] });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); window.localStorage.clear(); });

describe("session keeps the timezone data", () => {
  it("keeps the user's `timezone` and the FULL organizations of my-organizations (timezone, today)", async () => {
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.isBootstrapping).toBe(false));
    expect(result.current.user.timezone).toBeNull();
    expect(result.current.organizations[0].organization).toMatchObject({ timezone: "America/Sao_Paulo", today: "2026-12-12" });
  });

  it("updateUser applies the answer of PATCH /users/me without touching the rest of the session", async () => {
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.isBootstrapping).toBe(false));
    act(() => { result.current.updateUser({ timezone: "Asia/Tokyo" }); });
    expect(result.current.user).toMatchObject({ id: "u", timezone: "Asia/Tokyo", onboarding_completed: true });
    expect(result.current.activeOrgId).toBe(OWN);
  });
});
