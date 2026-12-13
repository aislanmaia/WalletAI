/**
 * Contrato do fuso do usuário (SPEC-backend §4.2, SPEC-telas §4): `GET /users/me` e `/auth/me` trazem
 * `timezone` (IANA | null); `PATCH /users/me {timezone: id | null}` o troca.
 *
 * FIXTURE PENDENTE (BE-5): `user_timezone.example.json` ainda não está no backend. O corpo abaixo é o
 * rascunho da forma da SPEC. Quando a cópia chegar, troque `DRAFT` pelo import dela.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiClient from "../client";
import { getMyProfile, updateMyProfile } from "../auth";

vi.mock("../client", () => ({ default: { get: vi.fn(), patch: vi.fn() } }));

const DRAFT = { id: "u-1", email: "a@b.c", role: "user", first_name: "Ana", last_name: null, avatar_url: null, phone: null, onboarding_completed: true, timezone: "Asia/Tokyo", created_at: "2026-01-01T00:00:00Z" };

beforeEach(() => { apiClient.get.mockReset(); apiClient.patch.mockReset(); });

describe("user timezone", () => {
  it("GET /users/me keeps an own zone, and keeps null as null (uses the organization's)", async () => {
    apiClient.get.mockResolvedValueOnce({ data: structuredClone(DRAFT) });
    expect((await getMyProfile()).timezone).toBe("Asia/Tokyo");
    apiClient.get.mockResolvedValueOnce({ data: { ...DRAFT, timezone: null } });
    expect((await getMyProfile()).timezone).toBeNull();
  });
  it("PATCH /users/me sends the id, or null to go back to the organization's", async () => {
    apiClient.patch.mockResolvedValueOnce({ data: { ...DRAFT, timezone: "America/New_York" } });
    expect((await updateMyProfile({ timezone: "America/New_York" })).timezone).toBe("America/New_York");
    expect(apiClient.patch).toHaveBeenLastCalledWith("/users/me", { timezone: "America/New_York" });
    apiClient.patch.mockResolvedValueOnce({ data: { ...DRAFT, timezone: null } });
    await updateMyProfile({ timezone: null });
    expect(apiClient.patch).toHaveBeenLastCalledWith("/users/me", { timezone: null });
  });
});
