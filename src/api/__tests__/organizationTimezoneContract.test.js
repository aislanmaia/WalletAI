/**
 * Contrato do fuso da organização (SPEC-backend §4.1, SPEC-telas §4).
 *
 * FIXTURE PENDENTE (BE-4): `organization_timezone.example.json` ainda não está no backend. Até a cópia
 * byte a byte chegar, o corpo abaixo é o rascunho da forma de SPEC-backend §4.1 (`OrganizationResponse`
 * com `timezone`, `timezone_confirmed`, `today`). Quando a fixture chegar: troque `DRAFT` pelo import
 * de `../__fixtures__/organization_timezone.example.json` e acrescente os casos 403/409/422 dela.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiClient from "../client";
import { confirmOrganizationTimezone, getMyOrganizations, getOrganization, updateOrganizationTimezone } from "../organizations";

vi.mock("../client", () => ({ default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() } }));

const ORG_ID = "3f0c1d2e-8a4b-4c6d-9e1f-2a3b4c5d6e7f";
const DRAFT = {
  id: ORG_ID,
  name: "Casa",
  description: null,
  base_currency: "BRL",
  org_type: "personal",
  monthly_income: null,
  avatar_url: null,
  timezone: "America/Sao_Paulo",
  timezone_confirmed: false,
  today: "2026-12-12",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: null,
};

beforeEach(() => { apiClient.get.mockReset(); apiClient.patch.mockReset(); apiClient.post.mockReset(); });

describe("organization timezone fields", () => {
  it("getOrganization keeps timezone, timezone_confirmed and today as the server sent them", async () => {
    apiClient.get.mockResolvedValueOnce({ data: structuredClone(DRAFT) });
    const org = await getOrganization(ORG_ID);
    expect(org).toMatchObject({ timezone: "America/Sao_Paulo", timezone_confirmed: false, today: "2026-12-12" });
    expect(apiClient.get).toHaveBeenCalledWith(`/organizations/${ORG_ID}`);
  });
  it("my-organizations items carry the same three fields", async () => {
    apiClient.get.mockResolvedValueOnce({ data: { total: 1, organizations: [{ organization: structuredClone(DRAFT), membership: { role: "owner" } }] } });
    const { organizations } = await getMyOrganizations();
    expect(organizations[0].organization).toMatchObject({ timezone: "America/Sao_Paulo", timezone_confirmed: false, today: "2026-12-12" });
  });
  it("an old contract without the fields stays absent: nothing invents a zone or a day", async () => {
    const { timezone, timezone_confirmed, today, ...old } = structuredClone(DRAFT);
    apiClient.get.mockResolvedValueOnce({ data: old });
    const org = await getOrganization(ORG_ID);
    expect(org.timezone).toBeUndefined();
    expect(org.timezone_confirmed).toBeUndefined();
    expect(org.today).toBeUndefined();
  });
});

describe("updateOrganizationTimezone / confirmOrganizationTimezone", () => {
  it("PATCHes /organizations/{id}/timezone with the IANA id and returns the organization", async () => {
    apiClient.patch.mockResolvedValueOnce({ data: { ...DRAFT, timezone: "Asia/Tokyo", timezone_confirmed: true, today: "2026-12-13" } });
    const org = await updateOrganizationTimezone(ORG_ID, "Asia/Tokyo");
    expect(apiClient.patch).toHaveBeenCalledWith(`/organizations/${ORG_ID}/timezone`, { timezone: "Asia/Tokyo" });
    expect(org).toMatchObject({ timezone: "Asia/Tokyo", today: "2026-12-13" });
  });
  it("POSTs /organizations/{id}/timezone/confirm with the zone to confirm", async () => {
    apiClient.post.mockResolvedValueOnce({ data: { ...DRAFT, timezone_confirmed: true } });
    const org = await confirmOrganizationTimezone(ORG_ID, "America/Sao_Paulo");
    expect(apiClient.post).toHaveBeenCalledWith(`/organizations/${ORG_ID}/timezone/confirm`, { timezone: "America/Sao_Paulo" });
    expect(org.timezone_confirmed).toBe(true);
  });
  it("lets the error through (403, 409 TIMEZONE_ALREADY_CONFIRMED, 422 INVALID_TIMEZONE)", async () => {
    const conflict = Object.assign(new Error("conflict"), { response: { status: 409, data: { detail: { code: "TIMEZONE_ALREADY_CONFIRMED" } } } });
    apiClient.post.mockRejectedValueOnce(conflict);
    await expect(confirmOrganizationTimezone(ORG_ID, "Asia/Tokyo")).rejects.toBe(conflict);
  });
});
